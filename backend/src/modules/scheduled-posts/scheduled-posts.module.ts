import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduledPostsController } from './scheduled-posts.controller';
import { ScheduledPostsService } from './scheduled-posts.service';
import { ScheduledPost } from '../../database/entities/scheduled-post.entity';
import { User } from '../../database/entities/user.entity';
import { PostsModule } from '../posts/posts.module';
import { AuditModule } from '../../common/audit/audit.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [TypeOrmModule.forFeature([ScheduledPost, User]), PostsModule, AuditModule, AuthModule],
  controllers: [ScheduledPostsController],
  providers: [ScheduledPostsService],
})
export class ScheduledPostsModule {}
