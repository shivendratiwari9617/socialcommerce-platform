import {
  Injectable, Logger, ForbiddenException, BadRequestException, NotFoundException, UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { createHash, randomBytes } from 'crypto';
import type { Response } from 'express';

import { User, UserRole, ProfileType, AccountStatus } from '../../database/entities/user.entity';
import { BusinessCategory } from '../../database/entities/commerce.entity';
import { InsightApiKey, InsightSubscription } from '../../database/entities/insights.entity';
import { AuditService } from '../../common/audit/audit.service';
import { MailService } from '../../common/mail/mail.service';
import { ReportQueryDto, CreateSubscriptionDto } from './dto/market-insights.dto';

// Bump when the privacy policy text changes so people can be asked again
export const PRIVACY_POLICY_VERSION = '2026-11-01';
const MAX_KEYS_PER_USER = 5;
const MAX_SUBSCRIPTIONS_PER_USER = 5;
const DAY_MS = 86_400_000;

type Interval = 'day' | 'week' | 'month';
interface Opts { days: number; groupBy: 'category' | 'city'; interval: Interval; city?: string; limit: number }

const round2 = (n: number) => Math.round(n * 100) / 100;
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Transactions counted as real sales: paid or later orders, confirmed or completed bookings, in USD
const COMMERCE_CTE = `
  WITH facts AS (
    SELECT o.business_id, o.created_at AS ts, o.total_amount::numeric AS amount
      FROM orders o
     WHERE o.deleted_at IS NULL AND o.currency = 'USD' AND o.status IN ('paid','processing','shipped','delivered')
    UNION ALL
    SELECT b.business_id, b.created_at, b.amount::numeric
      FROM bookings b
     WHERE b.deleted_at IS NULL AND b.currency = 'USD' AND b.status IN ('confirmed','completed')
  ), eligible AS (
    SELECT f.business_id, f.ts, f.amount,
           COALESCE(NULLIF(lower(trim(bp.city)), ''), 'unknown') AS city,
           bp.category::text AS category
      FROM facts f
      JOIN business_profiles bp ON bp.id = f.business_id AND bp.deleted_at IS NULL
      JOIN users u ON u.id = bp.user_id AND u.deleted_at IS NULL AND u.insights_consent = true
  )`;

@Injectable()
export class MarketInsightsService {
  private readonly logger = new Logger(MarketInsightsService.name);
  readonly minGroupSize: number;

  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(InsightApiKey) private readonly keyRepo: Repository<InsightApiKey>,
    @InjectRepository(InsightSubscription) private readonly subRepo: Repository<InsightSubscription>,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    config: ConfigService,
  ) {
    // Groups smaller than this are never shown. Never lower than 2 whatever the setting.
    this.minGroupSize = Math.max(2, Number(config.get('INSIGHTS_MIN_GROUP_SIZE', 5)) || 5);
  }

  // ── Access ────────────────────────────────────────────────────────

  canAccess(user?: Pick<User, 'role' | 'profileType'> | null): boolean {
    return !!user && (user.role === UserRole.ADMIN || user.profileType === ProfileType.BUSINESS);
  }

  assertAnalyst(user: Pick<User, 'role' | 'profileType'>) {
    if (!this.canAccess(user)) throw new ForbiddenException('Market insights are available to business accounts');
  }

  // ── Consent ───────────────────────────────────────────────────────

  consentView(u: Pick<User, 'insightsConsent' | 'insightsConsentAt' | 'insightsConsentVersion'>) {
    return {
      insightsSharing: !!u.insightsConsent,
      consentedAt: u.insightsConsent ? u.insightsConsentAt : null,
      consentedPolicyVersion: u.insightsConsent ? u.insightsConsentVersion : null,
      currentPolicyVersion: PRIVACY_POLICY_VERSION,
    };
  }

  async getConsent(userId: string) {
    const u = await this.userRepo.findOne({ where: { id: userId } });
    if (!u) throw new NotFoundException('User not found');
    return this.consentView(u);
  }

  async setConsent(userId: string, granted: boolean, ipAddress: string) {
    const before = await this.userRepo.findOne({ where: { id: userId } });
    if (!before) throw new NotFoundException('User not found');
    await this.userRepo.update(userId, {
      insightsConsent: granted,
      insightsConsentAt: new Date(),
      insightsConsentVersion: PRIVACY_POLICY_VERSION,
      updatedBy: userId,
    });
    await this.audit.log({
      actorId: userId, action: granted ? 'INSIGHTS_CONSENT_GRANTED' : 'INSIGHTS_CONSENT_WITHDRAWN',
      entityType: 'User', entityId: userId,
      beforeState: { insightsConsent: before.insightsConsent },
      afterState: { insightsConsent: granted, policyVersion: PRIVACY_POLICY_VERSION },
      ipAddress,
    });
    return this.getConsent(userId);
  }

  meta(user: User) {
    return {
      minGroupSize: this.minGroupSize,
      policyVersion: PRIVACY_POLICY_VERSION,
      canAccess: this.canAccess(user),
      categories: Object.values(BusinessCategory),
    };
  }

  // ── Reports ───────────────────────────────────────────────────────

  private normalise(q: ReportQueryDto): Opts {
    const days = q.days ?? 30;
    return {
      days,
      groupBy: q.groupBy === 'city' ? 'city' : 'category',
      interval: q.interval ?? (days <= 14 ? 'day' : days <= 90 ? 'week' : 'month'),
      city: q.city?.trim() || undefined,
      limit: q.limit ?? 20,
    };
  }

  private windows(days: number) {
    const to = new Date();
    const from = new Date(to.getTime() - days * DAY_MS);
    const prevFrom = new Date(from.getTime() - days * DAY_MS);
    return { to, from, prevFrom };
  }

  private growth(current: number, previous: number, previousContributors: number): number | null {
    if (previousContributors < this.minGroupSize || previous <= 0) return null;
    return Math.round(((current - previous) / previous) * 1000) / 10;
  }

  async commerceReport(q: ReportQueryDto) {
    const o = this.normalise(q);
    const { to, from, prevFrom } = this.windows(o.days);
    const dim = o.groupBy === 'city' ? 'city' : 'category'; // fixed choice, never user text
    const min = this.minGroupSize;

    const [rowsRaw, seriesRaw, totalRaw] = await Promise.all([
      this.dataSource.query(
        `${COMMERCE_CTE}
         SELECT ${dim} AS key,
                count(*) FILTER (WHERE ts >= $1) AS transactions,
                COALESCE(sum(amount) FILTER (WHERE ts >= $1), 0) AS gmv,
                count(DISTINCT business_id) FILTER (WHERE ts >= $1) AS sellers,
                COALESCE(sum(amount) FILTER (WHERE ts < $1), 0) AS prev_gmv,
                count(DISTINCT business_id) FILTER (WHERE ts < $1) AS prev_sellers
           FROM eligible
          WHERE ts >= $2 AND ts < $3
          GROUP BY 1
         HAVING count(*) FILTER (WHERE ts >= $1) > 0
          ORDER BY gmv DESC`,
        [from, prevFrom, to],
      ),
      this.dataSource.query(
        `${COMMERCE_CTE}
         SELECT date_trunc('${o.interval}', ts) AS bucket, count(*) AS transactions,
                sum(amount) AS gmv, count(DISTINCT business_id) AS sellers
           FROM eligible
          WHERE ts >= $1 AND ts < $2
          GROUP BY 1 ORDER BY 1`,
        [from, to],
      ),
      this.dataSource.query(
        `${COMMERCE_CTE}
         SELECT count(*) AS transactions, COALESCE(sum(amount), 0) AS gmv, count(DISTINCT business_id) AS sellers
           FROM eligible WHERE ts >= $1 AND ts < $2`,
        [from, to],
      ),
    ]);

    const rows = (rowsRaw as any[])
      .filter((r) => Number(r.sellers) >= min)
      .slice(0, o.limit)
      .map((r) => ({
        key: r.key as string,
        transactions: Number(r.transactions),
        gmvUsd: round2(Number(r.gmv)),
        avgOrderUsd: round2(Number(r.gmv) / Number(r.transactions)),
        sellers: Number(r.sellers),
        changePct: this.growth(Number(r.gmv), Number(r.prev_gmv), Number(r.prev_sellers)),
      }));
    const series = (seriesRaw as any[])
      .filter((r) => Number(r.sellers) >= min)
      .map((r) => ({
        bucket: new Date(r.bucket).toISOString().slice(0, 10),
        transactions: Number(r.transactions),
        gmvUsd: round2(Number(r.gmv)),
        sellers: Number(r.sellers),
      }));
    const t = totalRaw[0];
    const totals = Number(t.sellers) >= min
      ? {
          transactions: Number(t.transactions),
          gmvUsd: round2(Number(t.gmv)),
          avgOrderUsd: round2(Number(t.gmv) / Number(t.transactions)),
          sellers: Number(t.sellers),
        }
      : null;

    return {
      report: 'commerce' as const,
      generatedAt: new Date().toISOString(),
      window: { from: from.toISOString(), to: to.toISOString(), days: o.days },
      groupBy: o.groupBy,
      interval: o.interval,
      minGroupSize: min,
      totals,
      rows,
      series,
      suppressed: {
        groups: (rowsRaw as any[]).filter((r) => Number(r.sellers) < min).length,
        buckets: (seriesRaw as any[]).filter((r) => Number(r.sellers) < min).length,
      },
    };
  }

  async hashtagReport(q: ReportQueryDto) {
    const o = this.normalise(q);
    const { to, from, prevFrom } = this.windows(o.days);
    const min = this.minGroupSize;
    const params: any[] = [from, prevFrom, to];
    let cityFilter = '';
    if (o.city) {
      // Escape LIKE wildcards so the filter is a plain "contains" match
      params.push(`%${o.city.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      cityFilter = 'AND u.location ILIKE $4';
    }
    const raw: any[] = await this.dataSource.query(
      `SELECT h.name AS tag,
              count(*) FILTER (WHERE p.created_at >= $1) AS posts,
              count(DISTINCT p.user_id) FILTER (WHERE p.created_at >= $1) AS authors,
              count(*) FILTER (WHERE p.created_at < $1) AS prev_posts,
              count(DISTINCT p.user_id) FILTER (WHERE p.created_at < $1) AS prev_authors
         FROM post_hashtags ph
         JOIN hashtags h ON h.id = ph.hashtag_id
         JOIN posts p ON p.id = ph.post_id AND p.deleted_at IS NULL AND p.visibility = 'public'
         JOIN users u ON u.id = p.user_id AND u.deleted_at IS NULL AND u.insights_consent = true AND u.is_private = false
        WHERE p.created_at >= $2 AND p.created_at < $3 ${cityFilter}
        GROUP BY h.name
       HAVING count(*) FILTER (WHERE p.created_at >= $1) > 0
        ORDER BY posts DESC, authors DESC, h.name
        LIMIT 500`,
      params,
    );
    const rows = raw
      .filter((r) => Number(r.authors) >= min)
      .slice(0, o.limit)
      .map((r) => ({
        tag: r.tag as string,
        posts: Number(r.posts),
        authors: Number(r.authors),
        changePct: this.growth(Number(r.posts), Number(r.prev_posts), Number(r.prev_authors)),
      }));
    return {
      report: 'hashtags' as const,
      generatedAt: new Date().toISOString(),
      window: { from: from.toISOString(), to: to.toISOString(), days: o.days },
      city: o.city ?? null,
      minGroupSize: min,
      rows,
      suppressed: { groups: raw.filter((r) => Number(r.authors) < min).length },
    };
  }

  // ── Output ────────────────────────────────────────────────────────

  private csvCell(v: unknown): string {
    let s = v === null || v === undefined ? '' : String(v);
    // Stop spreadsheet apps from running text that begins like a formula
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  toCsv(report: Awaited<ReturnType<MarketInsightsService['commerceReport']>> | Awaited<ReturnType<MarketInsightsService['hashtagReport']>>): string {
    const lines: string[] = [];
    if (report.report === 'commerce') {
      lines.push([report.groupBy, 'transactions', 'gmv_usd', 'avg_order_usd', 'sellers', 'change_pct_vs_previous'].join(','));
      for (const r of report.rows) lines.push([r.key, r.transactions, r.gmvUsd, r.avgOrderUsd, r.sellers, r.changePct].map((v) => this.csvCell(v)).join(','));
    } else {
      lines.push(['hashtag', 'posts', 'authors', 'change_pct_vs_previous'].join(','));
      for (const r of report.rows) lines.push([r.tag, r.posts, r.authors, r.changePct].map((v) => this.csvCell(v)).join(','));
    }
    return lines.join('\r\n') + '\r\n';
  }

  respond(res: Response, report: Awaited<ReturnType<MarketInsightsService['commerceReport']>> | Awaited<ReturnType<MarketInsightsService['hashtagReport']>>, format?: 'json' | 'csv') {
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="market-${report.report}-${new Date().toISOString().slice(0, 10)}.csv"`);
      res.send(this.toCsv(report));
    } else {
      res.json({ success: true, data: report });
    }
  }

  async logExport(user: User, report: string, format: string | undefined, via: 'session' | 'api_key', ipAddress: string) {
    if (format !== 'csv' && via !== 'api_key') return;
    await this.audit.log({ actorId: user.id, action: 'INSIGHTS_EXPORT', entityType: 'MarketReport', metadata: { report, format: format ?? 'json', via }, ipAddress });
  }

  // ── API keys ──────────────────────────────────────────────────────

  private hashKey(raw: string) {
    return createHash('sha256').update(raw).digest('hex');
  }

  async listKeys(userId: string) {
    const keys = await this.keyRepo.find({ where: { userId }, order: { createdAt: 'DESC' } });
    return keys
      .filter((k) => !k.revokedAt)
      .map((k) => ({ id: k.id, name: k.name, keyPrefix: k.keyPrefix, createdAt: k.createdAt, lastUsedAt: k.lastUsedAt }));
  }

  async createKey(user: User, name: string, ipAddress: string) {
    const active = (await this.keyRepo.find({ where: { userId: user.id } })).filter((k) => !k.revokedAt).length;
    if (active >= MAX_KEYS_PER_USER) throw new BadRequestException(`You can have at most ${MAX_KEYS_PER_USER} active API keys`);
    const raw = `smi_${randomBytes(24).toString('hex')}`;
    const saved = await this.keyRepo.save(this.keyRepo.create({
      userId: user.id, name: name.trim(), keyPrefix: raw.slice(0, 12), keyHash: this.hashKey(raw), createdBy: user.id,
    }));
    await this.audit.log({ actorId: user.id, action: 'INSIGHTS_KEY_CREATED', entityType: 'InsightApiKey', entityId: saved.id, ipAddress });
    // The full key is returned once and cannot be shown again
    return { id: saved.id, name: saved.name, keyPrefix: saved.keyPrefix, createdAt: saved.createdAt, key: raw };
  }

  async revokeKey(userId: string, id: string, ipAddress: string) {
    const res = await this.keyRepo
      .createQueryBuilder()
      .update(InsightApiKey)
      .set({ revokedAt: new Date() })
      .where('id = :id AND user_id = :userId AND revoked_at IS NULL', { id, userId })
      .execute();
    if (!res.affected) throw new NotFoundException('API key not found');
    await this.audit.log({ actorId: userId, action: 'INSIGHTS_KEY_REVOKED', entityType: 'InsightApiKey', entityId: id, ipAddress });
    return { revoked: true };
  }

  async authenticateKey(raw: string | undefined): Promise<User> {
    if (!raw || raw.length > 100) throw new UnauthorizedException('A valid API key is required');
    const key = await this.keyRepo.findOne({ where: { keyHash: this.hashKey(raw) } });
    if (!key || key.revokedAt) throw new UnauthorizedException('A valid API key is required');
    const user = await this.userRepo.findOne({ where: { id: key.userId } });
    if (!user || user.status !== AccountStatus.ACTIVE) throw new UnauthorizedException('A valid API key is required');
    this.assertAnalyst(user);
    await this.keyRepo.update(key.id, { lastUsedAt: new Date() });
    return user;
  }

  // ── Scheduled delivery ────────────────────────────────────────────

  listSubscriptions(userId: string) {
    return this.subRepo.find({ where: { userId }, order: { createdAt: 'DESC' } });
  }

  async createSubscription(user: User, dto: CreateSubscriptionDto) {
    const count = await this.subRepo.count({ where: { userId: user.id } });
    if (count >= MAX_SUBSCRIPTIONS_PER_USER) throw new BadRequestException(`You can have at most ${MAX_SUBSCRIPTIONS_PER_USER} scheduled reports`);
    return this.subRepo.save(this.subRepo.create({
      userId: user.id, report: dto.report, frequency: dto.frequency, groupBy: dto.groupBy ?? 'category', createdBy: user.id,
    }));
  }

  async removeSubscription(userId: string, id: string) {
    const res = await this.subRepo.softDelete({ id, userId });
    if (!res.affected) throw new NotFoundException('Scheduled report not found');
    return { removed: true };
  }

  async sendNow(user: User, id: string) {
    const sub = await this.subRepo.findOne({ where: { id, userId: user.id } });
    if (!sub) throw new NotFoundException('Scheduled report not found');
    this.assertAnalyst(user);
    await this.deliver(sub, user);
    await this.subRepo.update(sub.id, { lastSentAt: new Date() });
    return { sent: true, to: user.email };
  }

  private async deliver(sub: Pick<InsightSubscription, 'report' | 'frequency' | 'groupBy'>, user: User) {
    const days = sub.frequency === 'weekly' ? 7 : 30;
    const q: ReportQueryDto = { days, groupBy: sub.groupBy, interval: sub.frequency === 'weekly' ? 'day' : 'week', limit: 10 };
    const report = sub.report === 'commerce' ? await this.commerceReport(q) : await this.hashtagReport(q);
    const csv = this.toCsv(report);
    const title = sub.report === 'commerce' ? `Sales by ${sub.groupBy}` : 'Trending hashtags';
    const head = sub.report === 'commerce' ? [sub.groupBy, 'Transactions', 'GMV (USD)', 'Sellers'] : ['Hashtag', 'Posts', 'Authors'];
    const body = report.report === 'commerce'
      ? report.rows.map((r) => [r.key, r.transactions, r.gmvUsd, r.sellers])
      : report.rows.map((r) => [`#${r.tag}`, r.posts, r.authors]);
    const th = head.map((h) => `<th style="text-align:left;padding:4px 12px;border-bottom:1px solid #ddd">${escapeHtml(String(h))}</th>`).join('');
    const tr = body.map((r) => `<tr>${r.map((c) => `<td style="padding:4px 12px">${escapeHtml(String(c))}</td>`).join('')}</tr>`).join('');
    const empty = body.length === 0 ? `<p>No groups met the minimum size of ${report.minGroupSize} contributors in this period.</p>` : '';
    const html = `<h3>${escapeHtml(title)} (last ${days} days)</h3><table style="border-collapse:collapse">${th ? `<tr>${th}</tr>` : ''}${tr}</table>${empty}<p style="color:#666;font-size:12px">Aggregated and anonymised. Groups with fewer than ${report.minGroupSize} contributors are hidden. Full data is attached as CSV.</p>`;
    const text = `${title} (last ${days} days)\n\n${csv}\nAggregated and anonymised. Groups with fewer than ${report.minGroupSize} contributors are hidden.`;
    await this.mail.send(user.email, `Your ${sub.frequency} market report: ${title}`, html, text, [
      { filename: `market-${sub.report}-${new Date().toISOString().slice(0, 10)}.csv`, content: csv, contentType: 'text/csv' },
    ]);
  }

  // Claims due subscriptions in one statement so overlapping runs never send twice
  async runDue(): Promise<{ sent: number; skipped: number }> {
    const claimed: Array<Pick<InsightSubscription, 'id' | 'userId' | 'report' | 'frequency' | 'groupBy'>> = await this.dataSource.transaction(async (manager) => {
      const result = await manager.query(
        `UPDATE insight_subscriptions SET last_sent_at = now(), updated_at = now()
          WHERE id IN (
            SELECT id FROM insight_subscriptions
             WHERE deleted_at IS NULL AND (
                   last_sent_at IS NULL
                OR (frequency = 'weekly' AND last_sent_at <= now() - interval '7 days')
                OR (frequency = 'monthly' AND last_sent_at <= now() - interval '30 days'))
             ORDER BY created_at LIMIT 50
             FOR UPDATE SKIP LOCKED)
        RETURNING id, user_id AS "userId", report, frequency, group_by AS "groupBy"`,
      );
      return Array.isArray(result[0]) ? result[0] : result;
    });
    let sent = 0;
    let skipped = 0;
    for (const sub of claimed) {
      try {
        const user = await this.userRepo.findOne({ where: { id: sub.userId } });
        if (!user || user.status !== AccountStatus.ACTIVE || !this.canAccess(user)) { skipped++; continue; }
        await this.deliver(sub, user);
        sent++;
      } catch (err) {
        skipped++;
        this.logger.warn(`Scheduled report ${sub.id} failed: ${(err as Error).message}`);
      }
    }
    return { sent, skipped };
  }

  @Cron(CronExpression.EVERY_HOUR)
  async deliveryJob() {
    try {
      const { sent, skipped } = await this.runDue();
      if (sent || skipped) this.logger.log(`Scheduled reports sent ${sent}, skipped ${skipped}`);
    } catch (err) {
      this.logger.error(`Report delivery run failed: ${(err as Error).message}`);
    }
  }
}
