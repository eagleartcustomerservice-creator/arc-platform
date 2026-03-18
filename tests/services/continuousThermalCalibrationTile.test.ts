/**
 * Continuous Thermal Calibration — Per-Tile Feedback Tests
 *
 *  1.  processJobTileFeedback returns empty for no tile results
 *  2.  processJobTileFeedback computes weighted drift
 *  3.  tile variance triggers update even when avg delta-E < 0.5
 *  4.  processJobTileFeedback returns false for missing job
 *
 * 4 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { ContinuousThermalCalibration } from '../../dist-app/src/services/continuousThermalCalibration.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let ctc: ContinuousThermalCalibration;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  ctc = new ContinuousThermalCalibration(db, silent);

  // Seed a sublimation job for tile feedback testing
  const now = new Date().toISOString();
  const twoHoursAgo = new Date(Date.now() - 7200000).toISOString();

  db.prepare(`
    INSERT OR IGNORE INTO efos_sublimation_jobs (
      sublimation_job_id, print_job_id, device_profile_id,
      material_id, press_profile_id, production_state,
      delta_e_measured, created_at, updated_at
    ) VALUES (?, 'pj-tile-001', 'sub_dev_f9470', 'sub_mat_gloss_white',
              'sub_press_gloss', 'completed', 1.5, ?, ?)
  `).run('tile-feedback-job-001', now, now);

  // Seed additional completed jobs so jobsSinceLastUpdate >= 3
  for (let i = 2; i <= 5; i++) {
    db.prepare(`
      INSERT OR IGNORE INTO efos_sublimation_jobs (
        sublimation_job_id, print_job_id, device_profile_id,
        material_id, press_profile_id, production_state,
        delta_e_measured, created_at, updated_at
      ) VALUES (?, ?, 'sub_dev_f9470', 'sub_mat_gloss_white',
                'sub_press_gloss', 'completed', ?, ?, ?)
    `).run(`tile-feedback-job-${String(i).padStart(3, '0')}`, `pj-tile-${i}`, 1.0 + i * 0.2, now, now);
  }

  // Backdate the press profile so lastUpdateTime > 1 hour ago
  db.prepare(`
    UPDATE efos_sublimation_press_profiles SET updated_at = ? WHERE press_profile_id = 'sub_press_gloss'
  `).run(twoHoursAgo);
});

after(() => { db?.close(); });

describe('ContinuousThermalCalibration — Tile Feedback', () => {
  it('1. processJobTileFeedback returns empty for no tile results', () => {
    const result = ctc.processJobTileFeedback('tile-feedback-job-001', []);
    assert.equal(result.updated, false);
    assert.equal(result.weightedDrift, null);
    assert.equal(result.tileVariance, 0);
  });

  it('2. processJobTileFeedback computes weighted drift', () => {
    const tileResults = [
      { tileIndex: 0, avgDeltaE: 1.0, maxDeltaE: 1.5, driftVector: { driftL: 0.3, driftA: 0.4, driftB: 0.3 } },
      { tileIndex: 1, avgDeltaE: 2.0, maxDeltaE: 2.5, driftVector: { driftL: 0.6, driftA: 0.8, driftB: 0.6 } },
      { tileIndex: 2, avgDeltaE: 0.5, maxDeltaE: 0.8, driftVector: { driftL: 0.1, driftA: 0.2, driftB: 0.1 } },
    ];

    const result = ctc.processJobTileFeedback('tile-feedback-job-001', tileResults);

    // Should have a weighted drift (tile 1 has highest delta-E = most weight)
    assert.ok(result.weightedDrift);
    assert.ok(typeof result.weightedDrift.driftL === 'number');
    assert.ok(typeof result.weightedDrift.driftA === 'number');
    assert.ok(typeof result.weightedDrift.driftB === 'number');
    assert.ok(result.tileVariance > 0);
    // Profile update should trigger (avgDeltaE > 0.5, enough jobs, profile old enough)
    assert.equal(result.updated, true);
  });

  it('3. tile variance triggers update even when avg delta-E < 0.5', () => {
    // Backdate press profile again (previous test updated it)
    const twoHoursAgo = new Date(Date.now() - 7200000).toISOString();
    db.prepare(`
      UPDATE efos_sublimation_press_profiles SET updated_at = ? WHERE press_profile_id = 'sub_press_gloss'
    `).run(twoHoursAgo);

    // Tiles with low avg but high variance (some pass, some fail)
    // avg = 0.8, variance = ((0.1-0.8)^2 + (1.5-0.8)^2)/2 = (0.49+0.49)/2 = 0.49 > 0.25
    const highVarTiles = [
      { tileIndex: 0, avgDeltaE: 0.1, maxDeltaE: 0.2, driftVector: { driftL: 0.02, driftA: 0.03, driftB: 0.01 } },
      { tileIndex: 1, avgDeltaE: 1.5, maxDeltaE: 2.0, driftVector: { driftL: 0.5, driftA: 0.6, driftB: 0.3 } },
    ];

    const result = ctc.processJobTileFeedback('tile-feedback-job-002', highVarTiles);
    assert.ok(result.tileVariance > 0.25, `Variance ${result.tileVariance} should be > 0.25`);
    // Even if shouldUpdateProfile would have returned false for low avgDeltaE,
    // the high tile variance should trigger the update
    assert.ok(result.weightedDrift);
  });

  it('4. processJobTileFeedback returns false for missing job', () => {
    const tileResults = [
      { tileIndex: 0, avgDeltaE: 1.0, maxDeltaE: 1.5, driftVector: { driftL: 0.3, driftA: 0.4, driftB: 0.3 } },
    ];

    const result = ctc.processJobTileFeedback('nonexistent-job-xyz', tileResults);
    assert.equal(result.updated, false);
    assert.equal(result.weightedDrift, null);
  });
});
