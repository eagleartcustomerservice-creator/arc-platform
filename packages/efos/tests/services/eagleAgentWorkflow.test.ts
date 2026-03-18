/**
 * Eagle Print Agent Workflow Tests
 *
 * Tests the agent work queue, event processing, and QC lifecycle.
 * Covers the full journey: SUBMITTED → SPOOLING → PRINTING → QC → CLOSED/FAILED
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

let db: any;
let svc: any;
let impose: any;

function migrate() {
  const Database = require('better-sqlite3');
  const fs = require('fs');
  const path = require('path');
  const tmpDb = new Database(':memory:');
  tmpDb.pragma('journal_mode = WAL');
  tmpDb.pragma('foreign_keys = ON');

  const migrationsDir = path.join(process.cwd(), 'db', 'migrations');
  const files = fs.readdirSync(migrationsDir)
    .filter((f: string) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    tmpDb.exec(sql);
  }
  return tmpDb;
}

const PRESET_ID = 'P9570|HAHN_PR308|HQ|REL';
const PRINTER_ID = 'P9570-01';

function makeItem(overrides: Record<string, any> = {}) {
  return {
    derivative_asset_id: `da-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    derivative_sha256: 'a'.repeat(64),
    final_w_in: 10,
    final_h_in: 12,
    qty: 1,
    ...overrides,
  };
}

describe('Eagle Agent Workflow', () => {
  const logger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

  before(async () => {
    db = migrate();
    const { EaglePrintJobService } = await import('../../src/services/eaglePrintJob.js');
    svc = new EaglePrintJobService(db, logger);

    const impMod = await import('../../src/services/eagleImposition.js');
    impose = impMod.impose;
  });

  after(() => {
    if (db) db.close();
  });

  /** Helper: advance a job through the lifecycle to SUBMITTED */
  function createSubmittedJob(itemInputs?: any[], jobOverrides?: Record<string, any>) {
    const items = itemInputs ?? [makeItem()];
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
      ...jobOverrides,
    });
    svc.addItems(job.eagle_print_job_id, items);
    const freshItems = svc.getJobItems(job.eagle_print_job_id);
    const freshJob = svc.getById(job.eagle_print_job_id);

    // commit
    svc.commit(job.eagle_print_job_id, {});

    // impose
    const result = impose(svc.getById(job.eagle_print_job_id), freshItems, { algorithm: 'MAXRECTS_BSSF' });
    svc.setLayoutPlan(job.eagle_print_job_id, JSON.stringify(result.plan), result.layoutHash);
    svc.transitionStatus(job.eagle_print_job_id, 'IMPOSED');

    // render (stub transition)
    svc.transitionStatus(job.eagle_print_job_id, 'RENDERED');

    // submit
    svc.submit(job.eagle_print_job_id, {
      target_print_server: 'P9570-HOT1',
      confirm_roll_width_in: 44,
      confirm_paper_loaded: true,
    });

    return svc.getById(job.eagle_print_job_id);
  }

  // ── Work Queue ─────────────────────────────────────────────────

  it('getWork returns null when no SUBMITTED jobs', () => {
    const work = svc.getWork('nonexistent-printer');
    assert.equal(work, undefined);
  });

  it('getWork returns oldest SUBMITTED job', () => {
    const job1 = createSubmittedJob();
    const job2 = createSubmittedJob();

    const work = svc.getWork();
    assert.ok(work);
    // Should be job1 (created first, same priority)
    assert.equal(work.eagle_print_job_id, job1.eagle_print_job_id);

    // Claim job1 so job2 is next
    svc.acceptWork(job1.eagle_print_job_id, 'agent-1');
    const work2 = svc.getWork();
    assert.ok(work2);
    assert.equal(work2.eagle_print_job_id, job2.eagle_print_job_id);

    // Cleanup: move job2 out of SUBMITTED
    svc.acceptWork(job2.eagle_print_job_id, 'agent-1');
  });

  it('getWork filters by printer_id', () => {
    const job = createSubmittedJob(undefined, { printer_id: 'OTHER-PRINTER' });
    const work = svc.getWork('P9570-01');
    // Should not return the OTHER-PRINTER job
    if (work) {
      assert.notEqual(work.eagle_print_job_id, job.eagle_print_job_id);
    }

    // But should return with matching printer
    const workOther = svc.getWork('OTHER-PRINTER');
    assert.ok(workOther);
    assert.equal(workOther.eagle_print_job_id, job.eagle_print_job_id);

    // Cleanup
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');
  });

  it('getWork respects priority ordering', () => {
    const lowPri = createSubmittedJob(undefined, { priority: 0 });
    const highPri = createSubmittedJob(undefined, { priority: 10 });

    const work = svc.getWork();
    assert.ok(work);
    assert.equal(work.eagle_print_job_id, highPri.eagle_print_job_id);

    // Cleanup
    svc.acceptWork(highPri.eagle_print_job_id, 'agent-1');
    svc.acceptWork(lowPri.eagle_print_job_id, 'agent-1');
  });

  // ── Accept Work ────────────────────────────────────────────────

  it('acceptWork transitions SUBMITTED → SPOOLING', () => {
    const job = createSubmittedJob();
    const claimed = svc.acceptWork(job.eagle_print_job_id, 'agent-42');

    assert.equal(claimed.status, 'SPOOLING');
    assert.equal(claimed.claimed_by, 'agent-42');
    assert.ok(claimed.claimed_at);
  });

  it('acceptWork rejects non-SUBMITTED job', () => {
    const job = createSubmittedJob();
    svc.acceptWork(job.eagle_print_job_id, 'agent-1'); // → SPOOLING

    assert.throws(() => {
      svc.acceptWork(job.eagle_print_job_id, 'agent-2');
    }, /not SUBMITTED/i);
  });

  it('acceptWork creates STATUS_CHANGE event', () => {
    const job = createSubmittedJob();
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');

    const events = svc.getEvents(job.eagle_print_job_id);
    const statusChanges = events.filter((e: any) => e.event_type === 'STATUS_CHANGE');
    const lastChange = statusChanges[statusChanges.length - 1];
    const payload = JSON.parse(lastChange.event_payload_json);
    assert.equal(payload.from, 'SUBMITTED');
    assert.equal(payload.to, 'SPOOLING');
    assert.equal(payload.agent, 'agent-1');
  });

  // ── Agent Events ───────────────────────────────────────────────

  it('SPOOL event stays in SPOOLING state', () => {
    const job = createSubmittedJob();
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');

    const updated = svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'SPOOL', ts: new Date().toISOString() },
    ], 'agent-1');

    assert.equal(updated.status, 'SPOOLING');
  });

  it('PRINT_START transitions SPOOLING → PRINTING', () => {
    const job = createSubmittedJob();
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');

    const updated = svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'PRINT_START', ts: new Date().toISOString() },
    ], 'agent-1');

    assert.equal(updated.status, 'PRINTING');
  });

  it('PRINT_END transitions PRINTING → QC', () => {
    const job = createSubmittedJob();
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');
    svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'PRINT_START', ts: new Date().toISOString() },
    ], 'agent-1');

    const updated = svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'PRINT_END', ts: new Date().toISOString() },
    ], 'agent-1');

    assert.equal(updated.status, 'QC');
  });

  it('ERROR event transitions to FAILED from any state', () => {
    const job = createSubmittedJob();
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');
    svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'PRINT_START', ts: new Date().toISOString() },
    ], 'agent-1');

    const updated = svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'ERROR', ts: new Date().toISOString(), payload: { reason: 'Paper jam' } },
    ], 'agent-1');

    assert.equal(updated.status, 'FAILED');
  });

  it('processes multiple events in sequence', () => {
    const job = createSubmittedJob();
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');

    const updated = svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'SPOOL', ts: new Date().toISOString() },
      { type: 'PRINT_START', ts: new Date().toISOString() },
      { type: 'PRINT_END', ts: new Date().toISOString() },
    ], 'agent-1');

    assert.equal(updated.status, 'QC');
  });

  it('agent events create event log entries', () => {
    const job = createSubmittedJob();
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');

    svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'SPOOL', ts: '2026-02-18T10:00:00Z' },
      { type: 'PRINT_START', ts: '2026-02-18T10:01:00Z' },
    ], 'agent-1');

    const events = svc.getEvents(job.eagle_print_job_id);
    const agentEvents = events.filter((e: any) => e.event_type.startsWith('AGENT_'));
    assert.ok(agentEvents.length >= 2);
    assert.ok(agentEvents.some((e: any) => e.event_type === 'AGENT_SPOOL'));
    assert.ok(agentEvents.some((e: any) => e.event_type === 'AGENT_PRINT_START'));
  });

  // ── Full lifecycle: Agent → QC Pass ────────────────────────────

  it('full lifecycle: SUBMITTED → SPOOLING → PRINTING → QC → CLOSED', () => {
    const job = createSubmittedJob();

    // Agent claims
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');
    let current = svc.getById(job.eagle_print_job_id);
    assert.equal(current.status, 'SPOOLING');

    // Agent sends print start
    svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'PRINT_START', ts: new Date().toISOString() },
    ], 'agent-1');
    current = svc.getById(job.eagle_print_job_id);
    assert.equal(current.status, 'PRINTING');

    // Agent sends print end
    svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'PRINT_END', ts: new Date().toISOString() },
    ], 'agent-1');
    current = svc.getById(job.eagle_print_job_id);
    assert.equal(current.status, 'QC');

    // QC pass
    svc.transitionStatus(job.eagle_print_job_id, 'CLOSED', 'qc-tech', {
      qc_result: 'PASS',
    });
    current = svc.getById(job.eagle_print_job_id);
    assert.equal(current.status, 'CLOSED');

    // Verify complete event trail
    const events = svc.getEvents(job.eagle_print_job_id);
    const statusChanges = events
      .filter((e: any) => e.event_type === 'STATUS_CHANGE')
      .map((e: any) => JSON.parse(e.event_payload_json).to);

    assert.ok(statusChanges.includes('COMMITTED'));
    assert.ok(statusChanges.includes('IMPOSED'));
    assert.ok(statusChanges.includes('RENDERED'));
    assert.ok(statusChanges.includes('SUBMITTED'));
    assert.ok(statusChanges.includes('SPOOLING'));
    assert.ok(statusChanges.includes('PRINTING'));
    assert.ok(statusChanges.includes('QC'));
    assert.ok(statusChanges.includes('CLOSED'));
  });

  // ── QC ─────────────────────────────────────────────────────────

  it('QC pass transitions QC → CLOSED', () => {
    const job = createSubmittedJob();
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');
    svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'PRINT_START', ts: new Date().toISOString() },
      { type: 'PRINT_END', ts: new Date().toISOString() },
    ], 'agent-1');

    const closed = svc.transitionStatus(job.eagle_print_job_id, 'CLOSED', 'qc-tech', {
      qc_result: 'PASS',
      notes: 'Colors look great',
    });
    assert.equal(closed.status, 'CLOSED');
  });

  it('QC fail transitions QC → FAILED', () => {
    const job = createSubmittedJob();
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');
    svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'PRINT_START', ts: new Date().toISOString() },
      { type: 'PRINT_END', ts: new Date().toISOString() },
    ], 'agent-1');

    const failed = svc.transitionStatus(job.eagle_print_job_id, 'FAILED', 'qc-tech', {
      qc_result: 'FAIL',
      reason: 'Banding visible on dark tones',
      action: 'REPRINT',
    });
    assert.equal(failed.status, 'FAILED');
  });

  it('QC → CLOSED is terminal (no further transitions)', () => {
    const job = createSubmittedJob();
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');
    svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'PRINT_START', ts: new Date().toISOString() },
      { type: 'PRINT_END', ts: new Date().toISOString() },
    ], 'agent-1');

    svc.transitionStatus(job.eagle_print_job_id, 'CLOSED');

    // Cannot transition from CLOSED
    assert.throws(() => {
      svc.transitionStatus(job.eagle_print_job_id, 'FAILED');
    }, /Invalid transition/);
  });

  it('FAILED → DRAFT retry path', () => {
    const job = createSubmittedJob();
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');
    svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'ERROR', ts: new Date().toISOString(), payload: { reason: 'Head strike' } },
    ], 'agent-1');

    assert.equal(svc.getById(job.eagle_print_job_id).status, 'FAILED');

    // Retry: FAILED → DRAFT
    const retried = svc.transitionStatus(job.eagle_print_job_id, 'DRAFT', 'operator');
    assert.equal(retried.status, 'DRAFT');
  });

  // ── Cancel from various states ─────────────────────────────────

  it('cancel from SPOOLING', () => {
    const job = createSubmittedJob();
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');

    const canceled = svc.cancel(job.eagle_print_job_id, 'Customer changed mind');
    assert.equal(canceled.status, 'CANCELED');
  });

  it('cancel from PRINTING', () => {
    const job = createSubmittedJob();
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');
    svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'PRINT_START', ts: new Date().toISOString() },
    ], 'agent-1');

    const canceled = svc.cancel(job.eagle_print_job_id, 'Wrong paper loaded');
    assert.equal(canceled.status, 'CANCELED');
  });

  it('cannot cancel from QC', () => {
    // QC can go to CLOSED or FAILED but NOT CANCELED
    const job = createSubmittedJob();
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');
    svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'PRINT_START', ts: new Date().toISOString() },
      { type: 'PRINT_END', ts: new Date().toISOString() },
    ], 'agent-1');

    assert.throws(() => {
      svc.cancel(job.eagle_print_job_id, 'Too late');
    }, /Invalid transition/);
  });

  // ── Submit validations ─────────────────────────────────────────

  it('submit requires paper confirmation', () => {
    const items = [makeItem()];
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, items);
    svc.commit(job.eagle_print_job_id, {});
    const freshItems = svc.getJobItems(job.eagle_print_job_id);
    const result = impose(svc.getById(job.eagle_print_job_id), freshItems, { algorithm: 'MAXRECTS_BSSF' });
    svc.setLayoutPlan(job.eagle_print_job_id, JSON.stringify(result.plan), result.layoutHash);
    svc.transitionStatus(job.eagle_print_job_id, 'IMPOSED');
    svc.transitionStatus(job.eagle_print_job_id, 'RENDERED');

    assert.throws(() => {
      svc.submit(job.eagle_print_job_id, {
        target_print_server: 'P9570-HOT1',
        confirm_roll_width_in: 44,
        confirm_paper_loaded: false,
      });
    }, /Must confirm paper/i);
  });

  it('submit detects roll width mismatch', () => {
    const items = [makeItem()];
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, items);
    svc.commit(job.eagle_print_job_id, {});
    const freshItems = svc.getJobItems(job.eagle_print_job_id);
    const result = impose(svc.getById(job.eagle_print_job_id), freshItems, { algorithm: 'MAXRECTS_BSSF' });
    svc.setLayoutPlan(job.eagle_print_job_id, JSON.stringify(result.plan), result.layoutHash);
    svc.transitionStatus(job.eagle_print_job_id, 'IMPOSED');
    svc.transitionStatus(job.eagle_print_job_id, 'RENDERED');

    assert.throws(() => {
      svc.submit(job.eagle_print_job_id, {
        target_print_server: 'P9570-HOT1',
        confirm_roll_width_in: 36,
        confirm_paper_loaded: true,
      });
    }, /Roll width mismatch/i);
  });

  it('submit allows roll mismatch with override', () => {
    const items = [makeItem()];
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, items);
    svc.commit(job.eagle_print_job_id, {});
    const freshItems = svc.getJobItems(job.eagle_print_job_id);
    const result = impose(svc.getById(job.eagle_print_job_id), freshItems, { algorithm: 'MAXRECTS_BSSF' });
    svc.setLayoutPlan(job.eagle_print_job_id, JSON.stringify(result.plan), result.layoutHash);
    svc.transitionStatus(job.eagle_print_job_id, 'IMPOSED');
    svc.transitionStatus(job.eagle_print_job_id, 'RENDERED');

    const submitted = svc.submit(job.eagle_print_job_id, {
      target_print_server: 'P9570-HOT1',
      confirm_roll_width_in: 36,
      confirm_paper_loaded: true,
      override_roll_mismatch: true,
      override_reason: 'Using narrower roll for test print',
    });
    assert.equal(submitted.status, 'SUBMITTED');
  });
});
