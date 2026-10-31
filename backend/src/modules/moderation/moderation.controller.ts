import { Controller, Post, Delete, Get, Param, Body, UseGuards, Req, Ip, Query, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../../database/entities/user.entity';
import { ModerationService } from './moderation.service';
import { ReportReason, ReportStatus } from '../../database/entities/moderation.entity';
import { PaginationDto } from '../../common/pagination/pagination.dto';

class ReportDto {
  @IsString() entityType: string;
  @IsString() entityId: string;
  @IsEnum(ReportReason) reason: ReportReason;
  @IsOptional() @IsString() description?: string;
}

class ReviewReportDto {
  @IsEnum(ReportStatus) status: ReportStatus;
  @IsOptional() @IsString() note?: string;
}

@ApiTags('Moderation')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('moderation')
export class ModerationController {
  constructor(private readonly moderationService: ModerationService) {}

  @Post('block/:userId')
  @ApiOperation({ summary: 'Block a user' })
  block(@Param('userId', ParseUUIDPipe) userId: string, @Req() req: any, @Ip() ip: string) {
    return this.moderationService.block(req.user.id, userId, ip);
  }

  @Delete('block/:userId')
  @ApiOperation({ summary: 'Unblock a user' })
  unblock(@Param('userId', ParseUUIDPipe) userId: string, @Req() req: any, @Ip() ip: string) {
    return this.moderationService.unblock(req.user.id, userId, ip);
  }

  @Post('mute/:userId')
  @ApiOperation({ summary: 'Mute a user' })
  mute(@Param('userId', ParseUUIDPipe) userId: string, @Req() req: any, @Ip() ip: string) {
    return this.moderationService.mute(req.user.id, userId, ip);
  }

  @Delete('mute/:userId')
  @ApiOperation({ summary: 'Unmute a user' })
  unmute(@Param('userId', ParseUUIDPipe) userId: string, @Req() req: any, @Ip() ip: string) {
    return this.moderationService.unmute(req.user.id, userId, ip);
  }

  @Post('report')
  @ApiOperation({ summary: 'Report content or user' })
  report(@Body() dto: ReportDto, @Req() req: any, @Ip() ip: string) {
    return this.moderationService.report(req.user.id, dto.entityType, dto.entityId, dto.reason, dto.description ?? null, ip);
  }

  @Get('queue')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MODERATOR)
  @ApiOperation({ summary: 'Get moderation queue (moderators/admins only)' })
  getQueue(@Query() pagination: PaginationDto) {
    return this.moderationService.getModerationQueue(pagination);
  }

  @Post('queue/:id/review')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MODERATOR)
  @ApiOperation({ summary: 'Review a report in the moderation queue (moderators/admins only)' })
  reviewReport(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewReportDto, @Req() req: any) {
    return this.moderationService.reviewReport(id, req.user.id, dto.status, dto.note ?? null);
  }
}
