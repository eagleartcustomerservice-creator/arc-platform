/**
 *  1. schedule creates record
 *  2. start sets status to running
 *  3. complete records items scanned/flagged
 *  4. getPendingRescans returns pending items
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../../dist-app/db/migrate.js';
import { RescanScheduler } from '../../../dist-app/src/services/vgs/rescanScheduler.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let scheduler: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  scheduler = new RescanScheduler(db, silent);
});
after(() => { db?.close(); });

describe('RescanScheduler', () => {
  it('1. schedule creates record', () => {
    const r = scheduler.scheduleRescan('nightly', 'recent_uploads');
    assert.ok(r.rescan_id);
    assert.equal(r.scan_type, 'nightly');
    assert.equal(r.status, 'pending');
  });

  it('2. start sets status to running', () => {
    const r = scheduler.scheduleRescan('weekly', 'marketplace');
    const started = scheduler.startRescan(r.rescan_id);
    assert.equal(started.status, 'running');
    assert.ok(started.last_run_at);
  });

  it('3. complete records items scanned/flagged', () => {
    const r = scheduler.scheduleRescan('monthly', 'full_archive');
    scheduler.startRescan(r.rescan_id);
    const completed = scheduler.completeRescan(r.rescan_id, 5000, 12);
    assert.equal(completed.status, 'completed');
    assert.equal(completed.items_scanned, 5000);
    assert.equal(completed.items_flagged, 12);
  });

  it('4. getPendingRescans returns pending items', () => {
    scheduler.scheduleRescan('nightly', 'recent_uploads');
    const pending = scheduler.getPendingRescans();
    assert.ok(pending.length >= 1);
    assert.ok(pending.every((p: any) => p.status === 'pending'));
  });
});
