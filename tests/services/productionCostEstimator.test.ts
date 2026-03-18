/**
 * Production Cost Estimator — Tests
 *
 *  1. estimateJobCost returns material + processing cost
 *  2. estimateBatchCost sums all job costs
 *  3. estimateBatchProfit = revenue - cost
 *  4. getCostBreakdown returns percentages
 *  5. seed data: 4 material cost records exist
 *
 * 5 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { ProductionCostEstimator } from '../../dist-app/src/services/productionCostEstimator.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let estimator: any;
let batchId: string;
let subJobId: string;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  estimator = new ProductionCostEstimator(db, silent);

  const now = new Date().toISOString();
  batchId = randomUUID();
  db.prepare(`
    INSERT INTO efos_batch_jobs (batch_id, batch_name, total_jobs, status, created_at, updated_at)
    VALUES (?, 'Cost Test Batch', 1, 'pending', ?, ?)
  `).run(batchId, now, now);

  const printJobId = randomUUID();
  subJobId = randomUUID();
  db.prepare(`
    INSERT INTO efos_print_jobs (job_id, input_sha256, job_spec_hash, dpi_x, dpi_y,
      width_px, height_px, engine_build_id, created_at, updated_at)
    VALUES (?, 'a', 'b', 360, 360, 4800, 6000, 'test', ?, ?)
  `).run(printJobId, now, now);
  db.prepare(`
    INSERT INTO efos_sublimation_jobs (sublimation_job_id, print_job_id, device_profile_id,
      material_id, press_profile_id, production_state, created_at, updated_at)
    VALUES (?, ?, 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss', 'queued', ?, ?)
  `).run(subJobId, printJobId, now, now);
  db.prepare(`
    INSERT INTO efos_batch_job_items (item_id, batch_id, sublimation_job_id, sequence_number, status, created_at)
    VALUES (?, ?, ?, 1, 'pending', ?)
  `).run(randomUUID(), batchId, subJobId, now);
});

after(() => { db?.close(); });

describe('ProductionCostEstimator', () => {
  it('1. estimateJobCost returns material + processing cost', () => {
    const cost = estimator.estimateJobCost(subJobId);
    assert.ok(cost.materialCostCents > 0, 'Material cost should be > 0');
    assert.ok(cost.processingCostCents >= 0);
    assert.equal(cost.totalCostCents, cost.materialCostCents + cost.processingCostCents);
  });

  it('2. estimateBatchCost sums all job costs', () => {
    const batch = estimator.estimateBatchCost(batchId);
    assert.ok(batch.totalCostCents > 0);
    assert.equal(batch.jobCount, 1);
  });

  it('3. estimateBatchProfit = revenue - cost', () => {
    const batch = estimator.estimateBatchCost(batchId);
    assert.equal(batch.totalProfitCents, batch.totalRevenueCents - batch.totalCostCents);
    assert.ok(batch.totalRevenueCents > 0, 'Revenue should be > 0 from seed pricing');
  });

  it('4. getCostBreakdown returns percentages', () => {
    const breakdown = estimator.getCostBreakdown(batchId);
    assert.ok(breakdown.materialPercent + breakdown.processingPercent <= 100);
    assert.ok(breakdown.materialPercent >= 0);
  });

  it('5. seed data: 4 material cost records exist', () => {
    const count = db.prepare('SELECT COUNT(*) as c FROM efos_material_costs').get().c;
    assert.equal(count, 4);
  });
});
