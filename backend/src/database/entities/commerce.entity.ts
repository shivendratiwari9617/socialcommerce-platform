import { Entity, Column, Index, ManyToOne, JoinColumn } from 'typeorm';
import { BaseEntity } from './base.entity';
import { User } from './user.entity';

export enum BusinessCategory {
  RETAIL = 'retail',
  FOOD_BEVERAGE = 'food_beverage',
  FASHION = 'fashion',
  BEAUTY = 'beauty',
  FITNESS = 'fitness',
  EDUCATION = 'education',
  SERVICES = 'services',
  ART_CRAFT = 'art_craft',
  TECHNOLOGY = 'technology',
  HEALTHCARE = 'healthcare',
  OTHER = 'other',
}

@Entity('business_profiles')
@Index(['userId'], { unique: true })
@Index(['category'])
export class BusinessProfile extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id', unique: true })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'varchar', length: 255, name: 'business_name' })
  businessName: string;

  @Column({ type: 'enum', enum: BusinessCategory, default: BusinessCategory.OTHER })
  category: BusinessCategory;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 512, name: 'logo_url', nullable: true })
  logoUrl: string | null;

  @Column({ type: 'varchar', length: 512, name: 'banner_url', nullable: true })
  bannerUrl: string | null;

  @Column({ type: 'varchar', length: 255, name: 'website_url', nullable: true })
  websiteUrl: string | null;

  @Column({ type: 'varchar', length: 64, name: 'phone', nullable: true })
  phone: string | null;

  @Column({ type: 'text', nullable: true })
  address: string | null;

  @Column({ type: 'float', nullable: true })
  latitude: number | null;

  @Column({ type: 'float', nullable: true })
  longitude: number | null;

  @Column({ type: 'varchar', length: 64, name: 'city', nullable: true })
  city: string | null;

  @Column({ type: 'varchar', length: 64, name: 'country', nullable: true })
  country: string | null;

  @Column({ type: 'boolean', name: 'is_verified', default: false })
  isVerified: boolean;

  @Column({ type: 'boolean', name: 'is_subscription_active', default: false })
  isSubscriptionActive: boolean;

  // Percent of each affiliate-driven sale paid to the creator; 0 means no affiliate programme
  @Column({ type: 'float', name: 'affiliate_rate', default: 0 })
  affiliateRate: number;

  // Stats
  @Column({ type: 'integer', name: 'products_count', default: 0 })
  productsCount: number;

  @Column({ type: 'integer', name: 'total_orders', default: 0 })
  totalOrders: number;

  @Column({ type: 'float', name: 'average_rating', nullable: true })
  averageRating: number | null;
}

export enum ProductType {
  PHYSICAL = 'physical',
  DIGITAL = 'digital',
  SERVICE = 'service',
}

export enum ProductStatus {
  ACTIVE = 'active',
  DRAFT = 'draft',
  OUT_OF_STOCK = 'out_of_stock',
  ARCHIVED = 'archived',
}

@Entity('products')
@Index(['businessId', 'status'])
@Index(['createdAt'])
export class Product extends BaseEntity {
  @Column({ type: 'uuid', name: 'business_id' })
  @Index()
  businessId: string;

  @ManyToOne(() => BusinessProfile, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'business_id' })
  business: BusinessProfile;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'enum', enum: ProductType, default: ProductType.PHYSICAL })
  type: ProductType;

  @Column({ type: 'enum', enum: ProductStatus, default: ProductStatus.ACTIVE })
  status: ProductStatus;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  price: number;

  @Column({ type: 'varchar', length: 8, name: 'currency', default: 'USD' })
  currency: string;

  @Column({ type: 'integer', name: 'stock_quantity', nullable: true })
  stockQuantity: number | null;

  @Column({ type: 'jsonb', name: 'images', default: () => "'[]'" })
  images: string[];

  @Column({ type: 'jsonb', name: 'tags', default: () => "'[]'" })
  tags: string[];

  @Column({ type: 'integer', name: 'views_count', default: 0 })
  viewsCount: number;

  @Column({ type: 'integer', name: 'orders_count', default: 0 })
  ordersCount: number;

  // Flash deal: while now is before dealEndsAt the buyer pays dealPrice instead of price
  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'deal_price', nullable: true })
  dealPrice: number | null;

  @Column({ type: 'timestamptz', name: 'deal_ends_at', nullable: true })
  dealEndsAt: Date | null;

  // Full-text search vector (updated by trigger)
  @Column({ type: 'tsvector', name: 'search_vector', nullable: true, select: false })
  searchVector: any;
}

export enum BookingStatus {
  PENDING = 'pending',
  CONFIRMED = 'confirmed',
  CANCELLED = 'cancelled',
  COMPLETED = 'completed',
  NO_SHOW = 'no_show',
}

