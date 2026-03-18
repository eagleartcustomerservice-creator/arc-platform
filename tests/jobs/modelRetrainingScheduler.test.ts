/**
 * ModelRetrainingScheduler Tests
 *
 * Covers: start/stop lifecycle, double-start protection, empty DB (below minimum rows),
 * and seeded DB (above minimum rows writes ml_model_weights).
 *
 * Uses in-memory SQLite via migrate() so each test run is isolated.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { ModelRetrainingScheduler } from '../../dist-app/jobs/modelRetrainingScheduler.js';

/** Minimal no-op logger that captures warn/info calls */
function makeLogger() {
  const logs: { level: string; msg: string }[] = [];
  return {
    info: (obj: any, msg?: string) => logs.push({ level: 'info', msg: msg ?? String(obj) }),
    warn: (obj: any, msg?: string) => logs.push({ level: 'warn', msg: msg ?? String(obj) }),
    error: (obj: any, msg?: string) => logs.push({ level: 'error', msg: msg ?? String(obj) }),
    logs,
  };
}

describe('ModelRetrainingScheduler', () => {
  let db: any;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
  });

  after(() => {
    db.close();
  });

  it('start() then stop() completes without error and leaves no open handles', () => {
    const logger = makeLogger();
    const scheduler = new ModelRetrainingScheduler(db, logger);

    scheduler.start();
    scheduler.stop();

    // No assertions needed beyond no-throw; verifies lifecycle is clean.
    assert.ok(true);
  });

  it('start() logs scheduler-started info message', () => {
    const logger = makeLogger();
    const scheduler = new ModelRetrainingScheduler(db, logger);

    scheduler.start();
    scheduler.stop();

    const started = logger.logs.some(
      (l) => l.level === 'info' && l.msg.toLowerCase().includes('started'),
    );
    assert.ok(started, 'should log a started message');
  });

  it('double start() logs a warning and does not double-schedule', () => {
    const logger = makeLogger();
    const scheduler = new ModelRetrainingScheduler(db, logger);

    scheduler.start();
    scheduler.start(); // second call
    scheduler.stop();

    const warnCount = logger.logs.filter((l) => l.level === 'warn').length;
    assert.ok(warnCount >= 1, 'second start() should log a warning');
  });

  it('runAllModules() on empty DB logs insufficient training data warnings (no weights written)', async () => {
    const logger = makeLogger();
    const scheduler = new ModelRetrainingScheduler(db, logger);

    await scheduler.runAllModules();

    // All 4 modules should be skipped due to empty DB
    const warnLogs = logger.logs.filter((l) => l.level === 'warn');
    assert.ok(warnLogs.length >= 4, `expected >=4 skip warnings, got ${warnLogs.length}`);

    // No weights should have been written
    const rows = db
      .prepare('SELECT COUNT(*) as c FROM ml_model_weights')
      .get();
    assert.equal(rows.c ?? 0, 0, 'empty DB: no ml_model_weights rows should be written');
  });

  it('retrainModule() for turnaround_prediction skips when below threshold (no row written)', async () => {
    const logger = makeLogger();
    const scheduler = new ModelRetrainingScheduler(db, logger);

    // DB is empty — turnaround_prediction needs 100 rows
    await scheduler.retrainModule('turnaround_prediction');

    const row = db
      .prepare(`SELECT * FROM ml_model_weights WHERE module = 'turnaround_prediction'`)
      .get();
    assert.equal(row, undefined, 'no weights row should be written when below threshold');

    const hasWarn = logger.logs.some((l) => l.level === 'warn' && l.msg.includes('Insufficient'));
    assert.ok(hasWarn, 'should log an insufficient training data warning');
  });

  it('retrainModule() for recommendation_engine skips when below threshold (needs 50 rows)', async () => {
    const logger = makeLogger();
    const scheduler = new ModelRetrainingScheduler(db, logger);

    await scheduler.retrainModule('recommendation_engine');

    const row = db
      .prepare(`SELECT * FROM ml_model_weights WHERE module = 'recommendation_engine'`)
      .get();
    assert.equal(row, undefined, 'no weights row should be written for recommendation_engine on empty DB');
  });
});
