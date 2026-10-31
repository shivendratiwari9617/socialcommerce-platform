import { Controller, Get, Patch, Query, UseGuards, Req, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { NotificationsService } from './notifications.service';
import { PaginationDto } from '../../common/pagination/pagination.dto';

@ApiTags('Notifications')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Get notifications for current user' })
  get(@Req() req: any, @Query() pagination: PaginationDto) {
    return this.notifService.getForUser(req.user.id, pagination);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Get count of unread notifications' })
  unreadCount(@Req() req: any) {
    return this.notifService.getUnreadCount(req.user.id);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark a notification as read' })
  markRead(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.notifService.markRead(id, req.user.id);
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Mark all notifications as read' })
  markAllRead(@Req() req: any) {
    return this.notifService.markAllRead(req.user.id);
  }
}
