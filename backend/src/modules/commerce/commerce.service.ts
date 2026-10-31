import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

import {
  Order, OrderStatus, Booking, BookingStatus, Transaction, Product,
} from '../../database/entities/commerce.entity';
import { AuditService } from '../../common/audit/audit.service';
import { PaginationDto, paginate } from '../../common/pagination/pagination.dto';

@Injectable()
export class CommerceService {
  private readonly logger = new Logger(CommerceService.name);
  private readonly stripe: Stripe;

  constructor(
    @InjectRepository(Order) private readonly orderRepo: Repository<Order>,
    @InjectRepository(Booking) private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(Transaction) private readonly txRepo: Repository<Transaction>,
    @InjectRepository(Product) private readonly productRepo: Repository<Product>,
    @InjectQueue('notifications') private readonly notifQueue: Queue,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly dataSource: DataSource,
  ) {
    this.stripe = new Stripe(config.get('STRIPE_SECRET_KEY', 'sk_test_placeholder'), {
      apiVersion: '2023-10-16',
    });
  }

  // ── Orders ────────────────────────────────────────────────────────

  async createOrder(customerId: string, businessId: string, items: any[], ipAddress: string): Promise<{ order: Order; clientSecret: string }> {
    const subtotal = items.reduce((sum: number, item: any) => sum + item.price * item.quantity, 0);
    const totalAmount = subtotal;

    return this.dataSource.transaction(async (manager) => {
      const order = manager.create(Order, {
        customerId,
        businessId,
        status: OrderStatus.PAYMENT_PENDING,
        subtotal,
        totalAmount,
        currency: 'USD',
        items,
        createdBy: customerId,
      });
      await manager.save(Order, order);

      // Create Stripe PaymentIntent (sandbox)
      let clientSecret = 'sandbox_client_secret';
      try {
        const pi = await this.stripe.paymentIntents.create({
          amount: Math.round(totalAmount * 100), // cents
          currency: 'usd',
          metadata: { orderId: order.id, customerId },
        });
        await manager.update(Order, { id: order.id }, { paymentIntentId: pi.id });
        clientSecret = pi.client_secret!;
      } catch (err) {
        this.logger.warn('Stripe PaymentIntent creation failed (sandbox mode)', err.message);
      }

      await this.audit.log({
        actorId: customerId, action: 'CREATE_ORDER', entityType: 'Order', entityId: order.id,
        afterState: { businessId, totalAmount }, ipAddress, manager,
      });

      return { order, clientSecret };
    });
  }

  async confirmOrderPayment(orderId: string, paymentIntentId: string, ipAddress: string): Promise<Order> {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');

    return this.dataSource.transaction(async (manager) => {
      await manager.update(Order, { id: orderId }, {
        status: OrderStatus.PAID,
        stripeChargeId: paymentIntentId,
        updatedBy: order.customerId,
      });

      const tx = manager.create(Transaction, {
        userId: order.customerId,
        orderId: order.id,
        type: 'payment' as any,
        amount: order.totalAmount,
        currency: order.currency,
        stripePaymentIntentId: paymentIntentId,
        status: 'succeeded',
        createdBy: order.customerId,
      });
      await manager.save(Transaction, tx);

      await this.audit.log({
        actorId: order.customerId, action: 'CONFIRM_PAYMENT', entityType: 'Order', entityId: orderId,
        afterState: { status: 'paid', paymentIntentId }, ipAddress, manager,
      });

      await this.notifQueue.add('order_update', {
        recipientId: order.customerId,
        orderId: order.id,
        message: 'Your order has been confirmed!',
      });

      return { ...order, status: OrderStatus.PAID };
    });
  }

  async getOrdersByCustomer(customerId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.orderRepo.findAndCount({
      where: { customerId },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return paginate(items, total, page, limit);
  }

  async getOrdersByBusiness(businessId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.orderRepo.findAndCount({
      where: { businessId },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return paginate(items, total, page, limit);
  }

  // ── Bookings ──────────────────────────────────────────────────────

  async createBooking(customerId: string, dto: any, ipAddress: string): Promise<Booking> {
    const product = await this.productRepo.findOne({ where: { id: dto.productId } });
    if (!product) throw new NotFoundException('Service not found');
    if (product.type !== 'service') throw new BadRequestException('Product is not a bookable service');

    return this.dataSource.transaction(async (manager) => {
      const booking = manager.create(Booking, {
        customerId,
        businessId: product.businessId,
        productId: dto.productId,
        scheduledAt: new Date(dto.scheduledAt),
        notes: dto.notes ?? null,
        amount: product.price,
        currency: product.currency,
        status: BookingStatus.PENDING,
        createdBy: customerId,
      });
      await manager.save(Booking, booking);
      await this.audit.log({
        actorId: customerId, action: 'CREATE_BOOKING', entityType: 'Booking', entityId: booking.id,
        afterState: { productId: dto.productId, scheduledAt: dto.scheduledAt }, ipAddress, manager,
      });
      return booking;
    });
  }

  async getBookingsByCustomer(customerId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.bookingRepo.findAndCount({
      where: { customerId },
      order: { scheduledAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return paginate(items, total, page, limit);
  }

  async getTransactions(userId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.txRepo.findAndCount({
      where: { userId },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return paginate(items, total, page, limit);
  }
}
