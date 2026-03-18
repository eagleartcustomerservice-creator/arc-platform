/**
 * Golden vector tests for Curves LUT v1 (4096-sample PCHIP).
 *
 * Verifies: determinism, endpoint correctness, midpoint accuracy,
 * hash stability, per-channel composition, identity detection,
 * and server-side apply (linear interpolation parity).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  bakeCurvesLut4096,
  isCurvesIdentity,
  curvesLutObjectKey,
  applyCurvesLut4096ToRgb16,
  type BakeCurvesLut4096Input,
} from '../../../src/color/curves/bakeCurvesLut4096.ts';

const N = 4096;
const U16_MAX = 65535;

/** Read a single channel value from baked LUT at index i. ch: 0=R, 1=G, 2=B */
function readLut(buf: Buffer, i: number, ch: number): number {
  return buf.readUInt16LE((i * 3 + ch) * 2);
}

/** Read normalized [0..1] value from LUT at index i for channel ch */
function readLutNorm(buf: Buffer, i: number, ch: number): number {
  return readLut(buf, i, ch) / U16_MAX;
}

// ── Identity curve ──────────────────────────────────────────────────

describe('bakeCurvesLut4096 — identity', () => {
  it('produces identity LUT when no control points', () => {
    const result = bakeCurvesLut4096({});
    assert.equal(result.size, 4096);
    assert.equal(result.format, 'u16le_rgb_4096');
    assert.equal(result.bytes.length, N * 3 * 2);

    // Every sample should map x → x (identity)
    for (let i = 0; i < N; i++) {
      const expected = Math.round((i / (N - 1)) * U16_MAX);
      for (let ch = 0; ch < 3; ch++) {
        const actual = readLut(result.bytes, i, ch);
        assert.equal(actual, expected, `Identity mismatch at i=${i} ch=${ch}: ${actual} != ${expected}`);
      }
    }
  });

  it('produces identity LUT with explicit endpoint-only points', () => {
    const result = bakeCurvesLut4096({
      rgb: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
    });

    for (let i = 0; i < N; i++) {
      const expected = Math.round((i / (N - 1)) * U16_MAX);
      for (let ch = 0; ch < 3; ch++) {
        assert.equal(readLut(result.bytes, i, ch), expected);
      }
    }
  });
});

// ── Endpoint correctness ────────────────────────────────────────────

describe('bakeCurvesLut4096 — endpoints', () => {
  it('x=0 → y=0, x=1 → y=1 for identity curve', () => {
    const result = bakeCurvesLut4096({});

    for (let ch = 0; ch < 3; ch++) {
      assert.equal(readLut(result.bytes, 0, ch), 0, `x=0 should map to 0 (ch=${ch})`);
      assert.equal(readLut(result.bytes, N - 1, ch), U16_MAX, `x=1 should map to 65535 (ch=${ch})`);
    }
  });

  it('x=0 → y=0.5, x=1 → y=0.5 for flat curve at 0.5', () => {
    const result = bakeCurvesLut4096({
      rgb: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }],
    });

    const expected = Math.round(0.5 * U16_MAX);
    for (let ch = 0; ch < 3; ch++) {
      assert.equal(readLut(result.bytes, 0, ch), expected, `x=0 ch=${ch}`);
      assert.equal(readLut(result.bytes, N - 1, ch), expected, `x=1 ch=${ch}`);
    }
  });

  it('endpoints respect per-channel curves', () => {
    const result = bakeCurvesLut4096({
      r: [{ x: 0, y: 0.25 }, { x: 1, y: 0.75 }],
      g: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      b: [{ x: 0, y: 1 }, { x: 1, y: 0 }],
    });

    // R: 0→0.25, 1→0.75
    assert.equal(readLut(result.bytes, 0, 0), Math.round(0.25 * U16_MAX));
    assert.equal(readLut(result.bytes, N - 1, 0), Math.round(0.75 * U16_MAX));

    // G: identity
    assert.equal(readLut(result.bytes, 0, 1), 0);
    assert.equal(readLut(result.bytes, N - 1, 1), U16_MAX);

    // B: inverted (0→1, 1→0)
    assert.equal(readLut(result.bytes, 0, 2), U16_MAX);
    assert.equal(readLut(result.bytes, N - 1, 2), 0);
  });
});

