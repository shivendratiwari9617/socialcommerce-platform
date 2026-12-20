import { Injectable, Logger, ForbiddenException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In, SelectQueryBuilder } from 'typeorm';
import { Post, PostMedia } from '../../database/entities/post.entity';
import { Follow, Connection } from '../../database/entities/social.entity';
import { User } from '../../database/entities/user.entity';
import { PaginationDto, paginate, paginateCursor, encodeCursor, decodeCursor } from '../../common/pagination/pagination.dto';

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
   * Keyset paging: newest first, ties broken by id, resuming strictly after the last row the client saw.
   * Unlike offset paging, posts created while someone scrolls never cause repeats or gaps, and cost does not grow with depth.
   * Times are compared at millisecond precision, the same precision the cursor carries.
   */
  private async cursorPage(qb: SelectQueryBuilder<Post>, limit: number, cursor?: string) {
    const created = "date_trunc('milliseconds', p.created_at)";
    if (cursor) {
      const pos = decodeCursor(cursor);
      if (!pos) throw new BadRequestException('Invalid cursor');
      qb.andWhere(`(${created}, p.id) < (:cts::timestamptz, :cid::uuid)`, { cts: pos.createdAt.toISOString(), cid: pos.id });
    }
    const rows = await qb.orderBy(created, 'DESC').addOrderBy('p.id', 'DESC').limit(limit + 1).getMany();
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    await this.attachMedia(items);
    const last = items[items.length - 1];
    return paginateCursor(items, limit, hasMore && last ? encodeCursor(last.createdAt, last.id) : undefined);
  }

  /**
   * Home feed: the viewer's own posts plus public/followers-only posts from accounts they follow,
   * newest first. Public posts from everyone else live in the Discover feed.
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

    if (pagination.paging === 'cursor') {
      const qb = this.postRepo
        .createQueryBuilder('p')
        .leftJoinAndSelect('p.user', 'u')
        .leftJoinAndSelect('p.originalPost', 'op')
        .leftJoinAndSelect('op.user', 'ou')
        .where('p.user_id IN (:...ids) AND p.visibility IN (:...visibilities)', { ids: followingIds, visibilities: ['public', 'followers'] })
        .andWhere('p.deleted_at IS NULL');
      return this.cursorPage(qb, limit, pagination.cursor);
    }

    const [items, total] = await this.postRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.user', 'u')
      .leftJoinAndSelect('p.originalPost', 'op')
      .leftJoinAndSelect('op.user', 'ou')
      .where('p.user_id IN (:...ids) AND p.visibility IN (:...visibilities)', {
        ids: followingIds,
        visibilities: ['public', 'followers'],
      })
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
    if (pagination.paging === 'cursor') {
      const qb = this.postRepo
        .createQueryBuilder('p')
        .leftJoinAndSelect('p.user', 'u')
        .leftJoinAndSelect('p.originalPost', 'op')
        .leftJoinAndSelect('op.user', 'ou')
        .where('p.visibility = :vis', { vis: 'public' })
        .andWhere('p.deleted_at IS NULL');
      return this.cursorPage(qb, limit, pagination.cursor);
    }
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
      .orderBy('p.pinnedAt', 'DESC', 'NULLS LAST')
      .addOrderBy('p.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    await this.attachMedia(items);
    return paginate(items, total, page, limit);
  }
}
