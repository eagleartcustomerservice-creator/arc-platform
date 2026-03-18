/**
 * Batch Feedback Accumulator — Tests
 *
 *  1. accumulate stores tile feedback
 *  2. finalize updates AIPO params with 80/20 blend
 *  3. finalize increments AIPO version
 *  4. getBatchFeedbackSummary returns stats
 *  5. finalize with no feedback returns updated=false
 *
 * 5 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { BatchFeedbackAccumulator } from '../../dist-app/src/services/batchFeedbackAccumulator.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let accumulator: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  accumulator = new BatchFeedbackAccumulator(db, silent);
});

after(() => { db?.close(); });

describe('BatchFeedbackAccumulator', () => {
  it('1. accumulate stores tile feedback', () => {
    accumulator.accumulateTileFeedback('batch-test-1', 0, 1.5, { driftL: 0.5, driftA: 0.3, driftB: -0.2 });
    accumulator.accumulateTileFeedback('batch-test-1', 1, 1.8, { driftL: 0.6, driftA: 0.4, driftB: -0.1 });
    const summary = accumulator.getBatchFeedbackSummary('batch-test-1');
    assert.ok(summary);
    assert.equal(summary.tileCount, 2);
  });

  it('2. finalize updates AIPO params with 80/20 blend', () => {
    const paramsBefore = db.prepare(
      "SELECT * FROM efos_aipo_parameters WHERE material_id = 'sub_mat_gloss_white' AND status = 'active'",
    ).get();

    accumulator.accumulateTileFeedback('batch-blend-1', 0, 2.0, { driftL: 1.0, driftA: 0.5, driftB: -0.5 });
    accumulator.accumulateTileFeedback('batch-blend-1', 1, 1.5, { driftL: 0.8, driftA: 0.3, driftB: -0.3 });

    const result = accumulator.finalizeBatch('batch-blend-1', 'sub_mat_gloss_white');
    assert.equal(result.updated, true);

    const paramsAfter = db.prepare(
      "SELECT * FROM efos_aipo_parameters WHERE material_id = 'sub_mat_gloss_white' AND status = 'active'",
    ).get();

    // Params should have changed (80/20 blend)
    assert.ok(paramsAfter.gamma_correction !== paramsBefore.gamma_correction ||
              paramsAfter.halftone_contrast !== paramsBefore.halftone_contrast ||
              paramsAfter.diffusion_strength !== paramsBefore.diffusion_strength);
  });

  it('3. finalize increments AIPO version', () => {
    const versionBefore = db.prepare(
      "SELECT version FROM efos_aipo_parameters WHERE material_id = 'sub_mat_matte_white' AND status = 'active'",
    ).get();

    accumulator.accumulateTileFeedback('batch-ver-1', 0, 1.0, { driftL: 0.1, driftA: 0.1, driftB: 0.1 });
    accumulator.finalizeBatch('batch-ver-1', 'sub_mat_matte_white');

    const versionAfter = db.prepare(
      "SELECT version FROM efos_aipo_parameters WHERE material_id = 'sub_mat_matte_white' AND status = 'active'",
    ).get();

    assert.ok(versionAfter.version > versionBefore.version);
  });

  it('4. getBatchFeedbackSummary returns stats', () => {
    accumulator.accumulateTileFeedback('batch-sum-1', 0, 1.0, { driftL: 0.5, driftA: 0, driftB: 0 });
    accumulator.accumulateTileFeedback('batch-sum-1', 1, 3.0, { driftL: 1.5, driftA: 0, driftB: 0 });
    const summary = accumulator.getBatchFeedbackSummary('batch-sum-1');
    assert.ok(summary);
    assert.equal(summary.tileCount, 2);
    assert.equal(summary.avgDeltaE, 2.0);
    assert.equal(summary.maxDeltaE, 3.0);
  });

  it('5. finalize with no feedback returns updated=false', () => {
    const result = accumulator.finalizeBatch('nonexistent-batch', 'sub_mat_gloss_white');
    assert.equal(result.updated, false);
  });
});