// ── Midpoint accuracy ───────────────────────────────────────────────

describe('bakeCurvesLut4096 — midpoint accuracy', () => {
  it('linear curve through (0,0) (0.5,0.5) (1,1) produces near-identity at midpoint', () => {
    const result = bakeCurvesLut4096({
      rgb: [{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }, { x: 1, y: 1 }],
    });

    // Midpoint index: i = (N-1)/2 ≈ 2047.5 → check i=2047 and i=2048
    const midIdx = Math.floor((N - 1) / 2);
    const expectedNorm = midIdx / (N - 1);
    const actual = readLutNorm(result.bytes, midIdx, 0);
    assert.ok(Math.abs(actual - expectedNorm) < 0.001, `Midpoint error: ${actual} vs ${expectedNorm}`);
  });

  it('S-curve with (0.25,0.1) (0.75,0.9) has correct directional bias', () => {
    const result = bakeCurvesLut4096({
      rgb: [
        { x: 0, y: 0 },
        { x: 0.25, y: 0.1 },
        { x: 0.75, y: 0.9 },
        { x: 1, y: 1 },
      ],
    });

    // At x=0.25, y should be ≈0.1 (darken shadows)
    const i25 = Math.round(0.25 * (N - 1));
    const val25 = readLutNorm(result.bytes, i25, 0);
    assert.ok(Math.abs(val25 - 0.1) < 0.02, `x=0.25 → y≈0.1, got ${val25}`);

    // At x=0.75, y should be ≈0.9 (brighten highlights)
    const i75 = Math.round(0.75 * (N - 1));
    const val75 = readLutNorm(result.bytes, i75, 0);
    assert.ok(Math.abs(val75 - 0.9) < 0.02, `x=0.75 → y≈0.9, got ${val75}`);

    // Midpoint x=0.5 should be approximately 0.5 (S-curve symmetric)
    const i50 = Math.round(0.5 * (N - 1));
    const val50 = readLutNorm(result.bytes, i50, 0);
    assert.ok(Math.abs(val50 - 0.5) < 0.05, `x=0.5 → y≈0.5, got ${val50}`);
  });
});

// ── Determinism + hash stability ────────────────────────────────────

describe('bakeCurvesLut4096 — determinism', () => {
  it('same input produces identical bytes and SHA-256', () => {
    const input: BakeCurvesLut4096Input = {
      rgb: [{ x: 0, y: 0 }, { x: 0.3, y: 0.15 }, { x: 0.7, y: 0.85 }, { x: 1, y: 1 }],
      r: [{ x: 0, y: 0.05 }, { x: 1, y: 0.95 }],
    };

    const r1 = bakeCurvesLut4096(input);
    const r2 = bakeCurvesLut4096(input);

    assert.equal(r1.sha256, r2.sha256, 'SHA-256 must be deterministic');
    assert.ok(r1.bytes.equals(r2.bytes), 'Bytes must be byte-identical');
  });

  it('different control points produce different hash', () => {
    const r1 = bakeCurvesLut4096({ rgb: [{ x: 0, y: 0 }, { x: 0.5, y: 0.3 }, { x: 1, y: 1 }] });
    const r2 = bakeCurvesLut4096({ rgb: [{ x: 0, y: 0 }, { x: 0.5, y: 0.7 }, { x: 1, y: 1 }] });

    assert.notEqual(r1.sha256, r2.sha256, 'Different curves must produce different hashes');
  });

  it('SHA-256 is 64-char hex string', () => {
    const result = bakeCurvesLut4096({});
    assert.match(result.sha256, /^[0-9a-f]{64}$/, 'SHA-256 must be 64-char lowercase hex');
  });
});

