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
  // directly into a paginated query. Also covers the embedded repost original.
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

  /**
   * Chronological feed with basic ranking boost for recency + engagement.
   * Shows every public post from any user (not just follows), plus
   * followers-only posts from accounts the viewer follows, newest first
   * so a fresh post from anyone reaches everyone's feed immediately.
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

    const [items, total] = await this.postRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.user', 'u')
      .leftJoinAndSelect('p.originalPost', 'op')
      .leftJoinAndSelect('op.user', 'ou')
      .where(
        '(p.visibility = :publicVis) OR (p.user_id IN (:...ids) AND p.visibility IN (:...followVis))',
        { publicVis: 'public', ids: followingIds, followVis: ['public', 'followers'] },
      )
      .andWhere('p.deleted_at IS NULL')
      .orderBy('p.createdAt', 'DESC')
      .addOrderBy('p.feedScore', 'DESC')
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
      .leftJoinAndSelect('p.originalPost', 'op')
      .leftJoinAndSelect('op.user', 'ou')
      .where('p.visibility = :vis', { vis: 'public' })
      .andWhere('p.deleted_at IS NULL')
      // Recency-first so freshly created posts surface immediately; feedScore only breaks ties among same-time posts
      .orderBy('p.createdAt', 'DESC')
      .addOrderBy('p.feedScore', 'DESC')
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
      .leftJoinAndSelect('p.originalPost', 'op')
      .leftJoinAndSelect('op.user', 'ou')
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
