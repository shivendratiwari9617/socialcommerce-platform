import {
  Controller, Get, Post, Patch, Param, Body, Query, UseGuards, Req, Ip, ParseUUIDPipe,
  UploadedFile, UseInterceptors, HttpCode, HttpStatus,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiConsumes } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { IdempotencyInterceptor } from '../../common/idempotency/idempotency.interceptor';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../../database/entities/user.entity';
import { AdsService } from './ads.service';
import { AdServingService } from './ad-serving.service';
import {
  CreateCampaignDto, UpdateCampaignDto, CampaignStatusDto, TopUpDto, ReviewDecisionDto,
} from './dto/ads.dto';

@ApiTags('Ads')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('ads')
export class AdsController {
  constructor(private readonly ads: AdsService, private readonly serving: AdServingService) {}

  // ── Advertiser: wallet and campaigns ──

  @Get('wallet')
  @ApiOperation({ summary: 'Your ad wallet balance' })
  wallet(@Req() req: any) {
    return this.ads.getWallet(req.user.id);
  }

  @Post('wallet/topup')
  @UseInterceptors(IdempotencyInterceptor)
  @ApiOperation({ summary: 'Add funds to your ad wallet (test mode credits without a card)' })
  topUp(@Body() dto: TopUpDto, @Req() req: any, @Ip() ip: string) {
    return this.ads.topUp(req.user.id, dto.amountUsd, ip);
  }

  @Get('campaigns')
  @ApiOperation({ summary: 'Your campaigns with live totals' })
  list(@Req() req: any) {
    return this.ads.listMine(req.user.id);
  }

  @Post('campaigns')
  @ApiOperation({ summary: 'Create a campaign; it runs after a moderator approves it' })
  create(@Body() dto: CreateCampaignDto, @Req() req: any, @Ip() ip: string) {
    return this.ads.create(req.user.id, dto, ip);
  }

  @Get('campaigns/:id')
  @ApiOperation({ summary: 'One of your campaigns' })
  getOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.ads.getOne(id, req.user.id);
  }

  @Patch('campaigns/:id')
  @ApiOperation({ summary: 'Edit budget, bid, targeting or creative (creative changes need review again)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCampaignDto, @Req() req: any, @Ip() ip: string) {
    return this.ads.update(id, req.user.id, dto, ip);
  }

  @Post('campaigns/:id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Pause or resume an approved campaign' })
  setStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CampaignStatusDto, @Req() req: any, @Ip() ip: string) {
    return this.ads.setStatus(id, req.user.id, dto.status, ip);
  }

  @Post('campaigns/:id/image')
  @ApiOperation({ summary: 'Upload the ad image (needs review again)' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: 10 * 1024 * 1024 } }))
  uploadImage(@Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File, @Req() req: any, @Ip() ip: string) {
    return this.ads.uploadImage(id, req.user.id, file, ip);
  }

  @Get('campaigns/:id/report')
  @ApiOperation({ summary: 'Impressions, clicks, spend and a daily breakdown' })
  report(@Param('id', ParseUUIDPipe) id: string, @Req() req: any, @Query('days') days?: number) {
    return this.ads.report(id, req.user.id, days ? Number(days) : 30);
  }

  // ── Viewer: serving and tracking ──

  @Get('serve')
  @ApiOperation({ summary: 'The ad to show in a feed, or null' })
  serve(@Req() req: any, @Query('placement') placement?: string) {
    return this.serving.serve(req.user, placement === 'discover' ? 'discover' : 'home');
  }

  @Post('impressions/:id/view')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Report that the served ad was seen' })
  view(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.serving.view(id, req.user.id);
  }

  @Post('impressions/:id/click')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Report a click and get the destination' })
  click(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.serving.click(id, req.user.id);
  }

  @Post('campaigns/:id/hide')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Stop seeing this ad' })
  hide(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.serving.hide(id, req.user.id);
  }

  // ── Review ──

  @Get('admin/review')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MODERATOR)
  @ApiOperation({ summary: 'Ads waiting for review (admins and moderators)' })
  pending() {
    return this.ads.listPendingReview();
  }

  @Post('admin/:id/review')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.MODERATOR)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve or reject an ad (admins and moderators)' })
  review(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewDecisionDto, @Req() req: any, @Ip() ip: string) {
    return this.ads.review(id, req.user.id, dto.decision, dto.note, ip);
  }
}