@Entity('bookings')
@Index(['customerId', 'status'])
@Index(['businessId', 'scheduledAt'])
export class Booking extends BaseEntity {
  @Column({ type: 'uuid', name: 'customer_id' })
  customerId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'customer_id' })
  customer: User;

  @Column({ type: 'uuid', name: 'business_id' })
  businessId: string;

  @ManyToOne(() => BusinessProfile, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'business_id' })
  business: BusinessProfile;

  @Column({ type: 'uuid', name: 'product_id' })
  productId: string;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'enum', enum: BookingStatus, default: BookingStatus.PENDING })
  status: BookingStatus;

  @Column({ type: 'timestamptz', name: 'scheduled_at' })
  scheduledAt: Date;

  @Column({ type: 'integer', name: 'duration_minutes', nullable: true })
  durationMinutes: number | null;

  @Column({ type: 'text', name: 'notes', nullable: true })
  notes: string | null;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  amount: number;

  @Column({ type: 'varchar', length: 8, default: 'USD' })
  currency: string;

  @Column({ type: 'varchar', length: 255, name: 'payment_intent_id', nullable: true })
  paymentIntentId: string | null;

  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'platform_fee', default: 0 })
  platformFee: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'seller_amount', default: 0 })
  sellerAmount: number;
}

export enum OrderStatus {
  PENDING = 'pending',
  PAYMENT_PENDING = 'payment_pending',
  PAID = 'paid',
  PROCESSING = 'processing',
  SHIPPED = 'shipped',
  DELIVERED = 'delivered',
  CANCELLED = 'cancelled',
  REFUNDED = 'refunded',
}

@Entity('orders')
@Index(['customerId', 'status'])
@Index(['businessId', 'createdAt'])
export class Order extends BaseEntity {
  @Column({ type: 'uuid', name: 'customer_id' })
  customerId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'customer_id' })
  customer: User;

  @Column({ type: 'uuid', name: 'business_id' })
  businessId: string;

  @ManyToOne(() => BusinessProfile, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'business_id' })
  business: BusinessProfile;

  @Column({ type: 'enum', enum: OrderStatus, default: OrderStatus.PENDING })
  status: OrderStatus;

  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'subtotal' })
  subtotal: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'total_amount' })
  totalAmount: number;

  // Marketplace commission kept by the platform; sellerAmount = totalAmount - platformFee
  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'platform_fee', default: 0 })
  platformFee: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'seller_amount', default: 0 })
  sellerAmount: number;

  @Column({ type: 'varchar', length: 8, default: 'USD' })
  currency: string;

  @Column({ type: 'varchar', length: 255, name: 'payment_intent_id', nullable: true })
  paymentIntentId: string | null;

  @Column({ type: 'varchar', length: 255, name: 'stripe_charge_id', nullable: true })
  stripeChargeId: string | null;

  // Loyalty points redeemed on this order; the discount is paid for by the platform, not the seller
  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'discount_amount', default: 0 })
  discountAmount: number;

  @Column({ type: 'integer', name: 'loyalty_points_used', default: 0 })
  loyaltyPointsUsed: number;

  // Paid to affiliates out of the seller's share
  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'affiliate_commission', default: 0 })
  affiliateCommission: number;

  @Column({ type: 'jsonb', name: 'shipping_address', nullable: true })
  shippingAddress: Record<string, string> | null;

  @Column({ type: 'jsonb', name: 'items' }) // snapshot of ordered items at time of purchase
  items: Array<{ productId: string; name: string; price: number; quantity: number; listPrice?: number; affiliateCode?: string }>;
}

export enum TransactionType {
  PAYMENT = 'payment',
  REFUND = 'refund',
  TIP = 'tip',
  PAYOUT = 'payout',
}

@Entity('transactions')
@Index(['userId', 'createdAt'])
@Index(['orderId'])
export class Transaction extends BaseEntity {
  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'uuid', name: 'order_id', nullable: true })
  orderId: string | null;

  @Column({ type: 'uuid', name: 'booking_id', nullable: true })
  bookingId: string | null;

  // Set for tips: the user receiving the tip (userId is the tipper)
  @Column({ type: 'uuid', name: 'recipient_id', nullable: true })
  recipientId: string | null;

  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'platform_fee', default: 0 })
  platformFee: number;

  @Column({ type: 'enum', enum: TransactionType })
  type: TransactionType;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  amount: number;

  @Column({ type: 'varchar', length: 8, default: 'USD' })
  currency: string;

  @Column({ type: 'varchar', length: 128, name: 'stripe_payment_intent_id', nullable: true })
  stripePaymentIntentId: string | null;

  @Column({ type: 'varchar', length: 64, name: 'status' })
  status: string; // pending | succeeded | failed | refunded

  @Column({ type: 'jsonb', name: 'stripe_metadata', nullable: true })
  stripeMetadata: Record<string, any> | null;
}
