import {
  Injectable, NotFoundException, BadRequestException, ConflictException, ForbiddenException,
  ServiceUnavailableException, Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

import { AdCampaign, AdStatus, AdWallet, AdTargeting } from '../../database/entities/ads.entity';
import { Post, PostVisibility } from '../../database/entities/post.entity';
import { User } from '../../database/entities/user.entity';
import { Transaction, TransactionType } from '../../database/entities/commerce.entity';
import { AuditService } from '../../common/audit/audit.service';
import { StorageService } from '../../common/storage/storage.service';
import { CreateCampaignDto, UpdateCampaignDto, TargetingDto } from './dto/ads.dto';

const MAX_CAMPAIGNS_PER_USER = 50;
const BANNED_PHRASES = ['free money', 'guaranteed profit', 'get rich', 'crypto giveaway', 'miracle cure', 'click here to win'];
const BID_LIMITS = { cpc: { min: 0.01, max: 20 }, cpm: { min: 0.5, max: 200 } };
const round2 = (n: number) => Math.round(n * 100) / 100;

@Injectable()
export class AdsService {
  private readonly logger = new Logger(AdsService.name);
  private readonly paymentsMode: 'mock' | 'stripe';

  constructor(
    @InjectRepository(AdCampaign) private readonly campaignRepo: Repository<AdCampaign>,
    @InjectRepository(AdWallet) private readonly walletRepo: Repository<AdWallet>,
    @InjectRepository(Post) private readonly postRepo: Repository<Post>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectQueue('notifications') private readonly notifQueue: Queue,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    config: ConfigService,
  ) {
    this.paymentsMode = config.get('PAYMENTS_MODE', 'mock') === 'stripe' ? 'stripe' : 'mock';
  }

  // ── Wallet ────────────────────────────────────────────────────────

  async getWallet(userId: string) {
    const wallet = await this.walletRepo.findOne({ where: { userId } });
    return { balanceUsd: wallet ? Number(wallet.balanceUsd) : 0 };
  }

  async topUp(userId: string, amountUsd: number, ipAddress: string) {
    // Card top-ups need Stripe; local mode credits the wallet without charging anyone
    if (this.paymentsMode === 'stripe') throw new ServiceUnavailableException('Card top-ups for ads are not available yet');
    const amount = round2(amountUsd);
    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `INSERT INTO ad_wallets (id, user_id, balance_usd, created_by, version) VALUES (uuid_generate_v4(), $1, $2, $1, 1)
         ON CONFLICT (user_id) DO UPDATE SET balance_usd = ad_wallets.balance_usd + $2, updated_at = now()`,
        [userId, amount],
      );
      await manager.save(Transaction, manager.create(Transaction, {
        userId, type: TransactionType.PAYMENT, amount, currency: 'USD', status: 'succeeded',
        stripeMetadata: { kind: 'ad_topup' }, createdBy: userId,
      }));
      // Funds arriving lets campaigns that stopped for lack of money run again
      await manager.update(AdCampaign, { advertiserId: userId, status: AdStatus.OUT_OF_FUNDS }, { status: AdStatus.ACTIVE });
      await this.audit.log({ actorId: userId, action: 'AD_TOPUP', entityType: 'AdWallet', entityId: userId, afterState: { amount }, ipAddress, manager });
    });
    return this.getWallet(userId);
  }

  // ── Validation helpers ────────────────────────────────────────────

  private assertPolicy(...texts: Array<string | undefined | null>) {
    const joined = texts.filter(Boolean).join(' ').toLowerCase();
    const hit = BANNED_PHRASES.find((p) => joined.includes(p));
    if (hit) throw new BadRequestException(`This ad breaks the advertising policy ("${hit}")`);
  }

  private assertDestination(url: string) {
    if (url.startsWith('/') && !url.startsWith('//')) return;
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return;
    } catch { /* falls through to the error below */ }
    throw new BadRequestException('Destination must be a page on this site (starting with /) or an http(s) link');
  }

  private assertBid(model: 'cpm' | 'cpc', bid: number) {
    const { min, max } = BID_LIMITS[model];
    if (bid < min || bid > max) throw new BadRequestException(`A ${model.toUpperCase()} bid must be between $${min} and $${max}`);
  }

  private normaliseTargeting(t?: TargetingDto): AdTargeting {
    if (!t) return {};
    const out: AdTargeting = {};
    const locations = (t.locations ?? []).map((l) => l.trim().toLowerCase()).filter(Boolean);
    if (locations.length) out.locations = [...new Set(locations)];
    if (t.ageMin !== undefined) out.ageMin = t.ageMin;
    if (t.ageMax !== undefined) out.ageMax = t.ageMax;
    if (out.ageMin !== undefined && out.ageMax !== undefined && out.ageMin > out.ageMax) {
      throw new BadRequestException('The minimum age cannot be above the maximum age');
    }
    if (t.profileTypes?.length) out.profileTypes = [...new Set(t.profileTypes)];
    return out;
  }

  private present(c: AdCampaign) {
    const ended = c.endsAt && c.endsAt.getTime() < Date.now() && c.status === AdStatus.ACTIVE;
    const impressions = c.impressions;
    return {
      ...c,
      bidUsd: Number(c.bidUsd),
      totalBudgetUsd: Number(c.totalBudgetUsd),
      dailyBudgetUsd: c.dailyBudgetUsd === null ? null : Number(c.dailyBudgetUsd),
      spentUsd: Number(c.spentUsd),
      effectiveStatus: ended ? 'ended' : c.status,
      ctr: impressions ? Math.round((c.clicks / impressions) * 10000) / 100 : 0,
    };
  }

  // ── Campaigns ─────────────────────────────────────────────────────

  async create(userId: string, dto: CreateCampaignDto, ipAddress: string) {
    const count = await this.campaignRepo.count({ where: { advertiserId: userId } });
    if (count >= MAX_CAMPAIGNS_PER_USER) throw new ConflictException('You have too many campaigns. Remove some first');
    this.assertBid(dto.pricingModel, dto.bidUsd);
    this.assertDestination(dto.destinationUrl);
    this.assertPolicy(dto.name, dto.headline, dto.body);
    if (dto.dailyBudgetUsd && dto.dailyBudgetUsd > dto.totalBudgetUsd) throw new BadRequestException('The daily budget cannot be above the total budget');

    const startsAt = dto.startsAt ? new Date(dto.startsAt) : new Date();
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : null;
    if (endsAt && endsAt.getTime() <= startsAt.getTime()) throw new BadRequestException('The end must be after the start');
    if (endsAt && endsAt.getTime() <= Date.now()) throw new BadRequestException('The end must be in the future');

    let imageUrl: string | null = null;
    if (dto.postId) {
      const post = await this.postRepo.findOne({ where: { id: dto.postId } });
      if (!post || post.userId !== userId) throw new NotFoundException('Post not found');
      if (post.visibility !== PostVisibility.PUBLIC) throw new BadRequestException('Only public posts can be promoted');
      const media = await this.dataSource.query(`SELECT media_url AS "mediaUrl", thumbnail_url AS "thumbnailUrl" FROM post_media WHERE post_id = $1 ORDER BY sort_order LIMIT 1`, [post.id]);
      imageUrl = media[0]?.thumbnailUrl || media[0]?.mediaUrl || null;
    }

    const campaign = await this.campaignRepo.save(this.campaignRepo.create({
      advertiserId: userId, name: dto.name.trim(), status: AdStatus.PENDING_REVIEW,
      pricingModel: dto.pricingModel, bidUsd: dto.bidUsd, totalBudgetUsd: dto.totalBudgetUsd,
      dailyBudgetUsd: dto.dailyBudgetUsd ?? null, startsAt, endsAt,
      headline: dto.headline.trim(), body: dto.body?.trim() || null, imageUrl, ctaLabel: dto.ctaLabel,
      destinationUrl: dto.destinationUrl.trim(), postId: dto.postId ?? null,
      targeting: this.normaliseTargeting(dto.targeting), createdBy: userId,
    }));
    await this.audit.log({ actorId: userId, action: 'CREATE_AD_CAMPAIGN', entityType: 'AdCampaign', entityId: campaign.id, ipAddress });
    return this.present(campaign);
  }

  async listMine(userId: string) {
    const rows = await this.campaignRepo.find({ where: { advertiserId: userId }, order: { createdAt: 'DESC' }, take: 100 });
    return rows.map((c) => this.present(c));
  }

  private async getOwned(id: string, userId: string): Promise<AdCampaign> {
    const c = await this.campaignRepo.findOne({ where: { id, advertiserId: userId } });
    if (!c) throw new NotFoundException('Campaign not found');
    return c;
  }

  async getOne(id: string, userId: string) {
    return this.present(await this.getOwned(id, userId));
  }

  async update(id: string, userId: string, dto: UpdateCampaignDto, ipAddress: string) {
    const c = await this.getOwned(id, userId);
    if (c.status === AdStatus.COMPLETED) throw new ConflictException('A finished campaign cannot be edited');

    if (dto.bidUsd !== undefined) { this.assertBid(c.pricingModel, dto.bidUsd); c.bidUsd = dto.bidUsd; }
    const total = dto.totalBudgetUsd ?? Number(c.totalBudgetUsd);
    if (dto.totalBudgetUsd !== undefined) {
      if (dto.totalBudgetUsd < Number(c.spentUsd)) throw new BadRequestException('The budget cannot be below what is already spent');
      c.totalBudgetUsd = dto.totalBudgetUsd;
    }
    if (dto.dailyBudgetUsd !== undefined) {
      if (dto.dailyBudgetUsd > total) throw new BadRequestException('The daily budget cannot be above the total budget');
      c.dailyBudgetUsd = dto.dailyBudgetUsd;
    }
    if (dto.endsAt !== undefined) {
      const endsAt = new Date(dto.endsAt);
      if (endsAt.getTime() <= Date.now()) throw new BadRequestException('The end must be in the future');
      c.endsAt = endsAt;
    }
    if (dto.name !== undefined) c.name = dto.name.trim();
    if (dto.targeting !== undefined) c.targeting = this.normaliseTargeting(dto.targeting);

    const creativeChanged = ['headline', 'body', 'ctaLabel', 'destinationUrl'].some((k) => (dto as any)[k] !== undefined);
    if (creativeChanged) {
      if (dto.destinationUrl !== undefined) this.assertDestination(dto.destinationUrl);
      this.assertPolicy(dto.headline, dto.body);
      if (dto.headline !== undefined) c.headline = dto.headline.trim();
      if (dto.body !== undefined) c.body = dto.body.trim() || null;
      if (dto.ctaLabel !== undefined) c.ctaLabel = dto.ctaLabel;
      if (dto.destinationUrl !== undefined) c.destinationUrl = dto.destinationUrl.trim();
      c.status = AdStatus.PENDING_REVIEW;
      c.reviewedAt = null;
      c.reviewedBy = null;
      c.reviewNote = null;
    }
    c.updatedBy = userId;
    const saved = await this.campaignRepo.save(c);
    await this.audit.log({ actorId: userId, action: 'UPDATE_AD_CAMPAIGN', entityType: 'AdCampaign', entityId: id, afterState: dto as any, ipAddress });
    return this.present(saved);
  }

  async setStatus(id: string, userId: string, status: 'active' | 'paused', ipAddress: string) {
    const c = await this.getOwned(id, userId);
    if (status === 'paused') {
      if (![AdStatus.ACTIVE, AdStatus.OUT_OF_FUNDS].includes(c.status)) throw new BadRequestException('Only a running campaign can be paused');
    } else {
      if (!c.reviewedAt) throw new BadRequestException('This campaign has not been approved yet');
      if (![AdStatus.PAUSED, AdStatus.OUT_OF_FUNDS].includes(c.status)) throw new BadRequestException('This campaign cannot be resumed');
      if (Number(c.spentUsd) >= Number(c.totalBudgetUsd)) throw new BadRequestException('The budget is used up. Raise it first');
      if (c.endsAt && c.endsAt.getTime() <= Date.now()) throw new BadRequestException('The campaign has ended');
      const wallet = await this.getWallet(userId);
      const oneEvent = c.pricingModel === 'cpc' ? Number(c.bidUsd) : Number(c.bidUsd) / 1000;
      if (wallet.balanceUsd < oneEvent) throw new BadRequestException('Add funds to your ad wallet first');
    }
    await this.campaignRepo.update({ id }, { status: status === 'paused' ? AdStatus.PAUSED : AdStatus.ACTIVE, updatedBy: userId });
    await this.audit.log({ actorId: userId, action: status === 'paused' ? 'PAUSE_AD' : 'RESUME_AD', entityType: 'AdCampaign', entityId: id, ipAddress });
    return this.getOne(id, userId);
  }

  async uploadImage(id: string, userId: string, file: Express.Multer.File, ipAddress: string) {
    const c = await this.getOwned(id, userId);
    if (!file?.mimetype?.startsWith('image/')) throw new BadRequestException('Upload an image file');
    const { url } = await this.storage.save('ads', userId, file.buffer, file.originalname, file.mimetype);
    c.imageUrl = url;
    // A new image is a new creative, so it needs review again
    c.status = AdStatus.PENDING_REVIEW;
    c.reviewedAt = null;
    c.reviewedBy = null;
    c.reviewNote = null;
    c.updatedBy = userId;
    await this.campaignRepo.save(c);
    await this.audit.log({ actorId: userId, action: 'UPLOAD_AD_IMAGE', entityType: 'AdCampaign', entityId: id, ipAddress });
    return this.present(c);
  }

  // ── Reporting ─────────────────────────────────────────────────────

  async report(id: string, userId: string, requestedDays = 30) {
    const c = await this.getOwned(id, userId);
    const days = Number.isFinite(requestedDays) ? Math.min(Math.max(Math.trunc(requestedDays), 1), 365) : 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const [views, clicks] = await Promise.all([
      this.dataSource.query(
        `SELECT DATE(viewed_at) AS date, COUNT(*)::int AS impressions, COALESCE(SUM(cost_usd), 0)::float AS spend
         FROM ad_impressions WHERE campaign_id = $1 AND status = 'viewed' AND viewed_at >= $2 GROUP BY 1 ORDER BY 1`,
        [id, since],
      ),
      this.dataSource.query(
        `SELECT DATE(clicked_at) AS date, COUNT(*)::int AS clicks FROM ad_impressions
         WHERE campaign_id = $1 AND clicked_at >= $2 GROUP BY 1 ORDER BY 1`,
        [id, since],
      ),
    ]);
    const byDate = new Map<string, { date: string; impressions: number; clicks: number; spend: number }>();
    for (const v of views) byDate.set(String(v.date), { date: v.date, impressions: v.impressions, clicks: 0, spend: v.spend });
    for (const k of clicks) {
      const row = byDate.get(String(k.date)) ?? { date: k.date, impressions: 0, clicks: 0, spend: 0 };
      row.clicks = k.clicks;
      byDate.set(String(k.date), row);
    }
    const p = this.present(c);
    return {
      campaign: p,
      totals: {
        impressions: c.impressions, clicks: c.clicks, ctr: p.ctr, spendUsd: p.spentUsd,
        avgCpcUsd: c.clicks ? Math.round((p.spentUsd / c.clicks) * 10000) / 10000 : 0,
        remainingBudgetUsd: Math.max(0, round2(p.totalBudgetUsd - p.spentUsd)),
      },
      daily: [...byDate.values()].sort((a, b) => String(a.date).localeCompare(String(b.date))),
    };
  }

  // ── Review (admins and moderators) ────────────────────────────────

  async listPendingReview() {
    const rows = await this.campaignRepo.find({ where: { status: AdStatus.PENDING_REVIEW }, order: { createdAt: 'ASC' }, take: 100 });
    const users = rows.length
      ? await this.userRepo.find({ where: { id: In([...new Set(rows.map((r) => r.advertiserId))]) }, select: ['id', 'username', 'displayName'] })
      : [];
    const byId = new Map(users.map((u) => [u.id, u]));
    return rows.map((c) => ({ ...this.present(c), advertiser: byId.get(c.advertiserId) ?? null }));
  }

  async review(id: string, moderatorId: string, decision: 'approve' | 'reject', note: string | undefined, ipAddress: string) {
    const c = await this.campaignRepo.findOne({ where: { id } });
    if (!c) throw new NotFoundException('Campaign not found');
    if (c.status !== AdStatus.PENDING_REVIEW) throw new ConflictException('This campaign is not waiting for review');
    if (decision === 'reject' && !note?.trim()) throw new BadRequestException('Give the advertiser a reason for rejecting');
    if (c.advertiserId === moderatorId) throw new ForbiddenException('You cannot review your own ad');

    const approved = decision === 'approve';
    await this.campaignRepo.update({ id }, {
      status: approved ? AdStatus.ACTIVE : AdStatus.REJECTED,
      reviewedAt: approved ? new Date() : null,
      reviewedBy: moderatorId,
      reviewNote: note?.trim() || null,
    });
    await this.audit.log({ actorId: moderatorId, action: approved ? 'APPROVE_AD' : 'REJECT_AD', entityType: 'AdCampaign', entityId: id, afterState: { note }, ipAddress });
    await this.notifQueue.add('ad_review', {
      recipientId: c.advertiserId, actorId: moderatorId, campaignId: id,
      message: approved ? `approved your ad "${c.headline}"` : `rejected your ad "${c.headline}": ${note!.trim()}`,
    }).catch((err) => this.logger.warn(`Could not queue ad_review: ${err.message}`));
    return { id, status: approved ? AdStatus.ACTIVE : AdStatus.REJECTED };
  }
}
