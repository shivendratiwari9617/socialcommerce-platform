import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { BullModule } from '@nestjs/bullmq';
import { StoriesController } from './stories.controller';
import { StoriesService } from './stories.service';
import { Story, StoryView, StoryLike } from '../../database/entities/story.entity';
import { Follow } from '../../database/entities/social.entity';
import { AuditModule } from '../../common/audit/audit.module';
import { StorageModule } from '../../common/storage/storage.module';
import { AuthModule } from '../auth/auth.module';
import { MessagingModule } from '../messaging/messaging.module';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

@Module({
  imports: [
    TypeOrmModule.forFeature([Story, StoryView, StoryLike, Follow]),
    MulterModule.register({ storage: memoryStorage() }),
    BullModule.registerQueue({ name: 'notifications' }),
    AuditModule,
    StorageModule,
    AuthModule,
    MessagingModule,
  ],
  controllers: [StoriesController],
  providers: [StoriesService],
})
export class StoriesModule {}
