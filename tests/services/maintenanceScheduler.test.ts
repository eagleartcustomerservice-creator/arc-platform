/**
 * Maintenance Scheduler — Tests
 *
 *  1.  schedule creates record
 *  2.  state: scheduled -> in_progress -> completed
 *  3.  state: scheduled -> cancelled (sets completed_at)
 *  4.  invalid transition throws
 *  5.  getPendingMaintenance filters by device
 *  6.  isNodeProductionReady: true when no critical pending
 *  7.  isNodeProductionReady: false when critical pending
 *
 * 7 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { MaintenanceScheduler } from '../../dist-app/src/services/maintenanceScheduler.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let scheduler: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  scheduler = new MaintenanceScheduler(db, silent);
});

after(() => { db?.close(); });

describe('MaintenanceScheduler', () => {
  it('1. schedule creates record', () => {
    const s = scheduler.scheduleMaintenance('sub_dev_f9470', 'press_recalibration', 'high', 'press_temp_drift', 4.5, 3.0);
    assert.ok(s.schedule_id);
    assert.equal(s.task, 'press_recalibration');
    assert.equal(s.status, 'scheduled');
  });

  it('2. state: scheduled -> in_progress -> completed', () => {
    const s = scheduler.scheduleMaintenance('sub_dev_f9470', 'nozzle_clean', 'medium');
    const s2 = scheduler.advanceMaintenanceState(s.schedule_id, 'in_progress');
    assert.equal(s2.status, 'in_progress');
    assert.equal(s2.completed_at, null);
    const s3 = scheduler.advanceMaintenanceState(s.schedule_id, 'completed');
    assert.equal(s3.status, 'completed');
    assert.ok(s3.completed_at);
  });

  it('3. state: scheduled -> cancelled (sets completed_at)', () => {
    const s = scheduler.scheduleMaintenance('sub_dev_f570', 'general_maintenance', 'low');
    const s2 = scheduler.advanceMaintenanceState(s.schedule_id, 'cancelled');
    assert.equal(s2.status, 'cancelled');
    assert.ok(s2.completed_at, 'cancelled should set completed_at');
  });

  it('4. invalid transition throws', () => {
    const s = scheduler.scheduleMaintenance('sub_dev_f570', 'ink_flow_check', 'medium');
    // Advance to in_progress, then completed (terminal)
    scheduler.advanceMaintenanceState(s.schedule_id, 'in_progress');
    scheduler.advanceMaintenanceState(s.schedule_id, 'completed');
    // completed is terminal — cannot transition further
    assert.throws(
      () => scheduler.advanceMaintenanceState(s.schedule_id, 'in_progress'),
      /Invalid maintenance state transition/,
    );
  });

  it('5. getPendingMaintenance filters by device', () => {
    scheduler.scheduleMaintenance('sub_dev_f9470', 'full_calibration', 'high');
    const pending = scheduler.getPendingMaintenance('sub_dev_f9470');
    assert.ok(pending.length >= 1);
    assert.ok(pending.every((p: any) => p.device_profile_id === 'sub_dev_f9470'));
  });

  it('6. isNodeProductionReady: true when no critical pending', () => {
    assert.equal(scheduler.isNodeProductionReady('sub_dev_f570'), true);
  });

  it('7. isNodeProductionReady: false when critical pending', () => {
    scheduler.scheduleMaintenance('sub_dev_f570', 'press_recalibration', 'critical');
    assert.equal(scheduler.isNodeProductionReady('sub_dev_f570'), false);
  });
});
