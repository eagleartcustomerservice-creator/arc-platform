/**
 * Error-Diffusion Dither — Determinism Tests
 *
 * Validates the core determinism contract:
 *   1. Same seed + same params → identical output checksum
 *   2. Different seed (noise enabled) → different checksum
 *   3. Noise disabled → still deterministic for a given seed
 *   4. All four kernels produce valid binary output
 *   5. Serpentine vs non-serpentine produce different patterns
 *   6. Edge handling modes (clamp/wrap/mirror) don't crash
 *   7. Strength scaling affects output
 *   8. Input size mismatch throws
 *   9. Kernel weights sum to 1.0 (±epsilon)
 *  10. SplitMix32 RNG is deterministic
 *  11. Strip seed derivation is deterministic
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ditherErrorDiffusion } from '../../src/efos/rip/dither_error_diffusion.js';
import { edWeights } from '../../src/efos/rip/ed_kernels.js';
import { makeRng, hashSeed32, mix32 } from '../../src/efos/rip/deterministic_rng.js';
import { deriveStripSeed, strToU32 } from '../../src/efos/rip/screening_seed.js';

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
      const v = 0.6 * gx + 0.4 * gy + 0.05 * Math.sin((x + y) * 0.2);
      a[y * w + x] = Math.max(0, Math.min(1, v));
    }
  }
  return a;
}

function floydSteinbergRuntime(overrides?: Partial<Parameters<typeof ditherErrorDiffusion>[3]>) {
  return {
    kernel: 'floyd_steinberg' as const,
    serpentine: true,
    strength: 1.0,
    noise_enabled: true,
    noise_amount: 0.03,
    edge_handling: 'clamp' as const,
    weights: edWeights('floyd_steinberg'),
    ...overrides,
  };
}

// ── Tests ────────────────────────────────────────────────────────

describe('ditherErrorDiffusion determinism', () => {
  it('1. same seed + same params → identical output checksum', () => {
    const w = 128, h = 64;
    const input = makeTestInput(w, h);
    const rt = floydSteinbergRuntime();
    const seed = 123456789;

    const out1 = ditherErrorDiffusion(input, w, h, rt, seed);
    const out2 = ditherErrorDiffusion(input, w, h, rt, seed);

    assert.equal(sha256(out1), sha256(out2), 'same seed must produce identical output');
  });

  it('2. different seed (noise enabled) → different checksum', () => {
    const w = 128, h = 64;
    const input = makeTestInput(w, h);
    const rt = floydSteinbergRuntime({ noise_enabled: true, noise_amount: 0.03 });

    const out1 = ditherErrorDiffusion(input, w, h, rt, 111);
    const out2 = ditherErrorDiffusion(input, w, h, rt, 222);

    assert.notEqual(sha256(out1), sha256(out2), 'different seeds must produce different output');
  });

  it('3. noise disabled → still deterministic', () => {
    const w = 96, h = 96;
    const input = makeTestInput(w, h);
    const rt = floydSteinbergRuntime({
      kernel: 'stucki',
      serpentine: false,
      strength: 1.1,
      noise_enabled: false,
      noise_amount: 0,
      edge_handling: 'mirror',
      weights: edWeights('stucki'),
    });
    const seed = 42;

    const out1 = ditherErrorDiffusion(input, w, h, rt, seed);
    const out2 = ditherErrorDiffusion(input, w, h, rt, seed);

    assert.equal(sha256(out1), sha256(out2), 'noise-disabled must still be deterministic');
  });

  it('4. all four kernels produce valid binary output', () => {
    const w = 32, h = 32;
    const input = makeTestInput(w, h);
    const kernels = ['floyd_steinberg', 'cortex_judice_ninke', 'stucki', 'atkinson'] as const;

    for (const kernel of kernels) {
      const rt = floydSteinbergRuntime({
        kernel,
        weights: edWeights(kernel),
      });
      const out = ditherErrorDiffusion(input, w, h, rt, 999);

      // Every pixel must be 0 or 255
      for (let i = 0; i < out.length; i++) {
        assert.ok(
          out[i] === 0 || out[i] === 255,
          `kernel=${kernel} pixel ${i} has invalid value ${out[i]}`,
        );
      }

      // Should have both black and white pixels (gradient input)
      const whites = Array.from(out).filter(v => v === 255).length;
      assert.ok(whites > 0, `kernel=${kernel} has no white pixels`);
      assert.ok(whites < out.length, `kernel=${kernel} has no black pixels`);
    }
  });

  it('5. serpentine vs non-serpentine produce different patterns', () => {
    const w = 64, h = 64;
    const input = makeTestInput(w, h);

    const rtSerp = floydSteinbergRuntime({ serpentine: true, noise_enabled: false, noise_amount: 0 });
    const rtNoSerp = floydSteinbergRuntime({ serpentine: false, noise_enabled: false, noise_amount: 0 });
    const seed = 7777;

    const outSerp = ditherErrorDiffusion(input, w, h, rtSerp, seed);
    const outNoSerp = ditherErrorDiffusion(input, w, h, rtNoSerp, seed);

    assert.notEqual(sha256(outSerp), sha256(outNoSerp), 'serpentine should produce a different pattern');
  });

  it('6. all edge handling modes run without error', () => {
    const w = 16, h = 16;
    const input = makeTestInput(w, h);

    for (const edge of ['clamp', 'wrap', 'mirror'] as const) {
      const rt = floydSteinbergRuntime({ edge_handling: edge });
      const out = ditherErrorDiffusion(input, w, h, rt, 42);
      assert.equal(out.length, w * h, `edge=${edge} output size mismatch`);
    }
  });

  it('7. strength scaling affects output', () => {
    const w = 64, h = 64;
    const input = makeTestInput(w, h);

    const rtLow = floydSteinbergRuntime({ strength: 0.3, noise_enabled: false, noise_amount: 0 });
    const rtHigh = floydSteinbergRuntime({ strength: 2.0, noise_enabled: false, noise_amount: 0 });
    const seed = 42;

    const outLow = ditherErrorDiffusion(input, w, h, rtLow, seed);
    const outHigh = ditherErrorDiffusion(input, w, h, rtHigh, seed);

    assert.notEqual(sha256(outLow), sha256(outHigh), 'different strengths should produce different output');
  });

  it('8. input size mismatch throws', () => {
    const input = new Float32Array(100);
    const rt = floydSteinbergRuntime();

    assert.throws(
      () => ditherErrorDiffusion(input, 20, 10, rt, 1),
      /input size mismatch/,
    );
  });
});

describe('edWeights', () => {
  it('9. all kernel weights sum to ~1.0', () => {
    const kernels = ['floyd_steinberg', 'cortex_judice_ninke', 'stucki', 'atkinson'] as const;

    for (const kernel of kernels) {
      const weights = edWeights(kernel);
      const sum = weights.reduce((a, b) => a + b.w, 0);
      assert.ok(
        Math.abs(sum - 1.0) < 1e-10,
        `kernel=${kernel} weights sum to ${sum}, expected ~1.0`,
      );
    }
  });
});

describe('SplitMix32 RNG determinism', () => {
  it('10. makeRng produces identical sequences for same seed', () => {
    const rng1 = makeRng(42);
    const rng2 = makeRng(42);

    for (let i = 0; i < 100; i++) {
      assert.equal(rng1.nextU32(), rng2.nextU32(), `iteration ${i} mismatch`);
    }
  });

  it('10b. makeRng float output is in [0, 1)', () => {
    const rng = makeRng(12345);
    for (let i = 0; i < 1000; i++) {
      const f = rng.nextFloat();
      assert.ok(f >= 0 && f < 1, `float ${f} out of range`);
    }
  });

  it('10c. mix32 and hashSeed32 are deterministic', () => {
    assert.equal(mix32(0), mix32(0));
    assert.equal(hashSeed32(1, 2, 3), hashSeed32(1, 2, 3));
    assert.notEqual(hashSeed32(1, 2, 3), hashSeed32(3, 2, 1));
  });
});

describe('deriveStripSeed determinism', () => {
  it('11. same inputs → same seed', () => {
    const args = { seed_base: 42, strip_index: 5, channel_index: 0, seed_salt: 'test@v1' };
    const s1 = deriveStripSeed(args);
    const s2 = deriveStripSeed(args);
    assert.equal(s1, s2);
  });

  it('11b. different strip_index → different seed', () => {
    const base = { seed_base: 42, seed_salt: 'test@v1' };
    const s1 = deriveStripSeed({ ...base, strip_index: 0 });
    const s2 = deriveStripSeed({ ...base, strip_index: 1 });
    assert.notEqual(s1, s2);
  });

  it('11c. different seed_salt → different seed', () => {
    const base = { seed_base: 42, strip_index: 5 };
    const s1 = deriveStripSeed({ ...base, seed_salt: 'v1' });
    const s2 = deriveStripSeed({ ...base, seed_salt: 'v2' });
    assert.notEqual(s1, s2);
  });

  it('11d. strToU32 is deterministic', () => {
    assert.equal(strToU32('hello'), strToU32('hello'));
    assert.notEqual(strToU32('hello'), strToU32('world'));
  });
});
