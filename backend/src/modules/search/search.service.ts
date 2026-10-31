import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { User } from '../../database/entities/user.entity';
import { Post, Hashtag } from '../../database/entities/post.entity';
import { BusinessProfile } from '../../database/entities/commerce.entity';

@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Post) private readonly postRepo: Repository<Post>,
    @InjectRepository(Hashtag) private readonly hashtagRepo: Repository<Hashtag>,
    @InjectRepository(BusinessProfile) private readonly bizRepo: Repository<BusinessProfile>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Global search using PostgreSQL full-text search + trigram similarity.
   * Returns users, posts, hashtags, and businesses.
   */
  async search(query: string, limit = 20) {
    if (!query || query.trim().length < 2) return { users: [], posts: [], hashtags: [], businesses: [] };

    const q = query.trim().replace(/[%_]/g, '\\$&');

    const [users, posts, hashtags, businesses] = await Promise.all([
      this.searchUsers(q, limit),
      this.searchPosts(q, limit),
      this.searchHashtags(q, limit),
      this.searchBusinesses(q, limit),
    ]);

    return { users, posts, hashtags, businesses };
  }

  async searchUsers(query: string, limit = 20) {
    return this.dataSource.query(`
      SELECT id, username, display_name, avatar_url, followers_count, profile_type, is_private
      FROM users
      WHERE deleted_at IS NULL AND status = 'active'
        AND (
          username ILIKE $1
          OR display_name ILIKE $1
          OR similarity(username, $2) > 0.2
        )
      ORDER BY
        CASE WHEN username ILIKE $1 THEN 0 ELSE 1 END,
        followers_count DESC
      LIMIT $3
    `, [`%${query}%`, query, limit]);
  }

  async searchPosts(query: string, limit = 20) {
    return this.dataSource.query(`
      SELECT p.id, p.caption, p.type, p.likes_count, p.created_at,
             u.username, u.avatar_url
      FROM posts p
      JOIN users u ON u.id = p.user_id
      WHERE p.deleted_at IS NULL AND p.visibility = 'public'
        AND (
          p.caption ILIKE $1
          OR to_tsvector('english', COALESCE(p.caption, '')) @@ plainto_tsquery('english', $2)
        )
      ORDER BY p.created_at DESC
      LIMIT $3
    `, [`%${query}%`, query, limit]);
  }

  async searchHashtags(query: string, limit = 20) {
    return this.hashtagRepo
      .createQueryBuilder('h')
      .where('h.name ILIKE :q', { q: `%${query}%` })
      .orderBy('h.posts_count', 'DESC')
      .limit(limit)
      .getMany();
  }

  async searchBusinesses(query: string, limit = 20) {
    return this.dataSource.query(`
      SELECT b.id, b.business_name, b.category, b.logo_url, b.city, b.country, b.is_verified
      FROM business_profiles b
      WHERE b.deleted_at IS NULL
        AND (
          b.business_name ILIKE $1
          OR b.description ILIKE $1
          OR b.city ILIKE $1
        )
      ORDER BY b.is_verified DESC, b.total_orders DESC
      LIMIT $2
    `, [`%${query}%`, limit]);
  }

  async getPostsByHashtag(hashtag: string, page = 1, limit = 20) {
    return this.dataSource.query(`
      SELECT p.id, p.caption, p.type, p.likes_count, p.created_at, u.username, u.avatar_url
      FROM posts p
      JOIN post_hashtags ph ON ph.post_id = p.id
      JOIN hashtags h ON h.id = ph.hashtag_id AND h.name = $1
      JOIN users u ON u.id = p.user_id
      WHERE p.deleted_at IS NULL AND p.visibility = 'public'
      ORDER BY p.created_at DESC
      LIMIT $2 OFFSET $3
    `, [hashtag.toLowerCase(), limit, (page - 1) * limit]);
  }
}
