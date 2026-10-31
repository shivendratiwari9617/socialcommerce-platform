import { Entity, Column, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

export enum AdStatus {
  PENDING_REVIEW = 'pending_review',
  ACTIVE = 'active',
  PAUSED = 'paused',
  REJECTED = 'rejected',
  OUT_OF_FUNDS = 'out_of_funds',
  COMPLETED = 'completed',
}

export interface AdTargeting {
  locations?: string[];
  ageMin?: number;
  ageMax?: number;
  profileTypes?: string[];
}

// Prepaid balance; money is deducted as impressions and clicks are billed
@Entity('ad_wallets')
@Index(['userId'], { unique: true })
export class AdWallet extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @Column({ type: 'decimal', precision: 14, scale: 6, name: 'balance_usd', default: 0 })
  balanceUsd: number;
}

@Entity('ad_campaigns')
@Index(['advertiserId', 'status'])
@Index(['status', 'startsAt'])
export class AdCampaign extends BaseEntity {
  @Column({ type: 'uuid', name: 'advertiser_id' })
  advertiserId: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 20, default: AdStatus.PENDING_REVIEW })
  status: AdStatus;

  // cpm: pay per 1000 views. cpc: pay per click
  @Column({ type: 'varchar', length: 4, name: 'pricing_model' })
  pricingModel: 'cpm' | 'cpc';

  @Column({ type: 'decimal', precision: 10, scale: 4, name: 'bid_usd' })
  bidUsd: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'total_budget_usd' })
  totalBudgetUsd: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'daily_budget_usd', nullable: true })
  dailyBudgetUsd: number | null;

  @Column({ type: 'decimal', precision: 14, scale: 6, name: 'spent_usd', default: 0 })
  spentUsd: number;

  @Column({ type: 'integer', default: 0 })
  impressions: number;

  @Column({ type: 'integer', default: 0 })
  clicks: number;

  @Column({ type: 'timestamptz', name: 'starts_at' })
  startsAt: Date;

  @Column({ type: 'timestamptz', name: 'ends_at', nullable: true })
  endsAt: Date | null;

  @Column({ type: 'varchar', length: 80 })
  headline: string;

  @Column({ type: 'varchar', length: 300, nullable: true })
  body: string | null;

  @Column({ type: 'varchar', length: 512, name: 'image_url', nullable: true })
  imageUrl: string | null;

  @Column({ type: 'varchar', length: 24, name: 'cta_label' })
  ctaLabel: string;

  @Column({ type: 'varchar', length: 500, name: 'destination_url' })
  destinationUrl: string;

  // Set when the ad promotes one of the advertiser's own posts
  @Column({ type: 'uuid', name: 'post_id', nullable: true })
  postId: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  targeting: AdTargeting;

  @Column({ type: 'varchar', length: 255, name: 'review_note', nullable: true })
  reviewNote: string | null;

  @Column({ type: 'uuid', name: 'reviewed_by', nullable: true })
  reviewedBy: string | null;

  // Null while the current creative is unreviewed; the ad cannot run until it is set
  @Column({ type: 'timestamptz', name: 'reviewed_at', nullable: true })
  reviewedAt: Date | null;
}

// One row per ad shown to a user; billing and reporting are derived from these rows
@Entity('ad_impressions')
@Index(['campaignId', 'createdAt'])
@Index(['userId', 'campaignId', 'createdAt'])
export class AdImpression extends BaseEntity {
  @Column({ type: 'uuid', name: 'campaign_id' })
  campaignId: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @Column({ type: 'varchar', length: 16, default: 'home' })
  placement: string;

  @Column({ type: 'varchar', length: 12, default: 'served' })
  status: 'served' | 'viewed';

  @Column({ type: 'timestamptz', name: 'viewed_at', nullable: true })
  viewedAt: Date | null;

  @Column({ type: 'timestamptz', name: 'clicked_at', nullable: true })
  clickedAt: Date | null;

  @Column({ type: 'decimal', precision: 14, scale: 6, name: 'cost_usd', default: 0 })
  costUsd: number;
}

@Entity('ad_hides')
@Index(['userId', 'campaignId'], { unique: true })
export class AdHide extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @Column({ type: 'uuid', name: 'campaign_id' })
  campaignId: string;
}
