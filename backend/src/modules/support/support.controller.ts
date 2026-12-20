import { Controller, Get, Post, Param, Body, Query, Req, Ip, UseGuards, ParseUUIDPipe, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../../database/entities/user.entity';
import { SupportService } from './support.service';
import { CreateTicketDto, TicketMessageDto, StaffReplyDto, StaffListQueryDto } from './dto/support.dto';

@ApiTags('Support')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('support')
export class SupportController {
  constructor(private readonly support: SupportService) {}

  // ── Staff (admins and moderators). Declared first so "admin" is not read as a ticket id ──

  @Get('admin/tickets')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MODERATOR)
  @ApiOperation({ summary: 'Staff: tickets by status, priority accounts first' })
  all(@Query() q: StaffListQueryDto) {
    return this.support.listAll(q.status);
  }

  @Get('admin/tickets/:id')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MODERATOR)
  @ApiOperation({ summary: 'Staff: one ticket with its messages' })
  one(@Param('id', ParseUUIDPipe) id: string) {
    return this.support.getAny(id);
  }

  @Post('admin/tickets/:id/reply')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MODERATOR)
  @ApiOperation({ summary: 'Staff: reply and set the ticket to pending or solved' })
  staffReply(@Param('id', ParseUUIDPipe) id: string, @Body() dto: StaffReplyDto, @Req() req: any, @Ip() ip: string) {
    return this.support.staffReply(req.user, id, dto.body, dto.status, ip);
  }

  // ── Members ──

  @Post('tickets')
  @ApiOperation({ summary: 'Open a support ticket. Pro and business accounts are answered first' })
  create(@Body() dto: CreateTicketDto, @Req() req: any, @Ip() ip: string) {
    return this.support.create(req.user, dto, ip);
  }

  @Get('tickets')
  @ApiOperation({ summary: 'Your tickets' })
  mine(@Req() req: any) {
    return this.support.listMine(req.user.id);
  }

  @Get('tickets/:id')
  @ApiOperation({ summary: 'One of your tickets with its messages' })
  getMine(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.support.getMine(req.user.id, id);
  }

  @Post('tickets/:id/messages')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Add a message to your ticket (reopens it if it was solved)' })
  reply(@Param('id', ParseUUIDPipe) id: string, @Body() dto: TicketMessageDto, @Req() req: any) {
    return this.support.reply(req.user.id, id, dto.body);
  }

  @Post('tickets/:id/close')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark your ticket as solved' })
  close(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.support.close(req.user.id, id);
  }
}
