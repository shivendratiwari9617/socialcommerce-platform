import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager, In } from 'typeorm';
import { randomBytes } from 'crypto';

import { AffiliateLink } from '../../database/entities/growth.entity';
import { BusinessProfile, Product, ProductStatus, ProductType } from '../../database/entities/commerce.entity';

export const MAX_AFFILIATE_RATE = 30;
const round2 = (n: number) => Math.round(n * 100) / 100;

export interface PricedCommission { linkId: string; affiliateId: string; productId: string; amount: number }

@Injectable()
export class AffiliateService {
  constructor(
    @InjectRepository(AffiliateLink) private readonly linkRepo: Repository<AffiliateLink>,
    @InjectRepository(Product) private readonly productRepo: Repository<Product>,
    @InjectRepository(BusinessProfile) private readonly bizRepo: Repository<BusinessProfile>,
    private readonly dataSource: DataSource,
  ) {}

  // ── Seller side ───────────────────────────────────────────────────

  private async ownBusiness(userId: string) {
    const biz = await this.bizRepo.findOne({ where: { userId } });
    if (!biz) throw new NotFoundException('Set up your business first');
    return biz;
  }

  async getProgramme(userId: string) {
    const biz = await this.ownBusiness(userId);
    return { businessId: biz.id, ratePercent: Number(biz.affiliateRate), maxRatePercent: MAX_AFFILIATE_RATE };
  }

  async setProgramme(userId: string, ratePercent: number) {
    const biz = await this.ownBusiness(userId);
    await this.bizRepo.update(biz.id, { affiliateRate: ratePercent, updatedBy: userId });
    return { businessId: biz.id, ratePercent, maxRatePercent: MAX_AFFILIATE_RATE };
  }

  // ── Creator side ──────────────────────────────────────────────────

  /** Active, orderable products from businesses that pay affiliates, excluding the caller's own. */
  async listProgrammeProducts(userId: string, limit: number) {
    const rows = await this.dataSource.query(
      `SELECT p.id, p.name, p.price, p.deal_price AS "dealPrice", p.deal_ends_at AS "dealEndsAt", p.images,
              p.business_id AS "businessId", b.business_name AS "businessName", b.affiliate_rate AS "ratePercent"
         FROM products p JOIN business_profiles b ON b.id = p.business_id AND b.deleted_at IS NULL
        WHERE p.deleted_at IS NULL AND p.status = 'active' AND p.type <> 'service'
          AND b.affiliate_rate > 0 AND b.user_id <> $1
        ORDER BY b.affiliate_rate DESC, p.created_at DESC LIMIT $2`,
      [userId, limit],
    );
    return rows;
  }

  /** Products a member may tag in a post: their own, and ones from sellers who pay affiliates. */
  async taggableProducts(userId: string) {
    const own = await this.dataSource.query(
      `SELECT p.id, p.name, p.price, p.images, p.type
         FROM products p JOIN business_profiles b ON b.id = p.business_id AND b.deleted_at IS NULL
        WHERE b.user_id = $1 AND p.deleted_at IS NULL AND p.status = 'active'
        ORDER BY p.created_at DESC LIMIT 50`,
      [userId],
    );
    return { own, programme: await this.listProgrammeProducts(userId, 50) };
  }

  private newCode() {
    return randomBytes(6).toString('base64url');
  }

