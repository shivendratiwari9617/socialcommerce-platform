import { Controller, Get, Post, Patch, Delete, Param, Body, UseGuards, Req, Ip, Query, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { IsString } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MessagingService } from './messaging.service';
import { PaginationDto } from '../../common/pagination/pagination.dto';

class SendMessageDto { @IsString() content: string; }
class EditMessageDto { @IsString() content: string; }
class StartConversationDto { @IsString() userId: string; }

@ApiTags('Messaging')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('messaging')
export class MessagingController {
  constructor(private readonly messagingService: MessagingService) {}

  @Get('conversations')
  @ApiOperation({ summary: 'List conversations for current user' })
  getConversations(@Req() req: any, @Query() pagination: PaginationDto) {
    return this.messagingService.getConversations(req.user.id, pagination);
  }

  @Post('conversations')
  @ApiOperation({ summary: 'Start or get a direct conversation' })
  startConversation(@Body() dto: StartConversationDto, @Req() req: any) {
    return this.messagingService.getOrCreateDirectConversation(req.user.id, dto.userId);
  }

  @Get('conversations/:id/messages')
  @ApiOperation({ summary: 'Get messages in a conversation' })
  getMessages(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
    @Query() pagination: PaginationDto,
  ) {
    return this.messagingService.getMessages(id, req.user.id, pagination);
  }

  @Post('conversations/:id/messages')
  @ApiOperation({ summary: 'Send a message (REST fallback; prefer WebSocket)' })
  sendMessage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
    @Req() req: any,
    @Ip() ip: string,
  ) {
    return this.messagingService.sendMessage(id, req.user.id, dto.content, 'text', ip);
  }

  @Post('conversations/:id/read')
  @ApiOperation({ summary: 'Mark conversation as read' })
  markRead(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.messagingService.markRead(id, req.user.id);
  }

  @Patch('conversations/:id/messages/:messageId')
  @ApiOperation({ summary: 'Edit own message (REST fallback; prefer WebSocket)' })
  editMessage(
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Body() dto: EditMessageDto,
    @Req() req: any,
    @Ip() ip: string,
  ) {
    return this.messagingService.editMessage(messageId, req.user.id, dto.content, ip);
  }

  @Delete('conversations/:id/messages/:messageId')
  @ApiOperation({ summary: 'Delete own message (REST fallback; prefer WebSocket)' })
  deleteMessage(
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Req() req: any,
    @Ip() ip: string,
  ) {
    return this.messagingService.deleteMessage(messageId, req.user.id, ip);
  }

  @Get('calls')
  @ApiOperation({ summary: 'Get call history for current user' })
  getCallHistory(@Req() req: any, @Query() pagination: PaginationDto) {
    return this.messagingService.getCallHistory(req.user.id, pagination);
  }
}
