import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { BullModule } from '@nestjs/bullmq';

import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';
import { PostsFeedProcessor } from './posts-feed.processor';
import { Post, PostMedia, Hashtag, PostHashtag } from '../../database/entities/post.entity';
import { Follow } from '../../database/entities/social.entity';
import { Block } from '../../database/entities/moderation.entity';
import { BusinessProfile, Product } from '../../database/entities/commerce.entity';
import { AuditModule } from '../../common/audit/audit.module';
import { StorageModule } from '../../common/storage/storage.module';
import { AuthModule } from '../auth/auth.module';
import { GrowthModule } from '../growth/growth.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Post, PostMedia, Hashtag, PostHashtag, Follow, Block, Product, BusinessProfile]),
    MulterModule.register({ storage: memoryStorage() }),
    BullModule.registerQueue({ name: 'posts' }, { name: 'notifications' }),
    AuditModule,
    StorageModule,
    AuthModule,
    GrowthModule,
  ],
  controllers: [PostsController],
  providers: [PostsService, PostsFeedProcessor],
  exports: [PostsService],
})
export class PostsModule {}
