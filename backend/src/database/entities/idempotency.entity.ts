import { Entity, Column, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

// Remembers the outcome of a request that carried an Idempotency-Key, so a retry returns the same result
@Entity('idempotency_keys')
@Index(['userId', 'endpoint', 'key'], { unique: true })
export class IdempotencyKey extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @Column({ type: 'varchar', length: 120 })
  endpoint: string;

  @Column({ type: 'varchar', length: 80 })
  key: string;

  @Column({ type: 'varchar', length: 64, name: 'request_hash' })
  requestHash: string;

  // processing until the handler finishes, then done
  @Column({ type: 'varchar', length: 12, default: 'processing' })
  state: 'processing' | 'done';

  @Column({ type: 'integer', name: 'response_status', nullable: true })
  responseStatus: number | null;

  @Column({ type: 'jsonb', name: 'response_body', nullable: true })
  responseBody: unknown;
}
