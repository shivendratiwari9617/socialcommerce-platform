import { Injectable, NotFoundException, ForbiddenException, ConflictException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In } from 'typeorm';
import { BusinessProfile, Product, ProductStatus } from '../../database/entities/commerce.entity';
import { AuditService } from '../../common/audit/audit.service';
import { StorageService } from '../../common/storage/storage.service';
import { PaginationDto, paginate } from '../../common/pagination/pagination.dto';
import { CreateBusinessDto, UpdateBusinessDto, CreateProductDto, UpdateProductDto } from '../commerce/dto/commerce.dto';

@Injectable()
export class BusinessService {
  private readonly logger = new Logger(BusinessService.name);

  constructor(
    @InjectRepository(BusinessProfile) private readonly bizRepo: Repository<BusinessProfile>,
    @InjectRepository(Product) private readonly productRepo: Repository<Product>,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly dataSource: DataSource,
  ) {}

  async createBusinessProfile(userId: string, dto: CreateBusinessDto, ipAddress: string): Promise<BusinessProfile> {
    const existing = await this.bizRepo.findOne({ where: { userId } });
    if (existing) throw new ConflictException('You already have a business profile');

    return this.dataSource.transaction(async (manager) => {
      const biz = manager.create(BusinessProfile, { ...dto, userId, createdBy: userId });
      await manager.save(BusinessProfile, biz);
      await this.audit.log({ actorId: userId, action: 'CREATE_BUSINESS', entityType: 'BusinessProfile', entityId: biz.id, afterState: dto, ipAddress, manager });
      return biz;
    });
  }

  async getByUserId(userId: string): Promise<BusinessProfile> {
    const biz = await this.bizRepo.findOne({ where: { userId } });
    if (!biz) throw new NotFoundException('Business profile not found');
    return biz;
  }

  async getById(id: string): Promise<BusinessProfile> {
    const biz = await this.bizRepo.findOne({ where: { id } });
    if (!biz) throw new NotFoundException('Business not found');
    return biz;
  }

  async updateBusinessProfile(bizId: string, userId: string, dto: UpdateBusinessDto, ipAddress: string): Promise<BusinessProfile> {
    const biz = await this.getById(bizId);
    if (biz.userId !== userId) throw new ForbiddenException();
    Object.assign(biz, dto);
    biz.updatedBy = userId;
    const updated = await this.bizRepo.save(biz);
    await this.audit.log({ actorId: userId, action: 'UPDATE_BUSINESS', entityType: 'BusinessProfile', entityId: bizId, afterState: dto, ipAddress });
    return updated;
  }

  // ── Products ──────────────────────────────────────────────────────

  async createProduct(businessId: string, userId: string, dto: CreateProductDto, images: Express.Multer.File[], ipAddress: string): Promise<Product> {
    const biz = await this.getById(businessId);
    if (biz.userId !== userId) throw new ForbiddenException();

    const imageUrls: string[] = [];
    for (const file of images) {
      const { url } = await this.storage.save('products', businessId, file.buffer, file.originalname, file.mimetype);
      imageUrls.push(url);
    }

    return this.dataSource.transaction(async (manager) => {
      const product = manager.create(Product, { ...dto, stockQuantity: dto.stockQuantity ?? null, businessId, images: imageUrls, createdBy: userId });
      await manager.save(Product, product);
      await manager.increment(BusinessProfile, { id: businessId }, 'productsCount', 1);
      await this.audit.log({ actorId: userId, action: 'CREATE_PRODUCT', entityType: 'Product', entityId: product.id, afterState: dto, ipAddress, manager });
      return product;
    });
  }

  private async getOwnedProduct(productId: string, userId: string): Promise<Product> {
    const product = await this.productRepo.findOne({ where: { id: productId } });
    if (!product) throw new NotFoundException('Product not found');
    const biz = await this.getById(product.businessId);
    if (biz.userId !== userId) throw new ForbiddenException();
    return product;
  }

  async updateProduct(productId: string, userId: string, dto: UpdateProductDto, ipAddress: string): Promise<Product> {
    const product = await this.getOwnedProduct(productId, userId);
    if (product.status === ProductStatus.ARCHIVED) throw new NotFoundException('Product not found');
    Object.assign(product, dto);
    // Selling out and restocking flips availability without the seller doing it by hand
    if (dto.stockQuantity !== undefined && !dto.status) {
      if (dto.stockQuantity === 0) product.status = ProductStatus.OUT_OF_STOCK;
      else if (product.status === ProductStatus.OUT_OF_STOCK) product.status = ProductStatus.ACTIVE;
    }
    product.updatedBy = userId;
    const saved = await this.productRepo.save(product);
    await this.audit.log({ actorId: userId, action: 'UPDATE_PRODUCT', entityType: 'Product', entityId: productId, afterState: dto, ipAddress });
    return saved;
  }

  /** Archiving keeps old orders and bookings intact because they reference the product. */
  async archiveProduct(productId: string, userId: string, ipAddress: string): Promise<void> {
    const product = await this.getOwnedProduct(productId, userId);
    if (product.status === ProductStatus.ARCHIVED) return;
    await this.dataSource.transaction(async (manager) => {
      await manager.update(Product, { id: productId }, { status: ProductStatus.ARCHIVED, updatedBy: userId });
      await manager.decrement(BusinessProfile, { id: product.businessId }, 'productsCount', 1);
      await this.audit.log({ actorId: userId, action: 'ARCHIVE_PRODUCT', entityType: 'Product', entityId: productId, ipAddress, manager });
    });
  }

  async getProducts(businessId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.productRepo.findAndCount({
      where: { businessId, status: In([ProductStatus.ACTIVE, ProductStatus.OUT_OF_STOCK]) },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return paginate(items, total, page, limit);
  }

  /** Seller view: every product that has not been archived, including drafts. */
  async getProductsForOwner(businessId: string, userId: string, pagination: PaginationDto) {
    const biz = await this.getById(businessId);
    if (biz.userId !== userId) throw new ForbiddenException();
    const { page = 1, limit = 50 } = pagination;
    const [items, total] = await this.productRepo.findAndCount({
      where: { businessId, status: In([ProductStatus.ACTIVE, ProductStatus.DRAFT, ProductStatus.OUT_OF_STOCK]) },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return paginate(items, total, page, limit);
  }

  async getProductById(id: string): Promise<Product> {
    const product = await this.productRepo.findOne({ where: { id } });
    if (!product || product.status === ProductStatus.ARCHIVED) throw new NotFoundException('Product not found');
    return product;
  }
}
