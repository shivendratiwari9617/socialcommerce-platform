import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';

import { BusinessProfile, Product, ProductStatus } from '../../database/entities/commerce.entity';
import { AuditService } from '../../common/audit/audit.service';
import { DealDto } from './dto/growth.dto';

const MIN_DEAL_MS = 5 * 60 * 1000;
const MAX_DEAL_MS = 14 * 24 * 60 * 60 * 1000;

@Injectable()
export class DealsService {
  constructor(
    @InjectRepository(Product) private readonly productRepo: Repository<Product>,
    @InjectRepository(BusinessProfile) private readonly bizRepo: Repository<BusinessProfile>,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  private async ownedProduct(userId: string, productId: string) {
    const product = await this.productRepo.findOne({ where: { id: productId } });
    if (!product) throw new NotFoundException('Product not found');
    const biz = await this.bizRepo.findOne({ where: { id: product.businessId } });
    if (!biz || biz.userId !== userId) throw new ForbiddenException('This is not your product');
    return product;
  }

  async setDeal(userId: string, productId: string, dto: DealDto, ipAddress: string) {
    const product = await this.ownedProduct(userId, productId);
    if (product.status !== ProductStatus.ACTIVE) throw new BadRequestException('Only active products can have a deal');
    if (dto.dealPrice >= Number(product.price)) throw new BadRequestException('The deal price must be lower than the regular price');
    const endsAt = new Date(dto.endsAt);
    const ms = endsAt.getTime() - Date.now();
    if (Number.isNaN(ms) || ms < MIN_DEAL_MS) throw new BadRequestException('A deal must run for at least 5 minutes');
    if (ms > MAX_DEAL_MS) throw new BadRequestException('A deal can run for at most 14 days');
    await this.productRepo.update(productId, { dealPrice: dto.dealPrice, dealEndsAt: endsAt, updatedBy: userId });
    await this.audit.log({ actorId: userId, action: 'SET_DEAL', entityType: 'Product', entityId: productId, afterState: { dealPrice: dto.dealPrice, endsAt: dto.endsAt }, ipAddress });
    return this.productRepo.findOne({ where: { id: productId } });
  }

  async clearDeal(userId: string, productId: string, ipAddress: string) {
    await this.ownedProduct(userId, productId);
    await this.productRepo.update(productId, { dealPrice: null, dealEndsAt: null, updatedBy: userId });
    await this.audit.log({ actorId: userId, action: 'CLEAR_DEAL', entityType: 'Product', entityId: productId, ipAddress });
    return { cleared: true };
  }

  /** Deals that are running now, ending soonest first. */
  listActive(limit: number) {
    return this.dataSource.query(
      `SELECT p.id, p.name, p.price, p.deal_price AS "dealPrice", p.deal_ends_at AS "dealEndsAt", p.images, p.type,
              p.stock_quantity AS "stockQuantity", p.business_id AS "businessId", b.user_id AS "ownerId", b.business_name AS "businessName", b.city
         FROM products p JOIN business_profiles b ON b.id = p.business_id AND b.deleted_at IS NULL
        WHERE p.deleted_at IS NULL AND p.status = 'active' AND p.deal_price IS NOT NULL AND p.deal_ends_at > now()
        ORDER BY p.deal_ends_at ASC LIMIT $1`,
      [limit],
    );
  }
}
