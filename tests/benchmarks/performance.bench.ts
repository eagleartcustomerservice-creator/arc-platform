/**
 * Performance Benchmark Suite
 *
 * Measures query performance across critical operations to verify optimization impact.
 *
 * Benchmark Categories:
 * 1. Marketplace Search - Most frequent operation
 * 2. Order Creation - Critical transaction path
 * 3. Ledger Operations - Financial accuracy critical
 * 4. Token Queries - High-volume reads
 * 5. Master Asset Lookups - Cache performance test
 *
 * Metrics Tracked:
 * - Average response time (ms)
 * - p95 response time (ms)
 * - p99 response time (ms)
 * - Throughput (operations/sec)
 * - Database query count
 * - Cache hit ratio
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import Database from 'better-sqlite3';
import { randomUUID } from 'crypto';
import { LedgerService } from '../../dist-app/services/ledger.js';
import { PaymentSplitsService } from '../../dist-app/services/paymentSplits.js';
import CachedMasterAssetsService from '../../dist-app/services/cachedMasterAssets.js';
import { globalCache } from '../../dist-app/services/queryCache.js';

interface BenchmarkResult {
  operation: string;
  iterations: number;
  totalTime: number;
  avgTime: number;
  p50Time: number;
  p95Time: number;
  p99Time: number;
  minTime: number;
  maxTime: number;
  throughput: number;
}

function benchmark(name: string, fn: () => void, iterations: number = 1000): BenchmarkResult {
  const times: number[] = [];

  // Warmup (10% of iterations)
  const warmup = Math.floor(iterations * 0.1);
  for (let i = 0; i < warmup; i++) {
    fn();
  }

  // Actual benchmark
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    fn();
    const end = performance.now();
    times.push(end - start);
  }

  // Calculate statistics
  times.sort((a, b) => a - b);
  const totalTime = times.reduce((sum, t) => sum + t, 0);
  const avgTime = totalTime / iterations;
  const p50Time = times[Math.floor(iterations * 0.50)];
  const p95Time = times[Math.floor(iterations * 0.95)];
  const p99Time = times[Math.floor(iterations * 0.99)];
  const minTime = times[0];
  const maxTime = times[iterations - 1];
  const throughput = (iterations / totalTime) * 1000; // ops/sec

  return {
    operation: name,
    iterations,
    totalTime,
    avgTime,
    p50Time,
    p95Time,
    p99Time,
    minTime,
    maxTime,
    throughput
  };
}

function printResult(result: BenchmarkResult) {
  console.log(`\n📊 ${result.operation}`);
  console.log(`   Iterations: ${result.iterations}`);
  console.log(`   Avg: ${result.avgTime.toFixed(3)}ms`);
  console.log(`   p50: ${result.p50Time.toFixed(3)}ms`);
  console.log(`   p95: ${result.p95Time.toFixed(3)}ms`);
  console.log(`   p99: ${result.p99Time.toFixed(3)}ms`);
  console.log(`   Min: ${result.minTime.toFixed(3)}ms`);
  console.log(`   Max: ${result.maxTime.toFixed(3)}ms`);
  console.log(`   Throughput: ${result.throughput.toFixed(0)} ops/sec`);
}

describe('Performance Benchmarks', () => {
  let db: Database.Database;
  let ledger: LedgerService;
  let splits: PaymentSplitsService;
  let cachedAssets: CachedMasterAssetsService;

  // Test data IDs
  let masterIds: string[] = [];
  let tokenIds: string[] = [];
  let personIds: string[] = [];

  before(() => {
    // Create in-memory database with schema
    db = new Database(':memory:');

    // Create schema
    db.exec(`
      CREATE TABLE people (
        person_id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        full_name TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE master_assets (
        master_id TEXT PRIMARY KEY,
        asset_id TEXT,
        title TEXT NOT NULL,
        creator_person_id TEXT NOT NULL,
        era_id TEXT NOT NULL,
        asset_kind TEXT NOT NULL,
        state TEXT NOT NULL DEFAULT 'captured',
        is_certified INTEGER NOT NULL DEFAULT 0,
        fingerprint_hash TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE tokens (
        token_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        owner_person_id TEXT NOT NULL,
        edition_type TEXT NOT NULL,
        edition_number INTEGER,
        status TEXT NOT NULL DEFAULT 'minted',
        price_usd REAL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE token_listings (
        listing_id TEXT PRIMARY KEY,
        token_id TEXT NOT NULL,
        price_usd REAL NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        listed_at TEXT NOT NULL,
        expires_at TEXT
      );

      CREATE TABLE ledger_entries (
        entry_id INTEGER PRIMARY KEY AUTOINCREMENT,
        transaction_id TEXT NOT NULL,
        account_code TEXT NOT NULL,
        entry_type TEXT NOT NULL CHECK(entry_type IN ('debit', 'credit')),
        amount_cents INTEGER NOT NULL CHECK(amount_cents >= 0),
        description TEXT,
        related_order_id TEXT,
        posted_at TEXT NOT NULL
      );

      CREATE TABLE marketplace_orders (
        order_id TEXT PRIMARY KEY,
        order_number TEXT UNIQUE NOT NULL,
        buyer_person_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        subtotal_usd REAL NOT NULL,
        shipping_usd REAL NOT NULL,
        total_usd REAL NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      -- Add indexes from Phase 1
      CREATE INDEX idx_listings_status_listed ON token_listings(status, listed_at DESC) WHERE status = 'active';
      CREATE INDEX idx_orders_buyer_created ON marketplace_orders(buyer_person_id, created_at DESC);
      CREATE INDEX idx_ledger_account_posted ON ledger_entries(account_code, posted_at);
      CREATE INDEX idx_tokens_master_state ON tokens(master_id, status);
      CREATE INDEX idx_tokens_owner_state ON tokens(owner_person_id, status);
      CREATE INDEX idx_master_creator_state ON master_assets(creator_person_id, state);
    `);

    // Initialize services
    ledger = new LedgerService(db, console);
    splits = new PaymentSplitsService(db, ledger, console);
    cachedAssets = new CachedMasterAssetsService(db);

    // Seed test data
    const now = new Date().toISOString();

    // Create 100 people
    const peopleStmt = db.prepare(`
      INSERT INTO people (person_id, email, full_name, created_at)
      VALUES (?, ?, ?, ?)
    `);

    for (let i = 0; i < 100; i++) {
      const personId = randomUUID();
      peopleStmt.run(personId, `person${i}@test.com`, `Person ${i}`, now);
      personIds.push(personId);
    }

    // Create 50 master assets
    const masterStmt = db.prepare(`
      INSERT INTO master_assets (
        master_id, asset_id, title, creator_person_id, era_id, asset_kind,
        state, is_certified, fingerprint_hash, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (let i = 0; i < 50; i++) {
      const masterId = randomUUID();
      masterStmt.run(
        masterId,
        `asset-${i}`,
        `Test Asset ${i}`,
        personIds[i % personIds.length],
        'era-1',
        'photograph',
        'mastered',
        1,
        randomUUID(),
        now,
        now
      );
      masterIds.push(masterId);
    }

    // Create 500 tokens
    const tokenStmt = db.prepare(`
      INSERT INTO tokens (
        token_id, master_id, owner_person_id, edition_type, edition_number,
        status, price_usd, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (let i = 0; i < 500; i++) {
      const tokenId = randomUUID();
      tokenStmt.run(
        tokenId,
        masterIds[i % masterIds.length],
        personIds[i % personIds.length],
        'limited',
        i + 1,
        'minted',
        100.0,
        now,
        now
      );
      tokenIds.push(tokenId);
    }

    // Create 200 active listings
    const listingStmt = db.prepare(`
      INSERT INTO token_listings (listing_id, token_id, price_usd, status, listed_at)
      VALUES (?, ?, ?, ?, ?)
    `);

    for (let i = 0; i < 200; i++) {
      listingStmt.run(randomUUID(), tokenIds[i], 100.0, 'active', now);
    }

    // Create 100 orders
    const orderStmt = db.prepare(`
      INSERT INTO marketplace_orders (
        order_id, order_number, buyer_person_id, status,
        subtotal_usd, shipping_usd, total_usd, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (let i = 0; i < 100; i++) {
      orderStmt.run(
        randomUUID(),
        `EFA-2026-${1000 + i}`,
        personIds[i % personIds.length],
        'paid',
        100.0,
        15.0,
        115.0,
        now,
        now
      );
    }

    console.log('\n🎯 Performance Benchmark Suite');
    console.log('================================');
    console.log(`Database: In-memory SQLite`);
    console.log(`Test Data: 100 people, 50 masters, 500 tokens, 200 listings, 100 orders`);
    console.log(`Indexes: Phase 1 indexes applied`);
    console.log(`Cache: Enabled (QueryCache + CachedMasterAssets)`);
  });

  after(() => {
    db.close();
  });

  describe('Marketplace Search Benchmarks', () => {
    it('should benchmark active listings query', () => {
      const result = benchmark('Active Listings Query', () => {
        db.prepare(`
          SELECT
            l.listing_id,
            l.price_usd,
            t.token_id,
            t.edition_number,
            ma.title,
            ma.creator_person_id,
            p.full_name as creator_name
          FROM token_listings l
          JOIN tokens t ON l.token_id = t.token_id
          JOIN master_assets ma ON t.master_id = ma.master_id
          LEFT JOIN people p ON ma.creator_person_id = p.person_id
          WHERE l.status = 'active'
          ORDER BY l.listed_at DESC
          LIMIT 20
        `).all();
      }, 1000);

      printResult(result);

      // Performance assertions
      assert.ok(result.avgTime < 10, `Avg time ${result.avgTime.toFixed(3)}ms should be < 10ms`);
      assert.ok(result.p95Time < 15, `p95 time ${result.p95Time.toFixed(3)}ms should be < 15ms`);
      assert.ok(result.throughput > 100, `Throughput ${result.throughput.toFixed(0)} should be > 100 ops/sec`);
    });

    it('should benchmark filtered marketplace search', () => {
      const result = benchmark('Filtered Search Query', () => {
        db.prepare(`
          SELECT
            l.*,
            t.*,
            ma.title,
            p.full_name as creator_name
          FROM token_listings l
          JOIN tokens t ON l.token_id = t.token_id
          JOIN master_assets ma ON t.master_id = ma.master_id
          LEFT JOIN people p ON ma.creator_person_id = p.person_id
          WHERE l.status = 'active'
            AND t.status = 'minted'
            AND l.price_usd >= 50.0
            AND l.price_usd <= 200.0
          ORDER BY l.listed_at DESC
          LIMIT 20
        `).all();
      }, 1000);

      printResult(result);

      assert.ok(result.avgTime < 12, `Avg time ${result.avgTime.toFixed(3)}ms should be < 12ms`);
      assert.ok(result.p95Time < 18, `p95 time ${result.p95Time.toFixed(3)}ms should be < 18ms`);
    });
  });

  describe('Token Query Benchmarks', () => {
    it('should benchmark single token lookup', () => {
      const result = benchmark('Single Token Lookup', () => {
        const tokenId = tokenIds[Math.floor(Math.random() * tokenIds.length)];
        db.prepare(`
          SELECT
            t.*,
            ma.title as asset_title,
            ma.is_certified as asset_certified,
            owner.full_name as owner_name,
            creator.full_name as creator_name
          FROM tokens t
          LEFT JOIN master_assets ma ON t.master_id = ma.master_id
          LEFT JOIN people owner ON t.owner_person_id = owner.person_id
          LEFT JOIN people creator ON ma.creator_person_id = creator.person_id
          WHERE t.token_id = ?
        `).get(tokenId);
      }, 1000);

      printResult(result);

      assert.ok(result.avgTime < 5, `Avg time ${result.avgTime.toFixed(3)}ms should be < 5ms`);
      assert.ok(result.p95Time < 8, `p95 time ${result.p95Time.toFixed(3)}ms should be < 8ms`);
    });

    it('should benchmark tokens by master query', () => {
      const result = benchmark('Tokens by Master Query', () => {
        const masterId = masterIds[Math.floor(Math.random() * masterIds.length)];
        db.prepare(`
          SELECT
            t.*,
            owner.full_name as owner_name
          FROM tokens t
          LEFT JOIN people owner ON t.owner_person_id = owner.person_id
          WHERE t.master_id = ?
          ORDER BY t.created_at DESC
          LIMIT 50
        `).all(masterId);
      }, 1000);

      printResult(result);

      assert.ok(result.avgTime < 8, `Avg time ${result.avgTime.toFixed(3)}ms should be < 8ms`);
      assert.ok(result.p95Time < 12, `p95 time ${result.p95Time.toFixed(3)}ms should be < 12ms`);
    });

    it('should benchmark tokens by owner query', () => {
      const result = benchmark('Tokens by Owner Query', () => {
        const personId = personIds[Math.floor(Math.random() * personIds.length)];
        db.prepare(`
          SELECT
            t.*,
            ma.title as asset_title
          FROM tokens t
          LEFT JOIN master_assets ma ON t.master_id = ma.master_id
          WHERE t.owner_person_id = ?
            AND t.status = 'minted'
          ORDER BY t.created_at DESC
          LIMIT 50
        `).all(personId);
      }, 1000);

      printResult(result);

      assert.ok(result.avgTime < 8, `Avg time ${result.avgTime.toFixed(3)}ms should be < 8ms`);
    });
  });

  describe('Master Asset Cache Benchmarks', () => {
    it('should benchmark master asset lookup with cache', () => {
      // Warm up cache
      const testMasterId = masterIds[0];
      cachedAssets.getMasterAsset(testMasterId);

      const result = benchmark('Master Asset Lookup (Cached)', () => {
        cachedAssets.getMasterAsset(testMasterId);
      }, 5000);

      printResult(result);

      // Cached lookups should be extremely fast
      assert.ok(result.avgTime < 0.1, `Avg time ${result.avgTime.toFixed(3)}ms should be < 0.1ms (cache hit)`);
      assert.ok(result.p95Time < 0.2, `p95 time ${result.p95Time.toFixed(3)}ms should be < 0.2ms (cache hit)`);

      const stats = globalCache.getStats();
      console.log(`   Cache hit ratio: ${(stats.hitRatio * 100).toFixed(1)}%`);
      assert.ok(stats.hitRatio > 0.95, 'Cache hit ratio should be > 95%');
    });

    it('should benchmark master asset lookup without cache', () => {
      const result = benchmark('Master Asset Lookup (No Cache)', () => {
        const masterId = masterIds[Math.floor(Math.random() * masterIds.length)];
        db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(masterId);
      }, 1000);

      printResult(result);

      assert.ok(result.avgTime < 5, `Avg time ${result.avgTime.toFixed(3)}ms should be < 5ms`);
    });

    it('should benchmark batch master asset lookups', () => {
      const batchSize = 10;
      const result = benchmark('Batch Master Asset Lookup', () => {
        const ids = Array.from({ length: batchSize }, () =>
          masterIds[Math.floor(Math.random() * masterIds.length)]
        );
        cachedAssets.getMasterAssetsBatch(ids);
      }, 500);

      printResult(result);

      assert.ok(result.avgTime < 15, `Avg time ${result.avgTime.toFixed(3)}ms should be < 15ms`);
    });
  });

  describe('Calculation Benchmarks', () => {
    it('should benchmark payment split calculation', () => {
      const result = benchmark('Payment Split Calculation', () => {
        splits.calculateSplits(11500, 1500, 0);
      }, 10000);

      printResult(result);

      // Pure calculation should be very fast
      assert.ok(result.avgTime < 0.5, `Avg time ${result.avgTime.toFixed(3)}ms should be < 0.5ms`);
      assert.ok(result.throughput > 2000, `Throughput ${result.throughput.toFixed(0)} should be > 2000 ops/sec`);
    });
  });

  describe('Order Query Benchmarks', () => {
    it('should benchmark user order history query', () => {
      const result = benchmark('User Order History Query', () => {
        const personId = personIds[Math.floor(Math.random() * personIds.length)];
        db.prepare(`
          SELECT *
          FROM marketplace_orders
          WHERE buyer_person_id = ?
          ORDER BY created_at DESC
          LIMIT 20
        `).all(personId);
      }, 1000);

      printResult(result);

      assert.ok(result.avgTime < 5, `Avg time ${result.avgTime.toFixed(3)}ms should be < 5ms`);
      assert.ok(result.p95Time < 8, `p95 time ${result.p95Time.toFixed(3)}ms should be < 8ms`);
    });

    it('should benchmark recent orders query', () => {
      const result = benchmark('Recent Orders Query', () => {
        db.prepare(`
          SELECT
            o.*,
            p.full_name as buyer_name
          FROM marketplace_orders o
          LEFT JOIN people p ON o.buyer_person_id = p.person_id
          ORDER BY o.created_at DESC
          LIMIT 50
        `).all();
      }, 1000);

      printResult(result);

      assert.ok(result.avgTime < 8, `Avg time ${result.avgTime.toFixed(3)}ms should be < 8ms`);
    });
  });
});
