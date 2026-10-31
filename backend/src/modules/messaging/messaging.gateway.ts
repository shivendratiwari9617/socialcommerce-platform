import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { MessagingService } from './messaging.service';
import { CallType } from '../../database/entities/messaging.entity';
import { NOTIFICATION_CHANNEL } from '../notifications/notifications.service';

@WebSocketGateway({
  namespace: '/ws',
  // engine.io HTTP path must stay under the nginx/vite "/ws/" proxy prefix, otherwise
  // the handshake request (which defaults to /socket.io/) never reaches this gateway.
  path: '/ws/socket.io/',
  cors: {
    origin: (process.env.FRONTEND_URL || 'http://localhost:3000').split(',').map((o) => o.trim()),
    credentials: true,
  },
})
export class MessagingGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy {
  @WebSocketServer() server: Server;
  private readonly logger = new Logger(MessagingGateway.name);
  private subscriber?: Redis;

  // userId → Set of socketIds
  private readonly userSockets = new Map<string, Set<string>>();

  constructor(
    private readonly messagingService: MessagingService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  // Runs only in the API process (the worker has no socket server), so only it relays notifications
  afterInit(server: Server) {
    this.subscriber = new Redis({
      host: this.config.get('REDIS_HOST', 'redis'),
      port: this.config.get<number>('REDIS_PORT', 6379),
      password: this.config.get('REDIS_PASSWORD') || undefined,
    });
    this.subscriber.on('error', (err) => this.logger.warn(`Redis subscriber error: ${err.message}`));
    this.subscriber.subscribe(NOTIFICATION_CHANNEL).catch((err) => this.logger.warn(`Subscribe failed: ${err.message}`));
    this.subscriber.on('message', (_channel, raw) => {
      try {
        const { recipientId, notification } = JSON.parse(raw);
        server.to(`user:${recipientId}`).emit('new_notification', notification);
      } catch (err) {
        this.logger.warn(`Bad notification payload: ${(err as Error).message}`);
      }
    });
  }

  async onModuleDestroy() {
    await this.subscriber?.quit().catch(() => undefined);
  }

  async handleConnection(client: Socket) {
    try {
      const token = client.handshake.auth?.token || client.handshake.headers?.authorization?.split(' ')[1];
      const payload = this.jwt.verify(token, { secret: this.config.get('JWT_SECRET') });
      client.data.userId = payload.sub;

      if (!this.userSockets.has(payload.sub)) this.userSockets.set(payload.sub, new Set());
      this.userSockets.get(payload.sub)!.add(client.id);

      client.join(`user:${payload.sub}`);
      this.logger.debug(`Client connected: ${client.id} (userId: ${payload.sub})`);
    } catch {
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    const userId = client.data.userId;
    if (userId) {
      this.userSockets.get(userId)?.delete(client.id);
    }
    this.logger.debug(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('join_conversation')
  handleJoinConversation(@MessageBody() data: { conversationId: string }, @ConnectedSocket() client: Socket) {
    client.join(`conversation:${data.conversationId}`);
    return { joined: data.conversationId };
  }

  @SubscribeMessage('send_message')
  async handleMessage(
    @MessageBody() data: { conversationId: string; content: string; type?: string },
    @ConnectedSocket() client: Socket,
  ) {
    const userId = client.data.userId;
    if (!userId) return;

    const message = await this.messagingService.sendMessage(
      data.conversationId, userId, data.content, data.type || 'text', client.handshake.address,
    );

    // Broadcast to all participants in the conversation room
    this.server.to(`conversation:${data.conversationId}`).emit('new_message', message);
    return message;
  }

  @SubscribeMessage('mark_read')
  async handleMarkRead(@MessageBody() data: { conversationId: string }, @ConnectedSocket() client: Socket) {
    await this.messagingService.markRead(data.conversationId, client.data.userId);
  }

  @SubscribeMessage('edit_message')
  async handleEditMessage(
    @MessageBody() data: { messageId: string; content: string },
    @ConnectedSocket() client: Socket,
  ) {
    const userId = client.data.userId;
    if (!userId) return;

    const message = await this.messagingService.editMessage(data.messageId, userId, data.content, client.handshake.address);
    this.server.to(`conversation:${message.conversationId}`).emit('message_edited', message);
    return message;
  }

  @SubscribeMessage('delete_message')
  async handleDeleteMessage(@MessageBody() data: { messageId: string }, @ConnectedSocket() client: Socket) {
    const userId = client.data.userId;
    if (!userId) return;

    const message = await this.messagingService.deleteMessage(data.messageId, userId, client.handshake.address);
    const payload = { id: message.id, conversationId: message.conversationId };
    this.server.to(`conversation:${message.conversationId}`).emit('message_deleted', payload);
    return payload;
  }

  // ── Voice/video call signaling (WebRTC) ────────────────────────────

  @SubscribeMessage('call_invite')
  async handleCallInvite(
    @MessageBody() data: { conversationId: string; calleeId: string; type: CallType },
    @ConnectedSocket() client: Socket,
  ) {
    const callerId = client.data.userId;
    if (!callerId) return;

    const call = await this.messagingService.initiateCall(data.conversationId, callerId, data.calleeId, data.type);
    this.server.to(`user:${data.calleeId}`).emit('incoming_call', { call, callerId });
    this.server.to(`user:${callerId}`).emit('call_initiated', { call });
    return call;
  }

  @SubscribeMessage('call_signal')
  handleCallSignal(
    @MessageBody() data: { callId: string; targetUserId: string; signal: any },
    @ConnectedSocket() client: Socket,
  ) {
    this.server.to(`user:${data.targetUserId}`).emit('call_signal', {
      callId: data.callId, from: client.data.userId, signal: data.signal,
    });
  }

  @SubscribeMessage('call_accept')
  async handleCallAccept(@MessageBody() data: { callId: string }, @ConnectedSocket() client: Socket) {
    const call = await this.messagingService.acceptCall(data.callId, client.data.userId);
    this.server.to(`user:${call.callerId}`).emit('call_accepted', { call });
    return call;
  }

  @SubscribeMessage('call_decline')
  async handleCallDecline(@MessageBody() data: { callId: string }, @ConnectedSocket() client: Socket) {
    const call = await this.messagingService.declineCall(data.callId, client.data.userId);
    this.server.to(`user:${call.callerId}`).emit('call_declined', { call });
    return call;
  }

  @SubscribeMessage('call_end')
  async handleCallEnd(@MessageBody() data: { callId: string }, @ConnectedSocket() client: Socket) {
    const userId = client.data.userId;
    const call = await this.messagingService.endCall(data.callId, userId);
    const otherUserId = call.callerId === userId ? call.calleeId : call.callerId;
    this.server.to(`user:${otherUserId}`).emit('call_ended', { call });
    return call;
  }

  /** Emit a notification to a specific user (called by notification service) */
  notifyUser(userId: string, event: string, payload: any) {
    this.server.to(`user:${userId}`).emit(event, payload);
  }
}
