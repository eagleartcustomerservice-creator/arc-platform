/**
 * N-Level Error-Diffusion Dither — Determinism + Validity Tests
 *
 * Validates:
 *   1. Same seed + same params → identical output checksum
 *   2. Different seed (noise enabled) → different checksum
 *   3. Output values ∈ allowed quantization level set
 *   4. All supported level counts produce valid output
 *   5. 2-level N-level produces binary output (0/255 only)
 *   6. Noise-disabled is deterministic
 *   7. All four kernels work with N-level quantization
 *   8. Serpentine vs non-serpentine produce different patterns
 *   9. Input size mismatch throws
 *  10. buildQuantizationRuntime validates inputs
 *  11. LUT values are within valid level index range
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ditherErrorDiffusionNLevel } from '../../src/efos/rip/dither_error_diffusion_nlevel.js';
import { edWeights } from '../../src/efos/rip/ed_kernels.js';
import { buildQuantizationRuntime, nearestViaLutIndex } from '../../src/efos/rip/quantization_levels.js';

// ── Helpers ──────────────────────────────────────────────────────

function sha256(buf: Uint8Array): string {
  return createHash('sha256').update(buf).digest('hex');
}

/**
 * Deterministic synthetic grayscale strip: gradient + sinusoidal variation.
 */
function makeTestInput(w: number, h: number): Float32Array {
  const a = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gx = x / (w - 1 || 1);
      const gy = y / (h - 1 || 1);
      const v = 0.55 * gx + 0.45 * gy + 0.04 * Math.sin((x + y) * 0.25);
      a[y * w + x] = Math.max(0, Math.min(1, v));
    }
  }
  return a;
}

function assertOnlyAllowedValues(out: Uint8Array, allowed: Uint8Array): void {
  const set = new Set<number>();
  for (const v of allowed) set.add(v);
  for (let i = 0; i < out.length; i++) {
    assert.ok(
      set.has(out[i]),
      `found disallowed value ${out[i]} at idx ${i}; allowed: [${Array.from(allowed).join(', ')}]`,
    );
  }
}

function makeRuntimeN(levels: number, overrides?: Record<string, unknown>) {
  const quant = buildQuantizationRuntime({ schema_version: 1, levels, curve: 'linear' });
  return {
    kernel: 'floyd_steinberg' as const,
    serpentine: true,
    strength: 1.0,
    noise_enabled: true,
    noise_amount: 0.03,
    edge_handling: 'clamp' as const,
    weights: edWeights('floyd_steinberg'),
    quant,
    ...overrides,
  };
}

// ── Tests ────────────────────────────────────────────────────────

