import { Injectable, NotFoundException, ConflictException, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, LessThan, In } from 'typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Story, StoryView, StoryLike } from '../../database/entities/story.entity';
import { MessageType } from '../../database/entities/messaging.entity';
import { Follow } from '../../database/entities/social.entity';
import { AuditService } from '../../common/audit/audit.service';
import { StorageService } from '../../common/storage/storage.service';
import { MessagingService } from '../messaging/messaging.service';
import { MessagingGateway } from '../messaging/messaging.gateway';

@Injectable()
export class StoriesService {
  private readonly logger = new Logger(StoriesService.name);

  constructor(
    @InjectRepository(Story) private readonly storyRepo: Repository<Story>,
    @InjectRepository(StoryView) private readonly viewRepo: Repository<StoryView>,
    @InjectRepository(StoryLike) private readonly likeRepo: Repository<StoryLike>,
    @InjectRepository(Follow) private readonly followRepo: Repository<Follow>,
    @InjectQueue('notifications') private readonly notifQueue: Queue,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly dataSource: DataSource,
    private readonly messagingService: MessagingService,
    private readonly messagingGateway: MessagingGateway,
  ) {}

  // Only lets a story tag accounts the author actually follows, de-duplicated and capped
  private async resolveTaggedUserIds(authorId: string, candidateIds?: string[]): Promise<string[]> {
    if (!candidateIds?.length) return [];
    const uniqueIds = [...new Set(candidateIds)].filter((id) => id !== authorId).slice(0, 20);
    if (uniqueIds.length === 0) return [];
    const follows = await this.followRepo.find({
      where: { followerId: authorId, followingId: In(uniqueIds), isAccepted: true },
      select: ['followingId'],
    });
    const followingSet = new Set(follows.map((f) => f.followingId));
    return uniqueIds.filter((id) => followingSet.has(id));
  }

  async create(
    userId: string,
    file: Express.Multer.File,
    caption: string | null,
    taggedUserIds: string[] | undefined,
    ipAddress: string,
  ): Promise<Story> {
    const { url } = await this.storage.save('stories', userId, file.buffer, file.originalname, file.mimetype);
    const thumbnailUrl = await this.storage.saveThumbnail('stories', userId, file.buffer, file.mimetype);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
    const resolvedTaggedUserIds = await this.resolveTaggedUserIds(userId, taggedUserIds);

    return this.dataSource.transaction(async (manager) => {
      const story = manager.create(Story, {
        userId,
        mediaUrl: url,
        thumbnailUrl: thumbnailUrl || null,
        mediaType: file.mimetype.startsWith('video') ? 'video' : 'image' as any,
        caption: caption ?? null,
        expiresAt,
        taggedUserIds: resolvedTaggedUserIds,
        createdBy: userId,
      });
      await manager.save(Story, story);
      await this.audit.log({ actorId: userId, action: 'CREATE_STORY', entityType: 'Story', entityId: story.id, ipAddress, manager });

      for (const taggedUserId of resolvedTaggedUserIds) {
        await this.notifQueue.add('mention', { actorId: userId, recipientId: taggedUserId, entityType: 'Story', entityId: story.id });
      }

      return story;
    });
  }

  async getStoriesForUser(viewerId: string, targetUserId: string): Promise<Story[]> {
    return this.storyRepo.find({
      where: { userId: targetUserId, isExpired: false },
      order: { createdAt: 'ASC' },
    });
  }

  async getFeedStories(viewerId: string): Promise<any[]> {
    // Returns one row per story; grouped below so each account shows under a single icon
    const raw = await this.dataSource.query(`
      SELECT s.*, u.username, u.display_name, u.avatar_url,
        (SELECT COUNT(*) FROM story_views sv WHERE sv.story_id = s.id AND sv.viewer_id = $1) as viewed,
        (SELECT COUNT(*) FROM story_likes sl WHERE sl.story_id = s.id AND sl.user_id = $1) as liked
      FROM stories s
      JOIN users u ON u.id = s.user_id
      WHERE s.expires_at > NOW()
        AND s.is_expired = false
        AND s.deleted_at IS NULL
        AND (s.user_id = $1 OR s.user_id IN (
          SELECT following_id FROM follows WHERE follower_id = $1 AND is_accepted = true AND deleted_at IS NULL
        ))
      ORDER BY (s.user_id = $1) DESC, viewed ASC, s.created_at ASC
    `, [viewerId]);

    // Group all of a user's stories under a single entry (WhatsApp/Instagram-style ring)
    const groups = new Map<string, any>();
    for (const row of raw) {
      if (!groups.has(row.user_id)) {
        groups.set(row.user_id, {
          userId: row.user_id,
          username: row.username,
          displayName: row.display_name,
          avatarUrl: row.avatar_url,
          hasUnviewed: false,
          stories: [],
        });
      }
      const group = groups.get(row.user_id);
      const viewed = Number(row.viewed) > 0;
      if (!viewed) group.hasUnviewed = true;
      group.stories.push({
        id: row.id,
        mediaUrl: row.media_url,
        thumbnailUrl: row.thumbnail_url,
        mediaType: row.media_type,
        caption: row.caption,
        createdAt: row.created_at,
        viewed,
        liked: Number(row.liked) > 0,
        likesCount: row.likes_count,
      });
    }
    return Array.from(groups.values());
  }

