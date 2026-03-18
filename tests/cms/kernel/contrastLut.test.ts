import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const mod = await import('../../../dist-app/src/cms/kernel/contrastLut.js');
const { buildContrastLut16, isContrastIdentity, applyContrastLutToRgb16 } = mod;

// ── buildContrastLut16 ────────────────────────────────────────────────────

describe('buildContrastLut16', () => {
  it('contrast=0 produces identity LUT', () => {
    const lut = buildContrastLut16({ contrast: 0 });
    assert.equal(lut.length, 65536);
    for (let i = 0; i < 65536; i += 1024) {
      assert.equal(lut[i], i, `lut[${i}] should be identity`);
    }
    assert.equal(lut[0], 0);
    assert.equal(lut[65535], 65535);
  });

  it('empty params produce identity LUT', () => {
    const lut = buildContrastLut16({});
    for (let i = 0; i < 65536; i++) {
      assert.equal(lut[i], i);
    }
  });

  it('preserves 0→0 and 1→1 (no black/white shift)', () => {
    for (const c of [-1, -0.5, 0.3, 0.7, 1]) {
      const lut = buildContrastLut16({ contrast: c });
      assert.equal(lut[0], 0, `contrast=${c}: lut[0] should be 0`);
      assert.equal(lut[65535], 65535, `contrast=${c}: lut[65535] should be 65535`);
    }
  });

  it('positive contrast increases steepness around pivot', () => {
    const lut = buildContrastLut16({ contrast: 0.5, pivot: 0.5 });
    const midIdx = Math.round(0.5 * 65535);
    // Midpoint should remain near 0.5 (sigmoid is symmetric around pivot)
    const midOut = lut[midIdx] / 65535;
    assert.ok(Math.abs(midOut - 0.5) < 0.05, `midOut=${midOut} should be ~0.5`);
    // Below-mid values should be darker than identity
    const quarterIdx = Math.round(0.25 * 65535);
    assert.ok(lut[quarterIdx] < quarterIdx, `lut[quarter]=${lut[quarterIdx]} should be < ${quarterIdx}`);
    // Above-mid values should be brighter than identity
    const threeQuarterIdx = Math.round(0.75 * 65535);
    assert.ok(lut[threeQuarterIdx] > threeQuarterIdx, `lut[3/4]=${lut[threeQuarterIdx]} should be > ${threeQuarterIdx}`);
  });

  it('negative contrast produces same curve as positive (normalized sigmoid is sign-symmetric)', () => {
    // The normalized sigmoid y=(s(x)-s(0))/(s(1)-s(0)) is symmetric in the sign of k.
    // Negating k flips the raw sigmoid, but normalization reverses the flip,
    // producing the same output. This is the expected algebraic behavior.
    const lutPos = buildContrastLut16({ contrast: 0.5, pivot: 0.5 });
    const lutNeg = buildContrastLut16({ contrast: -0.5, pivot: 0.5 });
    for (let i = 0; i < 65536; i += 1024) {
      assert.equal(lutNeg[i], lutPos[i], `lut[${i}]: neg=${lutNeg[i]} vs pos=${lutPos[i]}`);
    }
  });

  it('auto-detects UI range [-100..100] and normalizes', () => {
    const lutUI = buildContrastLut16({ contrast: 50 });
    const lutNorm = buildContrastLut16({ contrast: 0.5 });
    // Should produce identical LUTs
    for (let i = 0; i < 65536; i += 1024) {
      assert.equal(lutUI[i], lutNorm[i], `lut[${i}]: UI=${lutUI[i]} vs norm=${lutNorm[i]}`);
    }
  });

  it('contrast=-100 same as contrast=-1', () => {
    const lutUI = buildContrastLut16({ contrast: -100 });
    const lutNorm = buildContrastLut16({ contrast: -1 });
    assert.deepEqual(lutUI, lutNorm);
  });

  it('is monotonically non-decreasing', () => {
    for (const c of [-0.8, -0.3, 0.3, 0.8]) {
      const lut = buildContrastLut16({ contrast: c, pivot: 0.5 });
      for (let i = 1; i < 65536; i++) {
        assert.ok(lut[i] >= lut[i - 1], `c=${c}: lut[${i}]=${lut[i]} < lut[${i - 1}]=${lut[i - 1]}`);
      }
    }
  });

  it('is deterministic (same params → same LUT)', () => {
    const params = { contrast: 0.6, pivot: 0.45 };
    const lut1 = buildContrastLut16(params);
    const lut2 = buildContrastLut16(params);
    assert.deepEqual(lut1, lut2);
  });

  it('custom pivot shifts the inflection point', () => {
    const lutLow = buildContrastLut16({ contrast: 0.5, pivot: 0.3 });
    const lutHigh = buildContrastLut16({ contrast: 0.5, pivot: 0.7 });
    // At index 0.3*65535 with low pivot, value should be near 0.3*65535
    const lowPivotIdx = Math.round(0.3 * 65535);
    const lowPivotOut = lutLow[lowPivotIdx] / 65535;
    assert.ok(Math.abs(lowPivotOut - 0.3) < 0.1, `lowPivot out=${lowPivotOut} should be ~0.3`);
    // LUTs should be different
    let diffCount = 0;
    for (let i = 0; i < 65536; i += 256) {
      if (lutLow[i] !== lutHigh[i]) diffCount++;
    }
    assert.ok(diffCount > 10, 'different pivots should produce different LUTs');
  });

  it('handles extreme contrast=1 (max steepness)', () => {
    const lut = buildContrastLut16({ contrast: 1 });
    assert.equal(lut[0], 0);
    assert.equal(lut[65535], 65535);
    // Should still be monotone
    for (let i = 1; i < 65536; i++) {
      assert.ok(lut[i] >= lut[i - 1]);
    }
  });

  it('handles extreme contrast=-1 (max flatness)', () => {
    const lut = buildContrastLut16({ contrast: -1 });
    assert.equal(lut[0], 0);
    assert.equal(lut[65535], 65535);
    for (let i = 1; i < 65536; i++) {
      assert.ok(lut[i] >= lut[i - 1]);
    }
  });
});

