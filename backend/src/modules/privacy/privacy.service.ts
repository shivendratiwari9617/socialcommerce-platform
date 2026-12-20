import { Injectable, NotFoundException, ConflictException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { User } from '../../database/entities/user.entity';
import { Post } from '../../database/entities/post.entity';
import { Comment, Like, Save, Follow } from '../../database/entities/social.entity';
import { Message } from '../../database/entities/messaging.entity';
import { Notification } from '../../database/entities/notification.entity';
import { Story } from '../../database/entities/story.entity';
import { Order, Booking, Transaction, BusinessProfile } from '../../database/entities/commerce.entity';
import { ScheduledPost } from '../../database/entities/scheduled-post.entity';
import { LoyaltyAccount, AffiliateLink } from '../../database/entities/growth.entity';
import { AuditService } from '../../common/audit/audit.service';

const EXPORT_LIMIT = 10000;

@Injectable()
export class PrivacyService {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  /** Everything we hold that belongs to this member, in one JSON document (the right of access and portability). */
  async exportData(userId: string, ipAddress: string) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    const mine = <T extends object>(entity: new () => T, where: Record<string, string>) =>
      this.dataSource.getRepository(entity).find({ where: where as any, take: EXPORT_LIMIT, order: { createdAt: 'DESC' } as any });

    const [posts, comments, likes, saves, following, followers, messages, notifications, stories, orders, bookings, transactions, scheduled, loyalty, affiliateLinks, business] =
      await Promise.all([
        mine(Post, { userId }), mine(Comment, { userId }), mine(Like, { userId }), mine(Save, { userId }),
        mine(Follow, { followerId: userId }), mine(Follow, { followingId: userId }), mine(Message, { senderId: userId }),
        mine(Notification, { recipientId: userId }), mine(Story, { userId }), mine(Order, { customerId: userId }),
        mine(Booking, { customerId: userId }), mine(Transaction, { userId }), mine(ScheduledPost, { userId }),
        mine(LoyaltyAccount, { userId }), mine(AffiliateLink, { affiliateId: userId }), mine(BusinessProfile, { userId }),
      ]);

    await this.audit.log({ actorId: userId, action: 'DATA_EXPORT', entityType: 'User', entityId: userId, ipAddress });
    return {
      exportedAt: new Date().toISOString(),
      notice: 'This file contains the personal data we hold about you. Passwords and login tokens are never included.',
      account: {
        id: user.id, email: user.email, username: user.username, displayName: user.displayName, firstName: user.firstName,
        lastName: user.lastName, dateOfBirth: user.dateOfBirth, phone: user.phone, bio: user.bio, websiteUrl: user.websiteUrl,
        location: user.location, profileType: user.profileType, role: user.role, status: user.status, emailVerified: user.emailVerified,
        isPrivate: user.isPrivate, profileTheme: user.profileTheme, profileLinks: user.profileLinks, proUntil: user.proUntil,
        notificationSettings: user.notificationSettings, privacySettings: user.privacySettings,
        marketReportsConsent: { granted: user.insightsConsent, at: user.insightsConsentAt, policyVersion: user.insightsConsentVersion },
        createdAt: user.createdAt, lastLoginAt: user.lastLoginAt,
      },
      posts, comments, likes, saves, stories, scheduledPosts: scheduled,
      following: following.map((f) => ({ userId: f.followingId, since: f.createdAt })),
      followers: followers.map((f) => ({ userId: f.followerId, since: f.createdAt })),
      messagesSent: messages, notifications,
      business, orders, bookings, transactions, loyalty: loyalty[0] ?? null, affiliateLinks,
    };
  }

  /**
   * Closes the account. Personal details are erased and content is removed; order and payment records stay
   * (with the name removed) because accounting law requires them. Refused while money or deliveries are still in flight.
   */
  async deleteAccount(userId: string, password: string | undefined, ipAddress: string) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    if (user.passwordHash && !(password && (await user.validatePassword(password)))) {
      throw new ForbiddenException('Your password is not correct');
    }

    const [open] = await this.dataSource.query(
      `SELECT
         (SELECT count(*) FROM orders o WHERE o.deleted_at IS NULL AND o.status IN ('paid','processing','shipped')
            AND (o.customer_id = $1 OR o.business_id IN (SELECT id FROM business_profiles WHERE user_id = $1))) AS orders,
         (SELECT count(*) FROM bookings b WHERE b.deleted_at IS NULL AND b.status IN ('pending','confirmed')
            AND (b.customer_id = $1 OR b.business_id IN (SELECT id FROM business_profiles WHERE user_id = $1))) AS bookings,
         (SELECT COALESCE(balance_usd, 0) FROM ad_wallets WHERE user_id = $1) AS wallet`,
      [userId],
    );
    if (Number(open.orders) > 0 || Number(open.bookings) > 0) {
      throw new ConflictException('You still have orders or bookings in progress. Finish or cancel them before closing your account.');
    }
    if (Number(open.wallet ?? 0) > 0) {
      throw new ConflictException('Your ad wallet still holds money. Spend it or contact support before closing your account.');
    }

    await this.dataSource.transaction(async (m) => {
      // Followers counts of the people this member followed (and who followed them) stay accurate
      await m.query(`UPDATE users SET followers_count = GREATEST(followers_count - 1, 0) WHERE id IN (SELECT following_id FROM follows WHERE follower_id = $1 AND deleted_at IS NULL)`, [userId]);
      await m.query(`UPDATE users SET following_count = GREATEST(following_count - 1, 0) WHERE id IN (SELECT follower_id FROM follows WHERE following_id = $1 AND deleted_at IS NULL)`, [userId]);
      await m.query(`DELETE FROM follows WHERE follower_id = $1 OR following_id = $1`, [userId]);
      await m.query(`UPDATE posts SET deleted_at = now() WHERE user_id = $1 AND deleted_at IS NULL`, [userId]);
      await m.query(`UPDATE stories SET deleted_at = now() WHERE user_id = $1 AND deleted_at IS NULL`, [userId]);
      await m.query(`UPDATE comments SET deleted_at = now() WHERE user_id = $1 AND deleted_at IS NULL`, [userId]);
      await m.query(`DELETE FROM scheduled_posts WHERE user_id = $1`, [userId]);
      await m.query(`DELETE FROM insight_api_keys WHERE user_id = $1`, [userId]);
      await m.query(`DELETE FROM insight_subscriptions WHERE user_id = $1`, [userId]);
      await m.query(`DELETE FROM auth_tokens WHERE user_id = $1`, [userId]);
      await m.query(`UPDATE subscriptions SET deleted_at = now() WHERE user_id = $1 AND deleted_at IS NULL`, [userId]);
      await m.query(`UPDATE ad_campaigns SET status = 'completed', updated_at = now() WHERE advertiser_id = $1 AND status IN ('pending_review','active','paused','out_of_funds')`, [userId]);
      await m.query(`UPDATE products SET status = 'archived', updated_at = now() WHERE business_id IN (SELECT id FROM business_profiles WHERE user_id = $1)`, [userId]);
      await m.query(`UPDATE business_profiles SET deleted_at = now() WHERE user_id = $1 AND deleted_at IS NULL`, [userId]);
      await m.query(
        `UPDATE users SET
           email = 'deleted+' || id::text || '@deleted.invalid', username = 'deleted_' || substr(id::text, 1, 8),
           display_name = 'Deleted user', first_name = NULL, last_name = NULL, date_of_birth = NULL, phone = NULL, bio = NULL,
           website_url = NULL, location = NULL, avatar_url = NULL, cover_url = NULL, profile_links = '[]'::jsonb,
           password_hash = NULL, refresh_token_hash = NULL, oauth_id = NULL, oauth_provider = NULL,
           notification_settings = '{}'::jsonb, privacy_settings = '{}'::jsonb, pro_until = NULL,
           insights_consent = false, insights_consent_at = NULL, status = 'deactivated', updated_at = now(), deleted_at = now()
         WHERE id = $1`,
        [userId],
      );
      await this.audit.log({ actorId: userId, action: 'ACCOUNT_DELETED', entityType: 'User', entityId: userId, ipAddress, manager: m });
    });
    return { deleted: true };
  }
}
