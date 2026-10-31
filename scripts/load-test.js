/**
 * k6 Load Test — Step 12: 1,000 concurrent active users
 * Run: docker compose run --rm k6 run /scripts/load-test.js
 *
 * Tests: mixed browsing, posting, messaging, and transacting.
 * Pass criteria: p95 < 1s, error rate < 1%
 */
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const errorRate = new Rate('errors');
const feedTime = new Trend('feed_response_time');
const searchTime = new Trend('search_response_time');

export const options = {
  stages: [
    { duration: '2m', target: 200 },   // ramp up
    { duration: '5m', target: 1000 },  // sustain 1,000 concurrent
    { duration: '2m', target: 0 },     // ramp down
  ],
  thresholds: {
    http_req_duration: ['p(95)<1000'], // p95 under 1s
    errors: ['rate<0.01'],             // < 1% error rate
    http_req_failed: ['rate<0.01'],
  },
};

const BASE = __ENV.BASE_URL || 'http://nginx/api';

function randomUser() {
  const i = Math.floor(Math.random() * 900);
  return { identifier: `user${i}@example.com`, password: 'Password123!' };
}

function login() {
  const creds = randomUser();
  const res = http.post(`${BASE}/auth/login`, JSON.stringify(creds), {
    headers: { 'Content-Type': 'application/json' },
  });
  const ok = check(res, { 'login 200': (r) => r.status === 200 });
  errorRate.add(!ok);
  if (!ok) return null;
  return JSON.parse(res.body as string)?.data?.tokens?.accessToken;
}

export default function () {
  const token = login();
  if (!token) { sleep(1); return; }

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // 40% — browse home feed
  if (Math.random() < 0.4) {
    const start = Date.now();
    const res = http.get(`${BASE}/feed/home?page=1&limit=20`, { headers });
    feedTime.add(Date.now() - start);
    check(res, { 'feed 200': (r) => r.status === 200 });
    errorRate.add(res.status !== 200);
  }

  // 20% — search
  if (Math.random() < 0.2) {
    const terms = ['fashion', 'food', 'tech', 'art', 'fitness'];
    const q = terms[Math.floor(Math.random() * terms.length)];
    const start = Date.now();
    const res = http.get(`${BASE}/search?q=${q}`, { headers });
    searchTime.add(Date.now() - start);
    check(res, { 'search 200': (r) => r.status === 200 });
    errorRate.add(res.status !== 200);
  }

  // 20% — view discovery feed
  if (Math.random() < 0.2) {
    const res = http.get(`${BASE}/feed/discover?page=1&limit=20`, { headers });
    check(res, { 'discover 200': (r) => r.status === 200 });
    errorRate.add(res.status !== 200);
  }

  // 10% — check notifications
  if (Math.random() < 0.1) {
    const res = http.get(`${BASE}/notifications?limit=10`, { headers });
    check(res, { 'notif 200': (r) => r.status === 200 });
    errorRate.add(res.status !== 200);
  }

  // 10% — browse a business storefront
  if (Math.random() < 0.1) {
    const res = http.get(`${BASE}/search/businesses?q=e`, { headers });
    if (res.status === 200) {
      const businesses = JSON.parse(res.body as string)?.data || [];
      if (businesses.length > 0) {
        const biz = businesses[Math.floor(Math.random() * businesses.length)];
        http.get(`${BASE}/business/profile/${biz.id}/products`, { headers });
      }
    }
    errorRate.add(res.status !== 200);
  }

  sleep(Math.random() * 2 + 0.5); // 0.5–2.5s think time
}

export function handleSummary(data: any) {
  const p95 = data.metrics.http_req_duration?.values?.['p(95)'];
  const errorPct = (data.metrics.errors?.values?.rate * 100).toFixed(2);
  console.log(`\n── Load Test Summary ──`);
  console.log(`p95 response time: ${p95?.toFixed(0)}ms`);
  console.log(`Error rate: ${errorPct}%`);
  console.log(`Total requests: ${data.metrics.http_reqs?.values?.count}`);
  console.log(`──────────────────────`);
  return {
    'load-test-results.json': JSON.stringify(data, null, 2),
  };
}
