/**
 * Batch Job Controller — Tests
 *
 *  1.  submitBatch creates batch + items
 *  2.  getBatchStatus returns pending batch
 *  3.  executeBatch runs all items and updates totals
 *  4.  getBatchResults returns item details
 *  5.  executeBatch handles missing sublimation job gracefully
 *  6.  batch status is 'failed' when all items fail
 *
 * 6 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { BatchJobController } from '../../dist-app/src/services/batchJobController.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let ctrl: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  ctrl = new BatchJobController(db, silent);

  // Seed sublimation jobs for batch items
  const now = new Date().toISOString();
  for (let i = 1; i <= 3; i++) {
    db.prepare(`
      INSERT OR IGNORE INTO efos_sublimation_jobs (
        sublimation_job_id, print_job_id, device_profile_id,
        material_id, press_profile_id, production_state,
        delta_e_measured, created_at, updated_at
      ) VALUES (?, ?, 'sub_dev_f9470', 'sub_mat_gloss_white',
                'sub_press_gloss', 'completed', ?, ?, ?)
    `).run(`batch-sub-job-${i}`, `pj-batch-${i}`, 0.8 + i * 0.3, now, now);
  }
});

after(() => { db?.close(); });

describe('BatchJobController', () => {
  let batchId: string;

  it('1. submitBatch creates batch + items', () => {
    const batch = ctrl.submitBatch('Test Batch', [
      { sublimationJobId: 'batch-sub-job-1', sequenceNumber: 1 },
      { sublimationJobId: 'batch-sub-job-2', sequenceNumber: 2 },
      { sublimationJobId: 'batch-sub-job-3', sequenceNumber: 3 },
    ], 'test-user');

    assert.ok(batch.batch_id);
    assert.equal(batch.total_jobs, 3);
    assert.equal(batch.status, 'pending');
    assert.equal(batch.batch_name, 'Test Batch');
    batchId = batch.batch_id;
  });

  it('2. getBatchStatus returns pending batch', () => {
    const status = ctrl.getBatchStatus(batchId);
    assert.ok(status);
    assert.equal(status.status, 'pending');
    assert.equal(status.completed_jobs, 0);
  });

  it('3. executeBatch runs all items and updates totals', () => {
    const result = ctrl.executeBatch(batchId);
    assert.ok(result);
    assert.equal(result.status, 'completed');
    assert.equal(result.completed_jobs, 3);
    assert.equal(result.failed_jobs, 0);
    assert.ok(typeof result.avg_delta_e === 'number');
    assert.ok(result.avg_delta_e > 0);
  });

  it('4. getBatchResults returns item details', () => {
    const results = ctrl.getBatchResults(batchId);
    assert.equal(results.length, 3);
    assert.equal(results[0].sequence_number, 1);
    assert.equal(results[0].status, 'completed');
    assert.ok(typeof results[0].delta_e === 'number');
    assert.ok(typeof results[0].duration_ms === 'number');
  });

  it('5. executeBatch handles missing sublimation job gracefully', () => {
    // Create a batch with a non-existent sublimation job
    const batch = ctrl.submitBatch('Fail Batch', [
      { sublimationJobId: 'nonexistent-job-999', sequenceNumber: 1 },
    ], 'test-user');

    const result = ctrl.executeBatch(batch.batch_id);
    assert.ok(result);
    assert.equal(result.failed_jobs, 1);
    assert.equal(result.completed_jobs, 0);
  });

  it('6. batch status is failed when all items fail', () => {
    const batch = ctrl.submitBatch('All Fail Batch', [
      { sublimationJobId: 'nonexistent-aaa', sequenceNumber: 1 },
      { sublimationJobId: 'nonexistent-bbb', sequenceNumber: 2 },
    ], 'test-user');

    const result = ctrl.executeBatch(batch.batch_id);
    assert.equal(result.status, 'failed');
    assert.equal(result.failed_jobs, 2);
    assert.equal(result.completed_jobs, 0);
  });
});
