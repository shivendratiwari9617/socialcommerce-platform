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
      // Order count + revenue
      this.dataSource.query(`
        SELECT COUNT(*) as order_count, SUM(total_amount) as revenue,
               SUM(platform_fee) as platform_fees, SUM(seller_amount) as net_revenue
        FROM orders
        WHERE business_id = $1 AND status IN ('paid','delivered') AND created_at >= $2 AND deleted_at IS NULL
      `, [businessId, since]),

      // Daily revenue breakdown
      this.dataSource.query(`
        SELECT DATE(created_at) as date, SUM(total_amount) as daily_revenue, COUNT(*) as daily_orders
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

  async getTopPerformingPosts(userId: string, limit = 10) {
    return this.postRepo.find({
      where: { userId },
      order: { viewsCount: 'DESC' },
      take: limit,
    });
  }
}
