/**
 * Color Science Utilities — Tests
 *
 * Covers:
 *  1.  srgbToLinear + linearToSrgb roundtrip
 *  2.  rgbToLab + labToRgb roundtrip
 *  3.  Known LAB for white (1,1,1) → L≈100
 *  4.  Known LAB for black (0,0,0) → L≈0
 *  5.  Known LAB for red (1,0,0) → positive a*
 *  6.  CIEDE2000: identical colors = 0
 *  7.  CIEDE2000: Sharma reference pair 1
 *  8.  CIEDE2000: Sharma reference pair 17
 *  9.  CIEDE2000: Sharma reference pair 25
 * 10.  CIEDE2000: perceptually different > 2
 * 11.  D50 white point: (1,1,1) → XYZ ≈ D50
 * 12.  clamp01 edge cases
 *
 * 12 tests.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  srgbToLinear,
  linearToSrgb,
  rgbToLab,
  labToRgb,
  rgbToXyz,
  xyzToLab,
  deltaE2000,
  clamp01,
} from '../../../dist-app/src/cms/kernel/colorScience.js';

function approxEqual(a: number, b: number, tol: number, msg?: string) {
  assert.ok(Math.abs(a - b) < tol, msg || `Expected ${a} ≈ ${b} (tol=${tol})`);
}

describe('Color Science — sRGB ↔ Linear', () => {
  it('1. roundtrip sRGB → linear → sRGB (< 0.001 error)', () => {
    for (const v of [0, 0.04, 0.1, 0.5, 0.75, 1.0]) {
      const linear = srgbToLinear(v);
      const back = linearToSrgb(linear);
      approxEqual(back, v, 0.001, `Roundtrip failed for ${v}`);
    }
  });
});

describe('Color Science — RGB ↔ LAB', () => {
  it('2. roundtrip RGB → LAB → RGB (< 0.01 error)', () => {
    for (const [r, g, b] of [[0.5, 0.5, 0.5], [0.2, 0.8, 0.4], [1, 0, 0]]) {
      const lab = rgbToLab(r, g, b);
      const [r2, g2, b2] = labToRgb(lab.L, lab.a, lab.b);
      approxEqual(r2, r, 0.01, `R roundtrip failed for [${r},${g},${b}]`);
      approxEqual(g2, g, 0.01, `G roundtrip failed for [${r},${g},${b}]`);
      approxEqual(b2, b, 0.01, `B roundtrip failed for [${r},${g},${b}]`);
    }
  });

  it('3. white (1,1,1) → L* ≈ 100', () => {
    const lab = rgbToLab(1, 1, 1);
    approxEqual(lab.L, 100, 0.5);
  });

  it('4. black (0,0,0) → L* ≈ 0', () => {
    const lab = rgbToLab(0, 0, 0);
    approxEqual(lab.L, 0, 0.5);
  });

  it('5. red (1,0,0) → positive a*', () => {
    const lab = rgbToLab(1, 0, 0);
    assert.ok(lab.a > 30, `Expected a* > 30, got ${lab.a}`);
  });
});

describe('Color Science — CIEDE2000', () => {
  it('6. identical colors = 0', () => {
    const lab = { L: 50, a: 25, b: -10 };
    assert.equal(deltaE2000(lab, lab), 0);
  });

  it('7. Sharma pair 1: ΔE ≈ 2.0425', () => {
    const lab1 = { L: 50.0000, a: 2.6772, b: -79.7751 };
    const lab2 = { L: 50.0000, a: 0.0000, b: -82.7485 };
    approxEqual(deltaE2000(lab1, lab2), 2.0425, 0.005);
  });

  it('8. Sharma pair 17: ΔE ≈ 27.1492', () => {
    const lab1 = { L: 50.0000, a: 2.5000, b: 0.0000 };
    const lab2 = { L: 73.0000, a: 25.0000, b: -18.0000 };
    approxEqual(deltaE2000(lab1, lab2), 27.1492, 0.005);
  });

  it('9. Sharma pair 25: ΔE ≈ 0.0022', () => {
    const lab1 = { L: 50.0000, a: 2.4900, b: -0.0010 };
    const lab2 = { L: 50.0000, a: 2.4900, b: 0.0011 };
    approxEqual(deltaE2000(lab1, lab2), 0.0022, 0.001);
  });

  it('10. perceptually different colors > 2', () => {
    const red = rgbToLab(1, 0, 0);
    const green = rgbToLab(0, 1, 0);
    assert.ok(deltaE2000(red, green) > 2);
  });
});

describe('Color Science — D50 + Utility', () => {
  it('11. D50 white point: linear (1,1,1) → XYZ ≈ D50 ref', () => {
    const [x, y, z] = rgbToXyz(1, 1, 1);
    approxEqual(x, 0.96422, 0.01);
    approxEqual(y, 1.0, 0.01);
    approxEqual(z, 0.82521, 0.01);
  });

  it('12. clamp01 edge cases', () => {
    assert.equal(clamp01(-0.5), 0);
    assert.equal(clamp01(1.5), 1);
    assert.equal(clamp01(0.5), 0.5);
  });
});
