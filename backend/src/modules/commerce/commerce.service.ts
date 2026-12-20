import {
  Injectable, NotFoundException, BadRequestException, ForbiddenException, ConflictException,
  BadGatewayException, Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

import {
  Order, OrderStatus, Booking, BookingStatus, Transaction, TransactionType, Product, ProductStatus, ProductType,
  BusinessProfile,
} from '../../database/entities/commerce.entity';
import { User } from '../../database/entities/user.entity';
import { AuditService } from '../../common/audit/audit.service';
import { PaginationDto, paginate } from '../../common/pagination/pagination.dto';
import { CreateOrderDto, CreateBookingDto } from './dto/commerce.dto';
import { LoyaltyService } from '../growth/loyalty.service';
import { AffiliateService } from '../growth/affiliate.service';
import { effectivePrice } from '../growth/pricing';
import { FlagsService } from '../../common/flags/flags.module';

const DEFAULT_COMMISSION_RATE = 0.05;
const roundMoney = (n: number) => Math.round(n * 100) / 100;

// What the seller may move an order to, from each status
const SELLER_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  [OrderStatus.PAID]: [OrderStatus.PROCESSING, OrderStatus.CANCELLED],
  [OrderStatus.PROCESSING]: [OrderStatus.SHIPPED, OrderStatus.CANCELLED],
  [OrderStatus.SHIPPED]: [OrderStatus.DELIVERED],
};
// Customers may only cancel before the seller starts fulfilling the order
const CUSTOMER_CANCELLABLE = [OrderStatus.PAYMENT_PENDING, OrderStatus.PAID];

const SELLER_BOOKING_TRANSITIONS: Partial<Record<BookingStatus, BookingStatus[]>> = {
  [BookingStatus.PENDING]: [BookingStatus.CONFIRMED, BookingStatus.CANCELLED],
  [BookingStatus.CONFIRMED]: [BookingStatus.COMPLETED, BookingStatus.NO_SHOW, BookingStatus.CANCELLED],
};

@Injectable()
export class CommerceService {
  private readonly logger = new Logger(CommerceService.name);
  private readonly stripe: Stripe;
  private readonly commissionRate: number;
  /** `mock` accepts payments without a card processor (local testing); `stripe` verifies every payment with Stripe. */
  private readonly paymentsMode: 'mock' | 'stripe';

  constructor(
    @InjectRepository(Order) private readonly orderRepo: Repository<Order>,
    @InjectRepository(Booking) private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(Transaction) private readonly txRepo: Repository<Transaction>,
    @InjectRepository(Product) private readonly productRepo: Repository<Product>,
    @InjectRepository(BusinessProfile) private readonly bizRepo: Repository<BusinessProfile>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectQueue('notifications') private readonly notifQueue: Queue,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly dataSource: DataSource,
    private readonly loyalty: LoyaltyService,
    private readonly affiliate: AffiliateService,
    private readonly flags: FlagsService,
  ) {
    this.stripe = new Stripe(config.get('STRIPE_SECRET_KEY', 'sk_test_placeholder'), { apiVersion: '2023-10-16' });
    this.paymentsMode = config.get('PAYMENTS_MODE', 'mock') === 'stripe' ? 'stripe' : 'mock';
    const rate = Number(config.get('PLATFORM_COMMISSION_RATE', DEFAULT_COMMISSION_RATE));
    this.commissionRate = Number.isFinite(rate) && rate >= 0 && rate <= 1 ? rate : DEFAULT_COMMISSION_RATE;
  }

  getPaymentsMode() {
    return { mode: this.paymentsMode, commissionRate: this.commissionRate };
  }

  /** Splits a gross amount into the platform's commission and the seller's net share. */
  private splitCommission(gross: number): { platformFee: number; sellerAmount: number } {
    const platformFee = roundMoney(gross * this.commissionRate);
    return { platformFee, sellerAmount: roundMoney(gross - platformFee) };
  }

  private async createPaymentIntent(amount: number, metadata: Record<string, string>): Promise<{ id: string | null; clientSecret: string }> {
    if (this.paymentsMode === 'mock') return { id: null, clientSecret: 'mock_client_secret' };
    try {
      const pi = await this.stripe.paymentIntents.create({ amount: Math.round(amount * 100), currency: 'usd', metadata });
      return { id: pi.id, clientSecret: pi.client_secret! };
    } catch (err) {
      this.logger.error(`Stripe PaymentIntent creation failed: ${(err as Error).message}`);
      throw new BadGatewayException('The payment service is unavailable, please try again');
    }
  }

