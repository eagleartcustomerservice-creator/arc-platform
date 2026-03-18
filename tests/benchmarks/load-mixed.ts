/**
 * Load Test — Mixed Workload
 *
 * Scenario: Realistic production traffic mix:
 *   - 60% reads (marketplace browsing, asset detail)
 *   - 30% search (filtered queries, discovery)
 *   - 10% health probes (K8s probes)
 *
 * This test simulates the actual traffic distribution expected in production.
 *
 * Duration: 30 seconds
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.LOAD_TEST_URL || 'http://localhost:3000';
const DURATION = parseInt(process.env.LOAD_TEST_DURATION || '15', 10);
const CONNECTIONS = parseInt(process.env.LOAD_TEST_CONNECTIONS || '30', 10);

// Weighted endpoint distribution
const ENDPOINTS = [
  // 60% reads
  { path: '/v1/marketplace/discover', weight: 20 },
  { path: '/v1/marketplace/community/overview', weight: 20 },
  { path: '/v1/marketplace/artists', weight: 20 },
  // 30% search/filtered
  { path: '/v1/marketplace/tokens/tier/premium', weight: 15 },
  { path: '/v1/marketplace/tokens/tier/vip', weight: 15 },
  // 10% health
  { path: '/health/live', weight: 5 },
  { path: '/health/ready', weight: 5 },
];

interface MixedResult {
  duration: number;
  totalRequests: number;
  throughput: number;
  errors: number;
  non2xx: number;
  latency: { avg: number; p50: number; p95: number; p99: number; max: number };
  perEndpoint: Record<string, { count: number; avgMs: number; errors: number }>;
}

function selectEndpoint(): string {
  const total = ENDPOINTS.reduce((s, e) => s + e.weight, 0);
  let rand = Math.random() * total;
  for (const ep of ENDPOINTS) {
    rand -= ep.weight;
    if (rand <= 0) return ep.path;
  }
  return ENDPOINTS[0].path;
}

async function runMixedLoadTest(): Promise<MixedResult> {
  const allTimes: number[] = [];
  const perEndpoint: Record<string, { times: number[]; errors: number }> = {};
  let errors = 0;
  let non2xx = 0;

  for (const ep of ENDPOINTS) {
    perEndpoint[ep.path] = { times: [], errors: 0 };
  }

  const start = Date.now();
  const endTime = start + DURATION * 1000;

  const workers = Array.from({ length: CONNECTIONS }, async () => {
    while (Date.now() < endTime) {
      const path = selectEndpoint();
      const url = `${BASE}${path}`;
      try {
        const reqStart = performance.now();
        const res = await fetch(url);
        const elapsed = performance.now() - reqStart;
        allTimes.push(elapsed);
        if (perEndpoint[path]) perEndpoint[path].times.push(elapsed);
        if (res.status >= 300) non2xx++;
      } catch {
        errors++;
        if (perEndpoint[path]) perEndpoint[path].errors++;
      }
    }
  });

  await Promise.all(workers);
  allTimes.sort((a, b) => a - b);
  const total = allTimes.length;
  const actualDuration = (Date.now() - start) / 1000;

  const perEndpointSummary: Record<string, { count: number; avgMs: number; errors: number }> = {};
  for (const [path, data] of Object.entries(perEndpoint)) {
    perEndpointSummary[path] = {
      count: data.times.length,
      avgMs: data.times.length > 0 ? data.times.reduce((s, t) => s + t, 0) / data.times.length : 0,
      errors: data.errors,
    };
  }

  return {
    duration: actualDuration,
    totalRequests: total,
    throughput: total / actualDuration,
    errors,
    non2xx,
    latency: {
      avg: total > 0 ? allTimes.reduce((s, t) => s + t, 0) / total : 0,
      p50: total > 0 ? allTimes[Math.floor(total * 0.5)] : 0,
      p95: total > 0 ? allTimes[Math.floor(total * 0.95)] : 0,
      p99: total > 0 ? allTimes[Math.floor(total * 0.99)] : 0,
      max: total > 0 ? allTimes[total - 1] : 0,
    },
    perEndpoint: perEndpointSummary,
  };
}

describe('Load Test — Mixed Workload', () => {
  before(async () => {
    try {
      const res = await fetch(`${BASE}/health/live`);
      assert.ok(res.ok, `Server not reachable at ${BASE}`);
    } catch {
      console.log(`⚠️  Server not reachable at ${BASE}. Skipping load tests.`);
      process.exit(0);
    }
  });

  it('sustains mixed production traffic pattern', async () => {
    const result = await runMixedLoadTest();

    console.log('\n🔥 Mixed Workload Load Test');
    console.log('═══════════════════════════════════════════════════');
    console.log(`   Duration:     ${result.duration.toFixed(1)}s`);
    console.log(`   Total Reqs:   ${result.totalRequests}`);
    console.log(`   Throughput:   ${result.throughput.toFixed(0)} req/s`);
    console.log(`   Errors:       ${result.errors} | Non-2xx: ${result.non2xx}`);
    console.log(`   Latency:`);
    console.log(`     avg: ${result.latency.avg.toFixed(2)}ms`);
    console.log(`     p50: ${result.latency.p50.toFixed(2)}ms`);
    console.log(`     p95: ${result.latency.p95.toFixed(2)}ms`);
    console.log(`     p99: ${result.latency.p99.toFixed(2)}ms`);
    console.log(`     max: ${result.latency.max.toFixed(2)}ms`);
    console.log(`\n   Per-Endpoint Breakdown:`);
    for (const [path, data] of Object.entries(result.perEndpoint)) {
      if (data.count > 0) {
        console.log(`     ${path.padEnd(60)} ${data.count.toString().padStart(5)} reqs | avg ${data.avgMs.toFixed(1)}ms | ${data.errors} errors`);
      }
    }

    assert.ok(result.errors === 0, 'Should have 0 connection errors');
    assert.ok(result.non2xx === 0, 'Should have 0 non-2xx responses');
    assert.ok(result.throughput > 20, `Throughput ${result.throughput.toFixed(0)} should be > 20 req/s`);
    assert.ok(result.latency.p99 < 1000, `p99 latency ${result.latency.p99.toFixed(2)}ms should be < 1000ms`);
  });
});
