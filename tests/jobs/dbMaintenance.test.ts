/**
 * Database Maintenance Job — Tests
 *
 * Validates WAL checkpoint automation, ANALYZE scheduling,
 * PRAGMA tuning, lifecycle management, and error handling.
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { DBMaintenanceWorker } from '../../dist-app/jobs/dbMaintenance.js';

function createMockLogger() {
  const logs: any[] = [];
  const mockLogger = {
    info: (...args: any[]) => logs.push({ level: 'info', args }),
    warn: (...args: any[]) => logs.push({ level: 'warn', args }),
    error: (...args: any[]) => logs.push({ level: 'error', args }),
    fatal: (...args: any[]) => logs.push({ level: 'fatal', args }),
    debug: (...args: any[]) => logs.push({ level: 'debug', args }),
  };
  return { logs, mockLogger };
}

describe('Database Maintenance — Lifecycle', () => {
  let db: any;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
  });

  it('starts and stops cleanly', () => {
    const { mockLogger } = createMockLogger();
    const worker = new DBMaintenanceWorker(db, {
      checkpointIntervalMs: 999_999,
      analyzeIntervalMs: 999_999,
    }, mockLogger);

    worker.start();
    assert.ok(worker.isRunning());

    worker.stop();
    assert.ok(!worker.isRunning());
  });

  it('idempotent start — duplicate logs warning', () => {
    const { logs, mockLogger } = createMockLogger();
    const worker = new DBMaintenanceWorker(db, {
      checkpointIntervalMs: 999_999,
      analyzeIntervalMs: 999_999,
    }, mockLogger);

    worker.start();
    worker.start(); // duplicate

    const warnLogs = logs.filter(l => l.level === 'warn');
    assert.ok(warnLogs.length >= 1, 'Expected warning on duplicate start');

    worker.stop();
  });

  it('stop before start is safe (no-op)', () => {
    const { mockLogger } = createMockLogger();
    const worker = new DBMaintenanceWorker(db, {}, mockLogger);

    // Should not throw
    worker.stop();
    assert.ok(!worker.isRunning());
  });

  it('disabled via config does not start', () => {
    const { logs, mockLogger } = createMockLogger();
    const worker = new DBMaintenanceWorker(db, { enabled: false }, mockLogger);

    worker.start();
    assert.ok(!worker.isRunning(), 'Should not be running when disabled');

    const infoLogs = logs.filter(l => l.level === 'info' && JSON.stringify(l.args).includes('disabled'));
    assert.ok(infoLogs.length >= 1, 'Should log disabled message');
  });

  it('graceful shutdown clears timers', () => {
    const { mockLogger } = createMockLogger();
    const worker = new DBMaintenanceWorker(db, {
      checkpointIntervalMs: 100,
      analyzeIntervalMs: 100,
    }, mockLogger);

    worker.start();
    assert.ok(worker.isRunning());

    worker.stop();
    assert.ok(!worker.isRunning());

    // Stats should reflect stopped state
    const stats = worker.getStats();
    assert.strictEqual(stats.running, false);
  });
});

describe('Database Maintenance — PRAGMA Tuning', () => {
  let db: any;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
  });

  it('tunes PRAGMAs on start', () => {
    const { mockLogger } = createMockLogger();
    const worker = new DBMaintenanceWorker(db, {
      checkpointIntervalMs: 999_999,
      analyzeIntervalMs: 999_999,
      cacheSizeMB: 32,
    }, mockLogger);

    worker.start();

    // Verify PRAGMAs were applied
    const cacheSize = db.pragma('cache_size', { simple: true });
    assert.strictEqual(cacheSize, -(32 * 1024), 'cache_size should be -32768');

    const synchronous = db.pragma('synchronous', { simple: true });
    // NORMAL = 1
    assert.strictEqual(synchronous, 1, 'synchronous should be NORMAL (1)');

    const tempStore = db.pragma('temp_store', { simple: true });
    // MEMORY = 2
    assert.strictEqual(tempStore, 2, 'temp_store should be MEMORY (2)');

    worker.stop();
  });

  it('tunePragmas returns applied values', () => {
    const { mockLogger } = createMockLogger();
    const worker = new DBMaintenanceWorker(db, { cacheSizeMB: 16 }, mockLogger);

    const applied = worker.tunePragmas();

    assert.strictEqual(applied.cache_size, -(16 * 1024));
    assert.strictEqual(applied.synchronous, 'NORMAL');
    assert.strictEqual(applied.mmap_size, 268435456);
    assert.strictEqual(applied.temp_store, 'MEMORY');
  });

  it('uses default 64MB cache size', () => {
    const { mockLogger } = createMockLogger();
    const worker = new DBMaintenanceWorker(db, {
      checkpointIntervalMs: 999_999,
      analyzeIntervalMs: 999_999,
    }, mockLogger);

    worker.start();

    const cacheSize = db.pragma('cache_size', { simple: true });
    assert.strictEqual(cacheSize, -(64 * 1024), 'Default cache_size should be -65536 (64MB)');

    worker.stop();
  });
});

describe('Database Maintenance — Checkpoint', () => {
  let db: any;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
  });

  it('checkpoint returns result with page counts', () => {
    const { mockLogger } = createMockLogger();
    const worker = new DBMaintenanceWorker(db, {}, mockLogger);

    const result = worker.checkpoint();

    assert.ok(typeof result.walPages === 'number', 'walPages should be a number');
    assert.ok(typeof result.pagesCheckpointed === 'number', 'pagesCheckpointed should be a number');
    assert.ok(result.walPages >= 0, 'walPages should be non-negative');
    assert.ok(result.pagesCheckpointed >= 0, 'pagesCheckpointed should be non-negative');
  });

  it('checkpoint error handling is non-fatal', () => {
    const { logs, mockLogger } = createMockLogger();
    const brokenDb = {
      pragma: () => { throw new Error('DB locked'); },
      exec: () => {},
    };
    const worker = new DBMaintenanceWorker(brokenDb, {}, mockLogger);

    // Should not throw
    const result = worker.checkpoint();
    assert.deepStrictEqual(result, { walPages: 0, pagesCheckpointed: 0 });

    const errorLogs = logs.filter(l => l.level === 'error');
    assert.ok(errorLogs.length >= 1, 'Should log checkpoint error');
  });

  it('checkpoint count increments', () => {
    const { mockLogger } = createMockLogger();
    const worker = new DBMaintenanceWorker(db, {}, mockLogger);

    worker.checkpoint();
    worker.checkpoint();
    worker.checkpoint();

    const stats = worker.getStats();
    assert.strictEqual(stats.checkpoints_run, 3);
  });
});

describe('Database Maintenance — ANALYZE', () => {
  let db: any;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
  });

  it('analyze executes successfully', () => {
    const { logs, mockLogger } = createMockLogger();
    const worker = new DBMaintenanceWorker(db, {}, mockLogger);

    // Should not throw
    worker.analyze();

    const infoLogs = logs.filter(l => l.level === 'info' && JSON.stringify(l.args).includes('ANALYZE'));
    assert.ok(infoLogs.length >= 1, 'Should log ANALYZE completion');
  });

  it('analyze error handling is non-fatal', () => {
    const { logs, mockLogger } = createMockLogger();
    const brokenDb = {
      pragma: () => {},
      exec: () => { throw new Error('DB read-only'); },
    };
    const worker = new DBMaintenanceWorker(brokenDb, {}, mockLogger);

    // Should not throw
    worker.analyze();

    const errorLogs = logs.filter(l => l.level === 'error');
    assert.ok(errorLogs.length >= 1, 'Should log ANALYZE error');
  });

  it('analyze count increments', () => {
    const { mockLogger } = createMockLogger();
    const worker = new DBMaintenanceWorker(db, {}, mockLogger);

    worker.analyze();
    worker.analyze();

    const stats = worker.getStats();
    assert.strictEqual(stats.analyzes_run, 2);
  });
});

describe('Database Maintenance — Config & Stats', () => {
  let db: any;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
  });

  it('uses default config values', () => {
    const { mockLogger } = createMockLogger();
    const worker = new DBMaintenanceWorker(db, {}, mockLogger);

    const stats = worker.getStats();
    assert.strictEqual(stats.checkpoint_interval_ms, 3_600_000);
    assert.strictEqual(stats.analyze_interval_ms, 86_400_000);
    assert.strictEqual(stats.checkpoints_run, 0);
    assert.strictEqual(stats.analyzes_run, 0);
    assert.strictEqual(stats.running, false);
  });

  it('accepts config overrides', () => {
    const { mockLogger } = createMockLogger();
    const worker = new DBMaintenanceWorker(db, {
      checkpointIntervalMs: 5000,
      analyzeIntervalMs: 10000,
    }, mockLogger);

    const stats = worker.getStats();
    assert.strictEqual(stats.checkpoint_interval_ms, 5000);
    assert.strictEqual(stats.analyze_interval_ms, 10000);
  });

  it('logs metrics on stop', () => {
    const { logs, mockLogger } = createMockLogger();
    const worker = new DBMaintenanceWorker(db, {
      checkpointIntervalMs: 999_999,
      analyzeIntervalMs: 999_999,
    }, mockLogger);

    worker.start();
    worker.checkpoint();
    worker.analyze();
    worker.stop();

    const stopLogs = logs.filter(l =>
      l.level === 'info' && JSON.stringify(l.args).includes('stopped'),
    );
    assert.ok(stopLogs.length >= 1, 'Should log stop with metrics');
  });
});
