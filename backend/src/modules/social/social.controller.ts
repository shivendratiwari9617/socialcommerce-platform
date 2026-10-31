import {
  Controller, Post, Patch, Delete, Get, Param, Body, UseGuards, Req, Ip, Query, ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsOptional, IsString, ArrayMinSize } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SocialService } from './social.service';
import { PaginationDto } from '../../common/pagination/pagination.dto';

class AddCommentDto {
  @IsString() content: string;
  @ApiPropertyOptional() @IsOptional() @IsString() parentId?: string;
}

class EditCommentDto {
  @IsString() content: string;
}

class SharePostDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  recipientIds: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  message?: string;
}

@ApiTags('Social')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('social')
export class SocialController {
  constructor(private readonly socialService: SocialService) {}

  @Post('follow/:userId')
  @ApiOperation({ summary: 'Follow a user' })
  follow(@Param('userId', ParseUUIDPipe) userId: string, @Req() req: any, @Ip() ip: string) {
    return this.socialService.follow(req.user.id, userId, ip);
  }

  @Delete('follow/:userId')
  @ApiOperation({ summary: 'Unfollow a user' })
  unfollow(@Param('userId', ParseUUIDPipe) userId: string, @Req() req: any, @Ip() ip: string) {
    return this.socialService.unfollow(req.user.id, userId, ip);
  }

  @Get('followers/:userId')
  @ApiOperation({ summary: 'Get followers of a user' })
  getFollowers(@Param('userId', ParseUUIDPipe) userId: string, @Query() pagination: PaginationDto) {
    return this.socialService.getFollowers(userId, pagination);
  }

  @Get('following/:userId')
  @ApiOperation({ summary: 'Get accounts a user follows' })
  getFollowing(@Param('userId', ParseUUIDPipe) userId: string, @Query() pagination: PaginationDto) {
    return this.socialService.getFollowing(userId, pagination);
  }

  @Get('connection-requests')
  @ApiOperation({ summary: 'Get pending connection requests awaiting your approval' })
  getConnectionRequests(@Req() req: any, @Query() pagination: PaginationDto) {
    return this.socialService.getConnectionRequests(req.user.id, pagination);
  }

  @Post('connections/:userId/request')
  @ApiOperation({ summary: 'Request a connection with a mutual follower' })
  requestConnection(@Param('userId', ParseUUIDPipe) userId: string, @Req() req: any, @Ip() ip: string) {
    return this.socialService.requestConnection(req.user.id, userId, ip);
  }

  @Post('connections/:userId/accept')
  @ApiOperation({ summary: 'Accept a pending connection request' })
  acceptConnectionRequest(@Param('userId', ParseUUIDPipe) userId: string, @Req() req: any, @Ip() ip: string) {
    return this.socialService.acceptConnectionRequest(req.user.id, userId, ip);
  }

  @Delete('connections/:userId')
  @ApiOperation({ summary: 'Decline a pending connection request' })
  declineConnectionRequest(@Param('userId', ParseUUIDPipe) userId: string, @Req() req: any, @Ip() ip: string) {
    return this.socialService.declineConnectionRequest(req.user.id, userId, ip);
  }

  @Post('like/:postId')
  @ApiOperation({ summary: 'Like a post' })
  likePost(@Param('postId', ParseUUIDPipe) postId: string, @Req() req: any, @Ip() ip: string) {
    return this.socialService.likePost(req.user.id, postId, ip);
  }

  @Delete('like/:postId')
  @ApiOperation({ summary: 'Unlike a post' })
  unlikePost(@Param('postId', ParseUUIDPipe) postId: string, @Req() req: any, @Ip() ip: string) {
    return this.socialService.unlikePost(req.user.id, postId, ip);
  }

  @Post('comment/:postId')
  @ApiOperation({ summary: 'Add a comment to a post' })
  addComment(
    @Param('postId', ParseUUIDPipe) postId: string,
    @Body() dto: AddCommentDto,
    @Req() req: any,
    @Ip() ip: string,
  ) {
    return this.socialService.addComment(req.user.id, postId, dto.content, dto.parentId ?? null, ip);
  }

  @Get('comments/:postId')
  @ApiOperation({ summary: 'Get comments for a post' })
  getComments(@Param('postId', ParseUUIDPipe) postId: string, @Query() pagination: PaginationDto) {
    return this.socialService.getComments(postId, pagination);
  }

  @Get('comments/:commentId/replies')
  @ApiOperation({ summary: 'Get replies to a comment' })
  getReplies(@Param('commentId', ParseUUIDPipe) commentId: string, @Query() pagination: PaginationDto) {
    return this.socialService.getReplies(commentId, pagination);
  }

  @Patch('comment/:commentId')
  @ApiOperation({ summary: 'Edit own comment' })
  editComment(
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Body() dto: EditCommentDto,
    @Req() req: any,
    @Ip() ip: string,
  ) {
    return this.socialService.editComment(req.user.id, commentId, dto.content, ip);
  }

  @Delete('comment/:commentId')
  @ApiOperation({ summary: 'Delete own comment' })
  deleteComment(@Param('commentId', ParseUUIDPipe) commentId: string, @Req() req: any, @Ip() ip: string) {
    return this.socialService.deleteComment(req.user.id, commentId, ip);
  }

  @Post('save/:postId')
  @ApiOperation({ summary: 'Save a post' })
  savePost(@Param('postId', ParseUUIDPipe) postId: string, @Req() req: any, @Ip() ip: string) {
    return this.socialService.savePost(req.user.id, postId, ip);
  }

  @Delete('save/:postId')
  @ApiOperation({ summary: 'Unsave a post' })
  unsavePost(@Param('postId', ParseUUIDPipe) postId: string, @Req() req: any, @Ip() ip: string) {
    return this.socialService.unsavePost(req.user.id, postId, ip);
  }

  @Get('saved')
  @ApiOperation({ summary: 'Get current user\'s saved posts' })
  getSaved(@Req() req: any, @Query() pagination: PaginationDto) {
    return this.socialService.getSavedPosts(req.user.id, pagination);
  }

  @Post('share/:postId')
  @ApiOperation({ summary: 'Share a post with followers/following via DM' })
  sharePost(
    @Param('postId', ParseUUIDPipe) postId: string,
    @Body() dto: SharePostDto,
    @Req() req: any,
    @Ip() ip: string,
  ) {
    return this.socialService.sharePost(req.user.id, postId, dto.recipientIds, dto.message ?? null, ip);
  }
}
