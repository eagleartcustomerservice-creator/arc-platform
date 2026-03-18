import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const mod = await import('../../../dist-app/src/cms/kernel/softProofLut3d.js');
const { generateSoftProofLut, generateIdentityLut, softProofCacheKey } = mod;

// ── generateIdentityLut ────────────────────────────────────────────────

describe('generateIdentityLut', () => {
  it('produces correct Float32Array size', () => {
    const lut = generateIdentityLut(8);
    // 8³ × 4 = 2048
    assert.equal(lut.length, 8 * 8 * 8 * 4);
    assert.ok(lut instanceof Float32Array);
  });

  it('identity LUT maps each voxel to itself', () => {
    const N = 8;
    const lut = generateIdentityLut(N);

    for (let b = 0; b < N; b++) {
      for (let g = 0; g < N; g++) {
        for (let r = 0; r < N; r++) {
          const idx = (b * N * N + g * N + r) * 4;
          const expectedR = r / (N - 1);
          const expectedG = g / (N - 1);
          const expectedB = b / (N - 1);

          assert.ok(
            Math.abs(lut[idx + 0] - expectedR) < 1e-6,
            `R[${r},${g},${b}]: ${lut[idx]} expected ${expectedR}`,
          );
          assert.ok(
            Math.abs(lut[idx + 1] - expectedG) < 1e-6,
            `G[${r},${g},${b}]: ${lut[idx + 1]} expected ${expectedG}`,
          );
          assert.ok(
            Math.abs(lut[idx + 2] - expectedB) < 1e-6,
            `B[${r},${g},${b}]: ${lut[idx + 2]} expected ${expectedB}`,
          );
          assert.equal(lut[idx + 3], 1.0, `alpha should be 1.0`);
        }
      }
    }
  });

  it('clamps size to [8, 65]', () => {
    const small = generateIdentityLut(3);
    assert.equal(small.length, 8 * 8 * 8 * 4); // clamped to 8

    const large = generateIdentityLut(100);
    assert.equal(large.length, 65 * 65 * 65 * 4); // clamped to 65
  });

  it('size=33 produces standard cube', () => {
    const lut = generateIdentityLut(33);
    assert.equal(lut.length, 33 * 33 * 33 * 4);

    // Check corners: (0,0,0) → black, (32,32,32) → white
    assert.ok(Math.abs(lut[0] - 0) < 1e-6, 'black corner R');
    assert.ok(Math.abs(lut[1] - 0) < 1e-6, 'black corner G');
    assert.ok(Math.abs(lut[2] - 0) < 1e-6, 'black corner B');

    const whiteIdx = (32 * 33 * 33 + 32 * 33 + 32) * 4;
    assert.ok(Math.abs(lut[whiteIdx + 0] - 1.0) < 1e-6, 'white corner R');
    assert.ok(Math.abs(lut[whiteIdx + 1] - 1.0) < 1e-6, 'white corner G');
    assert.ok(Math.abs(lut[whiteIdx + 2] - 1.0) < 1e-6, 'white corner B');
  });

  it('all values in [0, 1]', () => {
    const lut = generateIdentityLut(16);
    for (let i = 0; i < lut.length; i++) {
      assert.ok(lut[i] >= 0 && lut[i] <= 1, `lut[${i}]=${lut[i]} out of range`);
    }
  });
});

// ── softProofCacheKey ────────────────────────────────────────────────

describe('softProofCacheKey', () => {
  it('is deterministic (same spec → same key)', () => {
    const spec = { profileRef: 'srgb', size: 33, intent: 'perceptual' as const, bpc: true };
    const k1 = softProofCacheKey(spec);
    const k2 = softProofCacheKey(spec);
    assert.equal(k1, k2);
  });

  it('is a 64-char hex string (SHA-256)', () => {
    const key = softProofCacheKey({
      profileRef: 'p3', size: 33, intent: 'relative' as const, bpc: false,
    });
    assert.equal(key.length, 64);
    assert.ok(/^[0-9a-f]+$/.test(key), 'should be hex');
  });

  it('different profiles produce different keys', () => {
    const base = { size: 33, intent: 'perceptual' as const, bpc: true };
    const k1 = softProofCacheKey({ ...base, profileRef: 'srgb' });
    const k2 = softProofCacheKey({ ...base, profileRef: 'p3' });
    assert.notEqual(k1, k2);
  });

  it('different intents produce different keys', () => {
    const base = { profileRef: 'srgb', size: 33, bpc: true };
    const k1 = softProofCacheKey({ ...base, intent: 'perceptual' as const });
    const k2 = softProofCacheKey({ ...base, intent: 'absolute' as const });
    assert.notEqual(k1, k2);
  });

  it('different BPC produces different keys', () => {
    const base = { profileRef: 'srgb', size: 33, intent: 'perceptual' as const };
    const k1 = softProofCacheKey({ ...base, bpc: true });
    const k2 = softProofCacheKey({ ...base, bpc: false });
    assert.notEqual(k1, k2);
  });

  it('different sizes produce different keys', () => {
    const base = { profileRef: 'srgb', intent: 'perceptual' as const, bpc: true };
    const k1 = softProofCacheKey({ ...base, size: 17 });
    const k2 = softProofCacheKey({ ...base, size: 33 });
    assert.notEqual(k1, k2);
  });

  it('size clamping affects key (size=3 → 8)', () => {
    const base = { profileRef: 'srgb', intent: 'perceptual' as const, bpc: true };
    const k3 = softProofCacheKey({ ...base, size: 3 });
    const k8 = softProofCacheKey({ ...base, size: 8 });
    // size=3 clamps to 8, so keys should be equal
    assert.equal(k3, k8);
  });
});

