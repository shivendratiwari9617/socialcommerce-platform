import { Controller, Get, Query, UseGuards, Req, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FeedService } from './feed.service';
import { PaginationDto } from '../../common/pagination/pagination.dto';

@ApiTags('Feed')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('feed')
export class FeedController {
  constructor(private readonly feedService: FeedService) {}

  @Get('home')
  @ApiOperation({ summary: 'Get ranked home feed (following + self)' })
  getHome(@Req() req: any, @Query() pagination: PaginationDto) {
    return this.feedService.getHomeFeed(req.user.id, pagination);
  }

  @Get('discover')
  @ApiOperation({ summary: 'Get discovery feed (trending public posts)' })
  getDiscover(@Query() pagination: PaginationDto) {
    return this.feedService.getDiscoveryFeed(pagination);
  }

  @Get('user/:userId')
  @ApiOperation({ summary: 'Get profile feed for a specific user' })
  getUserFeed(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Req() req: any,
    @Query() pagination: PaginationDto,
  ) {
    return this.feedService.getUserFeed(userId, req.user.id, pagination);
  }
}
