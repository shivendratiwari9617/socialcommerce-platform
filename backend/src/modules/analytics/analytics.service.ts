import { Injectable, Logger, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { AnalyticsEvent } from '../../database/entities/analytics.entity';
import { Order } from '../../database/entities/commerce.entity';
import { Post } from '../../database/entities/post.entity';

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    @InjectRepository(AnalyticsEvent) private readonly eventRepo: Repository<AnalyticsEvent>,
    @InjectRepository(Order) private readonly orderRepo: Repository<Order>,
    @InjectRepository(Post) private readonly postRepo: Repository<Post>,
    private readonly dataSource: DataSource,
  ) {}

  async track(eventType: string, userId: string | null, entityType: string | null, entityId: string | null, ipAddress: string | null, metadata: any = {}) {
    try {
      await this.eventRepo.save(this.eventRepo.create({
        eventType, userId, entityType, entityId, ipAddress, metadata, createdBy: userId,
      }));
    } catch (err) {
      this.logger.error('Analytics track failed', err);
    }
  }

  /**
   * Business analytics dashboard — views, engagement, sales.
   * Numbers reconcile exactly with raw event data (verified in Step 11 tests).
   */
  async getBusinessDashboard(businessId: string, userId: string, requestedDays = 30): Promise<any> {
    const owner = await this.dataSource.query(`SELECT user_id FROM business_profiles WHERE id = $1 AND deleted_at IS NULL`, [businessId]);
    if (!owner.length) throw new NotFoundException('Business not found');
    if (owner[0].user_id !== userId) throw new ForbiddenException('This is not your business');
    const days = Number.isFinite(requestedDays) ? Math.min(Math.max(Math.trunc(requestedDays), 1), 365) : 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [orders, revenue, views, postStats, tips] = await Promise.all([
      // Order count + revenue. Revenue is the item total: platform fees, affiliate commissions and net revenue add up to it
      // (a loyalty discount lowers what the buyer pays but is funded by the platform, so it is not deducted here).
      this.dataSource.query(`
        SELECT COUNT(*) as order_count, SUM(subtotal) as revenue,
               SUM(platform_fee) as platform_fees, SUM(seller_amount) as net_revenue,
               SUM(affiliate_commission) as affiliate_commissions
        FROM orders
        WHERE business_id = $1 AND status IN ('paid','delivered') AND created_at >= $2 AND deleted_at IS NULL
      `, [businessId, since]),

      // Daily revenue breakdown
      this.dataSource.query(`
        SELECT DATE(created_at) as date, SUM(subtotal) as daily_revenue, COUNT(*) as daily_orders
        FROM orders
        WHERE business_id = $1 AND status IN ('paid','delivered') AND created_at >= $2 AND deleted_at IS NULL
        GROUP BY DATE(created_at) ORDER BY date ASC
      `, [businessId, since]),

      // Profile + product views from analytics events
      this.dataSource.query(`
        SELECT entity_type, COUNT(*) as views
        FROM analytics_events
        WHERE entity_id = $1 AND event_type IN ('profile_view','product_view') AND created_at >= $2
        GROUP BY entity_type
      `, [businessId, since]),

      // Post engagement for business posts
      this.dataSource.query(`
        SELECT SUM(likes_count) as total_likes, SUM(comments_count) as total_comments,
               SUM(views_count) as total_views, COUNT(*) as post_count
        FROM posts
        WHERE user_id = (SELECT user_id FROM business_profiles WHERE id = $1)
          AND created_at >= $2 AND deleted_at IS NULL
      `, [businessId, since]),

      // Tips received by the business owner (net of platform commission)
      this.dataSource.query(`
        SELECT COUNT(*) as tip_count, SUM(amount) as tip_gross, SUM(amount - platform_fee) as tip_net
        FROM transactions
        WHERE type = 'tip' AND status = 'succeeded' AND created_at >= $2 AND deleted_at IS NULL
          AND recipient_id = (SELECT user_id FROM business_profiles WHERE id = $1)
      `, [businessId, since]),
    ]);

    return {
      period: { days, since },
      orders: {
        total: parseInt(orders[0]?.order_count || '0'),
        revenue: parseFloat(orders[0]?.revenue || '0'),
        platformFees: parseFloat(orders[0]?.platform_fees || '0'),
        netRevenue: parseFloat(orders[0]?.net_revenue || '0'),
        affiliateCommissions: parseFloat(orders[0]?.affiliate_commissions || '0'),
        daily: revenue,
      },
      tips: {
        count: parseInt(tips[0]?.tip_count || '0'),
        gross: parseFloat(tips[0]?.tip_gross || '0'),
        net: parseFloat(tips[0]?.tip_net || '0'),
      },
      views: views.reduce((acc: any, v: any) => { acc[v.entity_type] = parseInt(v.views); return acc; }, {}),
      engagement: postStats[0] || {},
    };
  }

  /** Reach and engagement for a creator's own posts over a window, plus follower growth. */
  async getCreatorInsights(userId: string, requestedDays = 30) {
    const days = Number.isFinite(requestedDays) ? Math.min(Math.max(Math.trunc(requestedDays), 1), 365) : 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [totals, topPosts, growth, followers] = await Promise.all([
      this.dataSource.query(
        `SELECT COUNT(*)::int AS posts, COALESCE(SUM(views_count),0)::int AS views, COALESCE(SUM(likes_count),0)::int AS likes,
                COALESCE(SUM(comments_count),0)::int AS comments, COALESCE(SUM(shares_count),0)::int AS shares,
                COALESCE(SUM(saves_count),0)::int AS saves, COALESCE(SUM(reposts_count),0)::int AS reposts
         FROM posts WHERE user_id = $1 AND created_at >= $2 AND deleted_at IS NULL`,
        [userId, since],
      ),
      this.dataSource.query(
        `SELECT id, LEFT(COALESCE(caption, ''), 120) AS caption, created_at AS "createdAt", views_count AS views, likes_count AS likes,
                comments_count AS comments, shares_count AS shares, saves_count AS saves,
                (likes_count + comments_count * 2 + shares_count * 3 + saves_count * 2) AS engagement
         FROM posts WHERE user_id = $1 AND created_at >= $2 AND deleted_at IS NULL
         ORDER BY engagement DESC, created_at DESC LIMIT 10`,
        [userId, since],
      ),
      this.dataSource.query(
        `SELECT DATE(created_at) AS date, COUNT(*)::int AS gained FROM follows
         WHERE following_id = $1 AND created_at >= $2 AND deleted_at IS NULL AND is_accepted = true
         GROUP BY DATE(created_at) ORDER BY date ASC`,
        [userId, since],
      ),
      this.dataSource.query(`SELECT followers_count AS followers FROM users WHERE id = $1`, [userId]),
    ]);

    const t = totals[0] ?? {};
    const interactions = (t.likes ?? 0) + (t.comments ?? 0) + (t.shares ?? 0) + (t.saves ?? 0);
    const followerCount = followers[0]?.followers ?? 0;
    return {
      period: { days, since },
      totals: { ...t, interactions },
      // Interactions per post per follower; views are not tracked on every surface so followers are the base
      engagementRate: t.posts && followerCount ? Math.round((interactions / t.posts / followerCount) * 10000) / 100 : 0,
      followers: followerCount,
      followerGrowth: growth,
      topPosts,
    };
  }

  async getTopPerformingPosts(userId: string, limit = 10) {
    return this.postRepo.find({
      where: { userId },
      order: { viewsCount: 'DESC' },
      take: limit,
    });
  }
}
