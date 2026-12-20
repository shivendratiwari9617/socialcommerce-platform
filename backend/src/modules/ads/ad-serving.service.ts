import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager } from 'typeorm';

import { AdCampaign, AdHide, AdImpression, AdStatus, AdTargeting } from '../../database/entities/ads.entity';
import { User } from '../../database/entities/user.entity';
import { isProUser } from '../auth/guards/pro.guard';
import { FlagsService } from '../../common/flags/flags.module';

const DAILY_VIEW_CAP_PER_CAMPAIGN = 3;
const REUSE_WINDOW_MINUTES = 10;
const EPSILON = 1e-9;

const ageOf = (dob: Date | string | null): number | null => {
  if (!dob) return null;
  const born = new Date(dob);
  if (Number.isNaN(born.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - born.getFullYear();
  if (now < new Date(now.getFullYear(), born.getMonth(), born.getDate())) age--;
  return age;
};

/** Returns why the viewer matches, or null when the targeting excludes them. */
function matchTargeting(t: AdTargeting, viewer: User): string[] | null {
  const reasons: string[] = [];
  if (t.locations?.length) {
    const where = (viewer.location ?? '').toLowerCase();
    const hit = t.locations.find((l) => where.includes(l));
    if (!hit) return null;
    reasons.push(`your location (${viewer.location})`);
  }
  if (t.ageMin !== undefined || t.ageMax !== undefined) {
    const age = ageOf(viewer.dateOfBirth);
    if (age === null) return null;
    if (t.ageMin !== undefined && age < t.ageMin) return null;
    if (t.ageMax !== undefined && age > t.ageMax) return null;
    reasons.push('your age range');
  }
  if (t.profileTypes?.length) {
    if (!t.profileTypes.includes(viewer.profileType)) return null;
    reasons.push(`your ${viewer.profileType} account`);
  }
  return reasons;
}

@Injectable()
export class AdServingService {
  constructor(
    @InjectRepository(AdCampaign) private readonly campaignRepo: Repository<AdCampaign>,
    @InjectRepository(AdImpression) private readonly impressionRepo: Repository<AdImpression>,
    @InjectRepository(AdHide) private readonly hideRepo: Repository<AdHide>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly flags: FlagsService,
  ) {}

  /** Picks at most one ad for this viewer. Pro members never see ads. */
  async serve(viewer: User, placement = 'home') {
    if (isProUser(viewer) || !(await this.flags.isEnabled('ads'))) return { ad: null };

    const now = new Date();
    const candidates = await this.campaignRepo.createQueryBuilder('c')
      .where('c.status = :status', { status: AdStatus.ACTIVE })
      .andWhere('c.starts_at <= :now', { now })
      .andWhere('(c.ends_at IS NULL OR c.ends_at > :now)', { now })
      .andWhere('c.advertiser_id != :viewer', { viewer: viewer.id })
      .andWhere('c.spent_usd < c.total_budget_usd')
      .andWhere('c.deleted_at IS NULL')
      .orderBy('c.created_at', 'DESC')
      .limit(200)
      .getMany();
    if (!candidates.length) return { ad: null };

    const ids = candidates.map((c) => c.id);
    const [hidden, viewed, today] = await Promise.all([
      this.hideRepo.find({ where: { userId: viewer.id }, select: ['campaignId'] }),
      this.dataSource.query(
        `SELECT campaign_id AS "campaignId", COUNT(*)::int AS n FROM ad_impressions
         WHERE user_id = $1 AND status = 'viewed' AND viewed_at > now() - interval '24 hours' AND campaign_id = ANY($2) GROUP BY 1`,
        [viewer.id, ids],
      ),
      this.dataSource.query(
        `SELECT campaign_id AS "campaignId", COALESCE(SUM(cost_usd), 0)::float AS spent FROM ad_impressions
         WHERE created_at >= date_trunc('day', now()) AND campaign_id = ANY($1) GROUP BY 1`,
        [ids],
      ),
    ]);
    const hiddenSet = new Set(hidden.map((h) => h.campaignId));
    const viewedBy = new Map<string, number>(viewed.map((v: any) => [v.campaignId, v.n]));
    const spentToday = new Map<string, number>(today.map((t: any) => [t.campaignId, t.spent]));

    let best: { campaign: AdCampaign; score: number; reasons: string[] } | null = null;
    for (const c of candidates) {
      if (hiddenSet.has(c.id)) continue;
      if ((viewedBy.get(c.id) ?? 0) >= DAILY_VIEW_CAP_PER_CAMPAIGN) continue;
      if (c.dailyBudgetUsd !== null && (spentToday.get(c.id) ?? 0) >= Number(c.dailyBudgetUsd)) continue;
      const reasons = matchTargeting(c.targeting ?? {}, viewer);
      if (!reasons) continue;
      // Expected revenue per 1000 views; CPC bids are scaled by a smoothed click-through rate
      const bid = Number(c.bidUsd);
      const ecpm = c.pricingModel === 'cpm' ? bid : bid * 1000 * ((c.clicks + 2) / (c.impressions + 100));
      const score = ecpm * (0.9 + Math.random() * 0.2);
      if (!best || score > best.score) best = { campaign: c, score, reasons };
    }
    if (!best) return { ad: null };

    const c = best.campaign;
    // Reusing a recent unviewed row keeps repeated feed refreshes from piling up rows
    let impression = await this.impressionRepo.createQueryBuilder('i')
      .where('i.campaign_id = :cid AND i.user_id = :uid AND i.status = :st', { cid: c.id, uid: viewer.id, st: 'served' })
      .andWhere(`i.created_at > now() - interval '${REUSE_WINDOW_MINUTES} minutes'`)
      .orderBy('i.created_at', 'DESC')
      .getOne();
    impression ??= await this.impressionRepo.save(this.impressionRepo.create({
      campaignId: c.id, userId: viewer.id, placement, status: 'served', costUsd: 0, createdBy: viewer.id,
    }));

    const advertiser = await this.userRepo.findOne({ where: { id: c.advertiserId }, select: ['id', 'username', 'displayName', 'avatarUrl'] });
    return {
      ad: {
        impressionId: impression.id,
        campaignId: c.id,
        headline: c.headline,
        body: c.body,
        imageUrl: c.imageUrl,
        ctaLabel: c.ctaLabel,
        destinationUrl: c.destinationUrl,
        postId: c.postId,
        advertiser,
        reason: best.reasons.length ? `You see this ad because of ${best.reasons.join(' and ')}.` : 'This advertiser wants to reach people on SocialCommerce.',
      },
    };
  }

  /** Takes the money for an event. Returns false when the wallet or budget cannot cover it, and stops the campaign. */
  private async charge(manager: EntityManager, campaign: AdCampaign, cost: number): Promise<boolean> {
    const spent = Number(campaign.spentUsd);
    const total = Number(campaign.totalBudgetUsd);
    if (spent + cost > total + EPSILON) {
      await manager.update(AdCampaign, { id: campaign.id }, { status: AdStatus.COMPLETED });
      return false;
    }
    if (cost > 0) {
      const res = await manager.query(
        `UPDATE ad_wallets SET balance_usd = balance_usd - $2, updated_at = now()
         WHERE user_id = $1 AND balance_usd >= $2 RETURNING balance_usd`,
        [campaign.advertiserId, cost.toFixed(6)],
      );
      const rows = Array.isArray(res[0]) ? res[0] : res;
      if (!rows.length) {
        await manager.update(AdCampaign, { id: campaign.id }, { status: AdStatus.OUT_OF_FUNDS });
        return false;
      }
    }
    return true;
  }

  private async finishIfBudgetUsed(manager: EntityManager, campaignId: string) {
    await manager.query(
      `UPDATE ad_campaigns SET status = 'completed' WHERE id = $1 AND status = 'active' AND spent_usd >= total_budget_usd`,
      [campaignId],
    );
  }

  /** Records that the ad was seen. Only the viewer it was served to can do this, once per impression. */
  async view(impressionId: string, userId: string) {
    return this.dataSource.transaction(async (manager) => {
      const claimed = await manager.query(
        `UPDATE ad_impressions SET status = 'viewed', viewed_at = now(), updated_at = now()
         WHERE id = $1 AND user_id = $2 AND status = 'served' RETURNING campaign_id AS "campaignId"`,
        [impressionId, userId],
      );
      const rows = Array.isArray(claimed[0]) ? claimed[0] : claimed;
      if (!rows.length) return { counted: false };

      const campaign = await manager.findOne(AdCampaign, { where: { id: rows[0].campaignId }, lock: { mode: 'pessimistic_write' } });
      if (!campaign || campaign.status !== AdStatus.ACTIVE) return { counted: false };

      const cost = campaign.pricingModel === 'cpm' ? Number(campaign.bidUsd) / 1000 : 0;
      if (!(await this.charge(manager, campaign, cost))) return { counted: false };

      await manager.query(
        `UPDATE ad_campaigns SET impressions = impressions + 1, spent_usd = spent_usd + $2 WHERE id = $1`,
        [campaign.id, cost.toFixed(6)],
      );
      await manager.query(`UPDATE ad_impressions SET cost_usd = cost_usd + $2 WHERE id = $1`, [impressionId, cost.toFixed(6)]);
      await this.finishIfBudgetUsed(manager, campaign.id);
      return { counted: true };
    });
  }

  /** Records a click on an ad that was already viewed, once per impression, and returns where to send the user. */
  async click(impressionId: string, userId: string) {
    return this.dataSource.transaction(async (manager) => {
      const impression = await manager.findOne(AdImpression, { where: { id: impressionId, userId } });
      if (!impression) throw new NotFoundException('Ad not found');
      const campaign = await manager.findOne(AdCampaign, { where: { id: impression.campaignId }, lock: { mode: 'pessimistic_write' } });
      if (!campaign) throw new NotFoundException('Ad not found');
      if (impression.status !== 'viewed') throw new BadRequestException('This ad has not been shown yet');
      // Repeat clicks still work as links but are never billed again
      if (impression.clickedAt) return { destinationUrl: campaign.destinationUrl, charged: false };

      await manager.update(AdImpression, { id: impressionId }, { clickedAt: new Date() });
      if (campaign.status !== AdStatus.ACTIVE) return { destinationUrl: campaign.destinationUrl, charged: false };

      const cost = campaign.pricingModel === 'cpc' ? Number(campaign.bidUsd) : 0;
      if (!(await this.charge(manager, campaign, cost))) return { destinationUrl: campaign.destinationUrl, charged: false };

      await manager.query(`UPDATE ad_campaigns SET clicks = clicks + 1, spent_usd = spent_usd + $2 WHERE id = $1`, [campaign.id, cost.toFixed(6)]);
      await manager.query(`UPDATE ad_impressions SET cost_usd = cost_usd + $2 WHERE id = $1`, [impressionId, cost.toFixed(6)]);
      await this.finishIfBudgetUsed(manager, campaign.id);
      return { destinationUrl: campaign.destinationUrl, charged: cost > 0 };
    });
  }

  async hide(campaignId: string, userId: string) {
    const campaign = await this.campaignRepo.findOne({ where: { id: campaignId }, select: ['id'] });
    if (!campaign) throw new NotFoundException('Ad not found');
    await this.hideRepo.query(
      `INSERT INTO ad_hides (id, user_id, campaign_id, created_by, version) VALUES (uuid_generate_v4(), $1, $2, $1, 1)
       ON CONFLICT (user_id, campaign_id) DO NOTHING`,
      [userId, campaignId],
    );
    return { hidden: true };
  }
}
