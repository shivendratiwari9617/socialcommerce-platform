import { Controller, Get, Post, Put, Delete, Param, Body, Query, Req, Ip, UseGuards, ParseUUIDPipe, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DealsService } from './deals.service';
import { LoyaltyService } from './loyalty.service';
import { AffiliateService } from './affiliate.service';
import { DealDto, ProgrammeDto, CreateLinkDto, LimitQueryDto } from './dto/growth.dto';

@ApiTags('Growth')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('growth')
export class GrowthController {
  constructor(
    private readonly deals: DealsService,
    private readonly loyalty: LoyaltyService,
    private readonly affiliate: AffiliateService,
  ) {}

  // ── Flash deals ──

  @Get('deals')
  @ApiOperation({ summary: 'Flash deals running now' })
  activeDeals(@Query() q: LimitQueryDto) {
    return this.deals.listActive(q.limit ?? 24);
  }

  @Put('deals/:productId')
  @ApiOperation({ summary: 'Put one of your products on a flash deal (5 minutes to 14 days)' })
  setDeal(@Param('productId', ParseUUIDPipe) productId: string, @Body() dto: DealDto, @Req() req: any, @Ip() ip: string) {
    return this.deals.setDeal(req.user.id, productId, dto, ip);
  }

  @Delete('deals/:productId')
  @ApiOperation({ summary: 'End a flash deal now' })
  clearDeal(@Param('productId', ParseUUIDPipe) productId: string, @Req() req: any, @Ip() ip: string) {
    return this.deals.clearDeal(req.user.id, productId, ip);
  }

  // ── Loyalty ──

  @Get('loyalty')
  @ApiOperation({ summary: 'Your points, tier, badges and recent activity' })
  loyaltySummary(@Req() req: any) {
    return this.loyalty.getSummary(req.user.id);
  }

  // ── Affiliate ──

  @Get('affiliate/programme')
  @ApiOperation({ summary: 'Your business affiliate programme settings' })
  programme(@Req() req: any) {
    return this.affiliate.getProgramme(req.user.id);
  }

  @Put('affiliate/programme')
  @ApiOperation({ summary: 'Set the percentage you pay creators for sales they drive (0 turns it off)' })
  setProgramme(@Body() dto: ProgrammeDto, @Req() req: any) {
    return this.affiliate.setProgramme(req.user.id, dto.ratePercent);
  }

  @Get('affiliate/products')
  @ApiOperation({ summary: 'Products you can promote for a commission' })
  programmeProducts(@Query() q: LimitQueryDto, @Req() req: any) {
    return this.affiliate.listProgrammeProducts(req.user.id, q.limit ?? 24);
  }

  @Get('taggable-products')
  @ApiOperation({ summary: 'Products you can tag in a post: your own and affiliate-programme products' })
  taggable(@Req() req: any) {
    return this.affiliate.taggableProducts(req.user.id);
  }

  @Get('affiliate/links')
  @ApiOperation({ summary: 'Your affiliate links with clicks and earnings' })
  links(@Req() req: any) {
    return this.affiliate.listLinks(req.user.id);
  }

  @Post('affiliate/links')
  @ApiOperation({ summary: 'Get your tracked link for a product' })
  createLink(@Body() dto: CreateLinkDto, @Req() req: any) {
    return this.affiliate.createLink(req.user.id, dto.productId);
  }

  @Get('affiliate/earnings')
  @ApiOperation({ summary: 'Your affiliate totals' })
  earnings(@Req() req: any) {
    return this.affiliate.earnings(req.user.id);
  }

  @Post('affiliate/visit/:code')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resolve a shared link and count the visit' })
  visit(@Param('code') code: string, @Req() req: any) {
    return this.affiliate.visit(req.user.id, code.slice(0, 16));
  }
}