describe('ditherErrorDiffusionNLevel determinism', () => {
  it('1. 4-level: same seed => identical checksum; values constrained to levels', () => {
    const w = 128, h = 64;
    const input = makeTestInput(w, h);
    const rt = makeRuntimeN(4);
    const seed = 777;

    const out1 = ditherErrorDiffusionNLevel(input, w, h, rt, seed);
    const out2 = ditherErrorDiffusionNLevel(input, w, h, rt, seed);

    assert.equal(sha256(out1), sha256(out2), 'same seed must produce identical output');
    assertOnlyAllowedValues(out1, rt.quant.levelValuesU8);
  });

  it('2. 8-level: different seed (noise enabled) => different checksum', () => {
    const w = 128, h = 64;
    const input = makeTestInput(w, h);
    const rt = makeRuntimeN(8, {
      kernel: 'stucki',
      strength: 1.05,
      noise_enabled: true,
      noise_amount: 0.02,
      edge_handling: 'mirror',
      weights: edWeights('stucki'),
    });

    const out1 = ditherErrorDiffusionNLevel(input, w, h, rt, 111);
    const out2 = ditherErrorDiffusionNLevel(input, w, h, rt, 222);

    assert.notEqual(sha256(out1), sha256(out2), 'different seeds must produce different output');
  });

  it('3. 2-level (binary): deterministic with noise disabled; values are 0/255 only', () => {
    const w = 96, h = 96;
    const input = makeTestInput(w, h);
    const rt = makeRuntimeN(2, {
      kernel: 'cortex_judice_ninke',
      serpentine: false,
      strength: 1.0,
      noise_enabled: false,
      noise_amount: 0,
      edge_handling: 'wrap',
      weights: edWeights('cortex_judice_ninke'),
    });
    const seed = 42;

    const out1 = ditherErrorDiffusionNLevel(input, w, h, rt, seed);
    const out2 = ditherErrorDiffusionNLevel(input, w, h, rt, seed);

    assert.equal(sha256(out1), sha256(out2), 'noise-disabled must still be deterministic');
    assertOnlyAllowedValues(out1, rt.quant.levelValuesU8);

    // 2-level should produce only 0 and 255
    for (let i = 0; i < out1.length; i++) {
      assert.ok(
        out1[i] === 0 || out1[i] === 255,
        `2-level pixel ${i} has value ${out1[i]}, expected 0 or 255`,
      );
    }
  });

  it('4. all supported level counts produce valid constrained output', () => {
    const w = 32, h = 32;
    const input = makeTestInput(w, h);

    for (const levels of [2, 4, 8, 16, 32, 64, 256]) {
      const rt = makeRuntimeN(levels);
      const out = ditherErrorDiffusionNLevel(input, w, h, rt, 999);
      assertOnlyAllowedValues(out, rt.quant.levelValuesU8);

      // Should have multiple distinct values for a gradient input (except binary)
      const unique = new Set(Array.from(out));
      assert.ok(
        unique.size >= 2,
        `levels=${levels}: expected at least 2 distinct output values, got ${unique.size}`,
      );
    }
  });

  it('5. all four kernels work with N-level quantization', () => {
    const w = 48, h = 48;
    const input = makeTestInput(w, h);
    const kernels = ['floyd_steinberg', 'cortex_judice_ninke', 'stucki', 'atkinson'] as const;

    for (const kernel of kernels) {
      const rt = makeRuntimeN(4, {
        kernel,
        weights: edWeights(kernel),
      });
      const out = ditherErrorDiffusionNLevel(input, w, h, rt, 42);
      assertOnlyAllowedValues(out, rt.quant.levelValuesU8);

      // Should have both extremes for a gradient input
      const has0 = Array.from(out).some(v => v === 0);
      const has255 = Array.from(out).some(v => v === 255);
      assert.ok(has0, `kernel=${kernel}: expected some 0-value pixels`);
      assert.ok(has255, `kernel=${kernel}: expected some 255-value pixels`);
    }
  });

  it('6. serpentine vs non-serpentine produce different patterns', () => {
    const w = 64, h = 64;
    const input = makeTestInput(w, h);

    const rtSerp = makeRuntimeN(4, { serpentine: true, noise_enabled: false, noise_amount: 0 });
    const rtNoSerp = makeRuntimeN(4, { serpentine: false, noise_enabled: false, noise_amount: 0 });
    const seed = 7777;

    const outSerp = ditherErrorDiffusionNLevel(input, w, h, rtSerp, seed);
    const outNoSerp = ditherErrorDiffusionNLevel(input, w, h, rtNoSerp, seed);

    assert.notEqual(sha256(outSerp), sha256(outNoSerp), 'serpentine should produce a different pattern');
  });

  it('7. strength scaling affects output', () => {
    const w = 64, h = 64;
    const input = makeTestInput(w, h);

    const rtLow = makeRuntimeN(8, { strength: 0.3, noise_enabled: false, noise_amount: 0 });
    const rtHigh = makeRuntimeN(8, { strength: 2.0, noise_enabled: false, noise_amount: 0 });
    const seed = 42;

    const outLow = ditherErrorDiffusionNLevel(input, w, h, rtLow, seed);
    const outHigh = ditherErrorDiffusionNLevel(input, w, h, rtHigh, seed);

    assert.notEqual(sha256(outLow), sha256(outHigh), 'different strengths should produce different output');
  });

  it('8. input size mismatch throws', () => {
    const input = new Float32Array(100);
    const rt = makeRuntimeN(4);

    assert.throws(
      () => ditherErrorDiffusionNLevel(input, 20, 10, rt, 1),
      /input size mismatch/,
    );
  });

  it('9. edge handling modes all run without error', () => {
    const w = 16, h = 16;
    const input = makeTestInput(w, h);

    for (const edge of ['clamp', 'wrap', 'mirror'] as const) {
      const rt = makeRuntimeN(4, { edge_handling: edge });
      const out = ditherErrorDiffusionNLevel(input, w, h, rt, 42);
      assert.equal(out.length, w * h, `edge=${edge} output size mismatch`);
      assertOnlyAllowedValues(out, rt.quant.levelValuesU8);
    }
  });
});

