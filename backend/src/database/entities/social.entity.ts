import { Entity, Column, Index, ManyToOne, JoinColumn, Unique } from 'typeorm';
import { BaseEntity } from './base.entity';
import { User } from './user.entity';
import { Post } from './post.entity';

@Entity('follows')
@Unique(['followerId', 'followingId'])
@Index(['followerId'])
@Index(['followingId'])
export class Follow extends BaseEntity {
  @Column({ type: 'uuid', name: 'follower_id' })
  followerId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'follower_id' })
  follower: User;

  @Column({ type: 'uuid', name: 'following_id' })
  followingId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'following_id' })
  following: User;

  @Column({ type: 'boolean', name: 'is_accepted', default: true })
  isAccepted: boolean;
}

// Deeper, two-way-accepted link — only requestable once both users already follow each other.
@Entity('connections')
@Unique(['requesterId', 'recipientId'])
@Index(['requesterId'])
@Index(['recipientId'])
export class Connection extends BaseEntity {
  @Column({ type: 'uuid', name: 'requester_id' })
  requesterId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'requester_id' })
  requester: User;

  @Column({ type: 'uuid', name: 'recipient_id' })
  recipientId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'recipient_id' })
  recipient: User;

  @Column({ type: 'boolean', name: 'is_accepted', default: false })
  isAccepted: boolean;
}

@Entity('likes')
@Unique(['userId', 'postId'])
@Index(['postId'])
export class Like extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'uuid', name: 'post_id' })
  postId: string;

  @ManyToOne(() => Post, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'post_id' })
  post: Post;
}

@Entity('comments')
@Index(['postId', 'createdAt'])
@Index(['parentId'])
export class Comment extends BaseEntity {
  @Column({ type: 'uuid', name: 'post_id' })
  @Index()
  postId: string;

  @ManyToOne(() => Post, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'post_id' })
  post: Post;

  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'uuid', name: 'parent_id', nullable: true })
  parentId: string | null; // for threaded replies

  @Column({ type: 'text' })
  content: string;

  @Column({ type: 'integer', name: 'likes_count', default: 0 })
  likesCount: number;

  @Column({ type: 'integer', name: 'replies_count', default: 0 })
  repliesCount: number;

  @Column({ type: 'boolean', name: 'is_edited', default: false })
  isEdited: boolean;
}

@Entity('comment_likes')
@Unique(['userId', 'commentId'])
export class CommentLike {
  @Column({ type: 'uuid', name: 'user_id', primary: true })
  userId: string;

  @Column({ type: 'uuid', name: 'comment_id', primary: true })
  commentId: string;

  @Column({ type: 'timestamptz', name: 'created_at', default: () => 'CURRENT_TIMESTAMP' })
  createdAt: Date;
}

@Entity('saves')
@Unique(['userId', 'postId'])
@Index(['userId'])
export class Save extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'uuid', name: 'post_id' })
  postId: string;

  @ManyToOne(() => Post, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'post_id' })
  post: Post;
}

@Entity('shares')
@Index(['userId'])
@Index(['postId'])
export class Share extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'uuid', name: 'post_id' })
  postId: string;

  @ManyToOne(() => Post, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'post_id' })
  post: Post;

  @Column({ type: 'varchar', length: 64, name: 'share_type', default: 'feed' }) // feed | story | external
  shareType: string;
}
