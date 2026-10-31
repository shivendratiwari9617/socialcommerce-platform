import { Injectable, NotFoundException, ForbiddenException, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In, Not, IsNull } from 'typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

import { Post, PostMedia, Hashtag, PostHashtag, PostType, PostVisibility } from '../../database/entities/post.entity';
import { Follow } from '../../database/entities/social.entity';
import { Block } from '../../database/entities/moderation.entity';
import { User } from '../../database/entities/user.entity';
import { isProUser } from '../auth/guards/pro.guard';
import { AuditService } from '../../common/audit/audit.service';
import { StorageService } from '../../common/storage/storage.service';
import { PaginationDto, paginate } from '../../common/pagination/pagination.dto';
import { CreatePostDto } from './dto/create-post.dto';

@Injectable()
export class PostsService {
  private readonly logger = new Logger(PostsService.name);

  constructor(
    @InjectRepository(Post) private readonly postRepo: Repository<Post>,
    @InjectRepository(PostMedia) private readonly mediaRepo: Repository<PostMedia>,
    @InjectRepository(Hashtag) private readonly hashtagRepo: Repository<Hashtag>,
    @InjectRepository(PostHashtag) private readonly postHashtagRepo: Repository<PostHashtag>,
    @InjectRepository(Follow) private readonly followRepo: Repository<Follow>,
    @InjectRepository(Block) private readonly blockRepo: Repository<Block>,
    @InjectQueue('posts') private readonly postsQueue: Queue,
    @InjectQueue('notifications') private readonly notifQueue: Queue,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly dataSource: DataSource,
  ) {}