describe('buildQuantizationRuntime', () => {
  it('10. validates level count bounds', () => {
    assert.throws(() => buildQuantizationRuntime({ schema_version: 1, levels: 1, curve: 'linear' }));
    assert.throws(() => buildQuantizationRuntime({ schema_version: 1, levels: 257, curve: 'linear' }));
    assert.throws(() => buildQuantizationRuntime({ schema_version: 1, levels: 3.5, curve: 'linear' }));
    assert.throws(() => buildQuantizationRuntime({ schema_version: 1, levels: 0, curve: 'linear' }));
  });

  it('10b. rejects unsupported curves', () => {
    assert.throws(
      () => buildQuantizationRuntime({ schema_version: 1, levels: 4, curve: 'gamma' as 'linear' }),
    );
  });

  it('10c. level values are correct for known configurations', () => {
    const q4 = buildQuantizationRuntime({ schema_version: 1, levels: 4, curve: 'linear' });
    assert.equal(q4.levelValuesU8[0], 0);
    assert.equal(q4.levelValuesU8[1], 85);
    assert.equal(q4.levelValuesU8[2], 170);
    assert.equal(q4.levelValuesU8[3], 255);
    assert.equal(q4.levelValuesU8.length, 4);

    const q2 = buildQuantizationRuntime({ schema_version: 1, levels: 2, curve: 'linear' });
    assert.equal(q2.levelValuesU8[0], 0);
    assert.equal(q2.levelValuesU8[1], 255);
    assert.equal(q2.levelValuesU8.length, 2);
  });

  it('10d. LUT values are within valid index range', () => {
    for (const levels of [2, 4, 8, 16, 256]) {
      const q = buildQuantizationRuntime({ schema_version: 1, levels, curve: 'linear' });
      for (let i = 0; i < 65536; i++) {
        const idx = q.lutU16ToIndex[i];
        assert.ok(idx >= 0 && idx < levels, `levels=${levels} v16=${i}: index ${idx} out of range`);
      }
    }
  });

  it('10e. LUT is deterministic (same spec → same LUT)', () => {
    const q1 = buildQuantizationRuntime({ schema_version: 1, levels: 8, curve: 'linear' });
    const q2 = buildQuantizationRuntime({ schema_version: 1, levels: 8, curve: 'linear' });

    // Compare LUT entries
    for (let i = 0; i < 65536; i++) {
      assert.equal(q1.lutU16ToIndex[i], q2.lutU16ToIndex[i], `LUT mismatch at index ${i}`);
    }
  });
});

describe('nearestViaLutIndex', () => {
  it('11. maps extremes correctly', () => {
    const q = buildQuantizationRuntime({ schema_version: 1, levels: 4, curve: 'linear' });
    // 0.0 → level 0, 1.0 → level 3
    assert.equal(nearestViaLutIndex(0.0, q.lutU16ToIndex), 0);
    assert.equal(nearestViaLutIndex(1.0, q.lutU16ToIndex), 3);
  });

  it('11b. clamps out-of-range values', () => {
    const q = buildQuantizationRuntime({ schema_version: 1, levels: 4, curve: 'linear' });
    // Negative → level 0, >1 → level 3
    assert.equal(nearestViaLutIndex(-0.5, q.lutU16ToIndex), 0);
    assert.equal(nearestViaLutIndex(1.5, q.lutU16ToIndex), 3);
  });

  it('11c. midpoint maps to nearest level', () => {
    const q = buildQuantizationRuntime({ schema_version: 1, levels: 4, curve: 'linear' });
    // 0.5 is equidistant between level 1 (0.333) and level 2 (0.667)
    // nearest should be level 2 (since 0.5 is closer to 0.667-ish by rounding)
    const idx = nearestViaLutIndex(0.5, q.lutU16ToIndex);
    assert.ok(idx === 1 || idx === 2, `midpoint mapped to level ${idx}, expected 1 or 2`);
  });
});
