import { Entity, PrimaryGeneratedColumn, Column, Index, CreateDateColumn } from 'typeorm';

/**
 * AuditLog — immutable record of every write operation.
 * Never updated, never deleted. Written in the same transaction as the change.
 */
@Entity('audit_logs')
@Index(['entityType', 'entityId'])
@Index(['actorId'])
@Index(['timestamp'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'actor_id', nullable: true })
  actorId: string | null;

  @Column({ type: 'varchar', length: 64 })
  action: string; // CREATE | UPDATE | DELETE | LOGIN | LOGOUT | etc.

  @Column({ type: 'varchar', length: 128, name: 'entity_type' })
  entityType: string;

  @Column({ type: 'uuid', name: 'entity_id', nullable: true })
  entityId: string | null;

  @Column({ type: 'jsonb', name: 'before_state', nullable: true })
  beforeState: Record<string, any> | null;

  @Column({ type: 'jsonb', name: 'after_state', nullable: true })
  afterState: Record<string, any> | null;

  @Column({ type: 'inet', name: 'ip_address', nullable: true })
  ipAddress: string | null;

  @Column({ type: 'varchar', length: 512, name: 'user_agent', nullable: true })
  userAgent: string | null;

  @Column({ type: 'jsonb', name: 'metadata', nullable: true })
  metadata: Record<string, any> | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'timestamp' })
  timestamp: Date;
}
