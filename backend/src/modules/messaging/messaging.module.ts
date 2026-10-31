import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { MessagingGateway } from './messaging.gateway';
import { MessagingController } from './messaging.controller';
import { MessagingService } from './messaging.service';
import { Conversation, ConversationParticipant, Message, Call } from '../../database/entities/messaging.entity';
import { Story } from '../../database/entities/story.entity';
import { Post, PostMedia } from '../../database/entities/post.entity';
import { AuditModule } from '../../common/audit/audit.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Conversation, ConversationParticipant, Message, Call, Story, Post, PostMedia]),
    BullModule.registerQueue({ name: 'notifications' }),
    AuditModule,
    AuthModule,
  ],
  controllers: [MessagingController],
  providers: [MessagingService, MessagingGateway],
  exports: [MessagingService, MessagingGateway],
})
export class MessagingModule {}
