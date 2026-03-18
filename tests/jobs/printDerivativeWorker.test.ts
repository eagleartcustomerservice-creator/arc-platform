/**
 * Print Derivative Worker — Tests
 *
 * Covers:
 *  1.  isEnabledByEnv — false by default
 *  2.  isEnabledByEnv — true when PRINT_WORKER_ENABLED=true
 *  3.  constructor — creates instance
 *  4.  start/stop — timer lifecycle
 *  5.  stop — idempotent (no error on double stop)
 *  6.  polls only print.v1 jobs (DerivativeWorker excludes print.v1)
 *  7.  print.v1 backoff base is 90
 *  8.  PRINT_RENDER_STARTED event exists in EventTypes
 *  9.  PRINT_RENDER_COMPLETED event exists in EventTypes
 * 10.  PRINT_RENDER_FAILED event exists in EventTypes
 * 11.  PRINT_QA_FAILED event exists in EventTypes
 * 12.  PRINT_DERIVATIVE_CREATE capability exists
 * 13.  PRINT_DERIVATIVE_READ capability exists
 * 14.  PRINT_QA_APPROVE capability exists
 * 15.  alertPrintBacklog is exported from observability
 * 16.  alertPrintRenderFailed is exported from observability
 * 17.  alertPrintQaFailed is exported from observability
 * 18.  admission control — print.v1 type offset is 3
 *
 * 18 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { EventTypes } from '../../dist-app/services/eventEmitter.js';
import { CAPABILITIES } from '../../dist-app/auth/capabilities.js';
import {
  alertPrintBacklog,
  alertPrintRenderFailed,
  alertPrintQaFailed,
} from '../../dist-app/services/observability.js';
import { DerivativeAdmissionControl } from '../../dist-app/services/derivativeAdmissionControl.js';

/* ── Silent logger ─────────────────────────────────────────────────────────── */

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

/* ── Shared state ──────────────────────────────────────────────────────────── */

let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => {
  db?.close();
});

/* ── Tests ─────────────────────────────────────────────────────────────────── */

