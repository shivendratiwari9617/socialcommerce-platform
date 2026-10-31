import { Injectable, NotFoundException, BadRequestException, ConflictException, HttpException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In, IsNull } from 'typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';

import { ScheduledPost, ScheduledPostStatus } from '../../database/entities/scheduled-post.entity';
import { User } from '../../database/entities/user.entity';
import { PostType, PostVisibility } from '../../database/entities/post.entity';
import { PostsService } from '../posts/posts.service';
import { AuditService } from '../../common/audit/audit.service';
import { isProUser } from '../auth/guards/pro.guard';
import { CreateScheduledPostDto, UpdateScheduledPostDto } from './dto/scheduled-post.dto';

const MAX_PENDING_PER_USER = 50;
const MIN_LEAD_MS = 30 * 1000;
const MAX_LEAD_MS = 365 * 24 * 60 * 60 * 1000;
const EDITABLE = [ScheduledPostStatus.DRAFT, ScheduledPostStatus.SCHEDULED, ScheduledPostStatus.FAILED];

@Injectable()
export class ScheduledPostsService {
  private readonly logger = new Logger(ScheduledPostsService.name);

  constructor(
    @InjectRepository(ScheduledPost) private readonly repo: Repository<ScheduledPost>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly postsService: PostsService,
    private readonly audit: AuditService,
  ) {}

  private async assertCanSchedule(userId: string) {
    const user = await this.userRepo.findOne({ where: { id: userId }, select: ['id', 'proUntil'] });
    if (!isProUser(user ?? undefined)) {
      throw new HttpException({ statusCode: 402, message: 'Scheduling posts needs a Pro subscription' }, 402);
    }
  }

  private parseFutureDate(value: string): Date {
    const when = new Date(value);
    const lead = when.getTime() - Date.now();
    if (Number.isNaN(lead) || lead < MIN_LEAD_MS) throw new BadRequestException('Choose a time in the future');
    if (lead > MAX_LEAD_MS) throw new BadRequestException('You can schedule at most one year ahead');
    return when;
  }

  async create(userId: string, dto: CreateScheduledPostDto, ipAddress: string) {
    const pending = await this.repo.count({ where: { userId, status: In(EDITABLE) } });
    if (pending >= MAX_PENDING_PER_USER) throw new ConflictException('You have too many drafts and scheduled posts. Remove some first');

    let scheduledAt: Date | null = null;
    if (dto.scheduledAt) {
      await this.assertCanSchedule(userId);
      scheduledAt = this.parseFutureDate(dto.scheduledAt);
    }
    const item = await this.repo.save(this.repo.create({
      userId, caption: dto.caption.trim(), visibility: dto.visibility ?? 'public',
      status: scheduledAt ? ScheduledPostStatus.SCHEDULED : ScheduledPostStatus.DRAFT,
      scheduledAt, publishedPostId: null, failureReason: null, createdBy: userId,
    }));
    await this.audit.log({ actorId: userId, action: scheduledAt ? 'SCHEDULE_POST' : 'SAVE_DRAFT', entityType: 'ScheduledPost', entityId: item.id, ipAddress });
    return item;
  }

  list(userId: string) {
    return this.repo.find({
      where: { userId, status: In([...EDITABLE, ScheduledPostStatus.PUBLISHING]) },
      order: { scheduledAt: { direction: 'ASC', nulls: 'LAST' }, createdAt: 'DESC' },
      take: 100,
    });
  }

  private async getOwned(id: string, userId: string): Promise<ScheduledPost> {
    const item = await this.repo.findOne({ where: { id, userId } });
    if (!item) throw new NotFoundException('Not found');
    return item;
  }