// ── generateSoftProofLut (Sharp-based) ────────────────────────────────

describe('generateSoftProofLut', () => {
  it('produces correct output shape for sRGB profile', async () => {
    const result = await generateSoftProofLut({
      profileRef: 'srgb',
      size: 8,
      intent: 'perceptual',
      bpc: true,
    });

    assert.equal(result.size, 8);
    assert.equal(result.rgba.length, 8 * 8 * 8 * 4);
    assert.ok(result.rgba instanceof Float32Array);
    assert.equal(result.keyHash.length, 64);
  });

  it('sRGB→sRGB produces near-identity LUT', async () => {
    // sRGB output profile should produce an approximately identity LUT
    const result = await generateSoftProofLut({
      profileRef: 'srgb',
      size: 8,
      intent: 'perceptual',
      bpc: true,
    });

    const N = result.size;
    let maxDelta = 0;
    for (let b = 0; b < N; b++) {
      for (let g = 0; g < N; g++) {
        for (let r = 0; r < N; r++) {
          const idx = (b * N * N + g * N + r) * 4;
          const expectedR = r / (N - 1);
          const expectedG = g / (N - 1);
          const expectedB = b / (N - 1);

          const dR = Math.abs(result.rgba[idx + 0] - expectedR);
          const dG = Math.abs(result.rgba[idx + 1] - expectedG);
          const dB = Math.abs(result.rgba[idx + 2] - expectedB);
          maxDelta = Math.max(maxDelta, dR, dG, dB);

          assert.equal(result.rgba[idx + 3], 1.0, 'alpha should be 1.0');
        }
      }
    }

    // sRGB→sRGB should be nearly identity (allow for 8-bit rounding: 1/255 ≈ 0.004)
    assert.ok(
      maxDelta < 0.02,
      `sRGB→sRGB max delta ${maxDelta.toFixed(6)} exceeds tolerance`,
    );
  });

  it('all output values in [0, 1]', async () => {
    const result = await generateSoftProofLut({
      profileRef: 'srgb',
      size: 8,
      intent: 'perceptual',
      bpc: true,
    });

    for (let i = 0; i < result.rgba.length; i++) {
      assert.ok(
        result.rgba[i] >= 0 && result.rgba[i] <= 1,
        `rgba[${i}]=${result.rgba[i]} out of range`,
      );
    }
  });

  it('P3 profile produces different LUT than sRGB', async () => {
    const srgb = await generateSoftProofLut({
      profileRef: 'srgb',
      size: 8,
      intent: 'perceptual',
      bpc: true,
    });

    const p3 = await generateSoftProofLut({
      profileRef: 'p3',
      size: 8,
      intent: 'perceptual',
      bpc: true,
    });

    // At least some voxels should differ between sRGB and P3
    let diffCount = 0;
    for (let i = 0; i < srgb.rgba.length; i += 4) {
      if (Math.abs(srgb.rgba[i] - p3.rgba[i]) > 0.01 ||
          Math.abs(srgb.rgba[i + 1] - p3.rgba[i + 1]) > 0.01 ||
          Math.abs(srgb.rgba[i + 2] - p3.rgba[i + 2]) > 0.01) {
        diffCount++;
      }
    }
    assert.ok(diffCount > 0, 'P3 and sRGB LUTs should differ');
  });

  it('keyHash is deterministic', async () => {
    const spec = { profileRef: 'srgb', size: 8, intent: 'perceptual' as const, bpc: true };
    const r1 = await generateSoftProofLut(spec);
    const r2 = await generateSoftProofLut(spec);
    assert.equal(r1.keyHash, r2.keyHash);
  });

  it('keyHash matches softProofCacheKey', async () => {
    const spec = { profileRef: 'srgb', size: 8, intent: 'perceptual' as const, bpc: true };
    const result = await generateSoftProofLut(spec);
    const expected = softProofCacheKey(spec);
    assert.equal(result.keyHash, expected);
  });

  it('size is clamped to valid range', async () => {
    const result = await generateSoftProofLut({
      profileRef: 'srgb',
      size: 3, // should clamp to 8
      intent: 'perceptual',
      bpc: true,
    });
    assert.equal(result.size, 8);
    assert.equal(result.rgba.length, 8 * 8 * 8 * 4);
  });

  it('preserves neutral axis (grays stay gray)', async () => {
    const result = await generateSoftProofLut({
      profileRef: 'srgb',
      size: 8,
      intent: 'perceptual',
      bpc: true,
    });

    const N = result.size;
    // Check neutral axis: r=g=b should stay r=g=b (within rounding)
    for (let i = 0; i < N; i++) {
      const idx = (i * N * N + i * N + i) * 4;
      const r = result.rgba[idx + 0];
      const g = result.rgba[idx + 1];
      const b = result.rgba[idx + 2];

      // For sRGB→sRGB, neutrals should remain equal
      const maxSpread = Math.max(r, g, b) - Math.min(r, g, b);
      assert.ok(
        maxSpread < 0.02,
        `Neutral at ${i}: R=${r.toFixed(4)} G=${g.toFixed(4)} B=${b.toFixed(4)} spread=${maxSpread.toFixed(4)}`,
      );
    }
  });
});
