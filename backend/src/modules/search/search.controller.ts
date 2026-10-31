import { Controller, Get, Query, UseGuards, Param } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { IsString, IsOptional, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SearchService } from './search.service';

class SearchQueryDto {
  @IsString() @MaxLength(128) q: string;
}

@ApiTags('Search')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @ApiOperation({ summary: 'Global search: users, posts, hashtags, businesses' })
  search(@Query('q') q: string, @Query('limit') limit?: number) {
    return this.searchService.search(q, limit ? Math.min(Number(limit), 50) : 20);
  }

  @Get('users')
  @ApiOperation({ summary: 'Search users only' })
  searchUsers(@Query('q') q: string) {
    return this.searchService.searchUsers(q);
  }

  @Get('posts')
  @ApiOperation({ summary: 'Search posts by caption' })
  searchPosts(@Query('q') q: string) {
    return this.searchService.searchPosts(q);
  }

  @Get('hashtags')
  @ApiOperation({ summary: 'Search hashtags' })
  searchHashtags(@Query('q') q: string) {
    return this.searchService.searchHashtags(q);
  }

  @Get('businesses')
  @ApiOperation({ summary: 'Search business profiles' })
  searchBusinesses(@Query('q') q: string) {
    return this.searchService.searchBusinesses(q);
  }

  @Get('hashtag/:tag/posts')
  @ApiOperation({ summary: 'Get posts for a specific hashtag' })
  getHashtagPosts(@Param('tag') tag: string, @Query('page') page?: number, @Query('limit') limit?: number) {
    return this.searchService.getPostsByHashtag(tag, page ? Number(page) : 1, limit ? Math.min(Number(limit), 100) : 20);
  }
}
