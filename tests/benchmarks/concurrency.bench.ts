/**
 * Concurrency & Throughput Benchmark Suite
 *
 * Supplements performance.bench.ts with tests for:
 * 1. Webhook dispatch throughput (fan-out to N endpoints)
 * 2. Auth token generation latency (scrypt hashing is CPU-heavy)
 * 3. Print queue state machine transitions
 * 4. Ledger concurrent double-entry writes
 * 5. Migration startup time
 * 6. Webhook outbox batch processing
 *
 * Uses real schema via migrate() for schema-accurate benchmarks.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { WebhookDispatchService } from '../../dist-app/services/webhookDispatch.js';
import { WebhookOutboxWorker } from '../../dist-app/jobs/webhookOutboxWorker.js';
import { hashToken, mintRefreshToken } from '../../dist-app/auth/refresh.js';

// ─── Benchmark harness ────────────────────────────────────────

interface BenchmarkResult {
  operation: string;
  iterations: number;
  totalTime: number;
  avgTime: number;
  p50Time: number;
  p95Time: number;
  p99Time: number;
  throughput: number;
}

function benchmark(name: string, fn: () => void, iterations: number = 1000): BenchmarkResult {
  const times: number[] = [];
  const warmup = Math.max(Math.floor(iterations * 0.1), 1);
  for (let i = 0; i < warmup; i++) fn();

  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    fn();
    times.push(performance.now() - start);
  }

  times.sort((a, b) => a - b);
  const totalTime = times.reduce((s, t) => s + t, 0);
  return {
    operation: name,
    iterations,
    totalTime,
    avgTime: totalTime / iterations,
    p50Time: times[Math.floor(iterations * 0.50)],
    p95Time: times[Math.floor(iterations * 0.95)],
    p99Time: times[Math.floor(iterations * 0.99)],
    throughput: (iterations / totalTime) * 1000,
  };
}

async function benchmarkAsync(name: string, fn: () => Promise<void>, iterations: number = 100): Promise<BenchmarkResult> {
  const times: number[] = [];
  const warmup = Math.max(Math.floor(iterations * 0.1), 1);
  for (let i = 0; i < warmup; i++) await fn();

  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    await fn();
    times.push(performance.now() - start);
  }

  times.sort((a, b) => a - b);
  const totalTime = times.reduce((s, t) => s + t, 0);
  return {
    operation: name,
    iterations,
    totalTime,
    avgTime: totalTime / iterations,
    p50Time: times[Math.floor(iterations * 0.50)],
    p95Time: times[Math.floor(iterations * 0.95)],
    p99Time: times[Math.floor(iterations * 0.99)],
    throughput: (iterations / totalTime) * 1000,
  };
}

function printResult(r: BenchmarkResult) {
  console.log(`\n📊 ${r.operation}`);
  console.log(`   Iters: ${r.iterations} | Avg: ${r.avgTime.toFixed(3)}ms | p95: ${r.p95Time.toFixed(3)}ms | p99: ${r.p99Time.toFixed(3)}ms | Throughput: ${r.throughput.toFixed(0)} ops/s`);
}

const silentLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

// ─── Setup ─────────────────────────────────────────────────────

let db: any;

function seedPerson(personId: string) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO people
      (person_id, full_name, email, identity_type, created_at, updated_at)
    VALUES (?, ?, ?, 'collector', ?, ?)
  `).run(personId, personId, `${personId}@test.com`, now, now);
}

function seedWebhookEndpoint(endpointId: string, devId: string, events: string[]) {
  const now = Math.floor(Date.now() / 1000);
  db.prepare(`
    INSERT INTO webhook_endpoints
      (endpoint_id, developer_id, url, secret, is_active, events,
       max_retries, timeout_seconds, created_at, updated_at)
    VALUES (?, ?, ?, ?, 1, ?, 3, 30, ?, ?)
  `).run(endpointId, devId, `https://example.com/wh/${endpointId}`,
    `whsec_${randomUUID().replace(/-/g, '')}`, JSON.stringify(events), now, now);
}

// ─── Test: Migration startup ──────────────────────────────────

describe('Migration Startup Benchmark', () => {
  it('measures fresh DB migration time (51 migrations)', () => {
    const start = performance.now();
    db = migrate();
    const elapsed = performance.now() - start;

    console.log(`\n📊 Migration Startup (51 migrations)`);
    console.log(`   Total: ${elapsed.toFixed(1)}ms`);

    // Should complete in under 5 seconds even on slow hardware
    assert.ok(elapsed < 5000, `Migration took ${elapsed.toFixed(0)}ms, expected < 5000ms`);
  });
});

// ─── Test: Webhook dispatch throughput ────────────────────────

describe('Webhook Dispatch Throughput', () => {
  const devId = `dev-bench-${randomUUID().slice(0, 8)}`;
  const userId = `user-bench-${randomUUID().slice(0, 8)}`;
  let service: WebhookDispatchService;

  before(() => {
    seedPerson(userId);
    const now = Math.floor(Date.now() / 1000);
    db.prepare(`
      INSERT OR IGNORE INTO developer_accounts
        (developer_id, user_id, developer_type, tier, account_status, created_at, updated_at)
      VALUES (?, ?, 'individual', 'free', 'active', ?, ?)
    `).run(devId, userId, now, now);

    // Create 10 endpoints subscribed to the same event
    for (let i = 0; i < 10; i++) {
      seedWebhookEndpoint(`wh_bench_${i}`, devId, ['bench.event']);
    }
    service = new WebhookDispatchService(db, silentLogger);
  });

  it('dispatches to 10 endpoints within latency budget', () => {
    const result = benchmark('Webhook Dispatch (10 endpoints)', () => {
      service.dispatchEvent('bench.event', `evt-${randomUUID().slice(0, 8)}`, { data: 'bench' });
    }, 500);

    printResult(result);

    // Fan-out to 10 endpoints: avg < 5ms, p95 < 10ms
    assert.ok(result.avgTime < 5, `Avg ${result.avgTime.toFixed(3)}ms should be < 5ms`);
    assert.ok(result.p95Time < 10, `p95 ${result.p95Time.toFixed(3)}ms should be < 10ms`);
    assert.ok(result.throughput > 100, `Throughput ${result.throughput.toFixed(0)} should be > 100 ops/s`);
  });

  it('single-endpoint dispatch is sub-millisecond at p50', () => {
    // Create a separate dev with 1 endpoint
    const dev2 = `dev-single-${randomUUID().slice(0, 8)}`;
    const user2 = `user-single-${randomUUID().slice(0, 8)}`;
    seedPerson(user2);
    const now = Math.floor(Date.now() / 1000);
    db.prepare(`
      INSERT OR IGNORE INTO developer_accounts
        (developer_id, user_id, developer_type, tier, account_status, created_at, updated_at)
      VALUES (?, ?, 'individual', 'free', 'active', ?, ?)
    `).run(dev2, user2, now, now);
    seedWebhookEndpoint('wh_single_bench', dev2, ['single.event']);

    const singleService = new WebhookDispatchService(db, silentLogger);
    const result = benchmark('Webhook Dispatch (1 endpoint)', () => {
      singleService.dispatchEvent('single.event', `evt-${randomUUID().slice(0, 8)}`, { d: 1 });
    }, 1000);

    printResult(result);

    assert.ok(result.avgTime < 2, `Avg ${result.avgTime.toFixed(3)}ms should be < 2ms`);
    assert.ok(result.throughput > 500, `Throughput ${result.throughput.toFixed(0)} should be > 500 ops/s`);
  });
});

// ─── Test: Outbox worker batch processing ─────────────────────

describe('Outbox Worker Batch Benchmark', () => {
  it('processes 100 pending deliveries in dev mode', async () => {
    // Seed 100 pending deliveries
    const devId = `dev-outbox-${randomUUID().slice(0, 8)}`;
    const userId = `user-outbox-${randomUUID().slice(0, 8)}`;
    seedPerson(userId);
    const now = Math.floor(Date.now() / 1000);
    db.prepare(`
      INSERT OR IGNORE INTO developer_accounts
        (developer_id, user_id, developer_type, tier, account_status, created_at, updated_at)
      VALUES (?, ?, 'individual', 'free', 'active', ?, ?)
    `).run(devId, userId, now, now);
    seedWebhookEndpoint('wh_outbox_bench', devId, ['outbox.event']);

    for (let i = 0; i < 100; i++) {
      db.prepare(`
        INSERT INTO webhook_deliveries
          (delivery_id, endpoint_id, event_id, event_type, payload, status, attempt_number, created_at)
        VALUES (?, 'wh_outbox_bench', ?, 'outbox.event', '{"i":${i}}', 'pending', 1, ?)
      `).run(`wdel_batch_${i}_${randomUUID().slice(0, 6)}`, `evt-batch-${i}`, now);
    }

    const worker = new WebhookOutboxWorker(db, { batchSize: 100 }, silentLogger);
    const result = await benchmarkAsync('Outbox processBatch (100 deliveries)', async () => {
      // Reset deliveries to pending for each iteration
      db.prepare(`UPDATE webhook_deliveries SET status = 'pending', delivered_at = NULL WHERE endpoint_id = 'wh_outbox_bench'`).run();
      await worker.processBatch();
    }, 20);

    printResult(result);

    // 100 deliveries should process in < 50ms
    assert.ok(result.avgTime < 50, `Avg ${result.avgTime.toFixed(3)}ms should be < 50ms for 100 deliveries`);
  });
});

// ─── Test: Auth crypto operations ─────────────────────────────

describe('Auth Crypto Benchmarks', () => {
  it('hashToken (SHA-256) throughput', () => {
    const result = benchmark('hashToken (SHA-256)', () => {
      hashToken(`token-${randomUUID()}`);
    }, 5000);

    printResult(result);

    // SHA-256 should be extremely fast
    assert.ok(result.avgTime < 0.1, `Avg ${result.avgTime.toFixed(3)}ms should be < 0.1ms`);
    assert.ok(result.throughput > 10000, `Throughput ${result.throughput.toFixed(0)} should be > 10000 ops/s`);
  });

  it('mintRefreshToken throughput', () => {
    const result = benchmark('mintRefreshToken', () => {
      mintRefreshToken({ person_id: 'bench-person', session_id: 'bench-session' });
    }, 2000);

    printResult(result);

    // Token minting: UUID gen + random bytes + SHA-256 + date math
    assert.ok(result.avgTime < 0.5, `Avg ${result.avgTime.toFixed(3)}ms should be < 0.5ms`);
    assert.ok(result.throughput > 2000, `Throughput ${result.throughput.toFixed(0)} should be > 2000 ops/s`);
  });

  it('HMAC signing throughput', () => {
    const payload = JSON.stringify({ event: 'test', order_id: 'ord-123', timestamp: Date.now() });
    const secret = 'whsec_' + randomUUID().replace(/-/g, '');

    const result = benchmark('HMAC-SHA256 Signing', () => {
      WebhookDispatchService.signPayload(payload, secret);
    }, 5000);

    printResult(result);

    assert.ok(result.avgTime < 0.05, `Avg ${result.avgTime.toFixed(3)}ms should be < 0.05ms`);
    assert.ok(result.throughput > 20000, `Throughput ${result.throughput.toFixed(0)} should be > 20000 ops/s`);
  });
});

// ─── Test: Print queue state transitions ──────────────────────

describe('Print Queue State Transition Benchmark', () => {
  it('measures sequential state transition throughput', () => {
    // Disable FK checks + state guard triggers for raw throughput benchmark
    // (triggers are thoroughly tested in tests/e2e/print-fulfillment.test.ts)
    db.pragma('foreign_keys = OFF');

    // Temporarily drop state guard triggers to measure raw write throughput
    const triggers: string[] = db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'trg_print%'"
    ).all().map((r: any) => r.name);
    const triggerDDL: string[] = triggers.map((name: string) => {
      const row: any = db.prepare("SELECT sql FROM sqlite_master WHERE name = ?").get(name);
      return row?.sql || '';
    }).filter(Boolean);
    for (const name of triggers) {
      db.exec(`DROP TRIGGER IF EXISTS ${name}`);
    }

    const artistId = `artist-bench-${randomUUID().slice(0, 8)}`;
    const labTechId = `lab-bench-${randomUUID().slice(0, 8)}`;
    seedPerson(artistId);
    seedPerson(labTechId);
    const now = new Date().toISOString();

    // Seed a certified master asset
    const masterId = `master-bench-${randomUUID().slice(0, 8)}`;
    db.prepare(`
      INSERT OR IGNORE INTO master_assets
        (master_id, title, creator_person_id, era_id, asset_kind, state, is_certified, created_at, updated_at)
      VALUES (?, 'Bench Asset', ?, 'era-1', 'photograph', 'mastered', 1, ?, ?)
    `).run(masterId, artistId, now, now);

    const iterations = 50;
    const times: number[] = [];

    for (let i = 0; i < iterations; i++) {
      const orderId = `po-bench-${i}-${randomUUID().slice(0, 6)}`;
      const queueId = `pq-bench-${i}-${randomUUID().slice(0, 6)}`;
      const tokenId = `tok-bench-${i}-${randomUUID().slice(0, 6)}`;

      // Seed token
      db.prepare(`
        INSERT OR IGNORE INTO tokens
          (token_id, master_id, owner_person_id, edition_type, edition_number, status, created_at, updated_at)
        VALUES (?, ?, ?, 'limited', ?, 'sold', ?, ?)
      `).run(tokenId, masterId, artistId, i + 1, now, now);

      const start = performance.now();

      // Create order (default status = print_intent_created)
      db.prepare(`
        INSERT INTO print_orders
          (order_id, token_id, master_id, requester_person_id, paper_type, print_size, quantity, cost_usd, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'fine_art_matte', '16x20', 1, 85.00, 'print_intent_created', ?, ?)
      `).run(orderId, tokenId, masterId, artistId, now, now);

      // Create queue entry (valid states start at 'print_job_issued')
      db.prepare(`
        INSERT INTO print_queue (queue_id, order_id, state, assigned_to, created_at, updated_at)
        VALUES (?, ?, 'print_job_issued', NULL, ?, ?)
      `).run(queueId, orderId, now, now);

      // Queue state transitions (triggers dropped, so we freely update)
      const queueStates = [
        'claimed', 'printing', 'printed_qc_pending',
        'qc_passed', 'packed', 'shipment_created', 'shipped', 'completed'
      ];
      for (const state of queueStates) {
        db.prepare('UPDATE print_queue SET state = ?, updated_at = ? WHERE queue_id = ?')
          .run(state, now, queueId);
      }
      // Update order to final state (uses CHECK-valid value)
      db.prepare('UPDATE print_orders SET status = ?, updated_at = ? WHERE order_id = ?')
        .run('completed', now, orderId);

      times.push(performance.now() - start);
    }

    times.sort((a, b) => a - b);
    const totalTime = times.reduce((s, t) => s + t, 0);
    const avg = totalTime / iterations;
    const p95 = times[Math.floor(iterations * 0.95)];

    console.log(`\n📊 Print Queue Full Lifecycle (10-state transition)`);
    console.log(`   Iters: ${iterations} | Avg: ${avg.toFixed(3)}ms | p95: ${p95.toFixed(3)}ms | Throughput: ${((iterations / totalTime) * 1000).toFixed(0)} ops/s`);

    // Full 10-state lifecycle should complete in < 20ms per order
    assert.ok(avg < 20, `Avg ${avg.toFixed(3)}ms should be < 20ms per lifecycle`);
    assert.ok(p95 < 30, `p95 ${p95.toFixed(3)}ms should be < 30ms`);

    // Restore triggers and FK checks
    for (const ddl of triggerDDL) {
      try { db.exec(ddl); } catch { /* ignore if already exists */ }
    }
    db.pragma('foreign_keys = ON');
  });
});

