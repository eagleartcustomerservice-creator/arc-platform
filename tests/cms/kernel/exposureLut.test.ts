import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const mod = await import('../../../dist-app/src/cms/kernel/exposureLut.js');
const { buildExposureLut16, isExposureIdentity, applyExposureLutToRgb16 } = mod;

// ── buildExposureLut16 ────────────────────────────────────────────────────

describe('buildExposureLut16', () => {
  it('ev=0 produces identity LUT', () => {
    const lut = buildExposureLut16({ ev: 0 });
    assert.equal(lut.length, 65536);
    for (let i = 0; i < 65536; i += 1024) {
      assert.equal(lut[i], i, `lut[${i}] should be identity`);
    }
    assert.equal(lut[0], 0);
    assert.equal(lut[65535], 65535);
  });

  it('empty params produce identity LUT', () => {
    const lut = buildExposureLut16({});
    for (let i = 0; i < 65536; i++) {
      assert.equal(lut[i], i);
    }
  });

  it('ev=1 doubles values (1 stop brighter)', () => {
    const lut = buildExposureLut16({ ev: 1 });
    // x=0.25 → y = clamp(0.25*2, 0, 1) = 0.5
    const idx = Math.round(0.25 * 65535);
    const expected = Math.round(0.5 * 65535);
    assert.ok(Math.abs(lut[idx] - expected) <= 1, `lut[${idx}]=${lut[idx]} expected≈${expected}`);
    // x=0.5 → y = clamp(0.5*2, 0, 1) = 1.0
    const idx2 = Math.round(0.5 * 65535);
    assert.equal(lut[idx2], 65535);
    // x=0.75 → y = clamp(0.75*2, 0, 1) = 1.0 (clipped)
    const idx3 = Math.round(0.75 * 65535);
    assert.equal(lut[idx3], 65535);
  });

  it('ev=-1 halves values (1 stop darker)', () => {
    const lut = buildExposureLut16({ ev: -1 });
    // x=0.5 → y = 0.5 * 0.5 = 0.25
    const idx = Math.round(0.5 * 65535);
    const expected = Math.round(0.25 * 65535);
    assert.ok(Math.abs(lut[idx] - expected) <= 1, `lut[${idx}]=${lut[idx]} expected≈${expected}`);
    // x=1.0 → y = 1.0 * 0.5 = 0.5
    const expected2 = Math.round(0.5 * 65535);
    assert.ok(Math.abs(lut[65535] - expected2) <= 1, `lut[65535]=${lut[65535]} expected≈${expected2}`);
  });

  it('ev=2 quadruples values (2 stops brighter)', () => {
    const lut = buildExposureLut16({ ev: 2 });
    // Use exact index → x → expected formula for precision
    const idx = Math.round(0.1 * 65535); // 6554
    const x = idx / 65535;
    const expected = Math.round(Math.min(1, x * 4) * 65535);
    assert.ok(Math.abs(lut[idx] - expected) <= 1, `lut[${idx}]=${lut[idx]} expected≈${expected}`);
    // x=0.3 → y = clamp(0.3*4, 0, 1) = 1.0 (clipped at 1.2)
    const idx2 = Math.round(0.3 * 65535);
    assert.equal(lut[idx2], 65535);
  });

  it('ev=-2 quarters values (2 stops darker)', () => {
    const lut = buildExposureLut16({ ev: -2 });
    // x=1.0 → y = 1.0 * 0.25 = 0.25
    const expected = Math.round(0.25 * 65535);
    assert.ok(Math.abs(lut[65535] - expected) <= 1);
  });

  it('preserves black point (lut[0] always 0)', () => {
    for (const ev of [-5, -2, -1, 0, 1, 2, 5]) {
      const lut = buildExposureLut16({ ev });
      assert.equal(lut[0], 0, `ev=${ev}: lut[0] should be 0`);
    }
  });

  it('clips high values to 65535 for positive ev', () => {
    const lut = buildExposureLut16({ ev: 3 });
    // 2^3 = 8, so anything above x=0.125 clips to 1.0
    const clipIdx = Math.round(0.125 * 65535);
    assert.equal(lut[clipIdx], 65535);
    assert.equal(lut[65535], 65535);
  });

  it('is monotonically non-decreasing', () => {
    for (const ev of [-3, -1, 0.5, 1, 2.5]) {
      const lut = buildExposureLut16({ ev });
      for (let i = 1; i < 65536; i++) {
        assert.ok(lut[i] >= lut[i - 1], `ev=${ev}: lut[${i}]=${lut[i]} < lut[${i - 1}]=${lut[i - 1]}`);
      }
    }
  });

  it('is deterministic (same params → same LUT)', () => {
    const lut1 = buildExposureLut16({ ev: 1.5 });
    const lut2 = buildExposureLut16({ ev: 1.5 });
    assert.deepEqual(lut1, lut2);
  });

  it('handles fractional ev values', () => {
    const lut = buildExposureLut16({ ev: 0.5 });
    // 2^0.5 ≈ 1.414
    const idx = Math.round(0.5 * 65535);
    const expected = Math.round(Math.min(1, 0.5 * Math.pow(2, 0.5)) * 65535);
    assert.ok(Math.abs(lut[idx] - expected) <= 1);
  });

  it('handles large negative ev (very dark)', () => {
    const lut = buildExposureLut16({ ev: -5 });
    // 2^-5 = 1/32 = 0.03125
    // x=1.0 → y = 0.03125
    const expected = Math.round(0.03125 * 65535);
    assert.ok(Math.abs(lut[65535] - expected) <= 1);
    // Most of the LUT should be very low values
    const midIdx = Math.round(0.5 * 65535);
    assert.ok(lut[midIdx] < 1100, `midpoint should be very dark: ${lut[midIdx]}`);
  });
});

