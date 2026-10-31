import { Controller, Get, Post, Patch, Delete, Param, Body, UseGuards, Req, Ip, ParseUUIDPipe, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../../database/entities/user.entity';
import { ScheduledPostsService } from './scheduled-posts.service';
import { CreateScheduledPostDto, UpdateScheduledPostDto } from './dto/scheduled-post.dto';

@ApiTags('Scheduled posts')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('scheduled-posts')
export class ScheduledPostsController {
  constructor(private readonly service: ScheduledPostsService) {}

  @Get()
  @ApiOperation({ summary: 'Your drafts and scheduled posts' })
  list(@Req() req: any) {
    return this.service.list(req.user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Save a draft, or schedule a post (Pro) by giving scheduledAt' })
  create(@Body() dto: CreateScheduledPostDto, @Req() req: any, @Ip() ip: string) {
    return this.service.create(req.user.id, dto, ip);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit a draft or scheduled post; scheduledAt null makes it a draft' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateScheduledPostDto, @Req() req: any, @Ip() ip: string) {
    return this.service.update(id, req.user.id, dto, ip);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a draft or scheduled post' })
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: any, @Ip() ip: string) {
    await this.service.remove(id, req.user.id, ip);
    return { deleted: true };
  }

  @Post(':id/publish')
  @ApiOperation({ summary: 'Publish a draft or scheduled post right now' })
  publish(@Param('id', ParseUUIDPipe) id: string, @Req() req: any, @Ip() ip: string) {
    return this.service.publishNow(id, req.user.id, ip);
  }

  @Post('admin/run-due')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Publish everything that is due now (admin only)' })
  runDue() {
    return this.service.runDue();
  }
}
