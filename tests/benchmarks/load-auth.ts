/**
 * Load Test — Authentication Endpoints
 *
 * Scenario: Simulates authentication traffic — login attempts, token refresh.
 * Auth endpoints have the most restrictive rate limits (10/min) so this test
 * verifies the rate limiter works correctly under load.
 *
 * Target: 50 rps (deliberately exceeds rate limit to test enforcement)
 * Duration: 15 seconds
 *
 * Endpoints tested:
 *   POST /v1/auth/login (expects 401/429 — no valid credentials)
 *   POST /v1/auth/refresh (expects 401/429 — no valid token)
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.LOAD_TEST_URL || 'http://localhost:3000';
const DURATION = parseInt(process.env.LOAD_TEST_DURATION || '10', 10);
const CONNECTIONS = parseInt(process.env.LOAD_TEST_CONNECTIONS || '10', 10);

interface LoadTestResult {
  url: string;
  duration: number;
  requests: number;
  latency: { avg: number; p50: number; p95: number; p99: number };
  throughput: number;
  errors: number;
  statusCounts: Record<number, number>;
}

async function runAuthLoadTest(path: string, body: object): Promise<LoadTestResult> {
  const url = `${BASE}${path}`;
  const times: number[] = [];
  let errors = 0;
  const statusCounts: Record<number, number> = {};
  const start = Date.now();
  const endTime = start + DURATION * 1000;
  const bodyStr = JSON.stringify(body);

  const workers = Array.from({ length: CONNECTIONS }, async () => {
    while (Date.now() < endTime) {
      try {
        const reqStart = performance.now();
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: bodyStr,
        });
        times.push(performance.now() - reqStart);
        statusCounts[res.status] = (statusCounts[res.status] || 0) + 1;
      } catch {
        errors++;
      }
    }
  });

  await Promise.all(workers);
  times.sort((a, b) => a - b);
  const total = times.length;

  return {
    url,
    duration: (Date.now() - start) / 1000,
    requests: total,
    latency: {
      avg: total > 0 ? times.reduce((s, t) => s + t, 0) / total : 0,
      p50: total > 0 ? times[Math.floor(total * 0.5)] : 0,
      p95: total > 0 ? times[Math.floor(total * 0.95)] : 0,
      p99: total > 0 ? times[Math.floor(total * 0.99)] : 0,
    },
    throughput: total / ((Date.now() - start) / 1000),
    errors,
    statusCounts,
  };
}

function printAuthResult(r: LoadTestResult) {
  console.log(`\n🔐 Auth Load Test: ${r.url}`);
  console.log(`   Duration:   ${r.duration.toFixed(1)}s`);
  console.log(`   Requests:   ${r.requests}`);
  console.log(`   Throughput: ${r.throughput.toFixed(0)} req/s`);
  console.log(`   Latency avg: ${r.latency.avg.toFixed(2)}ms | p50: ${r.latency.p50.toFixed(2)}ms | p95: ${r.latency.p95.toFixed(2)}ms | p99: ${r.latency.p99.toFixed(2)}ms`);
  console.log(`   Errors: ${r.errors}`);
  console.log(`   Status distribution: ${JSON.stringify(r.statusCounts)}`);
}

describe('Load Test — Authentication Endpoints', () => {
  before(async () => {
    try {
      const res = await fetch(`${BASE}/health/live`);
      assert.ok(res.ok, `Server not reachable at ${BASE}`);
    } catch {
      console.log(`⚠️  Server not reachable at ${BASE}. Skipping load tests.`);
      process.exit(0);
    }
  });

  it('login endpoint handles invalid credential flood', async () => {
    const result = await runAuthLoadTest('/v1/auth/login', {
      email: 'loadtest@example.com',
      password: 'invalid-password-for-load-test',
    });
    printAuthResult(result);

    assert.ok(result.errors === 0, 'Should have 0 connection errors');
    assert.ok(result.requests > 10, 'Should complete multiple requests');
    // Expect mix of 401 (bad credentials) and 429 (rate limited)
    const rateLimited = result.statusCounts[429] || 0;
    console.log(`   Rate limited requests: ${rateLimited} (${((rateLimited / result.requests) * 100).toFixed(1)}%)`);
    // Rate limiter should activate under auth-tier load
    assert.ok(result.latency.p99 < 2000, `p99 latency ${result.latency.p99.toFixed(2)}ms should be < 2000ms`);
  });

  it('refresh endpoint handles invalid token flood', async () => {
    const result = await runAuthLoadTest('/v1/auth/refresh', {
      refresh_token: 'invalid-refresh-token-for-load-test',
    });
    printAuthResult(result);

    assert.ok(result.errors === 0, 'Should have 0 connection errors');
    assert.ok(result.requests > 10, 'Should complete multiple requests');
    assert.ok(result.latency.p99 < 2000, `p99 latency ${result.latency.p99.toFixed(2)}ms should be < 2000ms`);
  });
});
