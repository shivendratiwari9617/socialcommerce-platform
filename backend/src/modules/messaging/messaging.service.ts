import { Injectable, NotFoundException, ForbiddenException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Repository, DataSource, In } from 'typeorm';
import { Conversation, ConversationParticipant, Message, ConversationType, Call, CallType, CallStatus } from '../../database/entities/messaging.entity';
import { Story } from '../../database/entities/story.entity';
import { Post, PostMedia } from '../../database/entities/post.entity';
import { AuditService } from '../../common/audit/audit.service';
import { PaginationDto, paginate } from '../../common/pagination/pagination.dto';

@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);

  constructor(
    @InjectRepository(Conversation) private readonly convRepo: Repository<Conversation>,
    @InjectRepository(ConversationParticipant) private readonly participantRepo: Repository<ConversationParticipant>,
    @InjectRepository(Message) private readonly messageRepo: Repository<Message>,
    @InjectRepository(Call) private readonly callRepo: Repository<Call>,
    @InjectRepository(Story) private readonly storyRepo: Repository<Story>,
    @InjectRepository(Post) private readonly postRepo: Repository<Post>,
    @InjectRepository(PostMedia) private readonly postMediaRepo: Repository<PostMedia>,
    @InjectQueue('notifications') private readonly notifQueue: Queue,
    private readonly audit: AuditService,
    private readonly dataSource: DataSource,
  ) {}

  /** Tags story-reply messages with a preview of the story they refer to, so chat UI can show which story the reply is about */
  private async attachStoryPreviews(messages: Message[]): Promise<void> {
    const storyIds = [...new Set(messages.map((m) => m.storyId).filter((id): id is string => !!id))];
    if (storyIds.length === 0) return;

    const stories = await this.storyRepo.find({ where: { id: In(storyIds) }, withDeleted: true });
    const storyMap = new Map(stories.map((s) => [s.id, s]));

    for (const message of messages) {
      if (!message.storyId) continue;
      const story = storyMap.get(message.storyId);
      (message as any).story = story
        ? {
            id: story.id,
            userId: story.userId,
            mediaUrl: story.mediaUrl,
            thumbnailUrl: story.thumbnailUrl,
            mediaType: story.mediaType,
            caption: story.caption,
            isExpired: story.isExpired,
          }
        : null; // story was hard-deleted or never existed
    }
  }

  /** Tags post-share messages with a light preview of the shared post, so chat UI can render an embedded card */
  private async attachPostPreviews(messages: Message[]): Promise<void> {
    const postIds = [...new Set(messages.map((m) => m.sharedPostId).filter((id): id is string => !!id))];
    if (postIds.length === 0) return;

    const posts = await this.postRepo.find({ where: { id: In(postIds) }, relations: ['user'], withDeleted: true });
    const media = await this.postMediaRepo.find({ where: { postId: In(postIds) }, order: { sortOrder: 'ASC' } });
    const firstMediaByPost = new Map<string, PostMedia>();
    for (const m of media) if (!firstMediaByPost.has(m.postId)) firstMediaByPost.set(m.postId, m);
    const postMap = new Map(posts.map((p) => [p.id, p]));

    for (const message of messages) {
      if (!message.sharedPostId) continue;
      const post = postMap.get(message.sharedPostId);
      const firstMedia = firstMediaByPost.get(message.sharedPostId);
      (message as any).sharedPost = post
        ? {
            id: post.id,
            userId: post.userId,
            username: post.user?.username,
            displayName: post.user?.displayName,
            caption: post.caption,
            thumbnailUrl: firstMedia?.thumbnailUrl || firstMedia?.mediaUrl || null,
            isDeleted: !!post.deletedAt,
          }
        : null;
    }
  }

  async getOrCreateDirectConversation(userAId: string, userBId: string): Promise<Conversation> {
    // Find existing DM between these two users
    const existing = await this.dataSource.query(`
      SELECT c.id FROM conversations c
      JOIN conversation_participants p1 ON p1.conversation_id = c.id AND p1.user_id = $1 AND p1.deleted_at IS NULL
      JOIN conversation_participants p2 ON p2.conversation_id = c.id AND p2.user_id = $2 AND p2.deleted_at IS NULL
      WHERE c.type = 'direct' AND c.deleted_at IS NULL
      LIMIT 1
    `, [userAId, userBId]);

    if (existing.length > 0) {
      return (await this.convRepo.findOne({ where: { id: existing[0].id } }))!;
    }

    return this.dataSource.transaction(async (manager) => {
      const conv = manager.create(Conversation, { type: ConversationType.DIRECT, createdBy: userAId });
      await manager.save(Conversation, conv);

      for (const uid of [userAId, userBId]) {
        await manager.save(ConversationParticipant, manager.create(ConversationParticipant, {
          conversationId: conv.id,
          userId: uid,
          isAdmin: uid === userAId,
          createdBy: userAId,
        }));
      }

      await this.audit.log({ actorId: userAId, action: 'CREATE_CONVERSATION', entityType: 'Conversation', entityId: conv.id, manager });
      return conv;
    });
  }

  async sendMessage(
    conversationId: string,
    senderId: string,
    content: string,
    type = 'text',
    ipAddress = '',
    storyId?: string,
    sharedPostId?: string,
  ): Promise<Message> {
    const participant = await this.participantRepo.findOne({ where: { conversationId, userId: senderId } });
    if (!participant) throw new ForbiddenException('Not a participant in this conversation');

    return this.dataSource.transaction(async (manager) => {
      const message = manager.create(Message, {
        conversationId,
        senderId,
        content,
        type: type as any,
        storyId: storyId ?? null,
        sharedPostId: sharedPostId ?? null,
        readBy: [senderId],
        createdBy: senderId,
      });
      await manager.save(Message, message);

      // Update conversation's last message preview
      await manager.update(Conversation, { id: conversationId }, {
        lastMessageAt: new Date(),
        lastMessagePreview: content.slice(0, 100),
        updatedBy: senderId,
      });

      await this.audit.log({
        actorId: senderId, action: 'SEND_MESSAGE', entityType: 'Message', entityId: message.id,
        metadata: { conversationId }, ipAddress, manager,
      });

      if (message.storyId) await this.attachStoryPreviews([message]);
      if (message.sharedPostId) await this.attachPostPreviews([message]);
      return message;
    });
  }

  async getMessages(conversationId: string, userId: string, pagination: PaginationDto) {
    const participant = await this.participantRepo.findOne({ where: { conversationId, userId } });
    if (!participant) throw new ForbiddenException('Not a participant');

    const { page = 1, limit = 50 } = pagination;
    const [items, total] = await this.messageRepo.findAndCount({
      where: { conversationId },
      relations: ['sender'],
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    await this.attachStoryPreviews(items);
    await this.attachPostPreviews(items);
    return paginate(items.reverse(), total, page, limit);
  }

  async editMessage(messageId: string, userId: string, content: string, ipAddress: string): Promise<Message> {
    const message = await this.messageRepo.findOne({ where: { id: messageId } });
    if (!message) throw new NotFoundException('Message not found');
    if (message.senderId !== userId) throw new ForbiddenException('Cannot edit another user\'s message');

    message.content = content;
    message.isEdited = true;
    message.updatedBy = userId;
    await this.messageRepo.save(message);
    await this.audit.log({ actorId: userId, action: 'EDIT_MESSAGE', entityType: 'Message', entityId: messageId, ipAddress });
    return message;
  }

  async deleteMessage(messageId: string, userId: string, ipAddress: string): Promise<Message> {
    const message = await this.messageRepo.findOne({ where: { id: messageId } });
    if (!message) throw new NotFoundException('Message not found');
    if (message.senderId !== userId) throw new ForbiddenException('Cannot delete another user\'s message');

    await this.messageRepo.softDelete({ id: messageId });
    await this.audit.log({
      actorId: userId, action: 'DELETE_MESSAGE', entityType: 'Message', entityId: messageId,
      beforeState: { content: message.content }, ipAddress,
    });
    return message;
  }

  async getConversations(userId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const offset = (page - 1) * limit;

    const [rows, countResult] = await Promise.all([
      this.dataSource.query(`
        SELECT c.*,
          ou.id AS other_user_id, ou.username AS other_username,
          ou.display_name AS other_display_name, ou.avatar_url AS other_avatar_url
        FROM conversations c
        JOIN conversation_participants cp
          ON cp.conversation_id = c.id AND cp.user_id = $1 AND cp.deleted_at IS NULL
        LEFT JOIN conversation_participants op
          ON op.conversation_id = c.id AND op.user_id != $1 AND op.deleted_at IS NULL AND c.type = 'direct'
        LEFT JOIN users ou ON ou.id = op.user_id
        WHERE c.deleted_at IS NULL
        ORDER BY c.last_message_at DESC NULLS LAST
        LIMIT $2 OFFSET $3
      `, [userId, limit, offset]),
      this.dataSource.query(`
        SELECT COUNT(*)::int AS total
        FROM conversations c
        JOIN conversation_participants cp
          ON cp.conversation_id = c.id AND cp.user_id = $1 AND cp.deleted_at IS NULL
        WHERE c.deleted_at IS NULL
      `, [userId]),
    ]);

    const total = countResult[0]?.total ?? 0;
    return paginate(rows, total, page, limit);
  }

  async markRead(conversationId: string, userId: string): Promise<void> {
    await this.participantRepo.update({ conversationId, userId }, { lastReadAt: new Date() });
  }

  async initiateCall(conversationId: string, callerId: string, calleeId: string, type: CallType): Promise<Call> {
    const participant = await this.participantRepo.findOne({ where: { conversationId, userId: callerId } });
    if (!participant) throw new ForbiddenException('Not a participant in this conversation');

    const call = this.callRepo.create({
      conversationId, callerId, calleeId, type, status: CallStatus.RINGING, createdBy: callerId,
    });
    await this.callRepo.save(call);
    return call;
  }

  async acceptCall(callId: string, userId: string): Promise<Call> {
    const call = await this.callRepo.findOne({ where: { id: callId } });
    if (!call) throw new NotFoundException('Call not found');
    if (call.calleeId !== userId) throw new ForbiddenException('Not the callee');

    call.status = CallStatus.ACCEPTED;
    call.answeredAt = new Date();
    call.updatedBy = userId;
    await this.callRepo.save(call);
    return call;
  }

  async declineCall(callId: string, userId: string): Promise<Call> {
    const call = await this.callRepo.findOne({ where: { id: callId } });
    if (!call) throw new NotFoundException('Call not found');
    if (call.calleeId !== userId) throw new ForbiddenException('Not the callee');

    call.status = CallStatus.DECLINED;
    call.endedAt = new Date();
    call.updatedBy = userId;
    await this.callRepo.save(call);
    return call;
  }

  async endCall(callId: string, userId: string): Promise<Call> {
    const call = await this.callRepo.findOne({ where: { id: callId } });
    if (!call) throw new NotFoundException('Call not found');
    if (call.callerId !== userId && call.calleeId !== userId) throw new ForbiddenException('Not a call participant');

    const wasRinging = call.status === CallStatus.RINGING;
    call.status = wasRinging ? CallStatus.MISSED : CallStatus.ENDED;
    call.endedAt = new Date();
    if (call.answeredAt) {
      call.durationSeconds = Math.max(0, Math.round((call.endedAt.getTime() - call.answeredAt.getTime()) / 1000));
    }
    call.updatedBy = userId;
    await this.callRepo.save(call);

    if (wasRinging) {
      await this.notifQueue.add('missed_call', {
        recipientId: call.calleeId, actorId: call.callerId, callId: call.id, callType: call.type,
      });
    }

    return call;
  }

  async getCallHistory(userId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.callRepo
      .createQueryBuilder('call')
      .leftJoin('call.caller', 'caller')
      .addSelect(['caller.id', 'caller.username', 'caller.displayName', 'caller.avatarUrl'])
      .leftJoin('call.callee', 'callee')
      .addSelect(['callee.id', 'callee.username', 'callee.displayName', 'callee.avatarUrl'])
      .where('call.callerId = :userId OR call.calleeId = :userId', { userId })
      .orderBy('call.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return paginate(items, total, page, limit);
  }
}
