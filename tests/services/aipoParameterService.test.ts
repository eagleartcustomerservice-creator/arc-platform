/**
 * AIPO Parameter Service — Tests
 *
 *  1.  getOptimalParams returns seeded default for gloss white
 *  2.  getOptimalParams returns undefined for unknown material
 *  3.  recordJobOutcome creates outcome + updates stats
 *  4.  optimizeParams requires >= 3 outcomes
 *  5.  optimizeParams creates new version with adjusted params
 *  6.  getParamHistory returns version chain
 *
 * 6 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { AIPOParameterService } from '../../dist-app/src/services/aipoParameterService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let aipo: AIPOParameterService;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  aipo = new AIPOParameterService(db, silent);
});

after(() => { db?.close(); });

describe('AIPOParameterService', () => {
  it('1. getOptimalParams returns seeded default for gloss white', () => {
    const params = aipo.getOptimalParams('sub_mat_gloss_white');
    assert.ok(params);
    assert.equal(params.material_id, 'sub_mat_gloss_white');
    assert.equal(params.status, 'active');
    assert.equal(params.gamma_correction, 2.2);
    assert.equal(params.halftone_contrast, 1.0);
    assert.equal(params.diffusion_strength, 0.02);
    assert.equal(params.version, 1);
  });

  it('2. getOptimalParams returns undefined for unknown material', () => {
    const params = aipo.getOptimalParams('nonexistent_material');
    assert.equal(params, undefined);
  });

  it('3. recordJobOutcome creates outcome + updates stats', () => {
    const params = aipo.getOptimalParams('sub_mat_gloss_white');
    const outcome = aipo.recordJobOutcome(
      'sub_mat_gloss_white', null, params.param_id, 1.5, 'test-job-aipo-1',
    );
    assert.ok(outcome.outcome_id);
    assert.equal(outcome.delta_e, 1.5);

    // Stats should be updated
    const updated = aipo.getOptimalParams('sub_mat_gloss_white');
    assert.equal(updated.job_count, 1);
    assert.ok(typeof updated.avg_delta_e === 'number');
  });

  it('4. optimizeParams requires >= 3 outcomes', () => {
    // Only 1 outcome recorded so far — should return current params unchanged
    const result = aipo.optimizeParams('sub_mat_gloss_white');
    assert.ok(result);
    assert.equal(result.version, 1); // not incremented
  });

  it('5. optimizeParams creates new version with adjusted params', () => {
    const params = aipo.getOptimalParams('sub_mat_gloss_white');

    // Record 2 more outcomes to reach the threshold of 3
    aipo.recordJobOutcome('sub_mat_gloss_white', null, params.param_id, 1.8, 'test-job-aipo-2');
    aipo.recordJobOutcome('sub_mat_gloss_white', null, params.param_id, 1.2, 'test-job-aipo-3');

    const optimized = aipo.optimizeParams('sub_mat_gloss_white');
    assert.ok(optimized);
    assert.equal(optimized.version, 2);
    assert.equal(optimized.status, 'active');
    // Params should have shifted from defaults
    assert.notEqual(optimized.gamma_correction, 2.2);

    // Old version should be deprecated
    const old = db.prepare(
      'SELECT status FROM efos_aipo_parameters WHERE param_id = ?',
    ).get(params.param_id) as any;
    assert.equal(old.status, 'deprecated');
  });

  it('6. getParamHistory returns version chain', () => {
    const history = aipo.getParamHistory('sub_mat_gloss_white');
    assert.ok(history.length >= 2);
    // Most recent version first
    assert.ok(history[0].version >= history[1].version);
  });
});