// ── Master + per-channel composition ────────────────────────────────

describe('bakeCurvesLut4096 — master + per-channel', () => {
  it('master curve applies before per-channel', () => {
    // Master: brighten (0→0, 1→1 with midpoint pull up)
    // R channel: identity
    // So R channel output = master(x)
    const masterOnly = bakeCurvesLut4096({
      rgb: [{ x: 0, y: 0 }, { x: 0.5, y: 0.7 }, { x: 1, y: 1 }],
    });

    const masterPlusIdentityR = bakeCurvesLut4096({
      rgb: [{ x: 0, y: 0 }, { x: 0.5, y: 0.7 }, { x: 1, y: 1 }],
      r: [{ x: 0, y: 0 }, { x: 1, y: 1 }], // identity
    });

    // R channel should be identical (identity per-channel is a no-op)
    for (let i = 0; i < N; i++) {
      assert.equal(
        readLut(masterOnly.bytes, i, 0),
        readLut(masterPlusIdentityR.bytes, i, 0),
        `Mismatch at i=${i}`,
      );
    }
  });

  it('per-channel curve inverts master curve', () => {
    // Master: x → 1-x (invert). Per-channel R: x → 1-x (invert).
    // Net: identity for R.
    const result = bakeCurvesLut4096({
      rgb: [{ x: 0, y: 1 }, { x: 1, y: 0 }],
      r: [{ x: 0, y: 1 }, { x: 1, y: 0 }],
    });

    // R channel should be near-identity (invert of invert = identity)
    for (let i = 0; i < N; i++) {
      const expected = Math.round((i / (N - 1)) * U16_MAX);
      const actual = readLut(result.bytes, i, 0);
      // Allow ±1 for rounding
      assert.ok(Math.abs(actual - expected) <= 1, `R identity failed at i=${i}: ${actual} vs ${expected}`);
    }
  });
});

// ── isCurvesIdentity ────────────────────────────────────────────────

describe('isCurvesIdentity', () => {
  it('returns true for empty input', () => {
    assert.ok(isCurvesIdentity({}));
  });

  it('returns true for explicit identity endpoints', () => {
    assert.ok(isCurvesIdentity({
      rgb: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      r: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
    }));
  });

  it('returns false when midpoint exists', () => {
    assert.ok(!isCurvesIdentity({
      rgb: [{ x: 0, y: 0 }, { x: 0.5, y: 0.6 }, { x: 1, y: 1 }],
    }));
  });

  it('returns false when endpoint is non-identity', () => {
    assert.ok(!isCurvesIdentity({
      rgb: [{ x: 0, y: 0.1 }, { x: 1, y: 1 }],
    }));
  });

  it('returns false when any channel is non-identity', () => {
    assert.ok(!isCurvesIdentity({
      rgb: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      b: [{ x: 0, y: 0 }, { x: 0.5, y: 0.8 }, { x: 1, y: 1 }],
    }));
  });
});

// ── curvesLutObjectKey ──────────────────────────────────────────────

describe('curvesLutObjectKey', () => {
  it('produces expected path format', () => {
    const key = curvesLutObjectKey('abc123');
    assert.equal(key, 'luts/curves/v1/abc123_4096.u16rgb');
  });
});

// ── applyCurvesLut4096ToRgb16 (server-side apply) ───────────────────

