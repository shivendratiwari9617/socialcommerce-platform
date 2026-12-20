import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { NotificationType } from '../../database/entities/notification.entity';

@Processor('notifications')
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(private readonly notifService: NotificationsService) {
    super();
  }

  async process(job: Job) {
    try {
      switch (job.name) {
        case 'follow':
          await this.notifService.create({
            recipientId: job.data.recipientId,
            actorId: job.data.actorId,
            type: NotificationType.FOLLOW,
            message: 'started following you',
            entityType: 'User',
            entityId: job.data.actorId,
          });
          break;

        case 'like':
          await this.notifService.create({
            recipientId: job.data.recipientId,
            actorId: job.data.actorId,
            type: NotificationType.LIKE,
            message: 'liked your post',
            entityType: 'Post',
            entityId: job.data.postId,
          });
          break;

        case 'comment':
          await this.notifService.create({
            recipientId: job.data.recipientId,
            actorId: job.data.actorId,
            type: NotificationType.COMMENT,
            message: 'commented on your post',
            entityType: 'Post',
            entityId: job.data.postId,
          });
          break;

        case 'comment_reply':
          await this.notifService.create({
            recipientId: job.data.recipientId,
            actorId: job.data.actorId,
            type: NotificationType.COMMENT_REPLY,
            message: 'replied to your comment',
            entityType: 'Post',
            entityId: job.data.postId,
          });
          break;

        case 'connection_request':
          await this.notifService.create({
            recipientId: job.data.recipientId,
            actorId: job.data.actorId,
            type: NotificationType.CONNECTION_REQUEST,
            message: 'wants to connect with you',
            entityType: 'User',
            entityId: job.data.actorId,
          });
          break;

        case 'connection_accepted':
          await this.notifService.create({
            recipientId: job.data.recipientId,
            actorId: job.data.actorId,
            type: NotificationType.CONNECTION_ACCEPTED,
            message: 'accepted your connection request',
            entityType: 'User',
            entityId: job.data.actorId,
          });
          break;

        case 'order_update':
          await this.notifService.create({
            recipientId: job.data.recipientId,
            actorId: job.data.actorId,
            type: NotificationType.ORDER_UPDATE,
            message: job.data.message,
            entityType: 'Order',
            entityId: job.data.orderId,
          });
          break;

        case 'booking_update':
          await this.notifService.create({
            recipientId: job.data.recipientId,
            actorId: job.data.actorId,
            type: NotificationType.BOOKING_UPDATE,
            message: job.data.message,
            entityType: 'Booking',
            entityId: job.data.bookingId,
          });
          break;

        case 'mention':
          await this.notifService.create({
            recipientId: job.data.recipientId,
            actorId: job.data.actorId,
            type: NotificationType.MENTION,
            message: job.data.entityType === 'Story' ? 'tagged you in a story' : 'tagged you in a post',
            entityType: job.data.entityType,
            entityId: job.data.entityId,
          });
          break;

        case 'post_share':
          await this.notifService.create({
            recipientId: job.data.recipientId,
            actorId: job.data.actorId,
            type: NotificationType.POST_SHARE,
            message: 'shared a post with you',
            entityType: 'Post',
            entityId: job.data.postId,
          });
          break;

        case 'tip':
          await this.notifService.create({
            recipientId: job.data.recipientId,
            actorId: job.data.actorId,
            type: NotificationType.SYSTEM,
            message: job.data.message,
            entityType: 'User',
            entityId: job.data.actorId,
          });
          break;

        case 'ad_review':
          await this.notifService.create({
            recipientId: job.data.recipientId,
            actorId: job.data.actorId,
            type: NotificationType.SYSTEM,
            message: job.data.message,
            entityType: 'AdCampaign',
            entityId: job.data.campaignId,
          });
          break;

        case 'support_reply':
          await this.notifService.create({
            recipientId: job.data.recipientId,
            actorId: job.data.actorId,
            type: NotificationType.SYSTEM,
            message: job.data.message,
            entityType: 'SupportTicket',
            entityId: job.data.ticketId,
          });
          break;

        case 'missed_call':
          await this.notifService.create({
            recipientId: job.data.recipientId,
            actorId: job.data.actorId,
            type: NotificationType.MISSED_CALL,
            message: job.data.callType === 'video' ? 'tried to video call you' : 'tried to call you',
            entityType: 'Call',
            entityId: job.data.callId,
          });
          break;

        default:
          this.logger.warn(`Unknown notification job: ${job.name}`);
      }
    } catch (err) {
      this.logger.error(`Notification job failed: ${job.name}`, err);
      throw err;
    }
  }
}