// ── isExposureIdentity ──────────────────────────────────────────────────

describe('isExposureIdentity', () => {
  it('returns true for empty params', () => {
    assert.equal(isExposureIdentity({}), true);
  });

  it('returns true for ev=0', () => {
    assert.equal(isExposureIdentity({ ev: 0 }), true);
  });

  it('returns false for non-zero ev', () => {
    assert.equal(isExposureIdentity({ ev: 1 }), false);
    assert.equal(isExposureIdentity({ ev: -0.5 }), false);
    assert.equal(isExposureIdentity({ ev: 0.1 }), false);
  });
});

// ── applyExposureLutToRgb16 ─────────────────────────────────────────────

describe('applyExposureLutToRgb16', () => {
  it('applies LUT to raw RGB16 buffer in-place', () => {
    const buf = Buffer.alloc(2 * 3 * 2); // 2 pixels × 3 channels × 2 bytes
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 6);
    u16[0] = 1000;  u16[1] = 2000;  u16[2] = 3000;
    u16[3] = 10000; u16[4] = 20000; u16[5] = 30000;

    // Identity LUT should not change values
    const identity = buildExposureLut16({ ev: 0 });
    applyExposureLutToRgb16(buf, 2, 1, identity);
    assert.equal(u16[0], 1000);
    assert.equal(u16[4], 20000);
  });

  it('applies non-trivial LUT', () => {
    const buf = Buffer.alloc(1 * 3 * 2); // 1 pixel
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 3);
    u16[0] = 16384; u16[1] = 0; u16[2] = 65535;

    const lut = buildExposureLut16({ ev: 1 }); // double
    applyExposureLutToRgb16(buf, 1, 1, lut);

    assert.equal(u16[0], lut[16384]);
    assert.equal(u16[1], lut[0]);     // 0 stays 0
    assert.equal(u16[2], lut[65535]); // clipped to max
  });
});

// ── Mathematical formula parity ─────────────────────────────────────────

describe('exposure formula parity', () => {
  it('LUT values match y = clamp(x * 2^ev, 0, 1)', () => {
    const ev = 1.7;
    const lut = buildExposureLut16({ ev });
    const mult = Math.pow(2, ev);

    for (const testIdx of [0, 6554, 13107, 32768, 49152, 58982, 65535]) {
      const x = testIdx / 65535;
      let y = x * mult;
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