describe('applyCurvesLut4096ToRgb16', () => {
  it('identity LUT produces no change', () => {
    const lut = bakeCurvesLut4096({});
    const width = 4;
    const height = 2;
    const pixels = width * height;
    const data = Buffer.alloc(pixels * 6);

    // Fill with known values
    const testValues = [0, 100, 1000, 10000, 30000, 50000, 60000, U16_MAX];
    for (let p = 0; p < pixels; p++) {
      const v = testValues[p];
      data.writeUInt16LE(v, p * 6 + 0); // R
      data.writeUInt16LE(v, p * 6 + 2); // G
      data.writeUInt16LE(v, p * 6 + 4); // B
    }

    const original = Buffer.from(data);
    applyCurvesLut4096ToRgb16(data, width, height, lut.bytes);

    // Should be unchanged (identity)
    for (let p = 0; p < pixels; p++) {
      for (let ch = 0; ch < 3; ch++) {
        const before = original.readUInt16LE(p * 6 + ch * 2);
        const after = data.readUInt16LE(p * 6 + ch * 2);
        // Allow ±1 for interpolation rounding
        assert.ok(Math.abs(after - before) <= 1,
          `Pixel ${p} ch ${ch}: ${before} → ${after} (identity should preserve)`);
      }
    }
  });

  it('invert LUT produces inverted values', () => {
    const lut = bakeCurvesLut4096({
      rgb: [{ x: 0, y: 1 }, { x: 1, y: 0 }],
    });

    const width = 2;
    const height = 1;
    const data = Buffer.alloc(width * height * 6);

    // Pixel 0: (0, 0, 0)
    // Pixel 1: (65535, 65535, 65535)
    data.writeUInt16LE(0, 0);
    data.writeUInt16LE(0, 2);
    data.writeUInt16LE(0, 4);
    data.writeUInt16LE(U16_MAX, 6);
    data.writeUInt16LE(U16_MAX, 8);
    data.writeUInt16LE(U16_MAX, 10);

    applyCurvesLut4096ToRgb16(data, width, height, lut.bytes);

    // Pixel 0: should become (65535, 65535, 65535) — inverted
    for (let ch = 0; ch < 3; ch++) {
      const v0 = data.readUInt16LE(ch * 2);
      assert.ok(Math.abs(v0 - U16_MAX) <= 1, `Pixel 0 ch ${ch}: expected ~65535, got ${v0}`);
    }

    // Pixel 1: should become (0, 0, 0) — inverted
    for (let ch = 0; ch < 3; ch++) {
      const v1 = data.readUInt16LE(6 + ch * 2);
      assert.ok(Math.abs(v1) <= 1, `Pixel 1 ch ${ch}: expected ~0, got ${v1}`);
    }
  });

  it('S-curve LUT applies correct tonal mapping', () => {
    const lut = bakeCurvesLut4096({
      rgb: [
        { x: 0, y: 0 },
        { x: 0.25, y: 0.1 },
        { x: 0.75, y: 0.9 },
        { x: 1, y: 1 },
      ],
    });

    const width = 3;
    const height = 1;
    const data = Buffer.alloc(width * height * 6);

    // Pixel 0: midtone 0.25
    const v25 = Math.round(0.25 * U16_MAX);
    data.writeUInt16LE(v25, 0); data.writeUInt16LE(v25, 2); data.writeUInt16LE(v25, 4);

    // Pixel 1: midtone 0.5
    const v50 = Math.round(0.5 * U16_MAX);
    data.writeUInt16LE(v50, 6); data.writeUInt16LE(v50, 8); data.writeUInt16LE(v50, 10);

    // Pixel 2: highlight 0.75
    const v75 = Math.round(0.75 * U16_MAX);
    data.writeUInt16LE(v75, 12); data.writeUInt16LE(v75, 14); data.writeUInt16LE(v75, 16);

    applyCurvesLut4096ToRgb16(data, width, height, lut.bytes);

    // x=0.25 → y≈0.1 (darkened)
    const out25 = data.readUInt16LE(0) / U16_MAX;
    assert.ok(Math.abs(out25 - 0.1) < 0.02, `x=0.25 → y≈0.1, got ${out25}`);

    // x=0.5 → y≈0.5 (S-curve midpoint stays near center)
    const out50 = data.readUInt16LE(6) / U16_MAX;
    assert.ok(Math.abs(out50 - 0.5) < 0.05, `x=0.5 → y≈0.5, got ${out50}`);

    // x=0.75 → y≈0.9 (brightened)
    const out75 = data.readUInt16LE(12) / U16_MAX;
    assert.ok(Math.abs(out75 - 0.9) < 0.02, `x=0.75 → y≈0.9, got ${out75}`);
  });

  it('per-channel curves apply independently', () => {
    const lut = bakeCurvesLut4096({
      r: [{ x: 0, y: 1 }, { x: 1, y: 0 }], // invert R
      g: [{ x: 0, y: 0 }, { x: 1, y: 1 }], // identity G
      b: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], // flat B at 0.5
    });

    const width = 1;
    const height = 1;
    const data = Buffer.alloc(6);

    const mid = Math.round(0.5 * U16_MAX);
    data.writeUInt16LE(mid, 0); // R
    data.writeUInt16LE(mid, 2); // G
    data.writeUInt16LE(mid, 4); // B

    applyCurvesLut4096ToRgb16(data, width, height, lut.bytes);

    const outR = data.readUInt16LE(0) / U16_MAX;
    const outG = data.readUInt16LE(2) / U16_MAX;
    const outB = data.readUInt16LE(4) / U16_MAX;

    // R: inverted, 0.5 → 0.5 (invert midpoint stays at 0.5)
    assert.ok(Math.abs(outR - 0.5) < 0.02, `R: expected ~0.5, got ${outR}`);
    // G: identity, 0.5 → 0.5
    assert.ok(Math.abs(outG - 0.5) < 0.02, `G: expected ~0.5, got ${outG}`);
    // B: flat at 0.5
    assert.ok(Math.abs(outB - 0.5) < 0.02, `B: expected ~0.5, got ${outB}`);
  });
});

