import { Entity, Column, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

export enum SubscriptionStatus {
  ACTIVE = 'active',
  EXPIRED = 'expired',
}

// One row per user and plan; Pro access itself is read from users.pro_until
@Entity('subscriptions')
@Index(['userId', 'plan'], { unique: true })
@Index(['status', 'currentPeriodEnd'])
export class Subscription extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @Column({ type: 'varchar', length: 32 })
  plan: string;

  @Column({ type: 'varchar', length: 16, default: SubscriptionStatus.ACTIVE })
  status: SubscriptionStatus;

  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'price_usd' })
  priceUsd: number;

  @Column({ type: 'timestamptz', name: 'current_period_end' })
  currentPeriodEnd: Date;

  @Column({ type: 'boolean', name: 'cancel_at_period_end', default: false })
  cancelAtPeriodEnd: boolean;
}
