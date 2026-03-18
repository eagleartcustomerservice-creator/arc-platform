import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const mod = await import('../../../dist-app/src/cms/kernel/lutFactoryHsl.js');
const {
  bakeHslLutRGBA8,
  hslLutObjectKey,
  sampleHslLut3dTrilinear,
  applyHslLutToRgb16,
  rgba8ToFloat32Lut3d,
  canonicalJsonStringify,
} = mod;

// ── Helpers ─────────────────────────────────────────────────────────────────

function near(a: number, b: number, eps = 1e-3): void {
  assert.ok(Math.abs(a - b) < eps, `${a} not near ${b} (eps=${eps})`);
}

function lutPixelAt(rgba: Buffer, size: number, r: number, g: number, b: number): [number, number, number] {
  const width = size * size;
  const x = r + g * size;
  const y = b;
  const idx = (y * width + x) * 4;
  return [rgba[idx] / 255, rgba[idx + 1] / 255, rgba[idx + 2] / 255];
}

// ── canonicalJsonStringify ──────────────────────────────────────────────────

describe('canonicalJsonStringify', () => {
  it('sorts object keys at all depths', () => {
    const a = canonicalJsonStringify({ z: 1, a: { y: 2, b: 3 } });
    const b = canonicalJsonStringify({ a: { b: 3, y: 2 }, z: 1 });
    assert.equal(a, b);
  });

  it('arrays preserve order', () => {
    const a = canonicalJsonStringify([1, 2, 3]);
    const b = canonicalJsonStringify([3, 2, 1]);
    assert.notEqual(a, b);
  });

  it('handles null and primitives', () => {
    assert.equal(canonicalJsonStringify(null), 'null');
    assert.equal(canonicalJsonStringify(42), '42');
    assert.equal(canonicalJsonStringify('hello'), '"hello"');
    assert.equal(canonicalJsonStringify(true), 'true');
  });
});

// ── bakeHslLutRGBA8 ────────────────────────────────────────────────────────

describe('bakeHslLutRGBA8', () => {
  it('returns correct structure', () => {
    const result = bakeHslLutRGBA8({ size: 9 });
    assert.equal(result.kind, 'hsl_lut_v1');
    assert.equal(result.size, 9);
    assert.equal(result.width, 9 * 9);  // size * size
    assert.equal(result.height, 9);      // size
    assert.equal(result.rgba.byteLength, 9 * 9 * 9 * 4);
    assert.match(result.paramsHash, /^[a-f0-9]{64}$/);
  });

  it('identity params produce identity LUT (no shifts)', () => {
    const size = 9;
    const result = bakeHslLutRGBA8({ size });

    // Check several grid points: output ≈ input
    for (let b = 0; b < size; b += 2) {
      for (let g = 0; g < size; g += 2) {
        for (let r = 0; r < size; r += 2) {
          const [outR, outG, outB] = lutPixelAt(result.rgba, size, r, g, b);
          // RGBA8 has ~1/255 quantization error
          near(outR, r / (size - 1), 2 / 255);
          near(outG, g / (size - 1), 2 / 255);
          near(outB, b / (size - 1), 2 / 255);
        }
      }
    }
  });

  it('global hue shift rotates colors', () => {
    const size = 17;
    const result = bakeHslLutRGBA8({ size, hue_shift_deg: 120 });

    // Pure red (size-1, 0, 0) with +120° shift → should become greenish
    const [outR, outG, outB] = lutPixelAt(result.rgba, size, size - 1, 0, 0);
    // Red→Green: expect green channel to dominate
    assert.ok(outG > outR, `Green should dominate after 120° shift: R=${outR} G=${outG}`);
    assert.ok(outG > outB, `Green should dominate: G=${outG} B=${outB}`);
  });

  it('per-range red saturation boost affects red hues only', () => {
    const size = 17;
    const result = bakeHslLutRGBA8({
      size,
      ranges: [{ name: 'reds', h0: 345, h1: 15, dh: 0, ds: 0.3, dl: 0 }],
    });

    // Red pixel (size-1, 0, 0): should have boosted saturation
    const [redR, redG, redB] = lutPixelAt(result.rgba, size, size - 1, 0, 0);
    // Identity red: (1, 0, 0). With sat boost, should stay vivid red.
    assert.ok(redR > 0.9, `Red channel should stay high: ${redR}`);

    // Green pixel (0, size-1, 0): should be unaffected (hue ~120°, outside 345–15)
    const [gR, gG, gB] = lutPixelAt(result.rgba, size, 0, size - 1, 0);
    near(gR, 0, 2 / 255);
    near(gG, 1.0, 2 / 255);
    near(gB, 0, 2 / 255);
  });

  it('hue range wrap (345→15) correctly targets reds', () => {
    const size = 17;
    const result = bakeHslLutRGBA8({
      size,
      ranges: [{ name: 'reds', h0: 345, h1: 15, dh: 30, ds: 0, dl: 0 }],
    });

    // Red pixel should have hue shifted by +30°
    const [outR, outG, outB] = lutPixelAt(result.rgba, size, size - 1, 0, 0);
    // Red shifted +30° → orangeish (some green component)
    assert.ok(outG > 0.1, `Green should increase for red→orange shift: ${outG}`);

    // Blue pixel (hue ~240°) should be unaffected
    const [bR, bG, bB] = lutPixelAt(result.rgba, size, 0, 0, size - 1);
    near(bR, 0, 2 / 255);
    near(bG, 0, 2 / 255);
    near(bB, 1.0, 2 / 255);
  });

  it('global sat_scale=0 produces grayscale LUT', () => {
    const size = 9;
    const result = bakeHslLutRGBA8({ size, sat_scale: 0 });

    // Check a saturated point: red (size-1, 0, 0)
    const [outR, outG, outB] = lutPixelAt(result.rgba, size, size - 1, 0, 0);
    // With zero saturation, all channels should be equal (gray)
    near(outR, outG, 2 / 255);
    near(outG, outB, 2 / 255);
  });

  it('clamps size to [8, 65]', () => {
    assert.equal(bakeHslLutRGBA8({ size: 3 }).size, 8);
    assert.equal(bakeHslLutRGBA8({ size: 100 }).size, 65);
  });

  it('default size is 33', () => {
    assert.equal(bakeHslLutRGBA8({}).size, 33);
  });
});

