/**
 * verify-seed.ts — runs against the containerised DB to confirm
 * all seed data was created with correct metadata fields.
 *
 * Run: docker compose exec backend ts-node -r tsconfig-paths/register src/database/seeds/verify-seed.ts
 */
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { config } from 'dotenv';

config();

const ds = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  synchronize: false,
  logging: false,
});

async function verify() {
  await ds.initialize();
  console.log('Connected. Verifying seed data...\n');

  const checks: Array<{ name: string; query: string; expectation: (row: any) => boolean; expectText: string }> = [
    {
      name: 'users ≥ 1,000',
      query: `SELECT COUNT(*) as cnt FROM users WHERE deleted_at IS NULL`,
      expectation: (r) => parseInt(r.cnt) >= 1000,
      expectText: '>= 1000',
    },
    {
      name: 'posts ≥ 5,000',
      query: `SELECT COUNT(*) as cnt FROM posts WHERE deleted_at IS NULL`,
      expectation: (r) => parseInt(r.cnt) >= 5000,
      expectText: '>= 5000',
    },
    {
      name: 'business profiles ≥ 300',
      query: `SELECT COUNT(*) as cnt FROM business_profiles WHERE deleted_at IS NULL`,
      expectation: (r) => parseInt(r.cnt) >= 300,
      expectText: '>= 300',
    },
    {
      name: 'orders ≥ 2,000',
      query: `SELECT COUNT(*) as cnt FROM orders WHERE deleted_at IS NULL`,
      expectation: (r) => parseInt(r.cnt) >= 2000,
      expectText: '>= 2000',
    },
    {
      name: 'all users have created_at',
      query: `SELECT COUNT(*) as cnt FROM users WHERE created_at IS NULL`,
      expectation: (r) => parseInt(r.cnt) === 0,
      expectText: '= 0 (no nulls)',
    },
    {
      name: 'all users have version field',
      query: `SELECT COUNT(*) as cnt FROM users WHERE version IS NULL`,
      expectation: (r) => parseInt(r.cnt) === 0,
      expectText: '= 0 (no nulls)',
    },
    {
      name: 'follows: follower counts are accurate',
      query: `
        SELECT COUNT(*) as cnt FROM users u
        WHERE u.followers_count != (
          SELECT COUNT(*) FROM follows f
          WHERE f.following_id = u.id AND f.deleted_at IS NULL
        )
      `,
      expectation: (r) => parseInt(r.cnt) === 0,
      expectText: '= 0 discrepancies',
    },
    {
      name: 'posts: posts_count is accurate on users',
      query: `
        SELECT COUNT(*) as cnt FROM users u
        WHERE u.posts_count != (
          SELECT COUNT(*) FROM posts p
          WHERE p.user_id = u.id AND p.deleted_at IS NULL
        )
      `,
      expectation: (r) => parseInt(r.cnt) === 0,
      expectText: '= 0 discrepancies',
    },
    {
      name: 'all transactions have status',
      query: `SELECT COUNT(*) as cnt FROM transactions WHERE status IS NULL`,
      expectation: (r) => parseInt(r.cnt) === 0,
      expectText: '= 0 (no nulls)',
    },
  ];

  let passed = 0;
  let failed = 0;

  for (const check of checks) {
    const [row] = await ds.query(check.query);
    const ok = check.expectation(row);
    const icon = ok ? '✓' : '✗';
    const actual = Object.values(row)[0];
    if (ok) {
      console.log(`  ${icon} ${check.name}: ${actual} (expected ${check.expectText})`);
      passed++;
    } else {
      console.error(`  ${icon} FAIL ${check.name}: ${actual} (expected ${check.expectText})`);
      failed++;
    }
  }

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  await ds.destroy();
  process.exit(failed > 0 ? 1 : 0);
}

verify().catch((err) => {
  console.error('Verify script failed:', err);
  process.exit(1);
});
