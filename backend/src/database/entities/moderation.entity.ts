import { Entity, Column, Index, ManyToOne, JoinColumn, Unique } from 'typeorm';
import { BaseEntity } from './base.entity';
import { User } from './user.entity';

@Entity('blocks')
@Unique(['blockerId', 'blockedId'])
@Index(['blockerId'])
export class Block extends BaseEntity {
  @Column({ type: 'uuid', name: 'blocker_id' })
  blockerId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'blocker_id' })
  blocker: User;

  @Column({ type: 'uuid', name: 'blocked_id' })
  blockedId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'blocked_id' })
  blocked: User;
}

@Entity('mutes')
@Unique(['muterId', 'mutedId'])
@Index(['muterId'])
export class Mute extends BaseEntity {
  @Column({ type: 'uuid', name: 'muter_id' })
  muterId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'muter_id' })
  muter: User;

  @Column({ type: 'uuid', name: 'muted_id' })
  mutedId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'muted_id' })
  muted: User;

  @Column({ type: 'boolean', name: 'mute_posts', default: true })
  mutePosts: boolean;

  @Column({ type: 'boolean', name: 'mute_stories', default: true })
  muteStories: boolean;
}

export enum ReportReason {
  SPAM = 'spam',
  HARASSMENT = 'harassment',
  HATE_SPEECH = 'hate_speech',
  VIOLENCE = 'violence',
  NUDITY = 'nudity',
  FALSE_INFORMATION = 'false_information',
  SCAM = 'scam',
  OTHER = 'other',
}

export enum ReportStatus {
  PENDING = 'pending',
  REVIEWED = 'reviewed',
  ACTIONED = 'actioned',
  DISMISSED = 'dismissed',
}

@Entity('reports')
@Index(['status', 'createdAt'])
@Index(['reporterId'])
@Index(['entityType', 'entityId'])
export class Report extends BaseEntity {
  @Column({ type: 'uuid', name: 'reporter_id' })
  reporterId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'reporter_id' })
  reporter: User;

  @Column({ type: 'varchar', length: 128, name: 'entity_type' })
  entityType: string; // post | user | comment | business

  @Column({ type: 'uuid', name: 'entity_id' })
  entityId: string;

  @Column({ type: 'enum', enum: ReportReason })
  reason: ReportReason;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'enum', enum: ReportStatus, default: ReportStatus.PENDING })
  status: ReportStatus;

  @Column({ type: 'uuid', name: 'reviewed_by', nullable: true })
  reviewedBy: string | null;

  @Column({ type: 'timestamptz', name: 'reviewed_at', nullable: true })
  reviewedAt: Date | null;

  @Column({ type: 'text', name: 'moderator_note', nullable: true })
  moderatorNote: string | null;

  // Auto-flagging score (0-1)
  @Column({ type: 'float', name: 'auto_flag_score', nullable: true })
  autoFlagScore: number | null;

  @Column({ type: 'jsonb', name: 'auto_flag_reasons', nullable: true })
  autoFlagReasons: string[] | null;
}
