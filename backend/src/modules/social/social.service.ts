import {
  Injectable, NotFoundException, ConflictException, ForbiddenException, BadRequestException, Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

import { Follow, Connection, Like, Comment, Save, Share } from '../../database/entities/social.entity';
import { Post } from '../../database/entities/post.entity';
import { User } from '../../database/entities/user.entity';
import { MessageType } from '../../database/entities/messaging.entity';
import { AuditService } from '../../common/audit/audit.service';
import { PaginationDto, paginate } from '../../common/pagination/pagination.dto';
import { MessagingService } from '../messaging/messaging.service';
import { MessagingGateway } from '../messaging/messaging.gateway';

@Injectable()
export class SocialService {
  private readonly logger = new Logger(SocialService.name);

  constructor(
    @InjectRepository(Follow) private readonly followRepo: Repository<Follow>,
    @InjectRepository(Connection) private readonly connectionRepo: Repository<Connection>,
    @InjectRepository(Like) private readonly likeRepo: Repository<Like>,
    @InjectRepository(Comment) private readonly commentRepo: Repository<Comment>,
    @InjectRepository(Save) private readonly saveRepo: Repository<Save>,
    @InjectRepository(Share) private readonly shareRepo: Repository<Share>,
    @InjectRepository(Post) private readonly postRepo: Repository<Post>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectQueue('notifications') private readonly notifQueue: Queue,
    private readonly audit: AuditService,
    private readonly dataSource: DataSource,
    private readonly messagingService: MessagingService,
    private readonly messagingGateway: MessagingGateway,
  ) {}

  // ── Follow / Unfollow ─────────────────────────────────────────────
  // Following is always instant — privacy is enforced separately via Connections.

  async follow(followerId: string, followingId: string, ipAddress: string) {
    if (followerId === followingId) throw new ConflictException('Cannot follow yourself');

    const target = await this.userRepo.findOne({ where: { id: followingId } });
    if (!target) throw new NotFoundException('User not found');

    // Include soft-deleted rows — a prior unfollow may have left one behind (plain
    // unique index on followerId/followingId would otherwise block the re-insert).
    const existing = await this.followRepo.findOne({ where: { followerId, followingId }, withDeleted: true });
    if (existing && !existing.deletedAt) throw new ConflictException('Already following');

    return this.dataSource.transaction(async (manager) => {
      let follow: Follow;
      if (existing) {
        await manager.update(Follow, { id: existing.id }, { deletedAt: null, isAccepted: true, updatedBy: followerId } as any);
        follow = { ...existing, deletedAt: null, isAccepted: true };
      } else {
        follow = manager.create(Follow, {
          followerId,
          followingId,
          isAccepted: true,
          createdBy: followerId,
        });
        await manager.save(Follow, follow);
      }

      await manager.query(`UPDATE users SET following_count = following_count + 1 WHERE id = $1`, [followerId]);
      await manager.query(`UPDATE users SET followers_count = followers_count + 1 WHERE id = $1`, [followingId]);

      await this.audit.log({
        actorId: followerId, action: 'FOLLOW', entityType: 'User',
        entityId: followingId, ipAddress, manager,
      });

      await this.notifQueue.add('follow', { actorId: followerId, recipientId: followingId });
      return follow;
    });
  }

  async unfollow(followerId: string, followingId: string, ipAddress: string) {
    const follow = await this.followRepo.findOne({ where: { followerId, followingId } });
    if (!follow) throw new NotFoundException('Not following this user');

    return this.dataSource.transaction(async (manager) => {
      // Hard delete — a soft-delete would leave the unique(follower_id, following_id)
      // constraint blocking re-follows after unfollowing.
      await manager.delete(Follow, { followerId, followingId });
      if (follow.isAccepted) {
        await manager.query(`UPDATE users SET following_count = GREATEST(following_count - 1, 0) WHERE id = $1`, [followerId]);
        await manager.query(`UPDATE users SET followers_count = GREATEST(followers_count - 1, 0) WHERE id = $1`, [followingId]);
      }
      await this.audit.log({ actorId: followerId, action: 'UNFOLLOW', entityType: 'User', entityId: followingId, ipAddress, manager });
    });
  }

  async getFollowers(userId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.followRepo.findAndCount({
      where: { followingId: userId, isAccepted: true },
      relations: ['follower'],
      skip: (page - 1) * limit,
      take: limit,
      order: { createdAt: 'DESC' },
    });
    return paginate(items.map(f => f.follower), total, page, limit);
  }

  async getFollowing(userId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.followRepo.findAndCount({
      where: { followerId: userId, isAccepted: true },
      relations: ['following'],
      skip: (page - 1) * limit,
      take: limit,
      order: { createdAt: 'DESC' },
    });
    return paginate(items.map(f => f.following), total, page, limit);
  }

  // ── Connections ───────────────────────────────────────────────────
  // Only requestable once both users already follow each other; acceptance
  // unlocks full (private) profile visibility for both sides.

  private async areMutualFollowers(userA: string, userB: string): Promise<boolean> {
    const [aFollowsB, bFollowsA] = await Promise.all([
      this.followRepo.findOne({ where: { followerId: userA, followingId: userB } }),
      this.followRepo.findOne({ where: { followerId: userB, followingId: userA } }),
    ]);
    return !!aFollowsB && !!bFollowsA;
  }

  async requestConnection(requesterId: string, recipientId: string, ipAddress: string) {
    if (requesterId === recipientId) throw new ConflictException('Cannot connect with yourself');

    const mutual = await this.areMutualFollowers(requesterId, recipientId);
    if (!mutual) throw new ForbiddenException('You must follow each other before requesting a connection');

    const existing = await this.connectionRepo.findOne({
      where: [
        { requesterId, recipientId },
        { requesterId: recipientId, recipientId: requesterId },
      ],
    });
    if (existing) throw new ConflictException(existing.isAccepted ? 'Already connected' : 'Connection request already pending');

    return this.dataSource.transaction(async (manager) => {
      const connection = manager.create(Connection, { requesterId, recipientId, isAccepted: false, createdBy: requesterId });
      await manager.save(Connection, connection);
      await this.audit.log({ actorId: requesterId, action: 'REQUEST_CONNECTION', entityType: 'User', entityId: recipientId, ipAddress, manager });
      await this.notifQueue.add('connection_request', { actorId: requesterId, recipientId });
      return connection;
    });
  }

  async acceptConnectionRequest(userId: string, requesterId: string, ipAddress: string) {
    const request = await this.connectionRepo.findOne({ where: { requesterId, recipientId: userId, isAccepted: false } });
    if (!request) throw new NotFoundException('Connection request not found');

    return this.dataSource.transaction(async (manager) => {
      await manager.update(Connection, { id: request.id }, { isAccepted: true, updatedBy: userId });
      await this.audit.log({ actorId: userId, action: 'ACCEPT_CONNECTION', entityType: 'User', entityId: requesterId, ipAddress, manager });
      await this.notifQueue.add('connection_accepted', { actorId: userId, recipientId: requesterId });
      return { accepted: true };
    });
  }

  async declineConnectionRequest(userId: string, requesterId: string, ipAddress: string) {
    const request = await this.connectionRepo.findOne({ where: { requesterId, recipientId: userId, isAccepted: false } });
    if (!request) throw new NotFoundException('Connection request not found');

    await this.connectionRepo.delete({ id: request.id });
    await this.audit.log({ actorId: userId, action: 'DECLINE_CONNECTION', entityType: 'User', entityId: requesterId, ipAddress });
    return { declined: true };
  }

  async getConnectionRequests(userId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.connectionRepo.findAndCount({
      where: { recipientId: userId, isAccepted: false },
      relations: ['requester'],
      select: {
        id: true, createdAt: true,
        requester: { id: true, username: true, displayName: true, avatarUrl: true },
      },
      skip: (page - 1) * limit,
      take: limit,
      order: { createdAt: 'DESC' },
    });
    return paginate(items.map(c => c.requester), total, page, limit);
  }

  // ── Likes ─────────────────────────────────────────────────────────

  async likePost(userId: string, postId: string, ipAddress: string) {
    // Include soft-deleted rows — a prior unlike may have left one behind (plain
    // unique index on userId/postId would otherwise block the re-insert).
    const existing = await this.likeRepo.findOne({ where: { userId, postId }, withDeleted: true });
    if (existing && !existing.deletedAt) throw new ConflictException('Already liked');

    return this.dataSource.transaction(async (manager) => {
      if (existing) {
        await manager.update(Like, { id: existing.id }, { deletedAt: null, updatedBy: userId } as any);
      } else {
        await manager.save(Like, manager.create(Like, { userId, postId, createdBy: userId }));
      }
      await manager.increment(Post, { id: postId }, 'likesCount', 1);
      await this.audit.log({ actorId: userId, action: 'LIKE_POST', entityType: 'Post', entityId: postId, ipAddress, manager });
      const post = await this.postRepo.findOne({ where: { id: postId } });
      if (post && post.userId !== userId) {
        await this.notifQueue.add('like', { actorId: userId, recipientId: post.userId, postId });
      }
      return { liked: true };
    });
  }

  async unlikePost(userId: string, postId: string, ipAddress: string) {
    const existing = await this.likeRepo.findOne({ where: { userId, postId } });
    if (!existing) throw new NotFoundException('Not liked');

    return this.dataSource.transaction(async (manager) => {
      // Hard delete — a soft-delete would leave the unique(user_id, post_id)
      // constraint blocking re-likes after unliking.
      await manager.delete(Like, { userId, postId });
      await manager.decrement(Post, { id: postId }, 'likesCount', 1);
      await this.audit.log({ actorId: userId, action: 'UNLIKE_POST', entityType: 'Post', entityId: postId, ipAddress, manager });
      return { liked: false };
    });
  }

  // ── Comments ──────────────────────────────────────────────────────

  async addComment(userId: string, postId: string, content: string, parentId: string | null, ipAddress: string) {
    return this.dataSource.transaction(async (manager) => {
      const comment = manager.create(Comment, { userId, postId, content, parentId: parentId ?? null, createdBy: userId });
      await manager.save(Comment, comment);
      await manager.increment(Post, { id: postId }, 'commentsCount', 1);

      const post = await this.postRepo.findOne({ where: { id: postId } });

      if (parentId) {
        await manager.increment(Comment, { id: parentId }, 'repliesCount', 1);
        const parentComment = await manager.findOne(Comment, { where: { id: parentId } });
        if (parentComment && parentComment.userId !== userId && parentComment.userId !== post?.userId) {
          await this.notifQueue.add('comment_reply', { actorId: userId, recipientId: parentComment.userId, postId, commentId: comment.id });
        }
      }

      await this.audit.log({ actorId: userId, action: 'ADD_COMMENT', entityType: 'Post', entityId: postId, afterState: { commentId: comment.id }, ipAddress, manager });
      if (post && post.userId !== userId) {
        await this.notifQueue.add('comment', { actorId: userId, recipientId: post.userId, postId, commentId: comment.id });
      }
      return comment;
    });
  }

  async getComments(postId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.commentRepo.findAndCount({
      where: { postId, parentId: null as any },
      relations: ['user'],
      skip: (page - 1) * limit,
      take: limit,
      order: { createdAt: 'DESC' },
    });
    return paginate(items, total, page, limit);
  }

  async getReplies(commentId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.commentRepo.findAndCount({
      where: { parentId: commentId },
      relations: ['user'],
      skip: (page - 1) * limit,
      take: limit,
      order: { createdAt: 'ASC' },
    });
    return paginate(items, total, page, limit);
  }

  async editComment(userId: string, commentId: string, content: string, ipAddress: string): Promise<Comment> {
    const comment = await this.commentRepo.findOne({ where: { id: commentId } });
    if (!comment) throw new NotFoundException('Comment not found');
    if (comment.userId !== userId) throw new ForbiddenException('Cannot edit another user\'s comment');

    comment.content = content;
    comment.isEdited = true;
    comment.updatedBy = userId;
    await this.commentRepo.save(comment);
    await this.audit.log({ actorId: userId, action: 'EDIT_COMMENT', entityType: 'Comment', entityId: commentId, ipAddress });
    return comment;
  }

  async deleteComment(userId: string, commentId: string, ipAddress: string): Promise<void> {
    const comment = await this.commentRepo.findOne({ where: { id: commentId } });
    if (!comment) throw new NotFoundException('Comment not found');
    if (comment.userId !== userId) throw new ForbiddenException('Cannot delete another user\'s comment');

    await this.dataSource.transaction(async (manager) => {
      await manager.softDelete(Comment, { id: commentId });
      await manager.decrement(Post, { id: comment.postId }, 'commentsCount', 1);
      if (comment.parentId) {
        await manager.decrement(Comment, { id: comment.parentId }, 'repliesCount', 1);
      }
      await this.audit.log({
        actorId: userId, action: 'DELETE_COMMENT', entityType: 'Comment', entityId: commentId,
        beforeState: { content: comment.content }, ipAddress, manager,
      });
    });
  }

  // ── Saves ─────────────────────────────────────────────────────────

  async savePost(userId: string, postId: string, ipAddress: string) {
    const existing = await this.saveRepo.findOne({ where: { userId, postId }, withDeleted: true });
    if (existing && !existing.deletedAt) throw new ConflictException('Already saved');

    return this.dataSource.transaction(async (manager) => {
      if (existing) {
        await manager.update(Save, { id: existing.id }, { deletedAt: null, updatedBy: userId } as any);
      } else {
        await manager.save(Save, manager.create(Save, { userId, postId, createdBy: userId }));
      }
      await manager.increment(Post, { id: postId }, 'savesCount', 1);
      await this.audit.log({ actorId: userId, action: 'SAVE_POST', entityType: 'Post', entityId: postId, ipAddress, manager });
      return { saved: true };
    });
  }

  async unsavePost(userId: string, postId: string, ipAddress: string) {
    const existing = await this.saveRepo.findOne({ where: { userId, postId } });
    if (!existing) throw new NotFoundException('Not saved');

    return this.dataSource.transaction(async (manager) => {
      // Hard delete — a soft-delete would leave the unique(user_id, post_id)
      // constraint blocking re-saves after unsaving.
      await manager.delete(Save, { userId, postId });
      await manager.decrement(Post, { id: postId }, 'savesCount', 1);
      await this.audit.log({ actorId: userId, action: 'UNSAVE_POST', entityType: 'Post', entityId: postId, ipAddress, manager });
      return { saved: false };
    });
  }

  async getSavedPosts(userId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.saveRepo.findAndCount({
      where: { userId },
      relations: ['post', 'post.user'],
      skip: (page - 1) * limit,
      take: limit,
      order: { createdAt: 'DESC' },
    });
    return paginate(items.map(s => s.post), total, page, limit);
  }

  // ── Shares ──────────────────────────────────────────────────
  // Sharing sends the post as a DM to chosen recipients — restricted to people
  // the sharer follows or is followed by, i.e. their existing social graph.

  async sharePost(userId: string, postId: string, recipientIds: string[], message: string | null, ipAddress: string) {
    const post = await this.postRepo.findOne({ where: { id: postId } });
    if (!post) throw new NotFoundException('Post not found');

    const uniqueRecipientIds = [...new Set(recipientIds)].filter((id) => id !== userId);
    if (uniqueRecipientIds.length === 0) throw new BadRequestException('Select at least one recipient');

    const [followers, following] = await Promise.all([
      this.followRepo.find({ where: { followingId: userId, isAccepted: true }, select: ['followerId'] }),
      this.followRepo.find({ where: { followerId: userId, isAccepted: true }, select: ['followingId'] }),
    ]);
    const connectedIds = new Set([
      ...followers.map((f) => f.followerId),
      ...following.map((f) => f.followingId),
    ]);
    const validRecipientIds = uniqueRecipientIds.filter((id) => connectedIds.has(id));
    if (validRecipientIds.length === 0) {
      throw new ForbiddenException('You can only share posts with people you follow or who follow you');
    }

    const messages: any[] = [];
    for (const recipientId of validRecipientIds) {
      const conversation = await this.messagingService.getOrCreateDirectConversation(userId, recipientId);
      const content = message?.trim() || 'Shared a post';
      const sentMessage = await this.messagingService.sendMessage(
        conversation.id, userId, content, MessageType.POST_SHARE, ipAddress, undefined, postId,
      );
      this.messagingGateway.server.to(`conversation:${conversation.id}`).emit('new_message', sentMessage);
      messages.push(sentMessage);

      await this.shareRepo.save(this.shareRepo.create({
        userId, postId, shareType: 'direct', createdBy: userId,
      }));
    }

    await this.postRepo.increment({ id: postId }, 'sharesCount', validRecipientIds.length);
    await this.audit.log({
      actorId: userId, action: 'SHARE_POST', entityType: 'Post', entityId: postId,
      afterState: { recipientIds: validRecipientIds }, ipAddress,
    });

    if (post.userId !== userId) {
      await this.notifQueue.add('post_share', { actorId: userId, recipientId: post.userId, postId });
    }

    return { shared: true, count: validRecipientIds.length, messages };
  }
}
