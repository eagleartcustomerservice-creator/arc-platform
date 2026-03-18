/**
 * Substrate Profile Resolver — Tests
 *
 *  1. resolveFullProfile returns complete profile for known material
 *  2. resolveFullProfile returns null for unknown material
 *  3. all profile fields are populated
 *  4. isSubstrateKnown returns true for known material
 *  5. isSubstrateKnown returns false for unknown material
 *
 * 5 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { SubstrateProfileResolver } from '../../dist-app/src/services/substrateProfileResolver.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let resolver: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  resolver = new SubstrateProfileResolver(db, silent);
});

after(() => { db?.close(); });

describe('SubstrateProfileResolver', () => {
  it('1. resolveFullProfile returns complete profile for known material', () => {
    const profile = resolver.resolveFullProfile('sub_mat_gloss_white');
    assert.ok(profile, 'Should return a profile for known material');
    assert.equal(profile.material.material_id, 'sub_mat_gloss_white');
  });

  it('2. resolveFullProfile returns null for unknown material', () => {
    const profile = resolver.resolveFullProfile('nonexistent_material');
    assert.equal(profile, null);
  });

  it('3. all profile fields are populated', () => {
    const profile = resolver.resolveFullProfile('sub_mat_gloss_white');
    assert.ok(profile);
    assert.ok(profile.material);
    assert.ok(profile.pressProfile);
    assert.ok(profile.inkDensityProfile);
    assert.ok(profile.aipoParams);
    assert.ok(profile.halftoneProfile);
    assert.ok(profile.diffusionProfile);
    assert.ok(profile.halftoneProfile.shadowBias > 0);
    assert.ok(profile.diffusionProfile.diffusionRate >= 0);
  });

  it('4. isSubstrateKnown returns true for known material', () => {
    assert.equal(resolver.isSubstrateKnown('sub_mat_gloss_white'), true);
  });

  it('5. isSubstrateKnown returns false for unknown material', () => {
    assert.equal(resolver.isSubstrateKnown('nonexistent'), false);
  });
});