// ── Determinism ─────────────────────────────────────────────────────────────

describe('determinism', () => {
  it('same params produce identical RGBA8 bytes (100 iterations)', () => {
    const params = {
      size: 9,
      hue_shift_deg: 15,
      ranges: [{ h0: 0, h1: 30, dh: 10, ds: 0.1, dl: -0.05 }],
    };
    const reference = bakeHslLutRGBA8(params);

    for (let i = 0; i < 100; i++) {
      const trial = bakeHslLutRGBA8(params);
      assert.equal(trial.paramsHash, reference.paramsHash);
      assert.ok(trial.rgba.equals(reference.rgba), `RGBA mismatch on iteration ${i}`);
    }
  });

  it('different params produce different hash', () => {
    const a = bakeHslLutRGBA8({ hue_shift_deg: 10 });
    const b = bakeHslLutRGBA8({ hue_shift_deg: 20 });
    assert.notEqual(a.paramsHash, b.paramsHash);
  });
});

// ── hslLutObjectKey ─────────────────────────────────────────────────────────

describe('hslLutObjectKey', () => {
  it('produces expected format', () => {
    const key = hslLutObjectKey('abc123', 33);
    assert.equal(key, 'luts/adjust/hsl_v1/abc123_33.rgba8');
  });
});

// ── sampleHslLut3dTrilinear ─────────────────────────────────────────────────

describe('sampleHslLut3dTrilinear', () => {
  it('returns exact grid point values', () => {
    const size = 9;
    const { rgba } = bakeHslLutRGBA8({ size, hue_shift_deg: 30 });

    // Sample at exact grid point (4, 2, 6) → r=4/(size-1), g=2/(size-1), b=6/(size-1)
    const r = 4 / 8, g = 2 / 8, b = 6 / 8;
    const [outR, outG, outB] = sampleHslLut3dTrilinear(rgba, size, r, g, b);
    const [expR, expG, expB] = lutPixelAt(rgba, size, 4, 2, 6);

    near(outR, expR, 1 / 255);
    near(outG, expG, 1 / 255);
    near(outB, expB, 1 / 255);
  });

  it('identity LUT returns input unchanged', () => {
    const size = 33;
    const { rgba } = bakeHslLutRGBA8({ size });

    const r = 0.42, g = 0.77, b = 0.13;
    const [outR, outG, outB] = sampleHslLut3dTrilinear(rgba, size, r, g, b);
    // RGBA8 quantization + trilinear → ~2/255 tolerance
    near(outR, r, 3 / 255);
    near(outG, g, 3 / 255);
    near(outB, b, 3 / 255);
  });

  it('clamps out-of-range inputs', () => {
    const size = 9;
    const { rgba } = bakeHslLutRGBA8({ size });

    // Values at boundaries shouldn't crash
    const [r0, g0, b0] = sampleHslLut3dTrilinear(rgba, size, 0, 0, 0);
    assert.ok(r0 >= 0 && r0 <= 1);
    const [r1, g1, b1] = sampleHslLut3dTrilinear(rgba, size, 1, 1, 1);
    assert.ok(r1 >= 0 && r1 <= 1);
  });
});

// ── applyHslLutToRgb16 ─────────────────────────────────────────────────────

