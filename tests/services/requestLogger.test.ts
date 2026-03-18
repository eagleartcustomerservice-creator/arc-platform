/**
 * Tests for RequestLoggerService
 *
 * Validates buffered logging, flush, rollup metrics, slow query detection,
 * and error rate computation against an in-memory SQLite database.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { RequestLoggerService } from '../../dist-app/services/requestLogger.js';

function createTestDb() {
  const db = new Database(':memory:');
  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS request_log (
      log_id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      method TEXT NOT NULL,
      path TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      response_time_ms REAL NOT NULL,
      ip_address TEXT,
      actor_id TEXT,
      user_agent TEXT,
      error_code TEXT,
      correlation_id TEXT
    );
    CREATE TABLE IF NOT EXISTS request_metrics (
      metric_id TEXT PRIMARY KEY,
      period_start TEXT NOT NULL,
      period_end TEXT NOT NULL,
      path_pattern TEXT NOT NULL,
      request_count INTEGER NOT NULL,
      error_count INTEGER NOT NULL,
      p50_ms REAL,
      p95_ms REAL,
      p99_ms REAL,
      avg_ms REAL
    );
  `);

  return db;
}

function makeEntry(overrides: Partial<{
  timestamp: string;
  method: string;
  path: string;
  status_code: number;
  response_time_ms: number;
  ip_address: string | null;
  actor_id: string | null;
  user_agent: string | null;
  error_code: string | null;
  correlation_id: string | null;
}> = {}) {
  return {
    timestamp: overrides.timestamp ?? '2026-02-11 10:00:00',
    method: overrides.method ?? 'GET',
    path: overrides.path ?? '/v1/health',
    status_code: overrides.status_code ?? 200,
    response_time_ms: overrides.response_time_ms ?? 15,
    ip_address: overrides.ip_address ?? '127.0.0.1',
    actor_id: overrides.actor_id ?? null,
    user_agent: overrides.user_agent ?? 'test-agent',
    error_code: overrides.error_code ?? null,
    correlation_id: overrides.correlation_id ?? 'req-001',
  };
}

describe('RequestLoggerService', () => {
  let db: InstanceType<typeof Database>;
  let logger: InstanceType<typeof RequestLoggerService>;

  beforeEach(() => {
    db = createTestDb();
    logger = new RequestLoggerService(db);
  });

  describe('log + flush', () => {
    it('buffers entries and flushes to DB', () => {
      logger.log(makeEntry());
      logger.log(makeEntry({ path: '/v1/tokens' }));

      // Before flush: nothing in DB
      const beforeCount = db.prepare('SELECT COUNT(*) as cnt FROM request_log').get() as any;
      assert.equal(beforeCount.cnt, 0);

      // Flush
      const flushed = logger.flush();
      assert.equal(flushed, 2);

      const afterCount = db.prepare('SELECT COUNT(*) as cnt FROM request_log').get() as any;
      assert.equal(afterCount.cnt, 2);
    });

    it('returns 0 when flushing empty buffer', () => {
      assert.equal(logger.flush(), 0);
    });

    it('auto-flushes when buffer reaches 100', () => {
      for (let i = 0; i < 100; i++) {
        logger.log(makeEntry({ path: `/v1/item/${i}` }));
      }

      // Buffer should have been auto-flushed at 100
      const count = db.prepare('SELECT COUNT(*) as cnt FROM request_log').get() as any;
      assert.equal(count.cnt, 100);
      assert.equal(logger.getBufferSize(), 0);
    });
  });

  describe('query', () => {
    it('filters by path and method', () => {
      logger.log(makeEntry({ path: '/v1/tokens', method: 'GET' }));
      logger.log(makeEntry({ path: '/v1/tokens', method: 'POST' }));
      logger.log(makeEntry({ path: '/v1/auth/token', method: 'POST' }));
      logger.flush();

      const results = logger.query({ path: '/v1/tokens', method: 'POST' });
      assert.equal(results.length, 1);
      assert.equal(results[0].method, 'POST');
      assert.equal(results[0].path, '/v1/tokens');
    });

    it('filters by minStatus', () => {
      logger.log(makeEntry({ status_code: 200 }));
      logger.log(makeEntry({ status_code: 404 }));
      logger.log(makeEntry({ status_code: 500 }));
      logger.flush();

      const errors = logger.query({ minStatus: 400 });
      assert.equal(errors.length, 2);
    });
  });

  describe('getSlowQueries', () => {
    it('returns queries above threshold sorted by response_time_ms DESC', () => {
      logger.log(makeEntry({ response_time_ms: 50 }));
      logger.log(makeEntry({ response_time_ms: 1500 }));
      logger.log(makeEntry({ response_time_ms: 3000 }));
      logger.flush();

      const slow = logger.getSlowQueries(1000);
      assert.equal(slow.length, 2);
      assert.equal(slow[0].response_time_ms, 3000);
      assert.equal(slow[1].response_time_ms, 1500);
    });
  });

  describe('getErrorRate', () => {
    it('computes correct error rate', () => {
      logger.log(makeEntry({ status_code: 200 }));
      logger.log(makeEntry({ status_code: 200 }));
      logger.log(makeEntry({ status_code: 500 }));
      logger.log(makeEntry({ status_code: 404 }));
      logger.flush();

      const rate = logger.getErrorRate('2026-02-11 00:00:00');
      assert.equal(rate.total, 4);
      assert.equal(rate.errors, 2);
      assert.equal(rate.rate, 0.5);
    });

    it('returns zero rate when no requests', () => {
      const rate = logger.getErrorRate('2026-02-11 00:00:00');
      assert.equal(rate.total, 0);
      assert.equal(rate.errors, 0);
      assert.equal(rate.rate, 0);
    });
  });

  describe('rollupMetrics', () => {
    it('creates aggregated metrics with percentiles', () => {
      // Insert 10 requests with varying response times
      for (let i = 1; i <= 10; i++) {
        logger.log(makeEntry({
          path: '/v1/tokens',
          response_time_ms: i * 10, // 10, 20, ..., 100ms
          status_code: i <= 8 ? 200 : 500, // 2 errors
        }));
      }
      logger.flush();

      const created = logger.rollupMetrics('2026-02-11 00:00:00', '2026-02-12 00:00:00');
      assert.equal(created, 1);

      const metrics = logger.getMetrics({ path: '/v1/tokens' });
      assert.equal(metrics.length, 1);
      assert.equal(metrics[0].request_count, 10);
      assert.equal(metrics[0].error_count, 2);
      assert.ok(metrics[0].p50_ms! > 0);
      assert.ok(metrics[0].p95_ms! >= metrics[0].p50_ms!);
      assert.ok(metrics[0].p99_ms! >= metrics[0].p95_ms!);
    });

    it('skips duplicate rollup for same period+path', () => {
      logger.log(makeEntry({ path: '/v1/tokens' }));
      logger.flush();

      const first = logger.rollupMetrics('2026-02-11 00:00:00', '2026-02-12 00:00:00');
      assert.equal(first, 1);

      const second = logger.rollupMetrics('2026-02-11 00:00:00', '2026-02-12 00:00:00');
      assert.equal(second, 0);
    });
  });

  describe('start / stop', () => {
    it('stop flushes remaining buffer', () => {
      logger.start();
      logger.log(makeEntry());
      logger.log(makeEntry());

      // Stop should flush
      logger.stop();

      const count = db.prepare('SELECT COUNT(*) as cnt FROM request_log').get() as any;
      assert.equal(count.cnt, 2);
    });
  });

  describe('getBufferSize', () => {
    it('tracks buffer size correctly', () => {
      assert.equal(logger.getBufferSize(), 0);
      logger.log(makeEntry());
      assert.equal(logger.getBufferSize(), 1);
      logger.log(makeEntry());
      assert.equal(logger.getBufferSize(), 2);
      logger.flush();
      assert.equal(logger.getBufferSize(), 0);
    });
  });
});
