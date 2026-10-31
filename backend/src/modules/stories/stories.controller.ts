import {
  Controller, Post, Get, Delete, Param, Body, UseGuards, Req, Ip,
  UploadedFile, UseInterceptors, ParseUUIDPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiConsumes } from '@nestjs/swagger';
import { IsOptional, IsString, IsArray } from 'class-validator';
import { Transform } from 'class-transformer';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { StoriesService } from './stories.service';

class CreateStoryDto {
  @IsOptional() @IsString() caption?: string;

  // Sent as a JSON-stringified array in multipart form data
  @IsOptional()
  @Transform(({ value }) => {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
      try { return JSON.parse(value); } catch { return []; }
    }
    return [];
  })
  @IsArray()
  @IsString({ each: true })
  taggedUserIds?: string[];
}

class ReplyStoryDto {
  @IsString() content: string;
}

@ApiTags('Stories')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('stories')
export class StoriesController {
  constructor(private readonly storiesService: StoriesService) {}

  @Post()
  @ApiOperation({ summary: 'Create a story (24-hour ephemeral)' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('media', { limits: { fileSize: 50 * 1024 * 1024 } }))
  create(
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: CreateStoryDto,
    @Req() req: any,
    @Ip() ip: string,
  ) {
    return this.storiesService.create(req.user.id, file, dto.caption ?? null, dto.taggedUserIds, ip);
  }

  @Get('feed')
  @ApiOperation({ summary: 'Get stories from followed accounts' })
  getFeed(@Req() req: any) {
    return this.storiesService.getFeedStories(req.user.id);
  }

  @Get('user/:userId')
  @ApiOperation({ summary: 'Get active stories for a specific user' })
  getUserStories(@Param('userId', ParseUUIDPipe) userId: string, @Req() req: any) {
    return this.storiesService.getStoriesForUser(req.user.id, userId);
  }

  @Post(':id/view')
  @ApiOperation({ summary: 'Record a story view' })
  view(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.storiesService.recordView(id, req.user.id);
  }

  @Post(':id/like')
  @ApiOperation({ summary: 'Like a story' })
  like(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.storiesService.likeStory(id, req.user.id);
  }

  @Delete(':id/like')
  @ApiOperation({ summary: 'Unlike a story' })
  unlike(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.storiesService.unlikeStory(id, req.user.id);
  }

  @Post(':id/reply')
  @ApiOperation({ summary: 'Reply to a story via direct message' })
  reply(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplyStoryDto,
    @Req() req: any,
    @Ip() ip: string,
  ) {
    return this.storiesService.replyToStory(id, req.user.id, dto.content, ip);
  }
}
