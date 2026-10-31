import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';
import { User } from '../../database/entities/user.entity';
import { Post, Hashtag } from '../../database/entities/post.entity';
import { BusinessProfile } from '../../database/entities/commerce.entity';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [TypeOrmModule.forFeature([User, Post, Hashtag, BusinessProfile]), AuthModule],
  controllers: [SearchController],
  providers: [SearchService],
})
export class SearchModule {}