  // Only lets a post tag accounts the author actually follows, de-duplicated and capped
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
    dto: CreatePostDto,
    userId: string,
    files: Express.Multer.File[],
    ipAddress: string,
  ): Promise<Post> {
    const taggedUserIds = await this.resolveTaggedUserIds(userId, dto.taggedUserIds);

    return this.dataSource.transaction(async (manager) => {
      const post = manager.create(Post, {
        userId,
        type: dto.type,
        caption: dto.caption ?? null,
        visibility: dto.visibility ?? PostVisibility.PUBLIC,
        location: dto.location ?? null,
        taggedUserIds,
        createdBy: userId,
      });
      await manager.save(Post, post);

      // Persist media files
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const { url, fileSizeBytes, width, height } = await this.storage.save(
          'posts', post.id, file.buffer, file.originalname, file.mimetype,
        );
        const thumbnailUrl = await this.storage.saveThumbnail('posts', post.id, file.buffer, file.mimetype);

        const media = manager.create(PostMedia, {
          postId: post.id,
          mediaUrl: url,
          thumbnailUrl: thumbnailUrl || null,
          mediaType: file.mimetype,
          sortOrder: i,
          width: width ?? null,
          height: height ?? null,
          fileSizeBytes: fileSizeBytes ?? null,
          createdBy: userId,
        });
        await manager.save(PostMedia, media);
      }

      // Extract and link hashtags
      if (dto.caption) {
        const tagNames = (dto.caption.match(/#(\w+)/g) || []).map(t => t.slice(1).toLowerCase());
        for (const name of tagNames) {
          let tag = await this.hashtagRepo.findOne({ where: { name } });
          if (!tag) {
            tag = manager.create(Hashtag, { name, createdBy: userId });
            await manager.save(Hashtag, tag);
          }
          await manager.save(PostHashtag, { postId: post.id, hashtagId: tag.id });
          await manager.increment(Hashtag, { id: tag.id }, 'postsCount', 1);
        }
      }

      await this.audit.log({
        actorId: userId,
        action: 'CREATE_POST',
        entityType: 'Post',
        entityId: post.id,
        afterState: { type: post.type, visibility: post.visibility },
        ipAddress,
        manager,
      });

      // Enqueue feed distribution (async — doesn't block response)
      await this.postsQueue.add('distribute-feed', { postId: post.id, userId });

      for (const taggedUserId of taggedUserIds) {
        await this.notifQueue.add('mention', { actorId: userId, recipientId: taggedUserId, entityType: 'Post', entityId: post.id });
      }

      // Update posts_count
      await manager.query(`UPDATE users SET posts_count = posts_count + 1 WHERE id = $1`, [userId]);

      return post;
    });
  }

  private async isBlockedEitherWay(userA: string, userB: string): Promise<boolean> {
    const count = await this.blockRepo.count({
      where: [{ blockerId: userA, blockedId: userB }, { blockerId: userB, blockedId: userA }],
    });
    return count > 0;
  }

  private async isAcceptedFollower(followerId: string, followingId: string): Promise<boolean> {
    const count = await this.followRepo.count({ where: { followerId, followingId, isAccepted: true } });
    return count > 0;
  }

  /** Owner always; otherwise not blocked, and followers-only posts or private authors need an accepted follow. */
  private async canView(post: Post, requesterId?: string): Promise<boolean> {
    if (requesterId && post.userId === requesterId) return true;
    if (requesterId && await this.isBlockedEitherWay(requesterId, post.userId)) return false;
    const restricted = post.visibility !== PostVisibility.PUBLIC || !!post.user?.isPrivate;
    if (!restricted) return true;
    return !!requesterId && this.isAcceptedFollower(requesterId, post.userId);
  }

  async findById(id: string, requesterId?: string): Promise<Post> {
    const post = await this.postRepo.findOne({ where: { id }, relations: ['user', 'originalPost', 'originalPost.user'] });
    // Same error for "missing" and "not allowed" so private posts can't be probed
    if (!post || !(await this.canView(post, requesterId))) throw new NotFoundException('Post not found');
    await this.attachMedia([post]);
    return post;
  }

  /**
   * Reposts (with optional added thoughts) are just a new, globally-visible Post
   * row that references the original via originalPostId — they flow through the
   * feed exactly like any other post instead of needing separate plumbing.
   */
  async repost(originalPostId: string, userId: string, caption: string | null, ipAddress: string): Promise<Post> {
    const original = await this.postRepo.findOne({ where: { id: originalPostId }, relations: ['user'] });
    if (!original || !(await this.canView(original, userId))) throw new NotFoundException('Post not found');
    if (original.originalPostId) throw new BadRequestException('Cannot repost a repost — share the original post instead');
    // A repost is public, so it must not expose followers-only or private-account content
    if (original.visibility !== PostVisibility.PUBLIC || original.user?.isPrivate) {
      throw new BadRequestException('This post cannot be reposted');
    }

    return this.dataSource.transaction(async (manager) => {
      const post = manager.create(Post, {
        userId,
        type: PostType.TEXT,
        caption: caption ?? null,
        visibility: PostVisibility.PUBLIC,
        originalPostId: original.id,
        createdBy: userId,
      });
      await manager.save(Post, post);

      await manager.increment(Post, { id: original.id }, 'repostsCount', 1);
      await manager.query(`UPDATE users SET posts_count = posts_count + 1 WHERE id = $1`, [userId]);

      await this.audit.log({
        actorId: userId, action: 'REPOST', entityType: 'Post', entityId: post.id,
        afterState: { originalPostId: original.id }, ipAddress, manager,
      });

      await this.postsQueue.add('distribute-feed', { postId: post.id, userId });

      post.originalPost = original;
      return post;
    });
  }

  async findByUser(userId: string, pagination: PaginationDto, requesterId?: string) {
    const { page = 1, limit = 20 } = pagination;
    const isOwner = requesterId === userId;
    let visibilities: PostVisibility[] = [PostVisibility.PUBLIC, PostVisibility.FOLLOWERS];

    if (!isOwner) {
      const author = await this.dataSource.getRepository(User).findOne({ where: { id: userId }, select: ['id', 'isPrivate'] });
      const blocked = !!requesterId && await this.isBlockedEitherWay(requesterId, userId);
      const follower = !!requesterId && await this.isAcceptedFollower(requesterId, userId);
      if (!author || blocked || (author.isPrivate && !follower)) return paginate([], 0, page, limit);
      if (!follower) visibilities = [PostVisibility.PUBLIC];
    }

    const [items, total] = await this.postRepo.findAndCount({
      where: isOwner ? { userId } : { userId, visibility: In(visibilities) },
      relations: ['originalPost', 'originalPost.user'],
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    await this.attachMedia(items);
    return paginate(items, total, page, limit);
  }

  /** Free accounts can pin 1 post, Pro accounts 3. */
  async pin(postId: string, userId: string): Promise<Post> {
    const post = await this.postRepo.findOne({ where: { id: postId } });
    if (!post || post.userId !== userId) throw new NotFoundException('Post not found');
    if (post.pinnedAt) return post;

    const user = await this.dataSource.getRepository(User).findOne({ where: { id: userId }, select: ['id', 'proUntil'] });
    const pro = isProUser(user ?? undefined);
    const limit = pro ? 3 : 1;
    const pinned = await this.postRepo.count({ where: { userId, pinnedAt: Not(IsNull()) } });
    if (pinned >= limit) {
      throw new BadRequestException(pro ? 'You can pin up to 3 posts' : 'Free accounts can pin 1 post. Upgrade to Pro to pin up to 3');
    }
    post.pinnedAt = new Date();
    await this.postRepo.update({ id: postId }, { pinnedAt: post.pinnedAt });
    return post;
  }

  async unpin(postId: string, userId: string): Promise<void> {
    const post = await this.postRepo.findOne({ where: { id: postId } });
    if (!post || post.userId !== userId) throw new NotFoundException('Post not found');
    await this.postRepo.update({ id: postId }, { pinnedAt: null });
  }

  async softDelete(postId: string, userId: string, ipAddress: string): Promise<void> {
    const post = await this.findById(postId, userId);
    if (post.userId !== userId) throw new ForbiddenException('Cannot delete another user\'s post');

    await this.dataSource.transaction(async (manager) => {
      await manager.softDelete(Post, { id: postId });
      await this.audit.log({
        actorId: userId, action: 'DELETE_POST', entityType: 'Post', entityId: postId,
        beforeState: { caption: post.caption }, ipAddress, manager,
      });
      await manager.query(`UPDATE users SET posts_count = GREATEST(posts_count - 1, 0) WHERE id = $1`, [userId]);
    });
  }

  async getMedia(postId: string): Promise<PostMedia[]> {
    return this.mediaRepo.find({ where: { postId }, order: { sortOrder: 'ASC' } });
  }

  // Attaches media to posts AND to any embedded repost original, since the
  // original is just another Post row that needs its own media populated.
  private async attachMedia(posts: Post[]): Promise<Post[]> {
    const targets: Post[] = [];
    for (const p of posts) {
      targets.push(p);
      if (p.originalPost) targets.push(p.originalPost);
    }
    if (targets.length === 0) return posts;

    const media = await this.mediaRepo.find({
      where: { postId: In(targets.map(p => p.id)) },
      order: { sortOrder: 'ASC' },
    });
    const byPost = new Map<string, PostMedia[]>();
    for (const m of media) {
      if (!byPost.has(m.postId)) byPost.set(m.postId, []);
      byPost.get(m.postId)!.push(m);
    }
    for (const post of targets) post.media = byPost.get(post.id) || [];
    return posts;
  }
}
