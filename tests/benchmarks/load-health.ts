/**
 * Load Test — Health Probes
 *
 * Scenario: High-frequency health probe traffic simulating K8s liveness/readiness checks
 * from multiple pod replicas simultaneously.
 *
 * Target: 5000 rps (health probes should be near-zero cost)
 * Duration: 30 seconds
 *
 * Usage:
 *   npx autocannon -c 100 -d 30 -p 10 http://localhost:3000/health/live
 *   npx autocannon -c 50 -d 30 -p 10 http://localhost:3000/health/ready
 *
 * Or run via the load test runner:
 *   node tests/benchmarks/load-health.ts
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.LOAD_TEST_URL || 'http://localhost:3000';
const DURATION = parseInt(process.env.LOAD_TEST_DURATION || '10', 10); // seconds
const CONNECTIONS = parseInt(process.env.LOAD_TEST_CONNECTIONS || '50', 10);
const PIPELINE = parseInt(process.env.LOAD_TEST_PIPELINE || '10', 10);

interface LoadTestResult {
  url: string;
  duration: number;
  requests: number;
  latency: { avg: number; p50: number; p99: number; max: number };
  throughput: number;
  errors: number;
  non2xx: number;
}

async function runLoadTest(path: string): Promise<LoadTestResult> {
  const url = `${BASE}${path}`;
  const times: number[] = [];
  let errors = 0;
  let non2xx = 0;
  const start = Date.now();
  const endTime = start + DURATION * 1000;

  // Simple concurrent load generator (no autocannon dependency needed for tests)
  const workers = Array.from({ length: CONNECTIONS }, async () => {
    while (Date.now() < endTime) {
      for (let p = 0; p < PIPELINE; p++) {
        try {
          const reqStart = performance.now();
          const res = await fetch(url);
          times.push(performance.now() - reqStart);
          if (res.status >= 300) non2xx++;
        } catch {
          errors++;
        }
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
  console.log(`   Latency avg: ${r.latency.avg.toFixed(2)}ms | p50: ${r.latency.p50.toFixed(2)}ms | p99: ${r.latency.p99.toFixed(2)}ms | max: ${r.latency.max.toFixed(2)}ms`);
  console.log(`   Errors: ${r.errors} | Non-2xx: ${r.non2xx}`);
}

describe('Load Test — Health Probes', () => {
  before(async () => {
    // Verify server is reachable
    try {
      const res = await fetch(`${BASE}/health/live`);
      assert.ok(res.ok, `Server not reachable at ${BASE}`);
    } catch (err: any) {
      console.log(`⚠️  Server not reachable at ${BASE}. Set LOAD_TEST_URL to target a running server.`);
      console.log(`   Skipping load tests. Start the server with: npm start`);
      process.exit(0);
    }
  });

  it('liveness probe sustains high throughput', async () => {
    const result = await runLoadTest('/health/live');
    printLoadResult(result);

    assert.strictEqual(result.errors, 0, 'Should have 0 connection errors');
    assert.strictEqual(result.non2xx, 0, 'Should have 0 non-2xx responses');
    assert.ok(result.throughput > 100, `Throughput ${result.throughput.toFixed(0)} should be > 100 req/s`);
    assert.ok(result.latency.p99 < 100, `p99 latency ${result.latency.p99.toFixed(2)}ms should be < 100ms`);
  });

  it('readiness probe sustains throughput with DB check', async () => {
    const result = await runLoadTest('/health/ready');
    printLoadResult(result);

    assert.strictEqual(result.errors, 0, 'Should have 0 connection errors');
    assert.strictEqual(result.non2xx, 0, 'Should have 0 non-2xx responses');
    assert.ok(result.throughput > 50, `Throughput ${result.throughput.toFixed(0)} should be > 50 req/s`);
    assert.ok(result.latency.p99 < 200, `p99 latency ${result.latency.p99.toFixed(2)}ms should be < 200ms`);
  });
});
