/**
 * Spectral Ink Density Service — Tests
 *
 * Covers:
 *  1.  per-channel limiting: values above limit clamped
 *  2.  per-channel limiting: values below limit pass through
 *  3.  shadow compression: above threshold compressed
 *  4.  shadow compression: at/below threshold untouched
 *  5.  total ink enforcement: over-limit scaled
 *  6.  total ink enforcement: under-limit passes through
 *  7.  full pipeline order verified
 *  8.  RGB→CMYK→RGB consistency
 *  9.  seed data: 4 ink density profiles exist
 * 10.  edge case: all-zero CMYK
 * 11.  edge case: all-max CMYK
 * 12.  resolve ink profile by material ID
 *
 * 12 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { SpectralInkDensityService } from '../../dist-app/src/services/spectralInkDensityService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

let db: any;
let service: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  service = new SpectralInkDensityService(db, silent);
});

after(() => { db?.close(); });

const defaultProfile = {
  cyan_limit: 0.92, magenta_limit: 0.94, yellow_limit: 0.90, black_limit: 0.88,
  total_ink_limit: 2.60, shadow_threshold: 0.70, shadow_compression: 0.85,
};

describe('SpectralInkDensityService — Channel Limiting', () => {
  it('1. values above limit clamped', () => {
    const cmyk = { c: 1.0, m: 1.0, y: 1.0, k: 1.0 };
    const result = service.limitChannels(cmyk, defaultProfile);
    assert.equal(result.c, 0.92);
    assert.equal(result.m, 0.94);
    assert.equal(result.y, 0.90);
    assert.equal(result.k, 0.88);
  });

  it('2. values below limit pass through', () => {
    const cmyk = { c: 0.5, m: 0.5, y: 0.5, k: 0.5 };
    const result = service.limitChannels(cmyk, defaultProfile);
    assert.deepEqual(result, cmyk);
  });
});

describe('SpectralInkDensityService — Shadow Compression', () => {
  it('3. above threshold compressed', () => {
    const cmyk = { c: 0.9, m: 0.8, y: 0.75, k: 0.6 };
    const result = service.compressShadows(cmyk, 0.70, 0.85);
    // c: 0.7 + (0.9-0.7)*0.85 = 0.7 + 0.17 = 0.87
    assert.ok(Math.abs(result.c - 0.87) < 0.001);
    // m: 0.7 + (0.8-0.7)*0.85 = 0.7 + 0.085 = 0.785
    assert.ok(Math.abs(result.m - 0.785) < 0.001);
  });

  it('4. at/below threshold untouched', () => {
    const cmyk = { c: 0.5, m: 0.7, y: 0.3, k: 0.1 };
    const result = service.compressShadows(cmyk, 0.70, 0.85);
    assert.equal(result.c, 0.5);
    assert.equal(result.m, 0.7); // exactly at threshold
    assert.equal(result.y, 0.3);
  });
});

describe('SpectralInkDensityService — Total Ink', () => {
  it('5. over-limit scaled proportionally', () => {
    const cmyk = { c: 0.9, m: 0.9, y: 0.9, k: 0.9 }; // total = 3.6
    const result = service.enforceTotalInk(cmyk, 2.60);
    const total = result.c + result.m + result.y + result.k;
    assert.ok(Math.abs(total - 2.60) < 0.01);
  });

  it('6. under-limit passes through', () => {
    const cmyk = { c: 0.5, m: 0.5, y: 0.5, k: 0.5 }; // total = 2.0
    const result = service.enforceTotalInk(cmyk, 2.60);
    assert.deepEqual(result, cmyk);
  });
});

describe('SpectralInkDensityService — Full Pipeline', () => {
  it('7. pipeline order: channel → shadow → total', () => {
    // Start with values that exercise all three stages
    const cmyk = { c: 1.0, m: 1.0, y: 1.0, k: 1.0 }; // total = 4.0
    // After channel limit: 0.92+0.94+0.90+0.88 = 3.64
    // After shadow compression (threshold 0.7, factor 0.85):
    //   c: 0.7+(0.92-0.7)*0.85 = 0.887
    //   m: 0.7+(0.94-0.7)*0.85 = 0.904
    //   y: 0.7+(0.90-0.7)*0.85 = 0.870
    //   k: 0.7+(0.88-0.7)*0.85 = 0.853
    // After total ink (if sum > 2.60): proportional scale
    let result = service.limitChannels(cmyk, defaultProfile);
    result = service.compressShadows(result, 0.70, 0.85);
    result = service.enforceTotalInk(result, 2.60);
    const total = result.c + result.m + result.y + result.k;
    assert.ok(total <= 2.601, `Total ${total} should be ≤ 2.60`);
  });
});

describe('SpectralInkDensityService — RGB↔CMYK', () => {
  it('8. consistency', () => {
    const cmyk = service.rgbToCmyk(0.5, 0.3, 0.8);
    const [r, g, b] = service.cmykToRgb(cmyk.c, cmyk.m, cmyk.y, cmyk.k);
    assert.ok(Math.abs(r - 0.5) < 0.01);
    assert.ok(Math.abs(g - 0.3) < 0.01);
    assert.ok(Math.abs(b - 0.8) < 0.01);
  });
});

describe('SpectralInkDensityService — Seed Data', () => {
  it('9. 4 ink density profiles exist', () => {
    const count = db.prepare('SELECT COUNT(*) as c FROM efos_ink_density_profiles').get().c;
    assert.equal(count, 4);
  });
});

describe('SpectralInkDensityService — Edge Cases', () => {
  it('10. all-zero CMYK', () => {
    const cmyk = { c: 0, m: 0, y: 0, k: 0 };
    const result = service.limitChannels(cmyk, defaultProfile);
    assert.deepEqual(result, cmyk);
  });

  it('11. all-max CMYK', () => {
    const cmyk = { c: 1, m: 1, y: 1, k: 1 };
    let result = service.limitChannels(cmyk, defaultProfile);
    result = service.compressShadows(result, 0.70, 0.85);
    result = service.enforceTotalInk(result, 2.60);
    const total = result.c + result.m + result.y + result.k;
    assert.ok(total <= 2.601);
  });

  it('12. resolve ink profile by material ID', () => {
    const profile = service.resolveInkProfile('sub_mat_gloss_white');
    assert.ok(profile);
    assert.equal(profile.cyan_limit, 0.92);
    assert.equal(profile.shadow_compression, 0.85);
  });
});
