import { Controller, Post, Get, Patch, Param, Body, UseGuards, UseInterceptors, Req, Ip, Query, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { IdempotencyInterceptor } from '../../common/idempotency/idempotency.interceptor';
import { CommerceService } from './commerce.service';
import { PaginationDto } from '../../common/pagination/pagination.dto';
import {
  CreateOrderDto, UpdateOrderStatusDto, CreateBookingDto, UpdateBookingStatusDto,
} from './dto/commerce.dto';

class CreateTipDto {
  @IsUUID() recipientId: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) @Max(500) amount: number;
  @IsOptional() @IsUUID() postId?: string;
}

@ApiTags('Commerce')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('commerce')
export class CommerceController {
  constructor(private readonly commerceService: CommerceService) {}

  @Get('config')
  @ApiOperation({ summary: 'Payments mode (mock or stripe) and the platform commission rate' })
  getConfig() {
    return this.commerceService.getPaymentsMode();
  }

  // ── Orders ──

  @Post('orders')
  @UseInterceptors(IdempotencyInterceptor)
  @ApiOperation({ summary: 'Create an order. Prices come from the catalogue, never from the request. Send an Idempotency-Key header to make retries safe' })
  createOrder(@Body() dto: CreateOrderDto, @Req() req: any, @Ip() ip: string) {
    return this.commerceService.createOrder(req.user.id, dto, ip);
  }

  @Post('orders/:id/confirm')
  @ApiOperation({ summary: 'Confirm payment of your own order (verified with Stripe when PAYMENTS_MODE=stripe)' })
  confirmOrder(@Param('id', ParseUUIDPipe) id: string, @Req() req: any, @Ip() ip: string) {
    return this.commerceService.confirmOrderPayment(id, req.user.id, ip);
  }

  @Get('orders/me')
  @ApiOperation({ summary: 'Get orders placed by current user' })
  getMyOrders(@Req() req: any, @Query() pagination: PaginationDto) {
    return this.commerceService.getOrdersByCustomer(req.user.id, pagination);
  }

  @Get('orders/business/:bizId')
  @ApiOperation({ summary: 'Get orders received by your business (owner only)' })
  getBizOrders(@Param('bizId', ParseUUIDPipe) bizId: string, @Req() req: any, @Query() pagination: PaginationDto) {
    return this.commerceService.getOrdersByBusiness(bizId, req.user.id, pagination);
  }

  @Get('orders/:id')
  @ApiOperation({ summary: 'Get one order (buyer or seller only)' })
  getOrder(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.commerceService.getOrder(id, req.user.id);
  }

  @Patch('orders/:id/status')
  @ApiOperation({ summary: 'Move an order forward (seller) or cancel it (buyer or seller, with refund if paid)' })
  updateOrderStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateOrderStatusDto, @Req() req: any, @Ip() ip: string) {
    return this.commerceService.updateOrderStatus(id, req.user.id, dto.status, ip);
  }

  // ── Bookings ──

  @Post('bookings')
  @UseInterceptors(IdempotencyInterceptor)
  @ApiOperation({ summary: 'Book a service' })
  createBooking(@Body() dto: CreateBookingDto, @Req() req: any, @Ip() ip: string) {
    return this.commerceService.createBooking(req.user.id, dto, ip);
  }

  @Get('bookings/me')
  @ApiOperation({ summary: 'Get bookings made by current user' })
  getMyBookings(@Req() req: any, @Query() pagination: PaginationDto) {
    return this.commerceService.getBookingsByCustomer(req.user.id, pagination);
  }

  @Get('bookings/business/:bizId')
  @ApiOperation({ summary: 'Get bookings received by your business (owner only)' })
  getBizBookings(@Param('bizId', ParseUUIDPipe) bizId: string, @Req() req: any, @Query() pagination: PaginationDto) {
    return this.commerceService.getBookingsByBusiness(bizId, req.user.id, pagination);
  }

  @Patch('bookings/:id/status')
  @ApiOperation({ summary: 'Confirm, complete or cancel a booking' })
  updateBookingStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBookingStatusDto, @Req() req: any, @Ip() ip: string) {
    return this.commerceService.updateBookingStatus(id, req.user.id, dto.status, ip);
  }

  // ── Money ──

  @Get('transactions')
  @ApiOperation({ summary: 'Get transaction history for current user' })
  getTransactions(@Req() req: any, @Query() pagination: PaginationDto) {
    return this.commerceService.getTransactions(req.user.id, pagination);
  }

  @Post('tips')
  @UseInterceptors(IdempotencyInterceptor)
  @ApiOperation({ summary: 'Tip another user (platform commission applies)' })
  createTip(@Body() dto: CreateTipDto, @Req() req: any, @Ip() ip: string) {
    return this.commerceService.createTip(req.user.id, dto.recipientId, dto.amount, dto.postId ?? null, ip);
  }

  @Post('tips/:id/confirm')
  @ApiOperation({ summary: 'Confirm tip payment (verified with Stripe when PAYMENTS_MODE=stripe)' })
  confirmTip(@Param('id', ParseUUIDPipe) id: string, @Req() req: any, @Ip() ip: string) {
    return this.commerceService.confirmTip(id, req.user.id, ip);
  }
}
