import { Entity, Column, Index, ManyToOne, JoinColumn, Unique } from 'typeorm';
import { BaseEntity } from './base.entity';
import { User } from './user.entity';

export enum StoryMediaType {
  IMAGE = 'image',
  VIDEO = 'video',
}

@Entity('stories')
@Index(['userId', 'expiresAt'])
@Index(['expiresAt'])
export class Story extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'varchar', length: 512, name: 'media_url' })
  mediaUrl: string;

  @Column({ type: 'enum', enum: StoryMediaType, name: 'media_type', default: StoryMediaType.IMAGE })
  mediaType: StoryMediaType;

  @Column({ type: 'varchar', length: 512, name: 'thumbnail_url', nullable: true })
  thumbnailUrl: string | null;

  @Column({ type: 'text', nullable: true })
  caption: string | null;

  // Link to a product/post (commerce layer)
  @Column({ type: 'varchar', length: 512, name: 'cta_url', nullable: true })
  ctaUrl: string | null;

  @Column({ type: 'varchar', length: 128, name: 'cta_label', nullable: true })
  ctaLabel: string | null;

  @Column({ type: 'timestamptz', name: 'expires_at' })
  expiresAt: Date;

  @Column({ type: 'integer', name: 'views_count', default: 0 })
  viewsCount: number;

  @Column({ type: 'integer', name: 'likes_count', default: 0 })
  likesCount: number;

  @Column({ type: 'boolean', name: 'is_expired', default: false })
  isExpired: boolean;

  // IDs of users tagged in this story (must be accounts the author follows)
  @Column({ type: 'jsonb', name: 'tagged_user_ids', default: () => "'[]'" })
  taggedUserIds: string[];
}

@Entity('story_views')
@Index(['storyId', 'viewerId'])
export class StoryView {
  @Column({ type: 'uuid', name: 'story_id', primary: true })
  storyId: string;

  @Column({ type: 'uuid', name: 'viewer_id', primary: true })
  viewerId: string;

  @Column({ type: 'timestamptz', name: 'viewed_at', default: () => 'CURRENT_TIMESTAMP' })
  viewedAt: Date;
}

@Entity('story_likes')
@Unique(['userId', 'storyId'])
@Index(['storyId'])
export class StoryLike extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'uuid', name: 'story_id' })
  storyId: string;

  @ManyToOne(() => Story, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'story_id' })
  story: Story;
}
