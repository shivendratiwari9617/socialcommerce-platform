import { Injectable, NotFoundException, ForbiddenException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { BusinessProfile, Product, ProductStatus } from '../../database/entities/commerce.entity';
import { AuditService } from '../../common/audit/audit.service';
import { StorageService } from '../../common/storage/storage.service';
import { PaginationDto, paginate } from '../../common/pagination/pagination.dto';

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

  async createBusinessProfile(userId: string, dto: any, ipAddress: string): Promise<BusinessProfile> {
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

  async updateBusinessProfile(bizId: string, userId: string, dto: any, ipAddress: string): Promise<BusinessProfile> {
    const biz = await this.getById(bizId);
    if (biz.userId !== userId) throw new ForbiddenException();
    Object.assign(biz, dto);
    biz.updatedBy = userId;
    const updated = await this.bizRepo.save(biz);
    await this.audit.log({ actorId: userId, action: 'UPDATE_BUSINESS', entityType: 'BusinessProfile', entityId: bizId, afterState: dto, ipAddress });
    return updated;
  }

  // ── Products ──────────────────────────────────────────────────────

  async createProduct(businessId: string, userId: string, dto: any, images: Express.Multer.File[], ipAddress: string): Promise<Product> {
    const biz = await this.getById(businessId);
    if (biz.userId !== userId) throw new ForbiddenException();

    const imageUrls: string[] = [];
    for (const file of images) {
      const { url } = await this.storage.save('products', businessId, file.buffer, file.originalname, file.mimetype);
      imageUrls.push(url);
    }

    return this.dataSource.transaction(async (manager) => {
      const product = manager.create(Product, { ...dto, businessId, images: imageUrls, createdBy: userId });
      await manager.save(Product, product);
      await manager.increment(BusinessProfile, { id: businessId }, 'productsCount', 1);
      await this.audit.log({ actorId: userId, action: 'CREATE_PRODUCT', entityType: 'Product', entityId: product.id, afterState: dto, ipAddress, manager });
      return product;
    });
  }

  async getProducts(businessId: string, pagination: PaginationDto) {
    const { page = 1, limit = 20 } = pagination;
    const [items, total] = await this.productRepo.findAndCount({
      where: { businessId, status: ProductStatus.ACTIVE },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return paginate(items, total, page, limit);
  }

  async getProductById(id: string): Promise<Product> {
    const product = await this.productRepo.findOne({ where: { id } });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }
}
