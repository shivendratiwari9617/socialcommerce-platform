import { Entity, Column, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

// One row per member: current balance plus everything ever earned (tiers use the lifetime figure)
@Entity('loyalty_accounts')
@Index(['userId'], { unique: true })
export class LoyaltyAccount extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @Column({ type: 'integer', default: 0 })
  points: number;

  @Column({ type: 'integer', name: 'lifetime_points', default: 0 })
  lifetimePoints: number;
}

// Ledger. The unique index makes earn, redeem and restore happen at most once per order.
@Entity('loyalty_events')
@Index(['userId', 'createdAt'])
@Index(['orderId', 'reason'], { unique: true, where: '"order_id" IS NOT NULL' })
export class LoyaltyEvent extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @Column({ type: 'integer' })
  delta: number;

  // earn | redeem | restore
  @Column({ type: 'varchar', length: 16 })
  reason: string;

  @Column({ type: 'uuid', name: 'order_id', nullable: true })
  orderId: string | null;

  @Column({ type: 'integer', name: 'balance_after', default: 0 })
  balanceAfter: number;
}

// A creator's tracked link to one product from a business that runs an affiliate programme
@Entity('affiliate_links')
@Index(['affiliateId', 'productId'], { unique: true })
@Index(['code'], { unique: true })
export class AffiliateLink extends BaseEntity {
  @Column({ type: 'uuid', name: 'affiliate_id' })
  affiliateId: string;

  @Column({ type: 'uuid', name: 'product_id' })
  productId: string;

  @Column({ type: 'uuid', name: 'business_id' })
  businessId: string;

  @Column({ type: 'varchar', length: 16 })
  code: string;

  @Column({ type: 'integer', default: 0 })
  clicks: number;
}

// Commission owed to an affiliate for one order. pending until delivery, then earned; cancelled if the order is.
@Entity('affiliate_commissions')
@Index(['orderId', 'linkId'], { unique: true })
@Index(['affiliateId', 'status'])
export class AffiliateCommission extends BaseEntity {
  @Column({ type: 'uuid', name: 'order_id' })
  orderId: string;

  @Column({ type: 'uuid', name: 'link_id' })
  linkId: string;

  @Column({ type: 'uuid', name: 'affiliate_id' })
  affiliateId: string;

  @Column({ type: 'uuid', name: 'business_id' })
  businessId: string;

  @Column({ type: 'uuid', name: 'product_id' })
  productId: string;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  amount: number;

  @Column({ type: 'varchar', length: 12, default: 'pending' })
  status: 'pending' | 'earned' | 'cancelled';
}
