import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FeedController } from './feed.controller';
import { FeedService } from './feed.service';
import { Post, PostMedia } from '../../database/entities/post.entity';
import { Follow, Connection } from '../../database/entities/social.entity';
import { User } from '../../database/entities/user.entity';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [TypeOrmModule.forFeature([Post, PostMedia, Follow, Connection, User]), AuthModule],
  controllers: [FeedController],
  providers: [FeedService],
})
export class FeedModule {}
