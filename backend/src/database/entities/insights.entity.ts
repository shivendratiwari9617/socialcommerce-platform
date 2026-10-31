import { Entity, Column, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

// Machine access to market reports. Only a hash of the key is stored.
@Entity('insight_api_keys')
@Index(['keyHash'], { unique: true })
@Index(['userId'])
export class InsightApiKey extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @Column({ type: 'varchar', length: 60 })
  name: string;

  // First characters of the key, shown in the UI so people can tell keys apart
  @Column({ type: 'varchar', length: 16, name: 'key_prefix' })
  keyPrefix: string;

  @Column({ type: 'varchar', length: 64, name: 'key_hash' })
  keyHash: string;

  @Column({ type: 'timestamptz', name: 'last_used_at', nullable: true })
  lastUsedAt: Date | null;

  @Column({ type: 'timestamptz', name: 'revoked_at', nullable: true })
  revokedAt: Date | null;
}

// A report emailed on a schedule
@Entity('insight_subscriptions')
@Index(['userId'])
export class InsightSubscription extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @Column({ type: 'varchar', length: 16 })
  report: 'commerce' | 'hashtags';

  @Column({ type: 'varchar', length: 10 })
  frequency: 'weekly' | 'monthly';

  @Column({ type: 'varchar', length: 10, name: 'group_by', default: 'category' })
  groupBy: 'category' | 'city';

  @Column({ type: 'timestamptz', name: 'last_sent_at', nullable: true })
  lastSentAt: Date | null;
}
