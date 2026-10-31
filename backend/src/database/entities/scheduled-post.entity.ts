import { Entity, Column, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

export enum ScheduledPostStatus {
  DRAFT = 'draft',
  SCHEDULED = 'scheduled',
  PUBLISHING = 'publishing',
  PUBLISHED = 'published',
  FAILED = 'failed',
}

// Text-only drafts and scheduled posts; media is not stored with them yet
@Entity('scheduled_posts')
@Index(['userId', 'status'])
@Index(['status', 'scheduledAt'])
export class ScheduledPost extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @Column({ type: 'text' })
  caption: string;

  @Column({ type: 'varchar', length: 16, default: 'public' })
  visibility: string;

  @Column({ type: 'varchar', length: 16, default: ScheduledPostStatus.DRAFT })
  status: ScheduledPostStatus;

  @Column({ type: 'timestamptz', name: 'scheduled_at', nullable: true })
  scheduledAt: Date | null;

  @Column({ type: 'uuid', name: 'published_post_id', nullable: true })
  publishedPostId: string | null;

  @Column({ type: 'varchar', length: 255, name: 'failure_reason', nullable: true })
  failureReason: string | null;
}
