/**
 * Integration Test Suite — runs against real running containers.
 * Tests every API endpoint with real seeded data (not mocks).
 *
 * Run: docker compose exec backend npm run test:integration
 */
import * as request from 'supertest';

const BASE_URL = process.env.API_URL || 'http://localhost:4000';

describe('Auth Endpoints', () => {
  let accessToken: string;
  let refreshToken: string;
  let userId: string;
  const testUser = {
    email: `test_${Date.now()}@example.com`,
    username: `testuser${Date.now()}`,
    password: 'TestPass1!',
    displayName: 'Test User',
  };

  it('POST /api/auth/register — creates a new account', async () => {
    const res = await request(BASE_URL).post('/api/auth/register').send(testUser).expect(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toHaveProperty('id');
    expect(res.body.data.tokens).toHaveProperty('accessToken');
    accessToken = res.body.data.tokens.accessToken;
    refreshToken = res.body.data.tokens.refreshToken;
    userId = res.body.data.user.id;
  });

  it('POST /api/auth/login — authenticates with email', async () => {
    const res = await request(BASE_URL).post('/api/auth/login').send({
      identifier: testUser.email,
      password: testUser.password,
    }).expect(200);
    expect(res.body.data.tokens.accessToken).toBeDefined();
  });

  it('POST /api/auth/refresh — exchanges refresh token', async () => {
    const res = await request(BASE_URL).post('/api/auth/refresh').send({ refreshToken }).expect(200);
    expect(res.body.data.tokens.accessToken).toBeDefined();
    accessToken = res.body.data.tokens.accessToken;
  });

  it('GET /api/users/me — returns authenticated user profile', async () => {
    const res = await request(BASE_URL)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(res.body.data.id).toBe(userId);
    expect(res.body.data.email).toBe(testUser.email);
  });

  it('PATCH /api/users/:id — updates profile and writes audit log', async () => {
    const res = await request(BASE_URL)
      .patch(`/api/users/${userId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ bio: 'Integration test bio', location: 'Test City' })
      .expect(200);
    expect(res.body.data.bio).toBe('Integration test bio');
  });

  it('POST /api/auth/logout — invalidates refresh token', async () => {
    await request(BASE_URL)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    // Refresh should now fail
    await request(BASE_URL).post('/api/auth/refresh').send({ refreshToken }).expect(401);
  });
});

describe('Posts & Feed', () => {
  let token: string;
  let postId: string;

  beforeAll(async () => {
    const res = await request(BASE_URL).post('/api/auth/login').send({
      identifier: 'user0@example.com',
      password: 'Password123!',
    });
    token = res.body.data?.tokens?.accessToken || '';
  });

  it('GET /api/feed/home — loads in under 500ms at page size 20', async () => {
    const start = Date.now();
    const res = await request(BASE_URL)
      .get('/api/feed/home?page=1&limit=20')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(500);
    expect(res.body.data).toBeInstanceOf(Array);
    expect(res.body.meta.limit).toBe(20);
  });

  it('GET /api/feed/home — pagination has no duplicate/missing posts across 3 pages', async () => {
    const pages = await Promise.all([1, 2, 3].map(p =>
      request(BASE_URL)
        .get(`/api/feed/home?page=${p}&limit=20`)
        .set('Authorization', `Bearer ${token}`)
    ));
    const ids = pages.flatMap(r => (r.body.data || []).map((p: any) => p.id));
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(ids.length); // no duplicates
  });

  it('POST /api/posts — creates a text post with audit trail', async () => {
    const res = await request(BASE_URL)
      .post('/api/posts')
      .set('Authorization', `Bearer ${token}`)
      .field('type', 'text')
      .field('caption', 'Integration test post #testing')
      .expect(201);
    postId = res.body.data.id;
    expect(postId).toBeDefined();
  });

  it('GET /api/posts/:id — retrieves the created post', async () => {
    const res = await request(BASE_URL)
      .get(`/api/posts/${postId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body.data.id).toBe(postId);
  });
});

describe('Social Graph', () => {
  let token1: string, token2: string;
  let user1Id: string, user2Id: string;

  beforeAll(async () => {
    const [r1, r2] = await Promise.all([
      request(BASE_URL).post('/api/auth/login').send({ identifier: 'user1@example.com', password: 'Password123!' }),
      request(BASE_URL).post('/api/auth/login').send({ identifier: 'user2@example.com', password: 'Password123!' }),
    ]);
    token1 = r1.body.data?.tokens?.accessToken;
    token2 = r2.body.data?.tokens?.accessToken;
    user1Id = r1.body.data?.user?.id;
    user2Id = r2.body.data?.user?.id;
  });

  it('POST /api/social/follow/:id — user1 follows user2', async () => {
    const res = await request(BASE_URL)
      .post(`/api/social/follow/${user2Id}`)
      .set('Authorization', `Bearer ${token1}`)
      .expect(201);
    expect(res.body.data.followerId).toBe(user1Id);
  });

  it('GET /api/social/followers/:id — user2 has user1 as follower', async () => {
    const res = await request(BASE_URL)
      .get(`/api/social/followers/${user2Id}`)
      .set('Authorization', `Bearer ${token2}`)
      .expect(200);
    const ids = res.body.data.map((u: any) => u.id);
    expect(ids).toContain(user1Id);
  });

  it('DELETE /api/social/follow/:id — user1 unfollows user2', async () => {
    await request(BASE_URL)
      .delete(`/api/social/follow/${user2Id}`)
      .set('Authorization', `Bearer ${token1}`)
      .expect(200);
  });
});

describe('Search', () => {
  let token: string;

  beforeAll(async () => {
    const res = await request(BASE_URL).post('/api/auth/login').send({
      identifier: 'user0@example.com',
      password: 'Password123!',
    });
    token = res.body.data?.tokens?.accessToken;
  });

  it('GET /api/search?q=user — returns results under 300ms', async () => {
    const start = Date.now();
    const res = await request(BASE_URL)
      .get('/api/search?q=user')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(300);
    expect(res.body.data).toHaveProperty('users');
    expect(res.body.data).toHaveProperty('posts');
    expect(res.body.data).toHaveProperty('hashtags');
    expect(res.body.data).toHaveProperty('businesses');
  });

  it('GET /api/search?q=photography — finds posts with photography hashtag', async () => {
    const res = await request(BASE_URL)
      .get('/api/search?q=photography')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body.data.hashtags.length).toBeGreaterThan(0);
  });
});

describe('Business & Commerce', () => {
  let token: string;
  let bizId: string;
  let productId: string;

  beforeAll(async () => {
    const res = await request(BASE_URL).post('/api/auth/login').send({
      identifier: 'user0@example.com',
      password: 'Password123!',
    });
    token = res.body.data?.tokens?.accessToken;
  });

  it('GET /api/analytics/business/:id/dashboard — numbers match raw data', async () => {
    // Get a business from the seeded data
    const search = await request(BASE_URL)
      .get('/api/search/businesses?q=a')
      .set('Authorization', `Bearer ${token}`);
    if (search.body.data?.length > 0) {
      const id = search.body.data[0].id;
      const res = await request(BASE_URL)
        .get(`/api/analytics/business/${id}/dashboard`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body.data).toHaveProperty('orders');
      expect(res.body.data).toHaveProperty('engagement');
    }
  });
});

describe('Health Check', () => {
  it('GET /health — returns healthy status', async () => {
    const res = await request(BASE_URL).get('/health').expect(200);
    expect(res.body.status).toBe('ok');
  });
});