  async recordView(storyId: string, viewerId: string): Promise<void> {
    const story = await this.storyRepo.findOne({ where: { id: storyId } });
    if (!story || story.isExpired) throw new NotFoundException('Story not found or expired');
    if (story.userId === viewerId) return; // don't count own views

    await this.dataSource.query(`
      INSERT INTO story_views (story_id, viewer_id, viewed_at)
      VALUES ($1, $2, NOW())
      ON CONFLICT DO NOTHING
    `, [storyId, viewerId]);

    await this.storyRepo.increment({ id: storyId }, 'viewsCount', 1);
  }

  async likeStory(storyId: string, userId: string): Promise<{ liked: boolean; likesCount: number }> {
    const story = await this.storyRepo.findOne({ where: { id: storyId } });
    if (!story || story.isExpired) throw new NotFoundException('Story not found or expired');

    const existing = await this.likeRepo.findOne({ where: { userId, storyId } });
    if (existing) throw new ConflictException('Already liked');

    await this.dataSource.transaction(async (manager) => {
      await manager.save(StoryLike, manager.create(StoryLike, { userId, storyId, createdBy: userId }));
      await manager.increment(Story, { id: storyId }, 'likesCount', 1);
      await this.audit.log({ actorId: userId, action: 'LIKE_STORY', entityType: 'Story', entityId: storyId, manager });
    });

    const updated = await this.storyRepo.findOne({ where: { id: storyId } });
    return { liked: true, likesCount: updated?.likesCount ?? 0 };
  }

  async unlikeStory(storyId: string, userId: string): Promise<{ liked: boolean; likesCount: number }> {
    const existing = await this.likeRepo.findOne({ where: { userId, storyId } });
    if (!existing) throw new NotFoundException('Not liked');

    await this.dataSource.transaction(async (manager) => {
      await manager.remove(StoryLike, existing);
      await manager.decrement(Story, { id: storyId }, 'likesCount', 1);
      await this.audit.log({ actorId: userId, action: 'UNLIKE_STORY', entityType: 'Story', entityId: storyId, manager });
    });

    const updated = await this.storyRepo.findOne({ where: { id: storyId } });
    return { liked: false, likesCount: Math.max(updated?.likesCount ?? 0, 0) };
  }

  /** Sends a DM to the story owner, like Instagram/WhatsApp story replies */
  async replyToStory(storyId: string, userId: string, content: string, ipAddress: string) {
    const story = await this.storyRepo.findOne({ where: { id: storyId } });
    if (!story || story.isExpired) throw new NotFoundException('Story not found or expired');
    if (story.userId === userId) throw new BadRequestException('Cannot reply to your own story');

    const conversation = await this.messagingService.getOrCreateDirectConversation(userId, story.userId);
    const message = await this.messagingService.sendMessage(
      conversation.id, userId, content, MessageType.STORY_REPLY, ipAddress, storyId,
    );

    // Broadcast live, same as the WS send_message flow, so the recipient sees it without reloading
    this.messagingGateway.server.to(`conversation:${conversation.id}`).emit('new_message', message);
    return message;
  }

  /** Cron: expire stories older than 24 hours every 15 minutes */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async expireStories() {
    const result = await this.storyRepo.update(
      { isExpired: false, expiresAt: LessThan(new Date()) },
      { isExpired: true, updatedAt: new Date() },
    );
    if (result.affected && result.affected > 0) {
      this.logger.log(`Expired ${result.affected} stories`);
    }
  }
}