describe('applyHslLutToRgb16', () => {
  it('identity LUT preserves 16-bit pixel data', () => {
    const size = 33;
    const { rgba } = bakeHslLutRGBA8({ size });

    const buf = Buffer.alloc(2 * 2 * 3 * 2); // 4 pixels × 3 channels × 2 bytes
    const view = new Uint16Array(buf.buffer);
    view[0] = 32768; view[1] = 16384; view[2] = 49152;
    view[3] = 0;     view[4] = 65535; view[5] = 32768;
    view[6] = 65535; view[7] = 0;     view[8] = 0;
    view[9] = 10000; view[10] = 10000; view[11] = 10000;

    const original = new Uint16Array(view);
    applyHslLutToRgb16(buf, 2, 2, rgba, size);

    // RGBA8 quantization limits precision to ~256 out of 65536
    for (let i = 0; i < view.length; i++) {
      const diff = Math.abs(view[i] - original[i]);
      assert.ok(diff < 512, `Pixel value drift too large at index ${i}: ${diff}`);
    }
  });

  it('hue-shifted LUT modifies pixels', () => {
    const size = 33;
    const { rgba } = bakeHslLutRGBA8({ size, hue_shift_deg: 90 });

    // Red pixel
    const buf = Buffer.alloc(3 * 2);
    const view = new Uint16Array(buf.buffer);
    view[0] = 65535; view[1] = 0; view[2] = 0;

    applyHslLutToRgb16(buf, 1, 1, rgba, size);

    // After 90° shift, red should become greenish — green channel should increase
    assert.ok(view[1] > 10000, `Green should increase after 90° hue shift: ${view[1]}`);
  });
});

// ── rgba8ToFloat32Lut3d ─────────────────────────────────────────────────────

describe('rgba8ToFloat32Lut3d', () => {
  it('converts RGBA8 2D-packed to Float32 3D correctly', () => {
    const size = 9;
    const { rgba } = bakeHslLutRGBA8({ size, hue_shift_deg: 45 });
    const float32 = rgba8ToFloat32Lut3d(rgba, size);

    assert.equal(float32.length, size * size * size * 4);

    // Spot check: grid point (3, 5, 2) should match
    const [expR, expG, expB] = lutPixelAt(rgba, size, 3, 5, 2);
    const fIdx = (2 * size * size + 5 * size + 3) * 4;
    near(float32[fIdx], expR, 1 / 255);
    near(float32[fIdx + 1], expG, 1 / 255);
    near(float32[fIdx + 2], expB, 1 / 255);
    near(float32[fIdx + 3], 1.0, 1 / 255);
  });

  it('identity LUT has Float32 values near grid coordinates', () => {
    const size = 9;
    const { rgba } = bakeHslLutRGBA8({ size });
    const float32 = rgba8ToFloat32Lut3d(rgba, size);

    // Check grid point (4, 4, 4) — midpoint
    const fIdx = (4 * size * size + 4 * size + 4) * 4;
    near(float32[fIdx], 4 / 8, 2 / 255);      // r
    near(float32[fIdx + 1], 4 / 8, 2 / 255);  // g
    near(float32[fIdx + 2], 4 / 8, 2 / 255);  // b
  });
});

// ── Proof render integration ────────────────────────────────────────────────

describe('proof render hsl_lut_v1 integration', { skip: false }, () => {
  it('bake + apply round-trip modifies red pixels with hue shift', () => {
    const params = {
      size: 17,
      hue_shift_deg: 60,
      ranges: [],
    };
    const { rgba, size } = bakeHslLutRGBA8(params);

    // Create a 1×1 red pixel
    const buf = Buffer.alloc(3 * 2);
    const view = new Uint16Array(buf.buffer);
    view[0] = 65535; view[1] = 0; view[2] = 0; // pure red

    applyHslLutToRgb16(buf, 1, 1, rgba, size);

    // After +60° hue shift: red → yellow-ish (both R and G high)
    assert.ok(view[0] > 30000, `Red should stay high: ${view[0]}`);
    assert.ok(view[1] > 30000, `Green should increase for red→yellow: ${view[1]}`);
    assert.ok(view[2] < 10000, `Blue should stay low: ${view[2]}`);
  });

  it('bake + apply with red range dh=30 shifts only reds', () => {
    const params = {
      size: 33,
      ranges: [{ h0: 345, h1: 15, dh: 30, ds: 0, dl: 0 }],
    };
    const { rgba, size } = bakeHslLutRGBA8(params);

    // Red pixel
    const redBuf = Buffer.alloc(3 * 2);
    const redView = new Uint16Array(redBuf.buffer);
    redView[0] = 65535; redView[1] = 0; redView[2] = 0;
    applyHslLutToRgb16(redBuf, 1, 1, rgba, size);

    // Green pixel (should be unaffected)
    const greenBuf = Buffer.alloc(3 * 2);
    const greenView = new Uint16Array(greenBuf.buffer);
    greenView[0] = 0; greenView[1] = 65535; greenView[2] = 0;
    applyHslLutToRgb16(greenBuf, 1, 1, rgba, size);

    // Red should have shifted (green component increased)
    assert.ok(redView[1] > 5000, `Red pixel should shift: green=${redView[1]}`);

    // Green should be approximately unchanged
    assert.ok(greenView[0] < 2000, `Green pixel R should stay low: ${greenView[0]}`);
    assert.ok(greenView[1] > 60000, `Green pixel G should stay high: ${greenView[1]}`);
    assert.ok(greenView[2] < 2000, `Green pixel B should stay low: ${greenView[2]}`);
  });
});
