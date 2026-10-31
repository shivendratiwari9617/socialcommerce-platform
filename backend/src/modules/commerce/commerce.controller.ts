import { Controller, Post, Get, Param, Body, UseGuards, Req, Ip, Query, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CommerceService } from './commerce.service';
import { PaginationDto } from '../../common/pagination/pagination.dto';

@ApiTags('Commerce')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('commerce')
export class CommerceController {
  constructor(private readonly commerceService: CommerceService) {}

  @Post('orders')
  @ApiOperation({ summary: 'Create an order and get Stripe PaymentIntent clientSecret' })
  createOrder(@Body() dto: any, @Req() req: any, @Ip() ip: string) {
    return this.commerceService.createOrder(req.user.id, dto.businessId, dto.items, ip);
  }

  @Post('orders/:id/confirm')
  @ApiOperation({ summary: 'Confirm order payment (after Stripe success)' })
  confirmOrder(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any, @Req() req: any, @Ip() ip: string) {
    return this.commerceService.confirmOrderPayment(id, dto.paymentIntentId, ip);
  }

  @Get('orders/me')
  @ApiOperation({ summary: 'Get orders placed by current user' })
  getMyOrders(@Req() req: any, @Query() pagination: PaginationDto) {
    return this.commerceService.getOrdersByCustomer(req.user.id, pagination);
  }

  @Get('orders/business/:bizId')
  @ApiOperation({ summary: 'Get orders received by a business' })
  getBizOrders(@Param('bizId', ParseUUIDPipe) bizId: string, @Query() pagination: PaginationDto) {
    return this.commerceService.getOrdersByBusiness(bizId, pagination);
  }

  @Post('bookings')
  @ApiOperation({ summary: 'Book a service' })
  createBooking(@Body() dto: any, @Req() req: any, @Ip() ip: string) {
    return this.commerceService.createBooking(req.user.id, dto, ip);
  }

  @Get('bookings/me')
  @ApiOperation({ summary: 'Get bookings made by current user' })
  getMyBookings(@Req() req: any, @Query() pagination: PaginationDto) {
    return this.commerceService.getBookingsByCustomer(req.user.id, pagination);
  }

  @Get('transactions')
  @ApiOperation({ summary: 'Get transaction history for current user' })
  getTransactions(@Req() req: any, @Query() pagination: PaginationDto) {
    return this.commerceService.getTransactions(req.user.id, pagination);
  }
}