describe('PrintDerivativeWorker', () => {
  /* ── isEnabledByEnv ─────────────────────────────────────────────────── */

  it('1. isEnabledByEnv — false by default', async () => {
    const orig = process.env.PRINT_WORKER_ENABLED;
    delete process.env.PRINT_WORKER_ENABLED;
    try {
      const { PrintDerivativeWorker } = await import('../../dist-app/jobs/printDerivativeWorker.js');
      assert.equal(PrintDerivativeWorker.isEnabledByEnv(), false);
    } finally {
      if (orig !== undefined) process.env.PRINT_WORKER_ENABLED = orig;
    }
  });

  it('2. isEnabledByEnv — true when PRINT_WORKER_ENABLED=true', async () => {
    const orig = process.env.PRINT_WORKER_ENABLED;
    process.env.PRINT_WORKER_ENABLED = 'true';
    try {
      const { PrintDerivativeWorker } = await import('../../dist-app/jobs/printDerivativeWorker.js');
      assert.equal(PrintDerivativeWorker.isEnabledByEnv(), true);
    } finally {
      if (orig !== undefined) process.env.PRINT_WORKER_ENABLED = orig;
      else delete process.env.PRINT_WORKER_ENABLED;
    }
  });

  it('3. constructor — creates instance', async () => {
    const { PrintDerivativeWorker } = await import('../../dist-app/jobs/printDerivativeWorker.js');
    const worker = new PrintDerivativeWorker(db, silent, { pollIntervalMs: 60_000 });
    assert.ok(worker);
    worker.stop(); // Ensure clean state
  });

  it('4. start/stop — timer lifecycle', async () => {
    const { PrintDerivativeWorker } = await import('../../dist-app/jobs/printDerivativeWorker.js');
    const worker = new PrintDerivativeWorker(db, silent, { pollIntervalMs: 60_000 });
    worker.start();
    // Worker is running
    worker.stop();
    // Worker is stopped — no error
  });

  it('5. stop — idempotent (no error on double stop)', async () => {
    const { PrintDerivativeWorker } = await import('../../dist-app/jobs/printDerivativeWorker.js');
    const worker = new PrintDerivativeWorker(db, silent, { pollIntervalMs: 60_000 });
    worker.start();
    worker.stop();
    worker.stop(); // Should not throw
  });

  /* ── Poll Isolation ─────────────────────────────────────────────────── */

  it('6. DerivativeWorker poll query excludes print.v1', async () => {
    // Verify by checking the source file's poll query — the derivative worker
    // should have AND job_type != 'print.v1' in its poll SQL
    const fs = await import('fs');
    const path = await import('path');
    const workerPath = path.resolve('src/jobs/derivativeWorker.ts');
    const source = fs.readFileSync(workerPath, 'utf-8');
    assert.ok(
      source.includes("job_type != 'print.v1'"),
      'DerivativeWorker should exclude print.v1 from poll query',
    );
  });

  /* ── Backoff ────────────────────────────────────────────────────────── */

  it('7. print.v1 backoff base is 90 in DerivativeWorker', async () => {
    const fs = await import('fs');
    const path = await import('path');
    const workerPath = path.resolve('src/jobs/derivativeWorker.ts');
    const source = fs.readFileSync(workerPath, 'utf-8');
    assert.ok(
      source.includes("'print.v1': 90"),
      'BACKOFF_BASE should include print.v1: 90',
    );
  });

  /* ── Events ─────────────────────────────────────────────────────────── */

  it('8. PRINT_RENDER_STARTED event exists in EventTypes', () => {
    assert.ok(EventTypes.PRINT_RENDER_STARTED);
    assert.equal(EventTypes.PRINT_RENDER_STARTED, 'print.render_started');
  });

  it('9. PRINT_RENDER_COMPLETED event exists in EventTypes', () => {
    assert.ok(EventTypes.PRINT_RENDER_COMPLETED);
    assert.equal(EventTypes.PRINT_RENDER_COMPLETED, 'print.render_completed');
  });

  it('10. PRINT_RENDER_FAILED event exists in EventTypes', () => {
    assert.ok(EventTypes.PRINT_RENDER_FAILED);
    assert.equal(EventTypes.PRINT_RENDER_FAILED, 'print.render_failed');
  });

  it('11. PRINT_QA_FAILED event exists in EventTypes', () => {
    assert.ok(EventTypes.PRINT_QA_FAILED);
    assert.equal(EventTypes.PRINT_QA_FAILED, 'print.qa_failed');
  });

  /* ── Capabilities ───────────────────────────────────────────────────── */

  it('12. PRINT_DERIVATIVE_CREATE capability exists', () => {
    assert.ok(CAPABILITIES.PRINT_DERIVATIVE_CREATE);
    assert.equal(CAPABILITIES.PRINT_DERIVATIVE_CREATE, 'cap:print.derivative.create');
  });

  it('13. PRINT_DERIVATIVE_READ capability exists', () => {
    assert.ok(CAPABILITIES.PRINT_DERIVATIVE_READ);
    assert.equal(CAPABILITIES.PRINT_DERIVATIVE_READ, 'cap:print.derivative.read');
  });

  it('14. PRINT_QA_APPROVE capability exists', () => {
    assert.ok(CAPABILITIES.PRINT_QA_APPROVE);
    assert.equal(CAPABILITIES.PRINT_QA_APPROVE, 'cap:print.qa.approve');
  });

  /* ── Alerts ─────────────────────────────────────────────────────────── */

  it('15. alertPrintBacklog is exported from observability', () => {
    assert.equal(typeof alertPrintBacklog, 'function');
  });

  it('16. alertPrintRenderFailed is exported from observability', () => {
    assert.equal(typeof alertPrintRenderFailed, 'function');
  });

  it('17. alertPrintQaFailed is exported from observability', () => {
    assert.equal(typeof alertPrintQaFailed, 'function');
  });

  /* ── Admission Control ──────────────────────────────────────────────── */

  it('18. admission control — print.v1 type offset is 3', () => {
    const ac = new DerivativeAdmissionControl(db, silent);
    // print.v1 offset = 3, analyze.v1 offset = 0
    // With same priorityClass 'standard' (base 5):
    // print.v1 → 5 + 3 = 8, analyze.v1 → 5 + 0 = 5
    const printPri = ac.assignPriority('standard', 'print.v1');
    const analyzePri = ac.assignPriority('standard', 'analyze.v1');
    assert.equal(printPri - analyzePri, 3, 'print.v1 should have type offset 3 higher than analyze.v1');
  });
});
