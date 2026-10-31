import { Injectable, BadRequestException, ConflictException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

export const POINTS_PER_DOLLAR = 1;
export const POINT_VALUE_USD = 0.01;
// Points may pay for at most this share of an order
export const MAX_REDEEM_SHARE = 0.5;

const TIERS = [
  { name: 'Bronze', min: 0 },
  { name: 'Silver', min: 500 },
  { name: 'Gold', min: 2000 },
  { name: 'Platinum', min: 5000 },
];
const round2 = (n: number) => Math.round(n * 100) / 100;

@Injectable()
export class LoyaltyService {
  constructor(private readonly dataSource: DataSource) {}

  /** Checks a redemption request against the cap and returns the discount it is worth. Does not take the points. */
  quote(points: number, subtotal: number): { points: number; discount: number } {
    if (!points) return { points: 0, discount: 0 };
    const maxPoints = Math.floor((subtotal * MAX_REDEEM_SHARE) / POINT_VALUE_USD);
    if (points > maxPoints) {
      throw new BadRequestException(`Points can pay for at most half of an order (up to ${maxPoints} points on this order)`);
    }
    return { points, discount: round2(points * POINT_VALUE_USD) };
  }

  /** Takes points off the balance in the order's transaction. The guard in WHERE stops a double spend. */
  async reserve(manager: EntityManager, userId: string, points: number, orderId: string) {
    if (!points) return;
    const res = await manager.query(
      `UPDATE loyalty_accounts SET points = points - $2, updated_at = now() WHERE user_id = $1 AND points >= $2 RETURNING points`,
      [userId, points],
    );
    const rows = Array.isArray(res[0]) ? res[0] : res;
    if (!rows.length) {
      const bal = await manager.query(`SELECT points FROM loyalty_accounts WHERE user_id = $1`, [userId]);
      throw new ConflictException(`You only have ${bal[0]?.points ?? 0} points`);
    }
    await manager.query(
      `INSERT INTO loyalty_events (id, user_id, delta, reason, order_id, balance_after, created_by, version)
       VALUES (uuid_generate_v4(), $1, $2, 'redeem', $3, $4, $1, 1)`,
      [userId, -points, orderId, rows[0].points],
    );
  }

  /** Gives redeemed points back when an order is cancelled or refunded. Safe to call twice. */
  async restore(manager: EntityManager, orderId: string) {
    const spent = await manager.query(`SELECT user_id, -delta AS points FROM loyalty_events WHERE order_id = $1 AND reason = 'redeem'`, [orderId]);
    if (!spent.length) return;
    const { user_id: userId, points } = spent[0];
    const ins = await manager.query(
      `INSERT INTO loyalty_events (id, user_id, delta, reason, order_id, balance_after, created_by, version)
       VALUES (uuid_generate_v4(), $1, $2, 'restore', $3, 0, $1, 1) ON CONFLICT DO NOTHING RETURNING id`,
      [userId, points, orderId],
    );
    if (!ins.length) return;
    await this.credit(manager, userId, points, false, ins[0].id);
  }

  /** Awards points for a delivered order, once. */
  async earn(manager: EntityManager, order: { id: string; customerId: string; totalAmount: number | string }) {
    const points = Math.floor(Number(order.totalAmount) * POINTS_PER_DOLLAR);
    if (points <= 0) return 0;
    const ins = await manager.query(
      `INSERT INTO loyalty_events (id, user_id, delta, reason, order_id, balance_after, created_by, version)
       VALUES (uuid_generate_v4(), $1, $2, 'earn', $3, 0, $1, 1) ON CONFLICT DO NOTHING RETURNING id`,
      [order.customerId, points, order.id],
    );
    if (!ins.length) return 0;
    await this.credit(manager, order.customerId, points, true, ins[0].id);
    return points;
  }

  private async credit(manager: EntityManager, userId: string, points: number, lifetime: boolean, eventId: string) {
    const res = await manager.query(
      `INSERT INTO loyalty_accounts (id, user_id, points, lifetime_points, created_by, version)
       VALUES (uuid_generate_v4(), $1, $2, $3, $1, 1)
       ON CONFLICT (user_id) DO UPDATE SET points = loyalty_accounts.points + $2,
         lifetime_points = loyalty_accounts.lifetime_points + $3, updated_at = now()
       RETURNING points`,
      [userId, points, lifetime ? points : 0],
    );
    const rows = Array.isArray(res[0]) ? res[0] : res;
    await manager.query(`UPDATE loyalty_events SET balance_after = $2 WHERE id = $1`, [eventId, rows[0].points]);
  }

  async getSummary(userId: string) {
    const [acc] = await this.dataSource.query(`SELECT points, lifetime_points FROM loyalty_accounts WHERE user_id = $1`, [userId]);
    const points = Number(acc?.points ?? 0);
    const lifetime = Number(acc?.lifetime_points ?? 0);
    const tierIndex = TIERS.reduce((idx, t, i) => (lifetime >= t.min ? i : idx), 0);
    const next = TIERS[tierIndex + 1] ?? null;

    const [stats] = await this.dataSource.query(
      `SELECT (SELECT count(*) FROM orders WHERE customer_id = $1 AND status = 'delivered' AND deleted_at IS NULL) AS delivered,
              (SELECT count(*) FROM affiliate_commissions WHERE affiliate_id = $1 AND status = 'earned') AS affiliate_sales`,
      [userId],
    );
    const delivered = Number(stats.delivered);
    const badges = [
      { key: 'first_purchase', label: 'First purchase', description: 'Received your first order', earned: delivered >= 1 },
      { key: 'regular', label: 'Regular', description: 'Received 5 orders', earned: delivered >= 5 },
      { key: 'big_spender', label: 'Big spender', description: 'Earned 1000 points', earned: lifetime >= 1000 },
      { key: 'affiliate', label: 'Affiliate', description: 'Earned an affiliate commission', earned: Number(stats.affiliate_sales) >= 1 },
    ];
    const history = await this.dataSource.query(
      `SELECT id, delta, reason, order_id AS "orderId", balance_after AS "balanceAfter", created_at AS "createdAt"
         FROM loyalty_events WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`,
      [userId],
    );
    return {
      points,
      lifetimePoints: lifetime,
      tier: { name: TIERS[tierIndex].name, next: next ? { name: next.name, pointsNeeded: next.min - lifetime } : null },
      badges,
      history,
      rules: { pointsPerDollar: POINTS_PER_DOLLAR, pointValueUsd: POINT_VALUE_USD, maxRedeemShare: MAX_REDEEM_SHARE },
    };
  }
}
