import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { SocialController } from './social.controller';
import { SocialService } from './social.service';
import { Follow, Connection, Like, Comment, CommentLike, Save, Share } from '../../database/entities/social.entity';
import { Post } from '../../database/entities/post.entity';
import { User } from '../../database/entities/user.entity';
import { AuditModule } from '../../common/audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { MessagingModule } from '../messaging/messaging.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Follow, Connection, Like, Comment, CommentLike, Save, Share, Post, User]),
    BullModule.registerQueue({ name: 'notifications' }),
    AuditModule,
    AuthModule,
    MessagingModule,
  ],
  controllers: [SocialController],
  providers: [SocialService],
  exports: [SocialService],
})
export class SocialModule {}
