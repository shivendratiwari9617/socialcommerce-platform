import { Entity, Column, Index, ManyToOne, OneToMany, JoinColumn } from 'typeorm';
import { BaseEntity } from './base.entity';
import { User } from './user.entity';

export enum PostType {
  TEXT = 'text',
  PHOTO = 'photo',
  VIDEO = 'video',
  CAROUSEL = 'carousel',
}

export enum PostVisibility {
  PUBLIC = 'public',
  FOLLOWERS = 'followers',
  PRIVATE = 'private',
}

@Entity('posts')
@Index(['userId', 'createdAt'])
@Index(['createdAt'])
export class Post extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'enum', enum: PostType, default: PostType.TEXT })
  type: PostType;

  @Column({ type: 'text', nullable: true })
  caption: string | null;

  @Column({ type: 'enum', enum: PostVisibility, default: PostVisibility.PUBLIC })
  visibility: PostVisibility;

  @Column({ type: 'varchar', length: 128, nullable: true })
  location: string | null;

  // Engagement counters — denormalized for fast reads
  @Column({ type: 'integer', name: 'likes_count', default: 0 })
  likesCount: number;

  @Column({ type: 'integer', name: 'comments_count', default: 0 })
  commentsCount: number;

  @Column({ type: 'integer', name: 'shares_count', default: 0 })
  sharesCount: number;

  @Column({ type: 'integer', name: 'saves_count', default: 0 })
  savesCount: number;

  @Column({ type: 'integer', name: 'views_count', default: 0 })
  viewsCount: number;

  @Column({ type: 'integer', name: 'reposts_count', default: 0 })
  repostsCount: number;

  // Ranked feed score (updated by background worker)
  @Column({ type: 'float', name: 'feed_score', default: 0 })
  feedScore: number;

  // Set while the post is pinned to the author's profile
  @Column({ type: 'timestamptz', name: 'pinned_at', nullable: true })
  pinnedAt: Date | null;

  @Column({ type: 'boolean', name: 'is_pinned', default: false })
  isPinned: boolean;

  @Column({ type: 'boolean', name: 'comments_enabled', default: true })
  commentsEnabled: boolean;

  // Linked product/service (commerce layer — optional)
  @Column({ type: 'uuid', name: 'product_id', nullable: true })
  productId: string | null;

  // Products tagged in this post so viewers can buy from it (shoppable posts, at most 5)
  @Column({ type: 'jsonb', name: 'product_ids', default: () => "'[]'" })
  productIds: string[];

  // Set when this post is a repost/quote of another post — repost itself is a
  // normal, globally-visible post so it flows through the feed like any other.
  @Column({ type: 'uuid', name: 'original_post_id', nullable: true })
  originalPostId: string | null;

  @ManyToOne(() => Post, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'original_post_id' })
  originalPost: Post | null;

  // IDs of users tagged in this post (must be accounts the author follows)
  @Column({ type: 'jsonb', name: 'tagged_user_ids', default: () => "'[]'" })
  taggedUserIds: string[];

  @OneToMany(() => PostMedia, (media) => media.post)
  media: PostMedia[];
}

@Entity('post_media')
@Index(['postId', 'sortOrder'])
export class PostMedia extends BaseEntity {
  @Column({ type: 'uuid', name: 'post_id' })
  @Index()
  postId: string;

  @ManyToOne(() => Post, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'post_id' })
  post: Post;

  @Column({ type: 'varchar', length: 512, name: 'media_url' })
  mediaUrl: string;

  @Column({ type: 'varchar', length: 512, name: 'thumbnail_url', nullable: true })
  thumbnailUrl: string | null;

  @Column({ type: 'varchar', length: 64, name: 'media_type' }) // image/jpeg, video/mp4, etc.
  mediaType: string;

  @Column({ type: 'integer', name: 'sort_order', default: 0 })
  sortOrder: number;

  @Column({ type: 'integer', nullable: true })
  width: number | null;

  @Column({ type: 'integer', nullable: true })
  height: number | null;

  @Column({ type: 'integer', name: 'file_size_bytes', nullable: true })
  fileSizeBytes: number | null;

  @Column({ type: 'integer', name: 'duration_seconds', nullable: true }) // video only
  durationSeconds: number | null;

  @Column({ type: 'text', name: 'alt_text', nullable: true })
  altText: string | null;
}

@Entity('hashtags')
export class Hashtag extends BaseEntity {
  @Column({ type: 'varchar', length: 128, unique: true })
  name: string;

  @Column({ type: 'integer', name: 'posts_count', default: 0 })
  postsCount: number;
}

@Entity('post_hashtags')
@Index(['postId', 'hashtagId'], { unique: true })
export class PostHashtag {
  @Column({ type: 'uuid', name: 'post_id', primary: true })
  postId: string;

  @Column({ type: 'uuid', name: 'hashtag_id', primary: true })
  hashtagId: string;

  @Column({ type: 'timestamptz', name: 'created_at', default: () => 'CURRENT_TIMESTAMP' })
  createdAt: Date;
}
