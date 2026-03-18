/**
 * Continuous Thermal Calibration — Tests
 *
 *  1.  shouldUpdateProfile: false when delta-E < 0.5
 *  2.  shouldUpdateProfile: false when < 3 jobs
 *  3.  shouldUpdateProfile: true when criteria met
 *  4.  applyIncrementalCorrection increments version
 *  5.  getProfileDriftTrend returns data
 *  6.  getEnvironmentalImpact returns data
 *
 * 6 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { ContinuousThermalCalibration } from '../../dist-app/src/services/continuousThermalCalibration.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let ctc: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  ctc = new ContinuousThermalCalibration(db, silent);
});

after(() => { db?.close(); });

describe('ContinuousThermalCalibration', () => {
  it('1. shouldUpdateProfile: false when delta-E < 0.5', () => {
    assert.equal(ctc.shouldUpdateProfile(0.3, 5, 0), false);
  });

  it('2. shouldUpdateProfile: false when < 3 jobs', () => {
    assert.equal(ctc.shouldUpdateProfile(1.5, 2, 0), false);
  });

  it('3. shouldUpdateProfile: true when criteria met', () => {
    const twoHoursAgo = Date.now() - 7200000;
    assert.equal(ctc.shouldUpdateProfile(1.5, 5, twoHoursAgo), true);
  });

  it('4. applyIncrementalCorrection increments version', () => {
    const beforeVal = db.prepare(
      'SELECT thermal_profile_version FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get('sub_press_gloss') as any;

    ctc.applyIncrementalCorrection('sub_press_gloss', { driftL: 1.0, driftA: 0.5, driftB: -0.5 });

    const afterVal = db.prepare(
      'SELECT thermal_profile_version FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get('sub_press_gloss') as any;

    assert.ok(afterVal.thermal_profile_version > beforeVal.thermal_profile_version);
  });

  it('5. getProfileDriftTrend returns array', () => {
    const trend = ctc.getProfileDriftTrend('sub_press_gloss');
    assert.ok(Array.isArray(trend));
  });

  it('6. getEnvironmentalImpact returns array', () => {
    const impact = ctc.getEnvironmentalImpact('sub_dev_f9470');
    assert.ok(Array.isArray(impact));
  });
});
