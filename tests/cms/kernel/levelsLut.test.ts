import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const mod = await import('../../../dist-app/src/cms/kernel/levelsLut.js');
const { buildLevelsLut16, isLevelsIdentity, applyLevelsLutToRgb16 } = mod;

// ── buildLevelsLut16 ────────────────────────────────────────────────────

describe('buildLevelsLut16', () => {
  it('identity params produce identity LUT', () => {
    const lut = buildLevelsLut16({});
    assert.equal(lut.length, 65536);
    // Every entry should be i
    for (let i = 0; i < 65536; i += 1024) {
      assert.equal(lut[i], i, `lut[${i}] should be identity`);
    }
    assert.equal(lut[0], 0);
    assert.equal(lut[65535], 65535);
  });

  it('explicit identity params produce identity LUT', () => {
    const lut = buildLevelsLut16({ black_in: 0, white_in: 1, gamma: 1, black_out: 0, white_out: 1 });
    for (let i = 0; i < 65536; i++) {
      assert.equal(lut[i], i);
    }
  });

  it('black_in > 0 clips below black_in to black_out', () => {
    const lut = buildLevelsLut16({ black_in: 0.2 });
    // Input below 0.2 should map to 0
    assert.equal(lut[0], 0);
    assert.equal(lut[Math.round(0.1 * 65535)], 0);
    // Input at 0.2 should map to 0
    assert.equal(lut[Math.round(0.2 * 65535)], 0);
    // Input at 1.0 should map to 65535
    assert.equal(lut[65535], 65535);
  });

  it('white_in < 1 clips above white_in to white_out', () => {
    const lut = buildLevelsLut16({ white_in: 0.8 });
    // Input at 0.8 should map to 65535
    assert.equal(lut[Math.round(0.8 * 65535)], 65535);
    // Input above 0.8 should also map to 65535
    assert.equal(lut[65535], 65535);
    // Input at 0 should map to 0
    assert.equal(lut[0], 0);
  });

  it('gamma > 1 brightens midtones', () => {
    const lut = buildLevelsLut16({ gamma: 2.0 });
    const mid = Math.round(0.5 * 65535);
    // gamma 2.0 → (0.5)^(1/2) = 0.707 → brighter than identity
    const expected = Math.round(Math.pow(0.5, 1 / 2) * 65535);
    assert.ok(Math.abs(lut[mid] - expected) <= 1, `mid=${lut[mid]} expected≈${expected}`);
  });

  it('gamma < 1 darkens midtones', () => {
    const lut = buildLevelsLut16({ gamma: 0.5 });
    const mid = Math.round(0.5 * 65535);
    // gamma 0.5 → (0.5)^(1/0.5) = (0.5)^2 = 0.25 → darker
    const expected = Math.round(Math.pow(0.5, 2) * 65535);
    assert.ok(Math.abs(lut[mid] - expected) <= 1, `mid=${lut[mid]} expected≈${expected}`);
  });

  it('output range remapping works', () => {
    const lut = buildLevelsLut16({ black_out: 0.2, white_out: 0.8 });
    // Input 0 → output 0.2
    const expectedBlack = Math.round(0.2 * 65535);
    assert.ok(Math.abs(lut[0] - expectedBlack) <= 1);
    // Input 1 → output 0.8
    const expectedWhite = Math.round(0.8 * 65535);
    assert.ok(Math.abs(lut[65535] - expectedWhite) <= 1);
  });

  it('combined input and output remapping', () => {
    const lut = buildLevelsLut16({
      black_in: 0.1, white_in: 0.9,
      gamma: 1.0,
      black_out: 0.1, white_out: 0.9,
    });
    // Input at black_in → black_out
    const blackInIdx = Math.round(0.1 * 65535);
    const expectedBlackOut = Math.round(0.1 * 65535);
    assert.ok(Math.abs(lut[blackInIdx] - expectedBlackOut) <= 1);
    // Input at white_in → white_out
    const whiteInIdx = Math.round(0.9 * 65535);
    const expectedWhiteOut = Math.round(0.9 * 65535);
    assert.ok(Math.abs(lut[whiteInIdx] - expectedWhiteOut) <= 1);
  });

  it('is monotonically non-decreasing', () => {
    const lut = buildLevelsLut16({ black_in: 0.15, white_in: 0.85, gamma: 1.5 });
    for (let i = 1; i < 65536; i++) {
      assert.ok(lut[i] >= lut[i - 1], `lut[${i}]=${lut[i]} < lut[${i - 1}]=${lut[i - 1]}`);
    }
  });

  it('is deterministic (same params → same LUT)', () => {
    const params = { black_in: 0.05, white_in: 0.95, gamma: 1.8, black_out: 0.02, white_out: 0.98 };
    const lut1 = buildLevelsLut16(params);
    const lut2 = buildLevelsLut16(params);
    assert.deepEqual(lut1, lut2);
  });

  it('handles edge case: very narrow input range', () => {
    const lut = buildLevelsLut16({ black_in: 0.49, white_in: 0.51 });
    assert.equal(lut[0], 0);
    assert.equal(lut[65535], 65535);
    // Should still be monotone
    for (let i = 1; i < 65536; i++) {
      assert.ok(lut[i] >= lut[i - 1]);
    }
  });
});

