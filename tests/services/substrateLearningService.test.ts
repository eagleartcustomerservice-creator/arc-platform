/**
 * Substrate Learning Service — Tests
 *
 *  1. learnFromSample creates material record
 *  2. press profile generated with thermal shifts
 *  3. ink density profile generated
 *  4. AIPO parameters generated
 *  5. learned substrate is resolvable via SubstrateProfileResolver
 *  6. analyzeSpectralResponse returns valid data
 *  7. learned substrate is production-ready (isSubstrateKnown = true)
 *
 * 7 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { SubstrateLearningService } from '../../dist-app/src/services/substrateLearningService.js';
import { SubstrateProfileResolver } from '../../dist-app/src/services/substrateProfileResolver.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let learner: any;
let resolver: any;
let learnedMaterialId: string;

// Create a sample buffer (mid-gray 10x10 image)
const sampleBuffer = Buffer.alloc(10 * 10 * 3, 128);

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  learner = new SubstrateLearningService(db, silent);
  resolver = new SubstrateProfileResolver(db, silent);

  // Learn the substrate once for all tests
  learnedMaterialId = learner.learnFromSample('TestAcrylicPanel', sampleBuffer, 10, 10);
});

after(() => { db?.close(); });

describe('SubstrateLearningService', () => {
  it('1. learnFromSample creates material record', () => {
    assert.ok(learnedMaterialId);
    const material = db.prepare(
      'SELECT * FROM efos_sublimation_materials WHERE material_id = ?',
    ).get(learnedMaterialId);
    assert.ok(material);
    assert.equal(material.material_name, 'TestAcrylicPanel');
    assert.equal(material.status, 'active');
  });

  it('2. press profile generated with thermal shifts', () => {
    const press = db.prepare(
      'SELECT * FROM efos_sublimation_press_profiles WHERE material_id = ? AND status = \'active\'',
    ).get(learnedMaterialId);
    assert.ok(press);
    assert.equal(press.press_temp_f, 400);
    assert.equal(typeof press.thermal_shift_r, 'number');
    assert.equal(typeof press.thermal_shift_g, 'number');
    assert.equal(typeof press.thermal_shift_b, 'number');
  });

  it('3. ink density profile generated', () => {
    const ink = db.prepare(
      'SELECT * FROM efos_ink_density_profiles WHERE material_id = ? AND status = \'active\'',
    ).get(learnedMaterialId);
    assert.ok(ink);
    assert.ok(ink.cyan_limit > 0 && ink.cyan_limit <= 1);
    assert.ok(ink.total_ink_limit > 0);
  });

  it('4. AIPO parameters generated', () => {
    const aipo = db.prepare(
      'SELECT * FROM efos_aipo_parameters WHERE material_id = ? AND status = \'active\'',
    ).get(learnedMaterialId);
    assert.ok(aipo);
    assert.ok(aipo.gamma_correction > 0);
    assert.ok(aipo.diffusion_strength > 0);
  });

  it('5. learned substrate is resolvable via SubstrateProfileResolver', () => {
    const profile = resolver.resolveFullProfile(learnedMaterialId);
    assert.ok(profile, 'Learned substrate should be fully resolvable');
    assert.equal(profile.material.material_name, 'TestAcrylicPanel');
  });

  it('6. analyzeSpectralResponse returns valid data', () => {
    const spectral = learner.analyzeSpectralResponse(sampleBuffer, 10, 10);
    assert.ok(spectral.avgR >= 0 && spectral.avgR <= 1);
    assert.ok(spectral.avgG >= 0 && spectral.avgG <= 1);
    assert.ok(spectral.avgB >= 0 && spectral.avgB <= 1);
    assert.ok(typeof spectral.thermalShiftR === 'number');
    assert.ok(typeof spectral.diffusionSigma === 'number');
  });

  it('7. learned substrate is production-ready', () => {
    assert.equal(resolver.isSubstrateKnown(learnedMaterialId), true);
  });
});
