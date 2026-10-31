import { Entity, Column, Index, ManyToOne, JoinColumn } from 'typeorm';
import { BaseEntity } from './base.entity';
import { User } from './user.entity';

export enum NotificationType {
  LIKE = 'like',
  COMMENT = 'comment',
  COMMENT_REPLY = 'comment_reply',
  FOLLOW = 'follow',
  FOLLOW_REQUEST = 'follow_request',
  CONNECTION_REQUEST = 'connection_request',
  CONNECTION_ACCEPTED = 'connection_accepted',
  MENTION = 'mention',
  POST_SHARE = 'post_share',
  MESSAGE = 'message',
  MISSED_CALL = 'missed_call',
  ORDER_UPDATE = 'order_update',
  BOOKING_UPDATE = 'booking_update',
  SYSTEM = 'system',
}

@Entity('notifications')
@Index(['recipientId', 'isRead', 'createdAt'])
@Index(['recipientId', 'createdAt'])
export class Notification extends BaseEntity {
  @Column({ type: 'uuid', name: 'recipient_id' })
  @Index()
  recipientId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'recipient_id' })
  recipient: User;

  @Column({ type: 'uuid', name: 'actor_id', nullable: true })
  actorId: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'actor_id' })
  actor: User | null;

  @Column({ type: 'enum', enum: NotificationType })
  type: NotificationType;

  @Column({ type: 'varchar', length: 512 })
  message: string;

  @Column({ type: 'varchar', length: 128, name: 'entity_type', nullable: true })
  entityType: string | null;

  @Column({ type: 'uuid', name: 'entity_id', nullable: true })
  entityId: string | null;

  @Column({ type: 'boolean', name: 'is_read', default: false })
  isRead: boolean;

  @Column({ type: 'timestamptz', name: 'read_at', nullable: true })
  readAt: Date | null;
}
