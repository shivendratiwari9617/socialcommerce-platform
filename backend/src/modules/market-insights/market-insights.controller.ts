import {
  Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, Req, Res, Ip, ParseUUIDPipe, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiHeader } from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../../database/entities/user.entity';
import { MarketInsightsService } from './market-insights.service';
import { ApiKeyGuard } from './api-key.guard';
import { ConsentDto, ReportQueryDto, CreateApiKeyDto, CreateSubscriptionDto } from './dto/market-insights.dto';

@ApiTags('Market insights')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('market-insights')
export class MarketInsightsController {
  constructor(private readonly service: MarketInsightsService) {}

  // ── Consent (any member) ──

  @Get('consent')
  @ApiOperation({ summary: 'Whether your activity may be included in anonymised market reports' })
  consent(@Req() req: any) {
    return this.service.getConsent(req.user.id);
  }

  @Put('consent')
  @ApiOperation({ summary: 'Opt in or out of anonymised market reports (off by default, effective immediately)' })
  setConsent(@Body() dto: ConsentDto, @Req() req: any, @Ip() ip: string) {
    return this.service.setConsent(req.user.id, dto.granted, ip);
  }

  // ── Reports (business accounts and admins) ──

  @Get('meta')
  @ApiOperation({ summary: 'Report settings and whether you can use market insights' })
  meta(@Req() req: any) {
    return this.service.meta(req.user);
  }

  @Get('commerce')
  @ApiOperation({ summary: 'Sales by business category or city, with trend (add format=csv to download)' })
  async commerce(@Query() q: ReportQueryDto, @Req() req: any, @Res() res: Response, @Ip() ip: string) {
    this.service.assertAnalyst(req.user);
    const report = await this.service.commerceReport(q);
    await this.service.logExport(req.user, 'commerce', q.format, 'session', ip);
    this.service.respond(res, report, q.format);
  }

  @Get('hashtags')
  @ApiOperation({ summary: 'Trending hashtags, optionally for one city (add format=csv to download)' })
  async hashtags(@Query() q: ReportQueryDto, @Req() req: any, @Res() res: Response, @Ip() ip: string) {
    this.service.assertAnalyst(req.user);
    const report = await this.service.hashtagReport(q);
    await this.service.logExport(req.user, 'hashtags', q.format, 'session', ip);
    this.service.respond(res, report, q.format);
  }

  // ── API keys ──

  @Get('api-keys')
  @ApiOperation({ summary: 'Your active API keys' })
  keys(@Req() req: any) {
    this.service.assertAnalyst(req.user);
    return this.service.listKeys(req.user.id);
  }

  @Post('api-keys')
  @ApiOperation({ summary: 'Create an API key (the full key is shown once)' })
  createKey(@Body() dto: CreateApiKeyDto, @Req() req: any, @Ip() ip: string) {
    this.service.assertAnalyst(req.user);
    return this.service.createKey(req.user, dto.name, ip);
  }

  @Delete('api-keys/:id')
  @ApiOperation({ summary: 'Revoke an API key' })
  revokeKey(@Param('id', ParseUUIDPipe) id: string, @Req() req: any, @Ip() ip: string) {
    return this.service.revokeKey(req.user.id, id, ip);
  }

  // ── Scheduled delivery ──

  @Get('subscriptions')
  @ApiOperation({ summary: 'Your emailed reports' })
  subscriptions(@Req() req: any) {
    this.service.assertAnalyst(req.user);
    return this.service.listSubscriptions(req.user.id);
  }

  @Post('subscriptions')
  @ApiOperation({ summary: 'Email yourself a report every week or month' })
  subscribe(@Body() dto: CreateSubscriptionDto, @Req() req: any) {
    this.service.assertAnalyst(req.user);
    return this.service.createSubscription(req.user, dto);
  }

  @Post('subscriptions/run-due')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Admin: send every due report now (the scheduler does this hourly)' })
  runDue() {
    return this.service.runDue();
  }

  @Post('subscriptions/:id/send')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Email one of your reports now' })
  sendNow(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.service.sendNow(req.user, id);
  }

  @Delete('subscriptions/:id')
  @ApiOperation({ summary: 'Stop an emailed report' })
  unsubscribe(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.service.removeSubscription(req.user.id, id);
  }
}

// Same reports for programs, authenticated with an API key instead of a login
@ApiTags('Market insights API')
@ApiHeader({ name: 'X-API-Key', required: true })
@UseGuards(ApiKeyGuard)
@Controller('market-insights/v1')
export class MarketInsightsApiController {
  constructor(private readonly service: MarketInsightsService) {}

  @Get('commerce')
  @ApiOperation({ summary: 'Sales by business category or city' })
  async commerce(@Query() q: ReportQueryDto, @Req() req: any, @Res() res: Response, @Ip() ip: string) {
    const report = await this.service.commerceReport(q);
    await this.service.logExport(req.user, 'commerce', q.format, 'api_key', ip);
    this.service.respond(res, report, q.format);
  }

  @Get('hashtags')
  @ApiOperation({ summary: 'Trending hashtags' })
  async hashtags(@Query() q: ReportQueryDto, @Req() req: any, @Res() res: Response, @Ip() ip: string) {
    const report = await this.service.hashtagReport(q);
    await this.service.logExport(req.user, 'hashtags', q.format, 'api_key', ip);
    this.service.respond(res, report, q.format);
  }
}
