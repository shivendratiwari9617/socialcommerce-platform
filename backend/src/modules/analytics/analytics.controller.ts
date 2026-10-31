import { Controller, Get, Param, Query, UseGuards, Req, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ProGuard } from '../auth/guards/pro.guard';
import { AnalyticsService } from './analytics.service';

@ApiTags('Analytics')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('business/:id/dashboard')
  @ApiOperation({ summary: 'Business analytics dashboard (views, engagement, sales)' })
  getDashboard(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
    @Query('days') days?: number,
  ) {
    return this.analyticsService.getBusinessDashboard(id, req.user.id, days ? Number(days) : 30);
  }

  @Get('me/insights')
  @UseGuards(ProGuard)
  @ApiOperation({ summary: 'Creator insights: reach, engagement, top posts, follower growth (Pro)' })
  getInsights(@Req() req: any, @Query('days') days?: number) {
    return this.analyticsService.getCreatorInsights(req.user.id, days ? Number(days) : 30);
  }

  @Get('me/top-posts')
  @ApiOperation({ summary: 'Get top performing posts for current user' })
  getTopPosts(@Req() req: any, @Query('limit') limit?: number) {
    return this.analyticsService.getTopPerformingPosts(req.user.id, limit ? Number(limit) : 10);
  }
}
