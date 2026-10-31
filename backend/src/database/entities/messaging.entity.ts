import { Entity, Column, Index, ManyToOne, JoinColumn, Unique } from 'typeorm';
import { BaseEntity } from './base.entity';
import { User } from './user.entity';

export enum ConversationType {
  DIRECT = 'direct',
  GROUP = 'group',
}

@Entity('conversations')
export class Conversation extends BaseEntity {
  @Column({ type: 'enum', enum: ConversationType, default: ConversationType.DIRECT })
  type: ConversationType;

  @Column({ type: 'varchar', length: 255, nullable: true })
  name: string | null; // group chats only

  @Column({ type: 'varchar', length: 512, name: 'avatar_url', nullable: true })
  avatarUrl: string | null;

  @Column({ type: 'timestamptz', name: 'last_message_at', nullable: true })
  lastMessageAt: Date | null;

  @Column({ type: 'text', name: 'last_message_preview', nullable: true })
  lastMessagePreview: string | null;
}

@Entity('conversation_participants')
@Unique(['conversationId', 'userId'])
@Index(['userId'])
export class ConversationParticipant extends BaseEntity {
  @Column({ type: 'uuid', name: 'conversation_id' })
  conversationId: string;

  @ManyToOne(() => Conversation, { onDelete: 'CASCADE', eager: false })
  @JoinColumn({ name: 'conversation_id' })
  conversation: Conversation;

  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'boolean', name: 'is_admin', default: false })
  isAdmin: boolean;

  @Column({ type: 'timestamptz', name: 'last_read_at', nullable: true })
  lastReadAt: Date | null;

  @Column({ type: 'boolean', name: 'is_muted', default: false })
  isMuted: boolean;
}

export enum MessageType {
  TEXT = 'text',
  IMAGE = 'image',
  VIDEO = 'video',
  POST_SHARE = 'post_share',
  STORY_REPLY = 'story_reply',
  SYSTEM = 'system',
}

@Entity('messages')
@Index(['conversationId', 'createdAt'])
export class Message extends BaseEntity {
  @Column({ type: 'uuid', name: 'conversation_id' })
  @Index()
  conversationId: string;

  @ManyToOne(() => Conversation, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conversation_id' })
  conversation: Conversation;

  @Column({ type: 'uuid', name: 'sender_id' })
  senderId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sender_id' })
  sender: User;

  @Column({ type: 'enum', enum: MessageType, default: MessageType.TEXT })
  type: MessageType;

  @Column({ type: 'text', nullable: true })
  content: string | null;

  @Column({ type: 'varchar', length: 512, name: 'media_url', nullable: true })
  mediaUrl: string | null;

  @Column({ type: 'uuid', name: 'shared_post_id', nullable: true })
  sharedPostId: string | null;

  @Column({ type: 'uuid', name: 'story_id', nullable: true })
  storyId: string | null; // set when type = story_reply

  @Column({ type: 'uuid', name: 'reply_to_id', nullable: true })
  replyToId: string | null;

  @Column({ type: 'boolean', name: 'is_edited', default: false })
  isEdited: boolean;

  @Column({ type: 'jsonb', name: 'read_by', default: () => "'[]'" })
  readBy: string[]; // array of user IDs who have read this message
}

export enum CallType {
  VOICE = 'voice',
  VIDEO = 'video',
}

export enum CallStatus {
  RINGING = 'ringing',
  ACCEPTED = 'accepted',
  DECLINED = 'declined',
  MISSED = 'missed',
  ENDED = 'ended',
}

@Entity('calls')
@Index(['callerId', 'createdAt'])
@Index(['calleeId', 'createdAt'])
export class Call extends BaseEntity {
  @Column({ type: 'uuid', name: 'conversation_id' })
  conversationId: string;

  @ManyToOne(() => Conversation, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conversation_id' })
  conversation: Conversation;

  @Column({ type: 'uuid', name: 'caller_id' })
  callerId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'caller_id' })
  caller: User;

  @Column({ type: 'uuid', name: 'callee_id' })
  calleeId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'callee_id' })
  callee: User;

  @Column({ type: 'enum', enum: CallType, default: CallType.VOICE })
  type: CallType;

  @Column({ type: 'enum', enum: CallStatus, default: CallStatus.RINGING })
  status: CallStatus;

  @Column({ type: 'timestamptz', name: 'answered_at', nullable: true })
  answeredAt: Date | null;

  @Column({ type: 'timestamptz', name: 'ended_at', nullable: true })
  endedAt: Date | null;

  @Column({ type: 'int', name: 'duration_seconds', default: 0 })
  durationSeconds: number;
}

