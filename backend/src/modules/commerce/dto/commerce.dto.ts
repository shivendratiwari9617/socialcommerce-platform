import {
  IsArray, IsEnum, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, IsISO8601, Max, MaxLength, Min, MinLength,
  ArrayMaxSize, ArrayMinSize, ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { BusinessCategory, ProductStatus, ProductType, BookingStatus, OrderStatus } from '../../../database/entities/commerce.entity';

export class CreateBusinessDto {
  @IsString() @MinLength(2) @MaxLength(255) businessName: string;
  @IsOptional() @IsEnum(BusinessCategory) category?: BusinessCategory;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsString() @MaxLength(64) phone?: string;
  @IsOptional() @IsString() @MaxLength(500) address?: string;
  @IsOptional() @IsString() @MaxLength(64) city?: string;
  @IsOptional() @IsString() @MaxLength(64) country?: string;
  @IsOptional() @IsString() @MaxLength(255) websiteUrl?: string;
}

export class UpdateBusinessDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(255) businessName?: string;
  @IsOptional() @IsEnum(BusinessCategory) category?: BusinessCategory;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsString() @MaxLength(64) phone?: string;
  @IsOptional() @IsString() @MaxLength(500) address?: string;
  @IsOptional() @IsString() @MaxLength(64) city?: string;
  @IsOptional() @IsString() @MaxLength(64) country?: string;
  @IsOptional() @IsString() @MaxLength(255) websiteUrl?: string;
}

export class CreateProductDto {
  @IsString() @MinLength(2) @MaxLength(255) name: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @IsEnum(ProductType) type?: ProductType;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.5) @Max(1_000_000) price: number;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) stockQuantity?: number;
}

export class UpdateProductDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(255) name?: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.5) @Max(1_000_000) price?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) stockQuantity?: number;
  @IsOptional() @IsEnum(ProductStatus) status?: ProductStatus;
}

export class OrderItemDto {
  @IsUUID() productId: string;
  @IsInt() @Min(1) @Max(99) quantity: number;
  // Tracking code from an affiliate link; ignored if it does not match this product
  @IsOptional() @IsString() @MaxLength(16) affiliateCode?: string;
}

export class ShippingAddressDto {
  @IsString() @MaxLength(120) fullName: string;
  @IsString() @MaxLength(255) line1: string;
  @IsOptional() @IsString() @MaxLength(255) line2?: string;
  @IsString() @MaxLength(64) city: string;
  @IsOptional() @IsString() @MaxLength(64) state?: string;
  @IsString() @MaxLength(20) postalCode: string;
  @IsString() @MaxLength(64) country: string;
  @IsOptional() @IsString() @MaxLength(32) phone?: string;
}

export class CreateOrderDto {
  @IsUUID() businessId: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => OrderItemDto)
  items: OrderItemDto[];
  @IsOptional() @IsObject() @ValidateNested() @Type(() => ShippingAddressDto)
  shippingAddress?: ShippingAddressDto;
  // Loyalty points to spend; 100 points are worth $1, up to half the order
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) redeemPoints?: number;
}

export class ConfirmPaymentDto {
  @IsOptional() @IsString() paymentIntentId?: string;
}

const ORDER_STATUS_UPDATES = [OrderStatus.PROCESSING, OrderStatus.SHIPPED, OrderStatus.DELIVERED, OrderStatus.CANCELLED] as const;
export class UpdateOrderStatusDto {
  @IsEnum(ORDER_STATUS_UPDATES) status: OrderStatus;
}

export class CreateBookingDto {
  @IsUUID() productId: string;
  @IsISO8601() scheduledAt: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}

const BOOKING_STATUS_UPDATES = [BookingStatus.CONFIRMED, BookingStatus.CANCELLED, BookingStatus.COMPLETED, BookingStatus.NO_SHOW] as const;
export class UpdateBookingStatusDto {
  @IsEnum(BOOKING_STATUS_UPDATES) status: BookingStatus;
}
