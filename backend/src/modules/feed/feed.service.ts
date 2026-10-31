import { Injectable, Logger, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Post, PostMedia } from '../../database/entities/post.entity';
import { Follow, Connection } from '../../database/entities/social.entity';
import { User } from '../../database/entities/user.entity';
import { PaginationDto, paginate } from '../../common/pagination/pagination.dto';

@Injectable()
export class FeedService {
  private readonly logger = new Logger(FeedService.name);

  constructor(
    @InjectRepository(Post) private readonly postRepo: Repository<Post>,
    @InjectRepository(PostMedia) private readonly mediaRepo: Repository<PostMedia>,
    @InjectRepository(Follow) private readonly followRepo: Repository<Follow>,
    @InjectRepository(Connection) private readonly connectionRepo: Repository<Connection>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {}

  // Attaches each post's media list in a single extra query — avoids the row
  // multiplication/pagination bugs that come from joining a one-to-many relation
  // directly into a paginated query.
  private async attachMedia(posts: Post[]): Promise<Post[]> {
    if (posts.length === 0) return posts;
    const media = await this.mediaRepo.find({
      where: { postId: In(posts.map(p => p.id)) },
      order: { sortOrder: 'ASC' },
    });
    const byPost = new Map<string, PostMedia[]>();
    for (const m of media) {
      if (!byPost.has(m.postId)) byPost.set(m.postId, []);
      byPost.get(m.postId)!.push(m);
    }
    for (const post of posts) post.media = byPost.get(post.id) || [];
    return posts;
  }

  /**
   * Chronological feed with basic ranking boost for recency + engagement.
   * Never returns unbounded result sets — always paginated.
   */
  async getHomeFeed(userId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;

    // Get IDs of accounts the user follows
    const follows = await this.followRepo.find({
      where: { followerId: userId, isAccepted: true },
      select: ['followingId'],
    });
    const followingIds = follows.map(f => f.followingId);
    followingIds.push(userId); // include own posts

    if (followingIds.length === 0) {
      // Fall back to discovery feed (trending posts)
      return this.getDiscoveryFeed(pagination);
    }

    // Ranked feed: order by pre-computed feedScore (updated by background worker) + recency
    const [items, total] = await this.postRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.user', 'u')
      .where('p.user_id IN (:...ids)', { ids: followingIds })
      .andWhere('p.visibility IN (:...vis)', { vis: ['public', 'followers'] })
      .andWhere('p.deleted_at IS NULL')
      .orderBy('p.feedScore', 'DESC')
      .addOrderBy('p.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    await this.attachMedia(items);
    return paginate(items, total, page, limit);
  }

  async getDiscoveryFeed(pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.postRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.user', 'u')
      .where('p.visibility = :vis', { vis: 'public' })
      .andWhere('p.deleted_at IS NULL')
      .orderBy('p.feedScore', 'DESC')
      .addOrderBy('p.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    await this.attachMedia(items);
    return paginate(items, total, page, limit);
  }

  async getUserFeed(targetUserId: string, requesterId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;

    const isOwnProfile = targetUserId === requesterId;
    let isFollower = false;

    if (!isOwnProfile) {
      const [target, follow, connection] = await Promise.all([
        this.userRepo.findOne({ where: { id: targetUserId } }),
        this.followRepo.findOne({ where: { followerId: requesterId, followingId: targetUserId } }),
        this.connectionRepo.findOne({
          where: [
            { requesterId, recipientId: targetUserId, isAccepted: true },
            { requesterId: targetUserId, recipientId: requesterId, isAccepted: true },
          ],
        }),
      ]);
      isFollower = !!follow;
      if (target?.isPrivate && !connection) throw new ForbiddenException('This account is private');
    }

    let visibility = ['public'];
    if (isOwnProfile) visibility = ['public', 'followers', 'private'];
    else if (isFollower) visibility = ['public', 'followers'];

    const [items, total] = await this.postRepo
      .createQueryBuilder('p')
      .where('p.user_id = :userId', { userId: targetUserId })
      .andWhere('p.visibility IN (:...vis)', { vis: visibility })
      .andWhere('p.deleted_at IS NULL')
      .orderBy('p.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    await this.attachMedia(items);
    return paginate(items, total, page, limit);
  }
}