  private async assertStripePaid(paymentIntentId: string | null, amount: number): Promise<void> {
    if (this.paymentsMode !== 'stripe') return;
    if (!paymentIntentId) throw new BadRequestException('No payment was started for this item');
    const pi = await this.stripe.paymentIntents.retrieve(paymentIntentId);
    if (pi.status !== 'succeeded' || pi.amount_received !== Math.round(amount * 100)) {
      throw new BadRequestException('Payment has not been completed');
    }
  }

  private notify(job: 'order_update' | 'booking_update', data: Record<string, unknown>) {
    return this.notifQueue.add(job, data).catch((err) => this.logger.warn(`Could not queue ${job}: ${err.message}`));
  }

  // ── Orders ────────────────────────────────────────────────────────

  async createOrder(customerId: string, dto: CreateOrderDto, ipAddress: string) {
    await this.flags.assertEnabled('checkout', 'Checkout is temporarily unavailable. Please try again soon.');
    const business = await this.bizRepo.findOne({ where: { id: dto.businessId } });
    if (!business) throw new NotFoundException('Business not found');
    if (business.userId === customerId) throw new BadRequestException('You cannot buy from your own business');

    // Prices, names and availability always come from the catalogue, never from the request
    const wanted = new Map<string, number>();
    const codes = new Map<string, string>();
    for (const item of dto.items) {
      wanted.set(item.productId, (wanted.get(item.productId) ?? 0) + item.quantity);
      if (item.affiliateCode && !codes.has(item.productId)) codes.set(item.productId, item.affiliateCode);
    }
    const products = await this.productRepo.find({ where: { id: In([...wanted.keys()]) } });
    if (products.length !== wanted.size) throw new BadRequestException('One or more products are no longer available');

    const now = new Date();
    const items = products.map((p) => {
      const quantity = wanted.get(p.id)!;
      if (p.businessId !== business.id) throw new BadRequestException('All items must come from the same business');
      if (p.status !== ProductStatus.ACTIVE) throw new BadRequestException(`"${p.name}" is not available`);
      if (p.type === ProductType.SERVICE) throw new BadRequestException(`"${p.name}" is a service, please book it instead`);
      if (quantity > 99) throw new BadRequestException('Quantity too large');
      if (p.stockQuantity !== null && p.stockQuantity < quantity) throw new ConflictException(`Only ${p.stockQuantity} of "${p.name}" left`);
      return {
        productId: p.id, name: p.name, price: effectivePrice(p, now), listPrice: Number(p.price), quantity,
        ...(codes.has(p.id) ? { affiliateCode: codes.get(p.id) } : {}),
      };
    });

    const subtotal = roundMoney(items.reduce((sum, i) => sum + i.price * i.quantity, 0));
    const redemption = this.loyalty.quote(dto.redeemPoints ?? 0, subtotal);
    const totalAmount = roundMoney(subtotal - redemption.discount);
    // The commission and the seller's share follow the item total; points discounts are funded by the platform
    const { platformFee } = this.splitCommission(subtotal);
    const commissions = await this.affiliate.price(customerId, business, items);
    const affiliateCommission = roundMoney(commissions.reduce((sum, c) => sum + c.amount, 0));
    const sellerAmount = roundMoney(subtotal - platformFee - affiliateCommission);

    const order = await this.dataSource.transaction(async (manager) => {
      const created = manager.create(Order, {
        customerId, businessId: business.id, status: OrderStatus.PAYMENT_PENDING,
        subtotal, totalAmount, platformFee, sellerAmount, currency: 'USD',
        discountAmount: redemption.discount, loyaltyPointsUsed: redemption.points, affiliateCommission,
        items, shippingAddress: (dto.shippingAddress as any) ?? null, createdBy: customerId,
      });
      await manager.save(Order, created);
      await this.loyalty.reserve(manager, customerId, redemption.points, created.id);
      await this.affiliate.record(manager, created.id, business.id, commissions);
      await this.audit.log({
        actorId: customerId, action: 'CREATE_ORDER', entityType: 'Order', entityId: created.id,
        afterState: { businessId: business.id, totalAmount, pointsUsed: redemption.points }, ipAddress, manager,
      });
      return created;
    });

    const pi = await this.createPaymentIntent(totalAmount, { orderId: order.id, customerId });
    if (pi.id) await this.orderRepo.update({ id: order.id }, { paymentIntentId: pi.id });
    return { order: { ...order, paymentIntentId: pi.id }, clientSecret: pi.clientSecret, paymentsMode: this.paymentsMode };
  }