  /** Returns the creator's link for a product, creating it if needed. */
  async ensureLink(affiliateId: string, product: Pick<Product, 'id' | 'businessId'>): Promise<AffiliateLink> {
    const existing = await this.linkRepo.findOne({ where: { affiliateId, productId: product.id } });
    if (existing) return existing;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.linkRepo.save(this.linkRepo.create({
          affiliateId, productId: product.id, businessId: product.businessId, code: this.newCode(), createdBy: affiliateId,
        }));
      } catch (err) {
        const again = await this.linkRepo.findOne({ where: { affiliateId, productId: product.id } });
        if (again) return again; // created by a parallel request
        if (attempt === 2) throw err; // otherwise the random code collided, so retry
      }
    }
    throw new BadRequestException('Could not create the link');
  }

  async createLink(userId: string, productId: string) {
    const product = await this.productRepo.findOne({ where: { id: productId } });
    if (!product || product.status !== ProductStatus.ACTIVE || product.type === ProductType.SERVICE) {
      throw new NotFoundException('Product not available for affiliate links');
    }
    const biz = await this.bizRepo.findOne({ where: { id: product.businessId } });
    if (!biz || Number(biz.affiliateRate) <= 0) throw new BadRequestException('This seller does not run an affiliate programme');
    if (biz.userId === userId) throw new BadRequestException('You cannot create an affiliate link for your own product');
    return this.ensureLink(userId, product);
  }

  async listLinks(userId: string) {
    return this.dataSource.query(
      `SELECT l.id, l.code, l.clicks, l.product_id AS "productId", l.business_id AS "businessId", l.created_at AS "createdAt",
              p.name AS "productName", p.price, p.images, b.business_name AS "businessName", b.affiliate_rate AS "ratePercent",
              COALESCE(sum(c.amount) FILTER (WHERE c.status = 'pending'), 0) AS "pendingUsd",
              COALESCE(sum(c.amount) FILTER (WHERE c.status = 'earned'), 0) AS "earnedUsd",
              count(c.id) FILTER (WHERE c.status <> 'cancelled') AS orders
         FROM affiliate_links l
         JOIN products p ON p.id = l.product_id
         JOIN business_profiles b ON b.id = l.business_id
         LEFT JOIN affiliate_commissions c ON c.link_id = l.id
        WHERE l.affiliate_id = $1 AND l.deleted_at IS NULL
        GROUP BY l.id, p.id, b.id ORDER BY l.created_at DESC`,
      [userId],
    ).then((rows: any[]) => rows.map((r) => ({
      ...r, clicks: Number(r.clicks), orders: Number(r.orders), pendingUsd: Number(r.pendingUsd), earnedUsd: Number(r.earnedUsd),
    })));
  }

  async earnings(userId: string) {
    const [row] = await this.dataSource.query(
      `SELECT COALESCE(sum(amount) FILTER (WHERE status = 'pending'), 0) AS pending,
              COALESCE(sum(amount) FILTER (WHERE status = 'earned'), 0) AS earned,
              count(*) FILTER (WHERE status <> 'cancelled') AS sales
         FROM affiliate_commissions WHERE affiliate_id = $1`,
      [userId],
    );
    const clicks = await this.dataSource.query(`SELECT COALESCE(sum(clicks), 0) AS clicks FROM affiliate_links WHERE affiliate_id = $1`, [userId]);
    return { pendingUsd: Number(row.pending), earnedUsd: Number(row.earned), sales: Number(row.sales), clicks: Number(clicks[0].clicks) };
  }

  /** Looks up a shared link and counts the visit (the owner's own visits are not counted). */
  async visit(userId: string, code: string) {
    const link = await this.linkRepo.findOne({ where: { code } });
    if (!link) throw new NotFoundException('Link not found');
    const product = await this.productRepo.findOne({ where: { id: link.productId } });
    const biz = await this.bizRepo.findOne({ where: { id: link.businessId } });
    if (!product || !biz) throw new NotFoundException('Link not found');
    if (link.affiliateId !== userId) await this.linkRepo.increment({ id: link.id }, 'clicks', 1);
    return {
      code: link.code, productId: product.id, businessId: biz.id, productName: product.name,
      active: Number(biz.affiliateRate) > 0 && product.status === ProductStatus.ACTIVE,
    };
  }

  // ── Orders ────────────────────────────────────────────────────────

  /**
   * Works out the commission each valid code earns. A code is ignored (the purchase still goes ahead) when it is unknown,
   * for another product or business, belongs to the buyer or the seller, or the programme has ended.
   */
  async price(
    buyerId: string,
    business: Pick<BusinessProfile, 'id' | 'userId' | 'affiliateRate'>,
    items: Array<{ productId: string; price: number; quantity: number; affiliateCode?: string }>,
  ): Promise<PricedCommission[]> {
    const rate = Number(business.affiliateRate);
    const codes = [...new Set(items.map((i) => i.affiliateCode).filter((c): c is string => !!c))];
    if (rate <= 0 || !codes.length) return [];
    const links = await this.linkRepo.find({ where: { code: In(codes) } });
    const out: PricedCommission[] = [];
    const used = new Set<string>();
    for (const item of items) {
      const link = links.find((l) => l.code === item.affiliateCode);
      if (!link || used.has(link.id)) continue;
      if (link.productId !== item.productId || link.businessId !== business.id) continue;
      if (link.affiliateId === buyerId || link.affiliateId === business.userId) continue;
      used.add(link.id);
      out.push({ linkId: link.id, affiliateId: link.affiliateId, productId: link.productId, amount: round2((item.price * item.quantity * rate) / 100) });
    }
    return out.filter((c) => c.amount > 0);
  }

  async record(manager: EntityManager, orderId: string, businessId: string, commissions: PricedCommission[]) {
    for (const c of commissions) {
      await manager.query(
        `INSERT INTO affiliate_commissions (id, order_id, link_id, affiliate_id, business_id, product_id, amount, status, created_by, version)
         VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, $6, 'pending', $3, 1) ON CONFLICT DO NOTHING`,
        [orderId, c.linkId, c.affiliateId, businessId, c.productId, c.amount],
      );
    }
  }

  async cancelForOrder(manager: EntityManager, orderId: string) {
    await manager.query(`UPDATE affiliate_commissions SET status = 'cancelled', updated_at = now() WHERE order_id = $1 AND status = 'pending'`, [orderId]);
  }

  /** Delivery confirms the sale: commissions become earned and a pending payout is recorded for each affiliate. */
  async settleForOrder(manager: EntityManager, orderId: string) {
    const res = await manager.query(
      `UPDATE affiliate_commissions SET status = 'earned', updated_at = now() WHERE order_id = $1 AND status = 'pending'
       RETURNING affiliate_id, amount`,
      [orderId],
    );
    const rows = Array.isArray(res[0]) ? res[0] : res;
    for (const r of rows) {
      await manager.query(
        `INSERT INTO transactions (id, user_id, order_id, type, amount, currency, status, stripe_metadata, created_by, version)
         VALUES (uuid_generate_v4(), $1, $2, 'payout', $3, 'USD', 'pending', '{"kind":"affiliate_commission"}'::jsonb, $1, 1)`,
        [r.affiliate_id, orderId, r.amount],
      );
    }
  }
}
