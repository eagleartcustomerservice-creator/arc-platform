/**
 * efosDitherStage — test suite
 *
 * Covers:
 *   - Output shape (Uint8Array, correct length)
 *   - Value range (0-255)
 *   - Determinism (same input + position = same output)
 *   - Position-awareness (different globalX0/globalY0 may differ)
 *   - 1x1, 8x8, edge-dimension, and large strip sizes
 *   - Boundary values: min (0), max (65535), mid-range (32768)
 *   - Varying pixel values produce non-uniform output
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ditherRgb16ToRgb8Ordered } from '../../src/services/efosDitherStage.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Create a Uint16Array filled with a constant RGB value. */
function uniformStrip(width: number, height: number, r: number, g: number, b: number): Uint16Array {
  const len = width * height * 3;
  const strip = new Uint16Array(len);
  for (let i = 0; i < len; i += 3) {
    strip[i]     = r;
    strip[i + 1] = g;
    strip[i + 2] = b;
  }
  return strip;
}

/** Create a Uint16Array with sequentially varying pixel values. */
function varyingStrip(width: number, height: number): Uint16Array {
  const len = width * height * 3;
  const strip = new Uint16Array(len);
  for (let i = 0; i < len; i++) {
    strip[i] = (i * 251) % 65536; // pseudo-varying values spanning 0-65535
  }
  return strip;
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('ditherRgb16ToRgb8Ordered', () => {
  it('returns Uint8Array of correct length (width * height * 3)', () => {
    const w = 10, h = 5;
    const strip = uniformStrip(w, h, 32768, 32768, 32768);
    const out = ditherRgb16ToRgb8Ordered(strip, w, h, 0, 0);

    assert.ok(out instanceof Uint8Array, 'output should be Uint8Array');
    assert.equal(out.length, w * h * 3);
  });

  it('output values are all in range 0-255', () => {
    const w = 16, h = 16;
    const strip = varyingStrip(w, h);
    const out = ditherRgb16ToRgb8Ordered(strip, w, h, 0, 0);

    for (let i = 0; i < out.length; i++) {
      assert.ok(out[i] >= 0 && out[i] <= 255, `out[${i}] = ${out[i]} not in 0-255`);
    }
  });

  it('determinism: same input + same position = same output', () => {
    const w = 12, h = 8;
    const strip = varyingStrip(w, h);
    const out1 = ditherRgb16ToRgb8Ordered(strip, w, h, 5, 10);
    const out2 = ditherRgb16ToRgb8Ordered(strip, w, h, 5, 10);

    assert.deepStrictEqual(out1, out2, 'two calls with identical input must produce identical output');
  });

  it('position-awareness: same pixel values at different positions may produce different output', () => {
    const w = 8, h = 8;
    const strip = uniformStrip(w, h, 30000, 30000, 30000);

    const outA = ditherRgb16ToRgb8Ordered(strip, w, h, 0, 0);
    const outB = ditherRgb16ToRgb8Ordered(strip, w, h, 1, 0);

    // With Bayer dithering, shifting globalX0 by 1 should produce different
    // patterns for a uniform mid-range input (the Bayer matrix shifts by 1 column).
    let differ = false;
    for (let i = 0; i < outA.length; i++) {
      if (outA[i] !== outB[i]) { differ = true; break; }
    }
    assert.ok(differ, 'different global positions should produce different patterns for mid-range values');
  });

  it('handles 1x1 pixel (3 channels)', () => {
    const strip = new Uint16Array([32768, 16384, 49152]);
    const out = ditherRgb16ToRgb8Ordered(strip, 1, 1, 0, 0);

    assert.equal(out.length, 3, 'output length should be 3 for a single pixel');
    for (let c = 0; c < 3; c++) {
      assert.ok(out[c] >= 0 && out[c] <= 255);
    }
  });

  it('handles 8x8 pixel strip (exactly one Bayer matrix)', () => {
    const w = 8, h = 8;
    const strip = uniformStrip(w, h, 32768, 32768, 32768);
    const out = ditherRgb16ToRgb8Ordered(strip, w, h, 0, 0);

    assert.equal(out.length, w * h * 3);
    // For mid-range input with Bayer dithering, not all values should be identical
    const uniqueVals = new Set(out);
    assert.ok(uniqueVals.size > 1, '8x8 Bayer on mid-range input should produce multiple distinct values');
  });

  it('handles edge tile dimensions (e.g. 3x5)', () => {
    const w = 3, h = 5;
    const strip = varyingStrip(w, h);
    const out = ditherRgb16ToRgb8Ordered(strip, w, h, 13, 27);

    assert.equal(out.length, w * h * 3);
    for (let i = 0; i < out.length; i++) {
      assert.ok(out[i] >= 0 && out[i] <= 255);
    }
  });

  it('mid-range input (32768 for all channels) produces values around 128', () => {
    const w = 8, h = 8;
    const strip = uniformStrip(w, h, 32768, 32768, 32768);
    const out = ditherRgb16ToRgb8Ordered(strip, w, h, 0, 0);

    // Compute mean across all output values
    let sum = 0;
    for (let i = 0; i < out.length; i++) sum += out[i];
    const mean = sum / out.length;

    // Mean should be close to 128 (+/- 10 is generous given the dithering bias range)
    assert.ok(
      mean >= 118 && mean <= 138,
      `mean ${mean.toFixed(2)} should be near 128 for mid-range 16-bit input`,
    );
  });

  it('min input (all 0) produces values close to 0 (Bayer bias may push some up)', () => {
    const w = 8, h = 8;
    const strip = uniformStrip(w, h, 0, 0, 0);
    const out = ditherRgb16ToRgb8Ordered(strip, w, h, 0, 0);

    // Bayer dithering applies a bias per pixel position. For zero input,
    // pixels at Bayer positions with positive bias will be pushed above 0.
    // The mean should still be very low (near 0).
    let sum = 0;
    for (let i = 0; i < out.length; i++) {
      assert.ok(out[i] >= 0 && out[i] <= 255, 'values must be in range');
      sum += out[i];
    }
    const mean = sum / out.length;
    assert.ok(mean < 70, `mean ${mean.toFixed(2)} should be low for zero input`);

    // At least some pixels should be 0 (those with negative Bayer bias get clamped to 0)
    const zeros = Array.from(out).filter(v => v === 0).length;
    assert.ok(zeros > 0, 'some pixels should be exactly 0');
  });

  it('max input (all 65535) produces values close to 255 (Bayer bias may pull some down)', () => {
    const w = 8, h = 8;
    const strip = uniformStrip(w, h, 65535, 65535, 65535);
    const out = ditherRgb16ToRgb8Ordered(strip, w, h, 0, 0);

    // Bayer dithering applies a bias per pixel position. For max input,
    // pixels at Bayer positions with negative bias will be pulled below 255.
    // The mean should still be very high (near 255).
    let sum = 0;
    for (let i = 0; i < out.length; i++) {
      assert.ok(out[i] >= 0 && out[i] <= 255, 'values must be in range');
      sum += out[i];
    }
    const mean = sum / out.length;
    assert.ok(mean > 185, `mean ${mean.toFixed(2)} should be high for max input`);

    // At least some pixels should be 255 (those with positive Bayer bias get clamped to 255)
    const maxVals = Array.from(out).filter(v => v === 255).length;
    assert.ok(maxVals > 0, 'some pixels should be exactly 255');
  });

  it('strip with varying values across pixels produces non-uniform output', () => {
    const w = 16, h = 4;
    const strip = varyingStrip(w, h);
    const out = ditherRgb16ToRgb8Ordered(strip, w, h, 0, 0);

    const uniqueVals = new Set(out);
    assert.ok(
      uniqueVals.size > 10,
      `varying input should produce many distinct output values, got ${uniqueVals.size}`,
    );
  });

  it('large strip (100x100) runs without error', () => {
    const w = 100, h = 100;
    const strip = varyingStrip(w, h);
    const out = ditherRgb16ToRgb8Ordered(strip, w, h, 0, 0);

    assert.equal(out.length, w * h * 3);
    assert.ok(out instanceof Uint8Array);
  });
});
