/**
 * STCC Engine — Tests
 *
 * Covers:
 *  1.  thermal compensation shifts pixel values with known profile
 *  2.  thermal compensation with zero shifts = identity
 *  3.  thermal compensation preserves buffer length
 *  4.  gamma correction applied when gamma ≠ 1.0
 *  5.  saturation boost scales a/b channels
 *  6.  calibration target grid 5 = 125 patches
 *  7.  calibration target grid 9 = 729 patches
 *  8.  calibration target patches span LAB gamut
 *  9.  scan analysis computes per-patch CIEDE2000
 * 10.  scan analysis avg/max ΔE in report
 * 11.  scan analysis drift vector computed correctly
 * 12.  auto-profile update applies 0.5× correction
 * 13.  auto-profile update increments thermal_profile_version
 * 14.  calibration session CRUD
 * 15.  calibration state machine valid transitions
 * 16.  calibration state machine invalid transitions throw
 * 17.  calibration history query
 * 18.  import scan measurements stores LAB values
 *
 * 18 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { STCCEngine } from '../../dist-app/src/services/stccEngine.js';
import { rgbToLab } from '../../dist-app/src/cms/kernel/colorScience.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

let db: any;
let engine: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  engine = new STCCEngine(db, silent);
});

after(() => { db?.close(); });

/* ── Thermal Compensation ─────────────────────────────────────────────── */

describe('STCCEngine — Thermal Compensation', () => {
  const zeroProfile = {
    thermal_shift_r: 0, thermal_shift_g: 0, thermal_shift_b: 0,
    gamma_correction: 1.0, saturation_boost: 0,
  };

  it('1. shifts pixel values with known profile', () => {
    const buf = Buffer.from([128, 128, 128]); // mid-gray
    const profile = { ...zeroProfile, thermal_shift_r: 5, thermal_shift_g: -3, thermal_shift_b: 2 };
    const result = engine.applyThermalCompensation(buf, 1, 1, profile);
    // Values should differ from input due to LAB shifts
    assert.ok(result[0] !== 128 || result[1] !== 128 || result[2] !== 128,
      'Expected pixel values to change with thermal shifts');
  });

  it('2. zero shifts = near-identity', () => {
    const buf = Buffer.from([100, 150, 200]);
    const result = engine.applyThermalCompensation(buf, 1, 1, zeroProfile);
    // With zero shifts and gamma=1, output should be very close to input
    assert.ok(Math.abs(result[0] - 100) <= 1);
    assert.ok(Math.abs(result[1] - 150) <= 1);
    assert.ok(Math.abs(result[2] - 200) <= 1);
  });

  it('3. preserves buffer length', () => {
    const buf = Buffer.alloc(3 * 100, 128); // 100 pixels
    const result = engine.applyThermalCompensation(buf, 10, 10, zeroProfile);
    assert.equal(result.length, buf.length);
  });

  it('4. gamma correction applied when gamma ≠ 1.0', () => {
    const buf = Buffer.from([128, 128, 128]);
    const profileGamma = { ...zeroProfile, gamma_correction: 2.2 };
    const resultGamma = engine.applyThermalCompensation(buf, 1, 1, profileGamma);
    const resultNoGamma = engine.applyThermalCompensation(buf, 1, 1, zeroProfile);
    // Gamma changes should produce different output
    assert.ok(resultGamma[0] !== resultNoGamma[0] || resultGamma[1] !== resultNoGamma[1],
      'Gamma correction should change output');
  });

  it('5. saturation boost scales a/b channels', () => {
    const buf = Buffer.from([200, 100, 50]); // colored pixel
    const profileSat = { ...zeroProfile, saturation_boost: 0.2 };
    const resultSat = engine.applyThermalCompensation(buf, 1, 1, profileSat);
    const resultNoSat = engine.applyThermalCompensation(buf, 1, 1, zeroProfile);
    // Saturation boost on a colored pixel should change chroma
    assert.ok(resultSat[0] !== resultNoSat[0] || resultSat[1] !== resultNoSat[1] || resultSat[2] !== resultNoSat[2],
      'Saturation boost should change colored pixel');
  });
});

/* ── Calibration Target ───────────────────────────────────────────────── */

describe('STCCEngine — Calibration Targets', () => {
  it('6. grid 5 = 125 patches', () => {
    const patches = engine.generateCalibrationTarget(5);
    assert.equal(patches.length, 125);
  });

  it('7. grid 9 = 729 patches', () => {
    const patches = engine.generateCalibrationTarget(9);
    assert.equal(patches.length, 729);
  });

  it('8. patches span LAB gamut', () => {
    const patches = engine.generateCalibrationTarget(5);
    const Ls = patches.map((p: any) => p.L);
    const minL = Math.min(...Ls);
    const maxL = Math.max(...Ls);
    assert.ok(minL < 5, `Min L* should be near 0, got ${minL}`);
    assert.ok(maxL > 95, `Max L* should be near 100, got ${maxL}`);
  });
});

/* ── Calibration Workflow ─────────────────────────────────────────────── */