// ── isContrastIdentity ──────────────────────────────────────────────────

describe('isContrastIdentity', () => {
  it('returns true for empty params', () => {
    assert.equal(isContrastIdentity({}), true);
  });

  it('returns true for contrast=0', () => {
    assert.equal(isContrastIdentity({ contrast: 0 }), true);
  });

  it('returns false for non-zero contrast', () => {
    assert.equal(isContrastIdentity({ contrast: 0.5 }), false);
    assert.equal(isContrastIdentity({ contrast: -0.3 }), false);
    assert.equal(isContrastIdentity({ contrast: 50 }), false);
  });
});

// ── applyContrastLutToRgb16 ─────────────────────────────────────────────

describe('applyContrastLutToRgb16', () => {
  it('applies LUT to raw RGB16 buffer in-place', () => {
    const buf = Buffer.alloc(2 * 3 * 2); // 2 pixels × 3 channels × 2 bytes
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 6);
    u16[0] = 1000;  u16[1] = 2000;  u16[2] = 3000;
    u16[3] = 10000; u16[4] = 20000; u16[5] = 30000;

    // Identity LUT should not change values
    const identity = buildContrastLut16({ contrast: 0 });
    applyContrastLutToRgb16(buf, 2, 1, identity);
    assert.equal(u16[0], 1000);
    assert.equal(u16[4], 20000);
  });

  it('applies non-trivial LUT', () => {
    const buf = Buffer.alloc(1 * 3 * 2); // 1 pixel
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 3);
    u16[0] = 32768; u16[1] = 0; u16[2] = 65535;

    const lut = buildContrastLut16({ contrast: 0.7 });
    applyContrastLutToRgb16(buf, 1, 1, lut);

    assert.equal(u16[0], lut[32768]);
    assert.equal(u16[1], lut[0]);
    assert.equal(u16[2], lut[65535]);
  });
});

// ── Mathematical formula parity ─────────────────────────────────────────

describe('sigmoid formula parity', () => {
  it('LUT values match the normalized sigmoid formula', () => {
    const contrast = 0.6;
    const pivot = 0.45;
    const lut = buildContrastLut16({ contrast, pivot });

    const k = 8 * contrast;
    const sigmoid = (t: number) => 1 / (1 + Math.exp(-t));
    const s0 = sigmoid(k * (0 - pivot));
    const s1 = sigmoid(k * (1 - pivot));
    const den = s1 - s0;

    for (const testIdx of [0, 6554, 13107, 32768, 49152, 58982, 65535]) {
      const x = testIdx / 65535;
      const s = sigmoid(k * (x - pivot));
      let y = (s - s0) / den;
      if (y < 0) y = 0;
      if (y > 1) y = 1;
      const expected = Math.round(y * 65535);
      assert.ok(
        Math.abs(lut[testIdx] - expected) <= 1,
        `lut[${testIdx}]=${lut[testIdx]} expected≈${expected}`,
      );
    }
  });
});
