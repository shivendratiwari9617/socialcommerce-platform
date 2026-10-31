import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { BullModule } from '@nestjs/bullmq';

import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';
import { PostsFeedProcessor } from './posts-feed.processor';
import { Post, PostMedia, Hashtag, PostHashtag } from '../../database/entities/post.entity';
import { AuditModule } from '../../common/audit/audit.module';
import { StorageModule } from '../../common/storage/storage.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Post, PostMedia, Hashtag, PostHashtag]),
    MulterModule.register({ storage: memoryStorage() }),
    BullModule.registerQueue({ name: 'posts' }),
    AuditModule,
    StorageModule,
    AuthModule,
  ],
  controllers: [PostsController],
  providers: [PostsService, PostsFeedProcessor],
  exports: [PostsService],
})
export class PostsModule {}
