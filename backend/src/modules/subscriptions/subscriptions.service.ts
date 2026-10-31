import { Injectable, ConflictException, NotFoundException, ServiceUnavailableException, HttpException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';

import { Subscription, SubscriptionStatus } from '../../database/entities/subscription.entity';
import { User } from '../../database/entities/user.entity';
import { Transaction, TransactionType } from '../../database/entities/commerce.entity';
import { AuditService } from '../../common/audit/audit.service';
import { isProUser } from '../auth/guards/pro.guard';
import { UpdateProfileExtrasDto } from './dto/profile-extras.dto';

const PERIOD_MS = 30 * 24 * 60 * 60 * 1000;
const PLAN = 'pro';

export const PRO_PERKS = [
  'Pro badge on your profile',
  'Creator insights: reach, engagement, top posts, follower growth',
  'Schedule posts for later',
  'Pin up to 3 posts (free accounts: 1)',
  'Profile themes and a link-in-bio list',
];

@Injectable()
export class SubscriptionsService {
  private readonly logger = new Logger(SubscriptionsService.name);
  private readonly priceUsd: number;
  private readonly paymentsMode: 'mock' | 'stripe';

  constructor(
    @InjectRepository(Subscription) private readonly subRepo: Repository<Subscription>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
    config: ConfigService,
  ) {
    const price = Number(config.get('PRO_PRICE_USD', 9.99));
    this.priceUsd = Number.isFinite(price) && price > 0 ? Math.round(price * 100) / 100 : 9.99;
    this.paymentsMode = config.get('PAYMENTS_MODE', 'mock') === 'stripe' ? 'stripe' : 'mock';
  }

  getPlans() {
    return { plans: [{ id: PLAN, name: 'Pro', priceUsd: this.priceUsd, periodDays: 30, perks: PRO_PERKS }], paymentsMode: this.paymentsMode };
  }

  async getStatus(userId: string) {
    const [user, sub] = await Promise.all([
      this.userRepo.findOne({ where: { id: userId }, select: ['id', 'proUntil', 'profileTheme', 'profileLinks'] }),
      this.subRepo.findOne({ where: { userId, plan: PLAN } }),
    ]);
    if (!user) throw new NotFoundException('User not found');
    return {
      isPro: isProUser(user),
      proUntil: user.proUntil,
      profileTheme: user.profileTheme,
      profileLinks: user.profileLinks,
      subscription: sub
        ? { status: sub.status, cancelAtPeriodEnd: sub.cancelAtPeriodEnd, currentPeriodEnd: sub.currentPeriodEnd, priceUsd: Number(sub.priceUsd) }
        : null,
    };
  }

  private async charge(manager: DataSource['manager'], userId: string) {
    await manager.save(Transaction, manager.create(Transaction, {
      userId, type: TransactionType.PAYMENT, amount: this.priceUsd, currency: 'USD', status: 'succeeded',
      stripeMetadata: { kind: 'pro_subscription' }, createdBy: userId,
    }));
  }

  async subscribe(userId: string, ipAddress: string) {
    // Card billing for subscriptions needs Stripe Billing, which is not built; local mode charges nothing real
    if (this.paymentsMode === 'stripe') throw new ServiceUnavailableException('Card billing for Pro is not available yet');

    const existing = await this.subRepo.findOne({ where: { userId, plan: PLAN } });
    if (existing && existing.status === SubscriptionStatus.ACTIVE && existing.currentPeriodEnd.getTime() > Date.now()) {
      if (!existing.cancelAtPeriodEnd) throw new ConflictException('You are already subscribed');
      await this.subRepo.update({ id: existing.id }, { cancelAtPeriodEnd: false, updatedBy: userId });
      await this.audit.log({ actorId: userId, action: 'RESUME_PRO', entityType: 'Subscription', entityId: existing.id, ipAddress });
      return this.getStatus(userId);
    }

    const periodEnd = new Date(Date.now() + PERIOD_MS);
    await this.dataSource.transaction(async (manager) => {
      let sub = existing;
      if (sub) {
        await manager.update(Subscription, { id: sub.id }, {
          status: SubscriptionStatus.ACTIVE, currentPeriodEnd: periodEnd, cancelAtPeriodEnd: false, priceUsd: this.priceUsd, updatedBy: userId,
        });
      } else {
        sub = manager.create(Subscription, {
          userId, plan: PLAN, status: SubscriptionStatus.ACTIVE, priceUsd: this.priceUsd, currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false, createdBy: userId,
        });
        await manager.save(Subscription, sub);
      }
      await manager.update(User, { id: userId }, { proUntil: periodEnd });
      await this.charge(manager, userId);
      await this.audit.log({ actorId: userId, action: 'SUBSCRIBE_PRO', entityType: 'Subscription', entityId: sub.id, afterState: { periodEnd }, ipAddress, manager });
    });
    return this.getStatus(userId);
  }

  /** Stops auto-renewal; Pro stays on until the paid period ends. */
  async cancel(userId: string, ipAddress: string) {
    const sub = await this.subRepo.findOne({ where: { userId, plan: PLAN } });
    if (!sub || sub.status !== SubscriptionStatus.ACTIVE) throw new NotFoundException('You have no active subscription');
    await this.subRepo.update({ id: sub.id }, { cancelAtPeriodEnd: true, updatedBy: userId });
    await this.audit.log({ actorId: userId, action: 'CANCEL_PRO', entityType: 'Subscription', entityId: sub.id, ipAddress });
    return this.getStatus(userId);
  }

  async updateProfileExtras(userId: string, dto: UpdateProfileExtrasDto, ipAddress: string) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const wantsThemeChange = dto.profileTheme !== undefined && dto.profileTheme !== 'default';
    const wantsLinks = (dto.profileLinks?.length ?? 0) > 0;
    // Switching back to the defaults is always allowed, so a lapsed Pro user can clean up
    if ((wantsThemeChange || wantsLinks) && !isProUser(user)) {
      throw new HttpException({ statusCode: 402, message: 'Themes and link-in-bio need a Pro subscription' }, 402);
    }

    const patch: Partial<User> = { updatedBy: userId };
    if (dto.profileTheme !== undefined) patch.profileTheme = dto.profileTheme;
    if (dto.profileLinks !== undefined) patch.profileLinks = dto.profileLinks.map((l) => ({ label: l.label.trim(), url: l.url.trim() }));
    await this.userRepo.update({ id: userId }, patch);
    await this.audit.log({ actorId: userId, action: 'UPDATE_PROFILE_EXTRAS', entityType: 'User', entityId: userId, afterState: dto, ipAddress });
    return this.getStatus(userId);
  }

  /** Renews paying subscriptions and expires cancelled ones. Row locks make concurrent runs (API and worker) safe. */
  async renewDue(): Promise<{ renewed: number; expired: number }> {
    let renewed = 0;
    let expired = 0;
    await this.dataSource.transaction(async (manager) => {
      const due: Array<{ id: string }> = await manager.query(
        `SELECT id FROM subscriptions WHERE status = 'active' AND current_period_end <= now() AND deleted_at IS NULL
         LIMIT 50 FOR UPDATE SKIP LOCKED`,
      );
      for (const { id } of due) {
        const sub = await manager.findOne(Subscription, { where: { id } });
        if (!sub) continue;
        if (sub.cancelAtPeriodEnd) {
          await manager.update(Subscription, { id }, { status: SubscriptionStatus.EXPIRED });
          expired++;
          continue;
        }
        const periodEnd = new Date(Date.now() + PERIOD_MS);
        await manager.update(Subscription, { id }, { currentPeriodEnd: periodEnd });
        await manager.update(User, { id: sub.userId }, { proUntil: periodEnd });
        await this.charge(manager, sub.userId);
        renewed++;
      }
    });
    return { renewed, expired };
  }

  @Cron(CronExpression.EVERY_HOUR)
  async renewalJob() {
    try {
      const result = await this.renewDue();
      if (result.renewed || result.expired) this.logger.log(`Subscriptions renewed ${result.renewed}, expired ${result.expired}`);
    } catch (err) {
      this.logger.error(`Subscription renewal failed: ${(err as Error).message}`);
    }
  }
}