// ─── Test: Ledger write throughput ────────────────────────────

describe('Ledger Write Throughput', () => {
  it('measures double-entry ledger insert throughput', () => {
    // Use pre-seeded chart of accounts (22 accounts from migrations)
    // Pick two existing accounts
    const accounts: any[] = db.prepare('SELECT account_code, account_name FROM chart_of_accounts LIMIT 2').all();
    const acctA = accounts[0] || { account_code: 'BENCH_A', account_name: 'Bench A' };
    const acctB = accounts[1] || { account_code: 'BENCH_B', account_name: 'Bench B' };

    const result = benchmark('Ledger Double-Entry Insert', () => {
      const txId = randomUUID();
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO ledger_entries (transaction_id, account_code, account_name, entry_type, amount_cents, description, posted_at)
        VALUES (?, ?, ?, 'debit', 10000, 'Bench payment', ?)
      `).run(txId, acctA.account_code, acctA.account_name, now);
      db.prepare(`
        INSERT INTO ledger_entries (transaction_id, account_code, account_name, entry_type, amount_cents, description, posted_at)
        VALUES (?, ?, ?, 'credit', 10000, 'Bench revenue', ?)
      `).run(txId, acctB.account_code, acctB.account_name, now);
    }, 1000);

    printResult(result);

    // Double-entry writes: avg < 2ms, throughput > 500 ops/s
    assert.ok(result.avgTime < 2, `Avg ${result.avgTime.toFixed(3)}ms should be < 2ms`);
    assert.ok(result.throughput > 500, `Throughput ${result.throughput.toFixed(0)} should be > 500 ops/s`);
  });

  it('measures transactional double-entry throughput', () => {
    const accounts: any[] = db.prepare('SELECT account_code, account_name FROM chart_of_accounts LIMIT 2').all();
    const acctA = accounts[0] || { account_code: 'BENCH_A', account_name: 'Bench A' };
    const acctB = accounts[1] || { account_code: 'BENCH_B', account_name: 'Bench B' };

    const insertTx = db.transaction((txId: string, now: string) => {
      db.prepare(`
        INSERT INTO ledger_entries (transaction_id, account_code, account_name, entry_type, amount_cents, description, posted_at)
        VALUES (?, ?, ?, 'debit', 5000, 'Bench tx debit', ?)
      `).run(txId, acctA.account_code, acctA.account_name, now);
      db.prepare(`
        INSERT INTO ledger_entries (transaction_id, account_code, account_name, entry_type, amount_cents, description, posted_at)
        VALUES (?, ?, ?, 'credit', 5000, 'Bench tx credit', ?)
      `).run(txId, acctB.account_code, acctB.account_name, now);
    });

    const result = benchmark('Ledger Transactional Write', () => {
      insertTx(randomUUID(), new Date().toISOString());
    }, 1000);

    printResult(result);

    // Transactional writes slightly slower but still < 3ms
    assert.ok(result.avgTime < 3, `Avg ${result.avgTime.toFixed(3)}ms should be < 3ms`);
    assert.ok(result.throughput > 300, `Throughput ${result.throughput.toFixed(0)} should be > 300 ops/s`);
  });
});