  async confirmOrderPayment(orderId: string, userId: string, ipAddress: string): Promise<Order> {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order || order.customerId !== userId) throw new NotFoundException('Order not found');
    if (order.status !== OrderStatus.PAYMENT_PENDING) throw new BadRequestException('This order is not awaiting payment');
    await this.assertStripePaid(order.paymentIntentId, Number(order.totalAmount));

    const business = await this.bizRepo.findOne({ where: { id: order.businessId } });

    await this.dataSource.transaction(async (manager) => {
      // Take stock atomically; the guard in the WHERE clause stops two buyers taking the last unit
      for (const item of order.items) {
        const res = await manager.query(
          `UPDATE products SET stock_quantity = stock_quantity - $2, orders_count = orders_count + $2,
             status = CASE WHEN stock_quantity - $2 = 0 THEN 'out_of_stock'::products_status_enum ELSE status END
           WHERE id = $1 AND (stock_quantity IS NULL OR stock_quantity >= $2) RETURNING id`,
          [item.productId, item.quantity],
        );
        if (!res.length) throw new ConflictException(`"${item.name}" just sold out`);
      }

      await manager.update(Order, { id: orderId }, { status: OrderStatus.PAID, updatedBy: userId });
      await manager.increment(BusinessProfile, { id: order.businessId }, 'totalOrders', 1);

      await manager.save(Transaction, manager.create(Transaction, {
        userId: order.customerId, orderId, type: TransactionType.PAYMENT, amount: order.totalAmount,
        platformFee: order.platformFee, currency: order.currency, stripePaymentIntentId: order.paymentIntentId,
        status: 'succeeded', createdBy: userId,
      }));
      // Seller's net share is recorded as a pending payout; no Stripe Connect transfer happens yet
      if (business) {
        await manager.save(Transaction, manager.create(Transaction, {
          userId: business.userId, orderId, type: TransactionType.PAYOUT, amount: order.sellerAmount,
          currency: order.currency, status: 'pending', createdBy: userId,
        }));
      }
      await this.audit.log({
        actorId: userId, action: 'CONFIRM_PAYMENT', entityType: 'Order', entityId: orderId,
        afterState: { status: 'paid' }, ipAddress, manager,
      });
    });

