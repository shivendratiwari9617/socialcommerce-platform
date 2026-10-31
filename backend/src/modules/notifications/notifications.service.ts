import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { Notification, NotificationType } from '../../database/entities/notification.entity';
import { PaginationDto, paginate } from '../../common/pagination/pagination.dto';

export const NOTIFICATION_CHANNEL = 'realtime:notification';

@Injectable()
export class NotificationsService implements OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly publisher: Redis;

  constructor(
    @InjectRepository(Notification)
    private readonly notifRepo: Repository<Notification>,
    config: ConfigService,
  ) {
    this.publisher = new Redis({
      host: config.get('REDIS_HOST', 'redis'),
      port: config.get<number>('REDIS_PORT', 6379),
      password: config.get('REDIS_PASSWORD') || undefined,
      lazyConnect: false,
    });
    this.publisher.on('error', (err) => this.logger.warn(`Redis publisher error: ${err.message}`));
  }

  async onModuleDestroy() {
    await this.publisher.quit().catch(() => undefined);
  }

  async create(params: {
    recipientId: string;
    actorId?: string;
    type: NotificationType;
    message: string;
    entityType?: string;
    entityId?: string;
  }): Promise<Notification> {
    const notif = this.notifRepo.create({
      recipientId: params.recipientId,
      actorId: params.actorId ?? null,
      type: params.type,
      message: params.message,
      entityType: params.entityType ?? null,
      entityId: params.entityId ?? null,
      createdBy: params.actorId ?? null,
    });
    const saved = await this.notifRepo.save(notif);

    // The API process owns the socket server; the worker has none, so hand off via Redis pub/sub.
    // Only whitelisted actor fields are sent — never the whole user row.
    const payload = await this.notifRepo.findOne({
      where: { id: saved.id },
      relations: ['actor'],
      select: {
        id: true, recipientId: true, actorId: true, type: true, message: true,
        entityType: true, entityId: true, isRead: true, createdAt: true,
        actor: { id: true, username: true, displayName: true, avatarUrl: true },
      },
    }).catch((err) => {
      this.logger.warn(`Loading notification payload failed: ${err.message}`);
      return null;
    });
    this.publisher
      .publish(NOTIFICATION_CHANNEL, JSON.stringify({ recipientId: params.recipientId, notification: payload ?? saved }))
      .catch((err) => this.logger.warn(`Realtime publish failed: ${err.message}`));

    return saved;
  }

  async getForUser(userId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.notifRepo.findAndCount({
      where: { recipientId: userId },
      relations: ['actor'],
      select: {
        id: true, recipientId: true, actorId: true, type: true, message: true,
        entityType: true, entityId: true, isRead: true, readAt: true, createdAt: true,
        actor: { id: true, username: true, displayName: true, avatarUrl: true },
      },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return paginate(items, total, page, limit);
  }

  async markRead(notificationId: string, userId: string): Promise<void> {
    await this.notifRepo.update(
      { id: notificationId, recipientId: userId },
      { isRead: true, readAt: new Date() },
    );
  }

  async markAllRead(userId: string): Promise<void> {
    await this.notifRepo.update({ recipientId: userId, isRead: false }, { isRead: true, readAt: new Date() });
  }

  async getUnreadCount(userId: string): Promise<number> {
    return this.notifRepo.count({ where: { recipientId: userId, isRead: false } });
  }
}
