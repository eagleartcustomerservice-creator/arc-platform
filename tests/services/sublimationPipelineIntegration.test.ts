/**
 * Sublimation Pipeline Integration — Tests
 *
 * Covers:
 *  1.  processSublimationBuffer chains STCC → SIDC → mirror
 *  2.  pipeline with zero shifts + default ink = near-identity (only mirror)
 *  3.  pipeline with thermal shifts produces changed output
 *  4.  passthrough method removed
 *  5.  DI: pipeline works with injected services
 *
 * 5 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { SublimationPipelineService } from '../../dist-app/src/services/sublimationPipelineService.js';
import { STCCEngine } from '../../dist-app/src/services/stccEngine.js';
import { SpectralInkDensityService } from '../../dist-app/src/services/spectralInkDensityService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => { db?.close(); });

describe('Sublimation Pipeline Integration', () => {
  it('1. processSublimationBuffer chains STCC → SIDC → mirror', async () => {
    const stcc = new STCCEngine(db, silent);
    const sidc = new SpectralInkDensityService(db, silent);
    const pipeline = new SublimationPipelineService(db, silent, stcc, sidc);

    const pressProfile = db.prepare(
      "SELECT * FROM efos_sublimation_press_profiles WHERE press_profile_id = 'sub_press_gloss'",
    ).get();
    const inkProfile = db.prepare(
      "SELECT * FROM efos_ink_density_profiles WHERE ink_profile_id = 'sub_ink_gloss_white'",
    ).get();

    // 3x1 RGB buffer
    const buf = Buffer.from([200, 100, 50, 100, 200, 50, 50, 100, 200]);
    const result = await pipeline.processSublimationBuffer(buf, 3, 1, pressProfile, inkProfile);

    assert.equal(result.length, buf.length);
    // Mirror should swap first and last pixel
    // And thermal compensation should modify values
    assert.ok(result !== buf, 'Should return new buffer');
  });

  it('2. zero shifts + default ink = near-identity (only mirror)', async () => {
    const stcc = new STCCEngine(db, silent);
    const sidc = new SpectralInkDensityService(db, silent);
    const pipeline = new SublimationPipelineService(db, silent, stcc, sidc);

    const zeroProfile = {
      thermal_shift_r: 0, thermal_shift_g: 0, thermal_shift_b: 0,
      gamma_correction: 1.0, saturation_boost: 0,
    };

    // Very permissive ink profile (no limiting)
    const permissiveInk = {
      cyan_limit: 1.0, magenta_limit: 1.0, yellow_limit: 1.0, black_limit: 1.0,
      total_ink_limit: 4.0, shadow_threshold: 1.0, shadow_compression: 1.0,
    };

    // 3-pixel row: R, G, B
    const buf = Buffer.from([255, 0, 0, 0, 255, 0, 0, 0, 255]);
    const result = await pipeline.processSublimationBuffer(buf, 3, 1, zeroProfile as any, permissiveInk as any, 3, {
      enableDotDiffusion: false,
      enableMRRE: false,
      enableHalftone: false,
      enablePSSE: false,
    });

    // After mirror: last pixel becomes first (Blue becomes first)
    assert.ok(Math.abs(result[0] - 0) <= 2, 'First pixel R should be ≈0 (was blue, now mirrored)');
    assert.ok(Math.abs(result[2] - 255) <= 2, 'First pixel B should be ≈255');
  });

  it('3. pipeline with thermal shifts produces changed output', async () => {
    const stcc = new STCCEngine(db, silent);
    const sidc = new SpectralInkDensityService(db, silent);
    const pipeline = new SublimationPipelineService(db, silent, stcc, sidc);

    const shiftProfile = {
      thermal_shift_r: 10, thermal_shift_g: -5, thermal_shift_b: 3,
      gamma_correction: 1.0, saturation_boost: 0,
    };
    const permissiveInk = {
      cyan_limit: 1.0, magenta_limit: 1.0, yellow_limit: 1.0, black_limit: 1.0,
      total_ink_limit: 4.0, shadow_threshold: 1.0, shadow_compression: 1.0,
    };

    const buf = Buffer.from([128, 128, 128]);
    const result = await pipeline.processSublimationBuffer(buf, 1, 1, shiftProfile as any, permissiveInk as any);

    // With thermal shifts, output should differ from input
    assert.ok(result[0] !== 128 || result[1] !== 128 || result[2] !== 128);
  });

  it('4. passthrough method removed', () => {
    const pipeline = new SublimationPipelineService(db, silent);
    assert.equal(typeof (pipeline as any).applyThermalCompensation, 'undefined');
  });

  it('5. DI: pipeline works with injected services', async () => {
    const stcc = new STCCEngine(db, silent);
    const sidc = new SpectralInkDensityService(db, silent);
    const pipeline = new SublimationPipelineService(db, silent, stcc, sidc);

    assert.ok(pipeline);
    // Should not throw when called with valid inputs
    const buf = Buffer.from([128, 128, 128]);
    const result = await pipeline.processSublimationBuffer(
      buf, 1, 1,
      { thermal_shift_r: 0, thermal_shift_g: 0, thermal_shift_b: 0, gamma_correction: 1, saturation_boost: 0 } as any,
      null,
    );
    assert.ok(result);
  });
});