    await this.notify('order_update', { recipientId: order.customerId, orderId, message: 'Your order has been confirmed' });
    if (business) {
      await this.notify('order_update', { recipientId: business.userId, actorId: order.customerId, orderId, message: 'placed a new order' });
    }
    return { ...order, status: OrderStatus.PAID } as Order;
  }

  private async attachBusinesses(orders: Order[]) {
    const ids = [...new Set(orders.map((o) => o.businessId))];
    if (!ids.length) return orders;
    const businesses = await this.bizRepo.find({ where: { id: In(ids) }, select: ['id', 'businessName', 'logoUrl'] });
    const byId = new Map(businesses.map((b) => [b.id, b]));
    return orders.map((o) => ({ ...o, business: byId.get(o.businessId) ?? null })) as Order[];
  }

  private async attachCustomers<T extends { customerId: string }>(rows: T[]) {
    const ids = [...new Set(rows.map((r) => r.customerId))];
    if (!ids.length) return rows;
    const users = await this.userRepo.find({ where: { id: In(ids) }, select: ['id', 'username', 'displayName', 'avatarUrl'] });
    const byId = new Map(users.map((u) => [u.id, u]));
    return rows.map((r) => ({ ...r, customer: byId.get(r.customerId) ?? null }));
  }

  async getOrdersByCustomer(customerId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.orderRepo.findAndCount({
      where: { customerId }, order: { createdAt: 'DESC' }, skip: (page - 1) * limit, take: limit,
    });
    return paginate(await this.attachBusinesses(items), total, page, limit);
  }

  private async assertOwnsBusiness(businessId: string, userId: string): Promise<BusinessProfile> {
    const biz = await this.bizRepo.findOne({ where: { id: businessId } });
    if (!biz) throw new NotFoundException('Business not found');
    if (biz.userId !== userId) throw new ForbiddenException('This is not your business');
    return biz;
  }

  async getOrdersByBusiness(businessId: string, userId: string, pagination: PaginationDto) {
    await this.assertOwnsBusiness(businessId, userId);
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.orderRepo.findAndCount({
      // Unpaid carts are the buyer's business only
      where: { businessId, status: In([OrderStatus.PAID, OrderStatus.PROCESSING, OrderStatus.SHIPPED, OrderStatus.DELIVERED, OrderStatus.CANCELLED, OrderStatus.REFUNDED]) },
      order: { createdAt: 'DESC' }, skip: (page - 1) * limit, take: limit,
    });
    return paginate(await this.attachCustomers(items), total, page, limit);
  }

  async getOrder(orderId: string, userId: string) {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');
    const biz = await this.bizRepo.findOne({ where: { id: order.businessId } });
    if (order.customerId !== userId && biz?.userId !== userId) throw new NotFoundException('Order not found');
    const [withBiz] = await this.attachBusinesses([order]);
    const [withCustomer] = await this.attachCustomers([withBiz]);
    return withCustomer;
  }

  async updateOrderStatus(orderId: string, userId: string, status: OrderStatus, ipAddress: string) {
    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');
    const biz = await this.bizRepo.findOne({ where: { id: order.businessId } });
    const isSeller = biz?.userId === userId;
    const isCustomer = order.customerId === userId;
    if (!isSeller && !isCustomer) throw new NotFoundException('Order not found');

    if (isCustomer && !isSeller) {
      if (status !== OrderStatus.CANCELLED || !CUSTOMER_CANCELLABLE.includes(order.status)) {
        throw new BadRequestException('You can only cancel an order before the seller starts processing it');
      }
    } else if (!(SELLER_TRANSITIONS[order.status] ?? []).includes(status)) {
      throw new BadRequestException(`An order that is ${order.status} cannot become ${status}`);
    }

    const wasPaid = order.status !== OrderStatus.PAYMENT_PENDING;
    const finalStatus = status === OrderStatus.CANCELLED && wasPaid ? OrderStatus.REFUNDED : status;

    if (finalStatus === OrderStatus.REFUNDED && this.paymentsMode === 'stripe' && order.paymentIntentId) {
      try {
        await this.stripe.refunds.create({ payment_intent: order.paymentIntentId });
      } catch (err) {
        this.logger.error(`Stripe refund failed for order ${orderId}: ${(err as Error).message}`);
        throw new BadGatewayException('The refund could not be processed, please try again');
      }
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.update(Order, { id: orderId }, { status: finalStatus, updatedBy: userId });
      if (finalStatus === OrderStatus.REFUNDED) {
        for (const item of order.items) {
          await manager.query(
            `UPDATE products SET stock_quantity = stock_quantity + $2,
               status = CASE WHEN status = 'out_of_stock' THEN 'active'::products_status_enum ELSE status END
             WHERE id = $1 AND stock_quantity IS NOT NULL`,
            [item.productId, item.quantity],
          );
        }
        await manager.save(Transaction, manager.create(Transaction, {
          userId: order.customerId, orderId, type: TransactionType.REFUND, amount: order.totalAmount,
          currency: order.currency, status: 'succeeded', createdBy: userId,
        }));
        // The seller no longer receives this order's payout
        await manager.update(Transaction, { orderId, type: TransactionType.PAYOUT, status: 'pending' }, { status: 'cancelled' });
      }
      // A cancelled or refunded order gives back spent points and voids affiliate commissions
      if (finalStatus === OrderStatus.REFUNDED || finalStatus === OrderStatus.CANCELLED) {
        await this.loyalty.restore(manager, orderId);
        await this.affiliate.cancelForOrder(manager, orderId);
      }
      // Delivery completes the sale: points are earned and affiliate commissions become payable
      if (finalStatus === OrderStatus.DELIVERED) {
        await this.loyalty.earn(manager, order);
        await this.affiliate.settleForOrder(manager, orderId);
      }
      await this.audit.log({
        actorId: userId, action: 'UPDATE_ORDER_STATUS', entityType: 'Order', entityId: orderId,
        beforeState: { status: order.status }, afterState: { status: finalStatus }, ipAddress, manager,
      });
    });

    const labels: Record<string, string> = {
      processing: 'is being prepared', shipped: 'has been shipped', delivered: 'was delivered',
      cancelled: 'was cancelled', refunded: 'was cancelled and refunded',
    };
    const recipientId = isSeller ? order.customerId : biz!.userId;
    await this.notify('order_update', {
      recipientId, actorId: userId, orderId, message: isSeller ? `Your order ${labels[finalStatus]}` : `cancelled an order`,
    });
    return { ...order, status: finalStatus } as Order;
  }

  // ── Bookings ──────────────────────────────────────────────────────

  async createBooking(customerId: string, dto: CreateBookingDto, ipAddress: string): Promise<Booking> {
    await this.flags.assertEnabled('checkout', 'Checkout is temporarily unavailable. Please try again soon.');
    const product = await this.productRepo.findOne({ where: { id: dto.productId } });
    if (!product || product.status !== ProductStatus.ACTIVE) throw new NotFoundException('Service not found');
    if (product.type !== ProductType.SERVICE) throw new BadRequestException('Product is not a bookable service');
    const business = await this.bizRepo.findOne({ where: { id: product.businessId } });
    if (!business) throw new NotFoundException('Service not found');
    if (business.userId === customerId) throw new BadRequestException('You cannot book your own service');

    const scheduledAt = new Date(dto.scheduledAt);
    if (Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() < Date.now() + 5 * 60 * 1000) {
      throw new BadRequestException('Choose a time in the future');
    }
    const { platformFee, sellerAmount } = this.splitCommission(effectivePrice(product));

    const booking = await this.dataSource.transaction(async (manager) => {
      const created = manager.create(Booking, {
        customerId, businessId: product.businessId, productId: product.id, scheduledAt,
        notes: dto.notes ?? null, amount: effectivePrice(product), platformFee, sellerAmount,
        currency: product.currency, status: BookingStatus.PENDING, createdBy: customerId,
      });
      await manager.save(Booking, created);
      await this.audit.log({
        actorId: customerId, action: 'CREATE_BOOKING', entityType: 'Booking', entityId: created.id,
        afterState: { productId: product.id, scheduledAt: dto.scheduledAt }, ipAddress, manager,
      });
      return created;
    });
    await this.notify('booking_update', { recipientId: business.userId, actorId: customerId, bookingId: booking.id, message: `requested a booking for ${product.name}` });
    return booking;
  }

  private async attachBookingDetails(bookings: Booking[]) {
    const productIds = [...new Set(bookings.map((b) => b.productId))];
    const businessIds = [...new Set(bookings.map((b) => b.businessId))];
    const [products, businesses] = await Promise.all([
      productIds.length ? this.productRepo.find({ where: { id: In(productIds) }, select: ['id', 'name'] }) : Promise.resolve([] as Product[]),
      businessIds.length ? this.bizRepo.find({ where: { id: In(businessIds) }, select: ['id', 'businessName', 'logoUrl'] }) : Promise.resolve([] as BusinessProfile[]),
    ]);
    const pMap = new Map(products.map((p) => [p.id, p]));
    const bMap = new Map(businesses.map((b) => [b.id, b]));
    return bookings.map((b) => ({ ...b, product: pMap.get(b.productId) ?? null, business: bMap.get(b.businessId) ?? null })) as Booking[];
  }

  async getBookingsByCustomer(customerId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.bookingRepo.findAndCount({
      where: { customerId }, order: { scheduledAt: 'DESC' }, skip: (page - 1) * limit, take: limit,
    });
    return paginate(await this.attachBookingDetails(items), total, page, limit);
  }

  async getBookingsByBusiness(businessId: string, userId: string, pagination: PaginationDto) {
    await this.assertOwnsBusiness(businessId, userId);
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.bookingRepo.findAndCount({
      where: { businessId }, order: { scheduledAt: 'ASC' }, skip: (page - 1) * limit, take: limit,
    });
    const withDetails = await this.attachBookingDetails(items);
    return paginate(await this.attachCustomers(withDetails), total, page, limit);
  }

  async updateBookingStatus(bookingId: string, userId: string, status: BookingStatus, ipAddress: string) {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking) throw new NotFoundException('Booking not found');
    const biz = await this.bizRepo.findOne({ where: { id: booking.businessId } });
    const isSeller = biz?.userId === userId;
    const isCustomer = booking.customerId === userId;
    if (!isSeller && !isCustomer) throw new NotFoundException('Booking not found');

    if (isCustomer && !isSeller) {
      const cancellable = [BookingStatus.PENDING, BookingStatus.CONFIRMED].includes(booking.status);
      if (status !== BookingStatus.CANCELLED || !cancellable) throw new BadRequestException('You can only cancel an upcoming booking');
    } else if (!(SELLER_BOOKING_TRANSITIONS[booking.status] ?? []).includes(status)) {
      throw new BadRequestException(`A booking that is ${booking.status} cannot become ${status}`);
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.update(Booking, { id: bookingId }, { status, updatedBy: userId });
      await this.audit.log({
        actorId: userId, action: 'UPDATE_BOOKING_STATUS', entityType: 'Booking', entityId: bookingId,
        beforeState: { status: booking.status }, afterState: { status }, ipAddress, manager,
      });
    });
    await this.notify('booking_update', {
      recipientId: isSeller ? booking.customerId : biz!.userId, actorId: userId, bookingId,
      message: isSeller ? `${status === BookingStatus.CONFIRMED ? 'confirmed' : status.replace('_', ' ')} your booking` : 'cancelled a booking',
    });
    return { ...booking, status } as Booking;
  }

  async getTransactions(userId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.txRepo.findAndCount({
      where: { userId }, order: { createdAt: 'DESC' }, skip: (page - 1) * limit, take: limit,
    });
    return paginate(items, total, page, limit);
  }

  // ── Tips ──────────────────────────────────────────────────────────

  async createTip(tipperId: string, recipientId: string, amount: number, postId: string | null, ipAddress: string) {
    if (tipperId === recipientId) throw new BadRequestException('You cannot tip yourself');
    const recipient = await this.userRepo.findOne({ where: { id: recipientId }, select: ['id'] });
    if (!recipient) throw new NotFoundException('Recipient not found');

    const gross = roundMoney(amount);
    const { platformFee } = this.splitCommission(gross);
    const pi = await this.createPaymentIntent(gross, { tipperId, recipientId });

    return this.dataSource.transaction(async (manager) => {
      const tip = manager.create(Transaction, {
        userId: tipperId, recipientId, type: TransactionType.TIP, amount: gross, platformFee, currency: 'USD',
        status: 'pending', stripePaymentIntentId: pi.id, stripeMetadata: postId ? { postId } : null, createdBy: tipperId,
      });
      await manager.save(Transaction, tip);
      await this.audit.log({
        actorId: tipperId, action: 'CREATE_TIP', entityType: 'Transaction', entityId: tip.id,
        afterState: { recipientId, amount: gross, platformFee }, ipAddress, manager,
      });
      return { tip, clientSecret: pi.clientSecret, paymentsMode: this.paymentsMode };
    });
  }

  async confirmTip(tipId: string, userId: string, ipAddress: string) {
    const tip = await this.txRepo.findOne({ where: { id: tipId, type: TransactionType.TIP } });
    if (!tip) throw new NotFoundException('Tip not found');
    if (tip.userId !== userId) throw new ForbiddenException('Only the tipper can confirm this tip');
    if (tip.status !== 'pending') throw new BadRequestException('Tip is already processed');
    await this.assertStripePaid(tip.stripePaymentIntentId, Number(tip.amount));

    await this.dataSource.transaction(async (manager) => {
      await manager.update(Transaction, { id: tipId }, { status: 'succeeded', updatedBy: userId });
      await this.audit.log({
        actorId: userId, action: 'CONFIRM_TIP', entityType: 'Transaction', entityId: tipId,
        afterState: { status: 'succeeded' }, ipAddress, manager,
      });
    });

    if (tip.recipientId) {
      await this.notifQueue.add('tip', {
        actorId: userId, recipientId: tip.recipientId, message: `sent you a $${Number(tip.amount).toFixed(2)} tip`,
      });
    }
    return { ...tip, status: 'succeeded' };
  }
}