describe('STCCEngine — Calibration Workflow', () => {
  it('9-11. scan analysis computes ΔE, avg/max, drift vector', () => {
    const session = engine.createCalibrationSession(
      'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss', 5,
    );

    // Simulate measurements with known drift (L+2, a+1, b-1)
    const patches = db.prepare(
      'SELECT * FROM efos_calibration_patches WHERE session_id = ? ORDER BY patch_index',
    ).all(session.session_id);

    const measurements = patches.map((p: any) => ({
      L: p.target_L + 2,
      a: p.target_a + 1,
      b: p.target_b - 1,
    }));

    engine.importScanMeasurements(session.session_id, measurements);
    engine.advanceCalibrationState(session.session_id, 'pending_scan');
    engine.advanceCalibrationState(session.session_id, 'analyzing');

    const report = engine.analyzeCalibration(session.session_id);

    // ΔE should be > 0 for shifted measurements
    assert.ok(report.avgDeltaE > 0, 'Average ΔE should be > 0');
    assert.ok(report.maxDeltaE >= report.avgDeltaE, 'Max ΔE >= avg ΔE');

    // Drift vector should reflect the known drift
    assert.ok(Math.abs(report.driftVector.driftL - 2) < 0.1, `driftL ≈ 2, got ${report.driftVector.driftL}`);
    assert.ok(Math.abs(report.driftVector.driftA - 1) < 0.1, `driftA ≈ 1, got ${report.driftVector.driftA}`);
    assert.ok(Math.abs(report.driftVector.driftB - (-1)) < 0.1, `driftB ≈ -1, got ${report.driftVector.driftB}`);
  });

  it('12. auto-profile update applies 0.5× correction', () => {
    const session = engine.createCalibrationSession(
      'sub_dev_f9470', 'sub_mat_matte_white', 'sub_press_matte', 5,
    );

    const profileBefore = db.prepare(
      'SELECT * FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get('sub_press_matte');

    // Simulate known drift
    const patches = db.prepare(
      'SELECT * FROM efos_calibration_patches WHERE session_id = ? ORDER BY patch_index',
    ).all(session.session_id);
    const measurements = patches.map((p: any) => ({
      L: p.target_L + 4, a: p.target_a + 2, b: p.target_b - 2,
    }));
    engine.importScanMeasurements(session.session_id, measurements);

    engine.autoUpdateProfile(session.session_id, 'sub_press_matte');

    const profileAfter = db.prepare(
      'SELECT * FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get('sub_press_matte');

    // Correction = -drift * 0.5: thermal_shift_r should decrease by ~1 (driftA=2, gain=0.5)
    const shiftRDiff = profileAfter.thermal_shift_r - profileBefore.thermal_shift_r;
    assert.ok(Math.abs(shiftRDiff - (-1)) < 0.2, `thermal_shift_r change ≈ -1, got ${shiftRDiff}`);
  });

  it('13. auto-profile update increments thermal_profile_version', () => {
    const profileBefore = db.prepare(
      'SELECT thermal_profile_version FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get('sub_press_matte');

    const session = engine.createCalibrationSession(
      'sub_dev_f9470', 'sub_mat_matte_white', 'sub_press_matte', 5,
    );
    const patches = db.prepare(
      'SELECT * FROM efos_calibration_patches WHERE session_id = ? ORDER BY patch_index',
    ).all(session.session_id);
    engine.importScanMeasurements(session.session_id, patches.map((p: any) => ({
      L: p.target_L + 1, a: p.target_a, b: p.target_b,
    })));
    engine.autoUpdateProfile(session.session_id, 'sub_press_matte');

    const profileAfter = db.prepare(
      'SELECT thermal_profile_version FROM efos_sublimation_press_profiles WHERE press_profile_id = ?',
    ).get('sub_press_matte');

    assert.ok(profileAfter.thermal_profile_version > profileBefore.thermal_profile_version);
  });

  it('14. calibration session CRUD', () => {
    const session = engine.createCalibrationSession(
      'sub_dev_f570', 'sub_mat_clear_alum', 'sub_press_clear', 7,
    );
    assert.ok(session.session_id);
    assert.equal(session.grid_size, 7);
    assert.equal(session.patch_count, 343);
    assert.equal(session.status, 'pending_print');
  });

  it('15. calibration state machine valid transitions', () => {
    const session = engine.createCalibrationSession(
      'sub_dev_f570', 'sub_mat_clear_alum', 'sub_press_clear', 5,
    );
    const s1 = engine.advanceCalibrationState(session.session_id, 'pending_scan');
    assert.equal(s1.status, 'pending_scan');
    const s2 = engine.advanceCalibrationState(session.session_id, 'analyzing');
    assert.equal(s2.status, 'analyzing');
    const s3 = engine.advanceCalibrationState(session.session_id, 'completed');
    assert.equal(s3.status, 'completed');
  });

  it('16. calibration state machine invalid transitions throw', () => {
    const session = engine.createCalibrationSession(
      'sub_dev_f570', 'sub_mat_brushed_alum', 'sub_press_brushed', 5,
    );
    assert.throws(
      () => engine.advanceCalibrationState(session.session_id, 'completed'),
      /Invalid calibration state transition/,
    );
  });

  it('17. calibration history query', () => {
    const history = engine.getCalibrationHistory('sub_mat_clear_alum');
    assert.ok(Array.isArray(history));
    assert.ok(history.length > 0);
  });

  it('18. import scan measurements stores LAB values', () => {
    const session = engine.createCalibrationSession(
      'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss', 5,
    );
    const measurements = Array.from({ length: 125 }, (_, i) => ({
      L: 50 + i * 0.1, a: 10, b: -10,
    }));
    engine.importScanMeasurements(session.session_id, measurements);

    const patch = db.prepare(
      'SELECT * FROM efos_calibration_patches WHERE session_id = ? AND patch_index = 0',
    ).get(session.session_id);
    assert.ok(patch.measured_L != null);
    assert.equal(patch.measured_L, 50);
    assert.equal(patch.measured_a, 10);
  });
});
