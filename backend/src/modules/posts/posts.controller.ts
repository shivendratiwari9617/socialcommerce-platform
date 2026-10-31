import {
  Controller, Post, Get, Delete, Param, Body, UseGuards, Req,
  UploadedFiles, UseInterceptors, Ip, Query, ParseUUIDPipe,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiConsumes } from '@nestjs/swagger';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PostsService } from './posts.service';
import { CreatePostDto } from './dto/create-post.dto';
import { RepostDto } from './dto/repost.dto';
import { PaginationDto } from '../../common/pagination/pagination.dto';

@ApiTags('Posts')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('posts')
export class PostsController {
  constructor(private readonly postsService: PostsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new post' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('media', 10, { limits: { fileSize: 50 * 1024 * 1024 } }))
  create(
    @Body() dto: CreatePostDto,
    @UploadedFiles() files: Express.Multer.File[],
    @Req() req: any,
    @Ip() ip: string,
  ) {
    return this.postsService.create(dto, req.user.id, files || [], ip);
  }

  @Get('user/:userId')
  @ApiOperation({ summary: 'Get posts by user (paginated)' })
  getByUser(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Query() pagination: PaginationDto,
    @Req() req: any,
  ) {
    return this.postsService.findByUser(userId, pagination, req.user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get post by ID' })
  getPost(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.postsService.findById(id, req.user.id);
  }

  @Get(':id/media')
  @ApiOperation({ summary: 'Get media files for a post' })
  getMedia(@Param('id', ParseUUIDPipe) id: string) {
    return this.postsService.getMedia(id);
  }

  @Get(':id/products')
  @ApiOperation({ summary: 'Products tagged in a post (shoppable posts)' })
  getProducts(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.postsService.getTaggedProducts(id, req.user.id);
  }

  @Post(':id/repost')
  @ApiOperation({ summary: 'Repost a post, optionally adding your own thoughts \u2014 repost is global/public' })
  repost(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RepostDto,
    @Req() req: any,
    @Ip() ip: string,
  ) {
    return this.postsService.repost(id, req.user.id, dto.caption ?? null, ip);
  }

  @Post(':id/pin')
  @ApiOperation({ summary: 'Pin a post to your profile (1 for free accounts, 3 for Pro)' })
  pin(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.postsService.pin(id, req.user.id);
  }

  @Delete(':id/pin')
  @ApiOperation({ summary: 'Unpin a post' })
  async unpin(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    await this.postsService.unpin(id, req.user.id);
    return { pinned: false };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Soft-delete a post' })
  deletePost(@Param('id', ParseUUIDPipe) id: string, @Req() req: any, @Ip() ip: string) {
    return this.postsService.softDelete(id, req.user.id, ip);
  }
}
