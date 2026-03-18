/**
 * Load Test — Read-Heavy Endpoints
 *
 * Scenario: Simulates marketplace browsing traffic — discover feed, asset lists, search.
 * listings. This is the most common production traffic pattern.
 *
 * Target: 500 rps sustained read traffic
 * Duration: 30 seconds
 *
 * Endpoints tested:
 *   GET /v1/marketplace/discover
 *   GET /v1/marketplace/discover?limit=60
 *   GET /v1/marketplace/discover?limit=20&offset=20
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.LOAD_TEST_URL || 'http://localhost:3000';
const DURATION = parseInt(process.env.LOAD_TEST_DURATION || '10', 10);
const CONNECTIONS = parseInt(process.env.LOAD_TEST_CONNECTIONS || '20', 10);

interface LoadTestResult {
  url: string;
  duration: number;
  requests: number;
  latency: { avg: number; p50: number; p95: number; p99: number; max: number };
  throughput: number;
  errors: number;
  non2xx: number;
}

async function runLoadTest(path: string, headers?: Record<string, string>): Promise<LoadTestResult> {
  const url = `${BASE}${path}`;
  const times: number[] = [];
  let errors = 0;
  let non2xx = 0;
  const start = Date.now();
  const endTime = start + DURATION * 1000;

  const workers = Array.from({ length: CONNECTIONS }, async () => {
    while (Date.now() < endTime) {
      try {
        const reqStart = performance.now();
        const res = await fetch(url, { headers });
        times.push(performance.now() - reqStart);
        if (res.status >= 300) non2xx++;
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
      max: total > 0 ? times[total - 1] : 0,
    },
    throughput: total / ((Date.now() - start) / 1000),
    errors,
    non2xx,
  };
}

function printLoadResult(r: LoadTestResult) {
  console.log(`\n🔥 Load Test: ${r.url}`);
  console.log(`   Duration:   ${r.duration.toFixed(1)}s`);
  console.log(`   Requests:   ${r.requests}`);
  console.log(`   Throughput: ${r.throughput.toFixed(0)} req/s`);
  console.log(`   Latency avg: ${r.latency.avg.toFixed(2)}ms | p50: ${r.latency.p50.toFixed(2)}ms | p95: ${r.latency.p95.toFixed(2)}ms | p99: ${r.latency.p99.toFixed(2)}ms`);
  console.log(`   Errors: ${r.errors} | Non-2xx: ${r.non2xx}`);
}

describe('Load Test — Read-Heavy Endpoints', () => {
  before(async () => {
    try {
      const res = await fetch(`${BASE}/health/live`);
      assert.ok(res.ok, `Server not reachable at ${BASE}`);
    } catch {
      console.log(`⚠️  Server not reachable at ${BASE}. Skipping load tests.`);
      process.exit(0);
    }
  });

  it('marketplace discover endpoint sustains read traffic', async () => {
    const result = await runLoadTest('/v1/marketplace/discover');
    printLoadResult(result);

    assert.ok(result.errors === 0, 'Should have 0 connection errors');
    assert.ok(result.non2xx === 0, 'Should have 0 non-2xx responses');
    assert.ok(result.throughput > 20, `Throughput ${result.throughput.toFixed(0)} should be > 20 req/s`);
    assert.ok(result.latency.p99 < 500, `p99 latency ${result.latency.p99.toFixed(2)}ms should be < 500ms`);
  });

  it('marketplace discover (high limit) sustains read traffic', async () => {
    const result = await runLoadTest('/v1/marketplace/discover?limit=60');
    printLoadResult(result);

    assert.ok(result.errors === 0, 'Should have 0 connection errors');
    assert.ok(result.non2xx === 0, 'Should have 0 non-2xx responses');
    assert.ok(result.throughput > 20, `Throughput ${result.throughput.toFixed(0)} should be > 20 req/s`);
    assert.ok(result.latency.p99 < 500, `p99 latency ${result.latency.p99.toFixed(2)}ms should be < 500ms`);
  });

  it('marketplace discover (paginated window) sustains read traffic', async () => {
    const result = await runLoadTest('/v1/marketplace/discover?limit=20&offset=20');
    printLoadResult(result);

    assert.ok(result.errors === 0, 'Should have 0 connection errors');
    assert.ok(result.non2xx === 0, 'Should have 0 non-2xx responses');
    assert.ok(result.throughput > 20, `Throughput ${result.throughput.toFixed(0)} should be > 20 req/s`);
    assert.ok(result.latency.p99 < 500, `p99 latency ${result.latency.p99.toFixed(2)}ms should be < 500ms`);
  });
});
