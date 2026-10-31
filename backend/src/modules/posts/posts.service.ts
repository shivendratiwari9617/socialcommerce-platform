import { Injectable, NotFoundException, ForbiddenException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In } from 'typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

import { Post, PostMedia, Hashtag, PostHashtag, PostType, PostVisibility } from '../../database/entities/post.entity';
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
    @InjectQueue('posts') private readonly postsQueue: Queue,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly dataSource: DataSource,
  ) {}

  async create(
    dto: CreatePostDto,
    userId: string,
    files: Express.Multer.File[],
    ipAddress: string,
  ): Promise<Post> {
    return this.dataSource.transaction(async (manager) => {
      const post = manager.create(Post, {
        userId,
        type: dto.type,
        caption: dto.caption ?? null,
        visibility: dto.visibility ?? PostVisibility.PUBLIC,
        location: dto.location ?? null,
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

      // Update posts_count
      await manager.query(`UPDATE users SET posts_count = posts_count + 1 WHERE id = $1`, [userId]);

      return post;
    });
  }

  async findById(id: string, requesterId?: string): Promise<Post> {
    const post = await this.postRepo.findOne({ where: { id }, relations: ['user'] });
    if (!post) throw new NotFoundException('Post not found');
    post.media = await this.mediaRepo.find({ where: { postId: id }, order: { sortOrder: 'ASC' } });
    return post;
  }

  async findByUser(userId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.postRepo.findAndCount({
      where: { userId },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    if (items.length > 0) {
      const media = await this.mediaRepo.find({ where: { postId: In(items.map(p => p.id)) }, order: { sortOrder: 'ASC' } });
      const byPost = new Map<string, typeof media>();
      for (const m of media) {
        if (!byPost.has(m.postId)) byPost.set(m.postId, []);
        byPost.get(m.postId)!.push(m);
      }
      for (const post of items) post.media = byPost.get(post.id) || [];
    }
    return paginate(items, total, page, limit);
  }

  async softDelete(postId: string, userId: string, ipAddress: string): Promise<void> {
    const post = await this.findById(postId);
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
}
