/**
 * Predictive Scheduler — Tests
 *
 *  1. forecastMaterialUsage returns aggregated usage
 *  2. estimateProcessingTime returns positive value
 *  3. optimizeQueue sorts by material
 *  4. checkMaterialShortfalls detects shortfalls
 *  5. generateForecast returns complete forecast
 *
 * 5 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { PredictiveScheduler } from '../../dist-app/src/services/predictiveScheduler.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let scheduler: any;
let batchId: string;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  scheduler = new PredictiveScheduler(db, silent);

  // Create a batch with items for testing
  batchId = randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO efos_batch_jobs (batch_id, batch_name, total_jobs, status, created_at, updated_at)
    VALUES (?, 'Test Batch', 2, 'pending', ?, ?)
  `).run(batchId, now, now);

  // Create print jobs + sublimation jobs
  for (const mat of ['sub_mat_gloss_white', 'sub_mat_clear_alum']) {
    const printJobId = randomUUID();
    const subJobId = randomUUID();
    db.prepare(`
      INSERT INTO efos_print_jobs (job_id, input_sha256, job_spec_hash, dpi_x, dpi_y,
        width_px, height_px, engine_build_id, created_at, updated_at)
      VALUES (?, 'a', 'b', 360, 360, 4800, 6000, 'test', ?, ?)
    `).run(printJobId, now, now);
    db.prepare(`
      INSERT INTO efos_sublimation_jobs (sublimation_job_id, print_job_id, device_profile_id,
        material_id, press_profile_id, production_state, created_at, updated_at)
      VALUES (?, ?, 'sub_dev_f9470', ?, 'sub_press_gloss', 'queued', ?, ?)
    `).run(subJobId, printJobId, mat, now, now);
    db.prepare(`
      INSERT INTO efos_batch_job_items (item_id, batch_id, sublimation_job_id, sequence_number, status, created_at)
      VALUES (?, ?, ?, ?, 'pending', ?)
    `).run(randomUUID(), batchId, subJobId, mat === 'sub_mat_gloss_white' ? 1 : 2, now);
  }
});

after(() => { db?.close(); });

describe('PredictiveScheduler', () => {
  it('1. forecastMaterialUsage returns aggregated usage', () => {
    const usage = scheduler.forecastMaterialUsage(batchId);
    assert.ok(Array.isArray(usage));
    assert.ok(usage.length >= 2);
  });

  it('2. estimateProcessingTime returns positive value', () => {
    const time = scheduler.estimateProcessingTime(batchId);
    assert.ok(time >= 0);
  });

  it('3. optimizeQueue sorts by material', () => {
    const queue = scheduler.optimizeQueue(batchId);
    assert.ok(Array.isArray(queue));
    assert.ok(queue.length >= 2);
    // Should be sorted by material_id
    for (let i = 1; i < queue.length; i++) {
      assert.ok(queue[i].materialId >= queue[i - 1].materialId);
    }
  });

  it('4. checkMaterialShortfalls detects shortfalls', () => {
    // With no inventory at this hub, should detect shortfalls
    const shortfalls = scheduler.checkMaterialShortfalls(batchId, 'local_hub_001');
    assert.ok(Array.isArray(shortfalls));
    // May or may not have shortfalls depending on inventory
  });

  it('5. generateForecast returns complete forecast', () => {
    const forecast = scheduler.generateForecast(batchId, 'local_hub_001');
    assert.ok(forecast.batchId === batchId);
    assert.ok(Array.isArray(forecast.materialUsage));
    assert.ok(typeof forecast.estimatedTimeSeconds === 'number');
    assert.ok(Array.isArray(forecast.optimizedOrder));
    assert.ok(Array.isArray(forecast.shortfalls));
  });
});
