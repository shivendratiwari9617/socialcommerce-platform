import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Notification, NotificationType } from '../../database/entities/notification.entity';
import { PaginationDto, paginate } from '../../common/pagination/pagination.dto';
import { MessagingGateway } from '../messaging/messaging.gateway';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(Notification)
    private readonly notifRepo: Repository<Notification>,
    private readonly messagingGateway: MessagingGateway,
  ) {}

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

    // Push live over the existing /ws socket — the recipient's client joins `user:<id>` on connect
    this.messagingGateway.server.to(`user:${params.recipientId}`).emit('new_notification', saved);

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