// ── isLevelsIdentity ────────────────────────────────────────────────────

describe('isLevelsIdentity', () => {
  it('returns true for empty params', () => {
    assert.equal(isLevelsIdentity({}), true);
  });

  it('returns true for explicit identity', () => {
    assert.equal(isLevelsIdentity({ black_in: 0, white_in: 1, gamma: 1, black_out: 0, white_out: 1 }), true);
  });

  it('returns false when black_in > 0', () => {
    assert.equal(isLevelsIdentity({ black_in: 0.1 }), false);
  });

  it('returns false when gamma != 1', () => {
    assert.equal(isLevelsIdentity({ gamma: 1.5 }), false);
  });

  it('returns false when output range is not 0-1', () => {
    assert.equal(isLevelsIdentity({ black_out: 0.1 }), false);
  });
});

// ── applyLevelsLutToRgb16 ───────────────────────────────────────────────

describe('applyLevelsLutToRgb16', () => {
  it('applies LUT to raw RGB16 buffer in-place', () => {
    // 2x1 image: first pixel (1000, 2000, 3000), second pixel (10000, 20000, 30000)
    const buf = Buffer.alloc(2 * 3 * 2); // 2 pixels × 3 channels × 2 bytes
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 6);
    u16[0] = 1000;  u16[1] = 2000;  u16[2] = 3000;
    u16[3] = 10000; u16[4] = 20000; u16[5] = 30000;

    // Identity LUT should not change values
    const identity = buildLevelsLut16({});
    applyLevelsLutToRgb16(buf, 2, 1, identity);
    assert.equal(u16[0], 1000);
    assert.equal(u16[4], 20000);
  });

  it('applies non-trivial LUT', () => {
    const buf = Buffer.alloc(1 * 3 * 2); // 1 pixel
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 3);
    u16[0] = 32768; u16[1] = 0; u16[2] = 65535;

    const lut = buildLevelsLut16({ gamma: 2.0 });
    applyLevelsLutToRgb16(buf, 1, 1, lut);

    // Each channel should be lut[original_value]
    assert.equal(u16[0], lut[32768]);
    assert.equal(u16[1], lut[0]);
    assert.equal(u16[2], lut[65535]);
  });
});

// ── Parity with browser-safe copy ───────────────────────────────────────

describe('server/client LUT parity', () => {
  // We can't import the browser copy directly (no DOM), but we can
  // verify the algorithm by recomputing with the same formula.

  it('LUT values match the mathematical formula', () => {
    const params = { black_in: 0.1, white_in: 0.9, gamma: 1.5, black_out: 0.05, white_out: 0.95 };
    const lut = buildLevelsLut16(params);

    // Spot-check several values
    for (const testIdx of [0, 6554, 13107, 32768, 58982, 65535]) {
      const x = testIdx / 65535;
      let t = (x - 0.1) / 0.8;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      t = Math.pow(t, 1 / 1.5);
      let y = 0.05 + t * 0.9;
      if (y < 0) y = 0;
      else if (y > 1) y = 1;
      const expected = Math.round(y * 65535);
      assert.ok(
        Math.abs(lut[testIdx] - expected) <= 1,
        `lut[${testIdx}]=${lut[testIdx]} expected≈${expected}`,
      );
    }
  });
});