  async update(id: string, userId: string, dto: UpdateScheduledPostDto, ipAddress: string) {
    const item = await this.getOwned(id, userId);
    if (!EDITABLE.includes(item.status)) throw new ConflictException('This post can no longer be edited');

    if (dto.caption !== undefined) item.caption = dto.caption.trim();
    if (dto.visibility !== undefined) item.visibility = dto.visibility;
    if (dto.scheduledAt === null) {
      item.scheduledAt = null;
      item.status = ScheduledPostStatus.DRAFT;
    } else if (dto.scheduledAt !== undefined) {
      await this.assertCanSchedule(userId);
      item.scheduledAt = this.parseFutureDate(dto.scheduledAt);
      item.status = ScheduledPostStatus.SCHEDULED;
    }
    item.failureReason = null;
    item.updatedBy = userId;
    const saved = await this.repo.save(item);
    await this.audit.log({ actorId: userId, action: 'UPDATE_SCHEDULED_POST', entityType: 'ScheduledPost', entityId: id, ipAddress });
    return saved;
  }

  async remove(id: string, userId: string, ipAddress: string) {
    const item = await this.getOwned(id, userId);
    if (!EDITABLE.includes(item.status)) throw new ConflictException('This post can no longer be removed');
    await this.repo.softDelete({ id });
    await this.audit.log({ actorId: userId, action: 'DELETE_SCHEDULED_POST', entityType: 'ScheduledPost', entityId: id, ipAddress });
  }

  /** Claims the row first so a manual publish and the scheduler can never post it twice. */
  private async claim(id: string): Promise<boolean> {
    const res = await this.repo.update(
      { id, status: In(EDITABLE), deletedAt: IsNull() },
      { status: ScheduledPostStatus.PUBLISHING },
    );
    return (res.affected ?? 0) > 0;
  }

  private async publishClaimed(item: ScheduledPost, ipAddress: string) {
    try {
      const post = await this.postsService.create(
        { type: PostType.TEXT, caption: item.caption, visibility: item.visibility as PostVisibility } as any,
        item.userId, [], ipAddress,
      );
      await this.repo.update({ id: item.id }, { status: ScheduledPostStatus.PUBLISHED, publishedPostId: post.id, failureReason: null });
      return post;
    } catch (err) {
      await this.repo.update({ id: item.id }, { status: ScheduledPostStatus.FAILED, failureReason: String((err as Error).message).slice(0, 250) });
      throw err;
    }
  }

  async publishNow(id: string, userId: string, ipAddress: string) {
    const item = await this.getOwned(id, userId);
    if (!(await this.claim(id))) throw new ConflictException('This post is already being published');
    return this.publishClaimed(item, ipAddress);
  }

  /** Publishes everything that is due. Row locks make overlapping runs (API and worker) safe. */
  async runDue(): Promise<{ published: number; failed: number }> {
    // A crash between claiming and publishing would leave a row stuck; surface it so the owner can retry
    await this.repo.query(
      `UPDATE scheduled_posts SET status = 'failed', failure_reason = 'Publishing was interrupted, please try again'
       WHERE status = 'publishing' AND updated_at < now() - interval '10 minutes'`,
    );
    const claimed = await this.dataSource.transaction(async (manager) => {
      // UPDATE ... RETURNING comes back from the pg driver as [rows, affectedCount]
      const result = await manager.query(
        `UPDATE scheduled_posts SET status = 'publishing', updated_at = now()
         WHERE id IN (
           SELECT id FROM scheduled_posts
           WHERE status = 'scheduled' AND scheduled_at <= now() AND deleted_at IS NULL
           ORDER BY scheduled_at LIMIT 20 FOR UPDATE SKIP LOCKED
         ) RETURNING id, user_id AS "userId", caption, visibility`,
      );
      return (Array.isArray(result[0]) ? result[0] : result) as ScheduledPost[];
    });
    let published = 0;
    let failed = 0;
    for (const row of claimed) {
      try {
        await this.publishClaimed(row, '127.0.0.1');
        published++;
      } catch (err) {
        failed++;
        this.logger.warn(`Scheduled post ${row.id} failed: ${(err as Error).message}`);
      }
    }
    return { published, failed };
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async schedulerJob() {
    try {
      const { published, failed } = await this.runDue();
      if (published || failed) this.logger.log(`Scheduled posts published ${published}, failed ${failed}`);
    } catch (err) {
      this.logger.error(`Scheduler run failed: ${(err as Error).message}`);
    }
  }
}