// ── LUT byte format ─────────────────────────────────────────────────

describe('bakeCurvesLut4096 — byte format', () => {
  it('output is exactly 24576 bytes (4096 × 3 × 2)', () => {
    const result = bakeCurvesLut4096({});
    assert.equal(result.bytes.length, 24576);
  });

  it('values are in [0, 65535] range', () => {
    const result = bakeCurvesLut4096({
      rgb: [{ x: 0, y: 0 }, { x: 0.3, y: 0.8 }, { x: 1, y: 1 }],
    });

    for (let i = 0; i < N; i++) {
      for (let ch = 0; ch < 3; ch++) {
        const v = readLut(result.bytes, i, ch);
        assert.ok(v >= 0 && v <= U16_MAX, `Out of range at i=${i} ch=${ch}: ${v}`);
      }
    }
  });

  it('interleaved R,G,B layout is correct', () => {
    // Use distinct per-channel curves so R, G, B differ
    const result = bakeCurvesLut4096({
      r: [{ x: 0, y: 0 }, { x: 1, y: 0.5 }],   // R maxes at 0.5
      g: [{ x: 0, y: 0 }, { x: 1, y: 0.75 }],  // G maxes at 0.75
      b: [{ x: 0, y: 0 }, { x: 1, y: 1 }],      // B identity
    });

    // At last index, R < G < B
    const rEnd = readLut(result.bytes, N - 1, 0);
    const gEnd = readLut(result.bytes, N - 1, 1);
    const bEnd = readLut(result.bytes, N - 1, 2);

    assert.ok(rEnd < gEnd, `R (${rEnd}) should be < G (${gEnd})`);
    assert.ok(gEnd < bEnd, `G (${gEnd}) should be < B (${bEnd})`);

    // Verify R is near 0.5 * 65535
    assert.ok(Math.abs(rEnd - Math.round(0.5 * U16_MAX)) <= 1, `R endpoint: ${rEnd}`);
    // Verify G is near 0.75 * 65535
    assert.ok(Math.abs(gEnd - Math.round(0.75 * U16_MAX)) <= 1, `G endpoint: ${gEnd}`);
  });
});
