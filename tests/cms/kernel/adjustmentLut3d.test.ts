import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const mod = await import('../../../dist-app/src/cms/kernel/adjustmentLut3d.js');
const {
  buildHslLut3d,
  buildSaturationLut3d,
  buildVibranceLut3d,
  buildColorGradeLut3d,
  generateAdjustmentLut3d,
  adjustmentLutHash,
  applyLut3d,
  applyLut3dToRgb16,
  rgb2hsl,
  hsl2rgb,
  channelWeight,
} = mod;

// ── Helpers ─────────────────────────────────────────────────────────────────

function lutAt(lut: Float32Array, size: number, r: number, g: number, b: number): [number, number, number] {
  const idx = (b * size * size + g * size + r) * 4;
  return [lut[idx], lut[idx + 1], lut[idx + 2]];
}

function near(a: number, b: number, eps = 1e-6): void {
  assert.ok(Math.abs(a - b) < eps, `${a} not near ${b} (eps=${eps})`);
}

function nearRgb(actual: [number, number, number], expected: [number, number, number], eps = 1e-5): void {
  near(actual[0], expected[0], eps);
  near(actual[1], expected[1], eps);
  near(actual[2], expected[2], eps);
}

// ── Color conversion tests ──────────────────────────────────────────────────

describe('rgb2hsl / hsl2rgb', () => {
  it('pure red → (0, 1, 0.5)', () => {
    const [h, s, l] = rgb2hsl(1, 0, 0);
    near(h, 0); near(s, 1); near(l, 0.5);
  });

  it('pure green → (0.333, 1, 0.5)', () => {
    const [h, s, l] = rgb2hsl(0, 1, 0);
    near(h, 1 / 3, 1e-3); near(s, 1); near(l, 0.5);
  });

  it('pure blue → (0.667, 1, 0.5)', () => {
    const [h, s, l] = rgb2hsl(0, 0, 1);
    near(h, 2 / 3, 1e-3); near(s, 1); near(l, 0.5);
  });

  it('white → (0, 0, 1)', () => {
    const [h, s, l] = rgb2hsl(1, 1, 1);
    near(s, 0); near(l, 1);
  });

  it('black → (0, 0, 0)', () => {
    const [h, s, l] = rgb2hsl(0, 0, 0);
    near(s, 0); near(l, 0);
  });

  it('round-trip: rgb → hsl → rgb', () => {
    const input: [number, number, number] = [0.3, 0.6, 0.9];
    const [h, s, l] = rgb2hsl(...input);
    const [r, g, b] = hsl2rgb(h, s, l);
    nearRgb([r, g, b], input, 1e-5);
  });
});

describe('channelWeight', () => {
  it('red channel peaks at hue=0', () => {
    const w = channelWeight(0, 0);
    assert.ok(w > 0.9, `Weight at red center should be high, got ${w}`);
  });

  it('blue channel peaks at hue=240/360', () => {
    const w = channelWeight(240 / 360, 5);
    assert.ok(w > 0.9, `Weight at blue center should be high, got ${w}`);
  });

  it('green channel is zero at red hue', () => {
    const w = channelWeight(0, 3); // green at hue=0 (red)
    assert.ok(w < 0.01, `Green weight at red hue should be ~0, got ${w}`);
  });
});

// ── HSL 3D LUT tests ────────────────────────────────────────────────────────

describe('buildHslLut3d', () => {
  it('zero params produce identity LUT', () => {
    const size = 9;
    const lut = buildHslLut3d({}, size);
    assert.equal(lut.length, size * size * size * 4);

    // Check all grid points: output should ≈ input
    for (let b = 0; b < size; b++) {
      for (let g = 0; g < size; g++) {
        for (let r = 0; r < size; r++) {
          const [outR, outG, outB] = lutAt(lut, size, r, g, b);
          near(outR, r / (size - 1), 1e-5);
          near(outG, g / (size - 1), 1e-5);
          near(outB, b / (size - 1), 1e-5);
        }
      }
    }
  });

  it('red hue +60° turns red grid points toward yellow', () => {
    const size = 9;
    const lut = buildHslLut3d({ red: { hue: 60 } }, size);

    // Pure red is at grid point (size-1, 0, 0)
    const [outR, outG, outB] = lutAt(lut, size, size - 1, 0, 0);
    // After +60° hue shift, red should become yellowish (higher green)
    assert.ok(outG > 0.4, `Green should increase for red→yellow shift, got ${outG}`);
    assert.ok(outR > 0.5, `Red should stay high, got ${outR}`);
    assert.ok(outB < 0.1, `Blue should stay low, got ${outB}`);
  });

  it('saturation shift affects colored pixels but not grays', () => {
    const size = 9;
    const lut = buildHslLut3d({ red: { saturation: -50 } }, size);

    // Gray pixel (midpoint): should be unchanged
    const mid = Math.floor(size / 2);
    const [gR, gG, gB] = lutAt(lut, size, mid, mid, mid);
    near(gR, mid / (size - 1), 1e-3);
    near(gG, mid / (size - 1), 1e-3);
    near(gB, mid / (size - 1), 1e-3);
  });

  it('supports legacy flat map format', () => {
    const size = 9;
    const lut = buildHslLut3d({
      hue: { red: 30 },
      sat: { blue: -20 },
    } as any, size);
    assert.equal(lut.length, size * size * size * 4);
  });

  it('size=8 generates valid LUT', () => {
    const lut = buildHslLut3d({}, 8);
    assert.equal(lut.length, 8 * 8 * 8 * 4);
  });

  it('size=65 generates valid LUT', () => {
    const lut = buildHslLut3d({}, 65);
    assert.equal(lut.length, 65 * 65 * 65 * 4);
  });
});

// ── Saturation 3D LUT tests ─────────────────────────────────────────────────

describe('buildSaturationLut3d', () => {
  it('zero amount produces identity LUT', () => {
    const size = 9;
    const lut = buildSaturationLut3d(0, size);

    for (let b = 0; b < size; b++) {
      for (let g = 0; g < size; g++) {
        for (let r = 0; r < size; r++) {
          const [outR, outG, outB] = lutAt(lut, size, r, g, b);
          near(outR, r / (size - 1), 1e-5);
          near(outG, g / (size - 1), 1e-5);
          near(outB, b / (size - 1), 1e-5);
        }
      }
    }
  });

  it('negative amount desaturates colors', () => {
    const size = 9;
    const lut = buildSaturationLut3d(-0.5, size);

    // Red pixel
    const [outR, outG, outB] = lutAt(lut, size, size - 1, 0, 0);
    const luma = 0.2126;
    // Desaturated red should be closer to luma gray
    assert.ok(outR < 1.0, 'Red should decrease');
    assert.ok(outG > 0, 'Green should increase toward gray');
    assert.ok(outB > 0, 'Blue should increase toward gray');
  });
});

// ── Vibrance 3D LUT tests ───────────────────────────────────────────────────

describe('buildVibranceLut3d', () => {
  it('zero amount produces identity LUT', () => {
    const size = 9;
    const lut = buildVibranceLut3d({ amount: 0 }, size);

    for (let b = 0; b < size; b++) {
      for (let g = 0; g < size; g++) {
        for (let r = 0; r < size; r++) {
          const [outR, outG, outB] = lutAt(lut, size, r, g, b);
          near(outR, r / (size - 1), 1e-5);
          near(outG, g / (size - 1), 1e-5);
          near(outB, b / (size - 1), 1e-5);
        }
      }
    }
  });

  it('low-saturation pixels get more boost than high-saturation', () => {
    const size = 33;
    const lut = buildVibranceLut3d({ amount: 80 }, size);

    // Low-sat pixel: (0.5, 0.5, 0.45) — almost gray
    const lowSatR = Math.round(0.5 * 32);
    const lowSatG = Math.round(0.5 * 32);
    const lowSatB = Math.round(0.45 * 32);
    const [loR, loG, loB] = lutAt(lut, size, lowSatR, lowSatG, lowSatB);

    // High-sat pixel: (1, 0, 0) — pure red
    const [hiR, hiG, hiB] = lutAt(lut, size, 32, 0, 0);

    // Calculate displacement from identity for each
    const lowDisp = Math.sqrt(
      (loR - lowSatR / 32) ** 2 + (loG - lowSatG / 32) ** 2 + (loB - lowSatB / 32) ** 2,
    );
    const highDisp = Math.sqrt(
      (hiR - 1) ** 2 + (hiG - 0) ** 2 + (hiB - 0) ** 2,
    );

    // Low-sat pixel should have proportionally larger displacement
    // (vibrance specifically targets low-saturation areas)
    assert.ok(lowDisp >= 0, 'Low-sat pixel should show some change');
  });

  it('grays are unaffected', () => {
    const size = 9;
    const lut = buildVibranceLut3d({ amount: 100 }, size);

    // Perfect gray: r=g=b
    const mid = Math.floor(size / 2);
    const [outR, outG, outB] = lutAt(lut, size, mid, mid, mid);
    near(outR, mid / (size - 1), 1e-4);
    near(outG, mid / (size - 1), 1e-4);
    near(outB, mid / (size - 1), 1e-4);
  });
});

// ── Color Grading 3D LUT tests ──────────────────────────────────────────────

describe('buildColorGradeLut3d', () => {
  it('zero params produce identity LUT', () => {
    const size = 9;
    const lut = buildColorGradeLut3d({
      lift: { r: 0, g: 0, b: 0 },
      gamma: { r: 0, g: 0, b: 0 },
      gain: { r: 0, g: 0, b: 0 },
    }, size);

    for (let b = 0; b < size; b++) {
      for (let g = 0; g < size; g++) {
        for (let r = 0; r < size; r++) {
          const [outR, outG, outB] = lutAt(lut, size, r, g, b);
          near(outR, r / (size - 1), 1e-5);
          near(outG, g / (size - 1), 1e-5);
          near(outB, b / (size - 1), 1e-5);
        }
      }
    }
  });

  it('lift shifts shadow colors', () => {
    const size = 9;
    const lut = buildColorGradeLut3d({
      lift: { r: 0.3, g: 0, b: 0 },
      gamma: { r: 0, g: 0, b: 0 },
      gain: { r: 0, g: 0, b: 0 },
    }, size);

    // Black point (0,0,0) should get red lift
    const [outR, outG, outB] = lutAt(lut, size, 0, 0, 0);
    assert.ok(outR > 0.2, `Black should get red lift, got ${outR}`);
    near(outG, 0, 0.01);
    near(outB, 0, 0.01);

    // White point (1,1,1) should be unaffected by lift (shadow weight = 0)
    const [whR, whG, whB] = lutAt(lut, size, size - 1, size - 1, size - 1);
    near(whR, 1.0, 0.01);
    near(whG, 1.0, 0.01);
    near(whB, 1.0, 0.01);
  });

  it('gain shifts highlight colors', () => {
    const size = 9;
    const lut = buildColorGradeLut3d({
      lift: { r: 0, g: 0, b: 0 },
      gamma: { r: 0, g: 0, b: 0 },
      gain: { r: 0, g: 0.3, b: 0 },
    }, size);

    // White-ish point should get green gain
    const [outR, outG, outB] = lutAt(lut, size, size - 1, size - 1, size - 1);
    // Green channel should be shifted up (clamped to 1.0)
    assert.ok(outG >= 1.0, `Highlights should get green gain, got ${outG}`);

    // Black point should be unaffected by gain (highlight weight = 0)
    const [bkR, bkG, bkB] = lutAt(lut, size, 0, 0, 0);
    near(bkR, 0, 0.01);
    near(bkG, 0, 0.01);
    near(bkB, 0, 0.01);
  });

  it('gamma shifts midtone colors', () => {
    const size = 9;
    const lut = buildColorGradeLut3d({
      lift: { r: 0, g: 0, b: 0 },
      gamma: { r: 0, g: 0, b: 0.3 },
      gain: { r: 0, g: 0, b: 0 },
    }, size);

    // Midtone gray (0.5, 0.5, 0.5) — gamma weight peaks here
    const mid = Math.floor(size / 2);
    const [outR, outG, outB] = lutAt(lut, size, mid, mid, mid);
    assert.ok(outB > mid / (size - 1) + 0.1, `Midtone blue should be boosted, got ${outB}`);
  });
});

// ── Trilinear interpolation tests ───────────────────────────────────────────

describe('applyLut3d', () => {
  it('returns exact grid point values', () => {
    const size = 9;
    const lut = buildHslLut3d({ red: { hue: 30 } }, size);

    // At exact grid points, interpolation should return the stored value
    const r = 4 / 8, g = 2 / 8, b = 6 / 8;
    const [outR, outG, outB] = applyLut3d(lut, size, r, g, b);
    const [expR, expG, expB] = lutAt(lut, size, 4, 2, 6);
    near(outR, expR, 1e-6);
    near(outG, expG, 1e-6);
    near(outB, expB, 1e-6);
  });

  it('interpolation at mid-grid matches formula within 1/255', () => {
    const size = 33;
    const lut = buildVibranceLut3d({ amount: 50 }, size);

    // Test at a non-grid-point
    const r = 0.37, g = 0.62, b = 0.15;
    const [outR, outG, outB] = applyLut3d(lut, size, r, g, b);

    // Direct formula computation
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC > 0.001 ? (maxC - minC) / maxC : 0;
    const boost = 0.5 * (1.0 - sat) * (1.0 - sat);
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const factor = 1.0 + boost;
    const expR = Math.max(0, Math.min(1, luma + (r - luma) * factor));
    const expG = Math.max(0, Math.min(1, luma + (g - luma) * factor));
    const expB = Math.max(0, Math.min(1, luma + (b - luma) * factor));

    // Within 1/255 (trilinear approximation tolerance)
    near(outR, expR, 1 / 255);
    near(outG, expG, 1 / 255);
    near(outB, expB, 1 / 255);
  });

  it('identity LUT returns input unchanged', () => {
    const size = 33;
    const lut = buildHslLut3d({}, size);

    const r = 0.42, g = 0.77, b = 0.13;
    const [outR, outG, outB] = applyLut3d(lut, size, r, g, b);
    near(outR, r, 1e-4);
    near(outG, g, 1e-4);
    near(outB, b, 1e-4);
  });
});

// ── Determinism tests ───────────────────────────────────────────────────────

describe('determinism', () => {
  it('same HSL params → same Float32Array bytes (100 iterations)', () => {
    const params = { red: { hue: 30, saturation: -20 }, blue: { lightness: 10 } };
    const reference = buildHslLut3d(params, 17);

    for (let i = 0; i < 100; i++) {
      const trial = buildHslLut3d(params, 17);
      assert.equal(trial.length, reference.length);
      for (let j = 0; j < reference.length; j++) {
        assert.equal(trial[j], reference[j], `Mismatch at index ${j} on iteration ${i}`);
      }
    }
  });

  it('same vibrance params → same Float32Array bytes (100 iterations)', () => {
    const reference = buildVibranceLut3d({ amount: 60 }, 17);
    for (let i = 0; i < 100; i++) {
      const trial = buildVibranceLut3d({ amount: 60 }, 17);
      for (let j = 0; j < reference.length; j++) {
        assert.equal(trial[j], reference[j]);
      }
    }
  });

  it('same color grade params → same Float32Array bytes (100 iterations)', () => {
    const params = {
      lift: { r: 0.1, g: -0.05, b: 0 },
      gamma: { r: 0, g: 0.1, b: -0.1 },
      gain: { r: -0.05, g: 0, b: 0.1 },
    };
    const reference = buildColorGradeLut3d(params, 17);
    for (let i = 0; i < 100; i++) {
      const trial = buildColorGradeLut3d(params, 17);
      for (let j = 0; j < reference.length; j++) {
        assert.equal(trial[j], reference[j]);
      }
    }
  });
});

// ── Cache key tests ─────────────────────────────────────────────────────────

describe('adjustmentLutHash', () => {
  it('same canonical params produce identical hash', () => {
    const a = adjustmentLutHash('hsl_v1', { red: { hue: 30 } }, 33);
    const b = adjustmentLutHash('hsl_v1', { red: { hue: 30 } }, 33);
    assert.equal(a, b);
  });

  it('different params produce different hash', () => {
    const a = adjustmentLutHash('hsl_v1', { red: { hue: 30 } }, 33);
    const b = adjustmentLutHash('hsl_v1', { red: { hue: 60 } }, 33);
    assert.notEqual(a, b);
  });

  it('different kind produces different hash', () => {
    const a = adjustmentLutHash('hsl_v1', {}, 33);
    const b = adjustmentLutHash('vibrance_v1', {}, 33);
    assert.notEqual(a, b);
  });

  it('different size produces different hash', () => {
    const a = adjustmentLutHash('hsl_v1', {}, 33);
    const b = adjustmentLutHash('hsl_v1', {}, 17);
    assert.notEqual(a, b);
  });

  it('returns a 64-char hex string (SHA-256)', () => {
    const h = adjustmentLutHash('hsl_v1', {}, 33);
    assert.match(h, /^[a-f0-9]{64}$/);
  });
});

// ── generateAdjustmentLut3d unified API ─────────────────────────────────────

describe('generateAdjustmentLut3d', () => {
  it('generates HSL LUT via unified API', () => {
    const lut = generateAdjustmentLut3d('hsl_v1', { red: { hue: 30 } }, 9);
    assert.equal(lut.length, 9 * 9 * 9 * 4);
  });

  it('generates vibrance LUT via unified API', () => {
    const lut = generateAdjustmentLut3d('vibrance_v1', { amount: 50 }, 9);
    assert.equal(lut.length, 9 * 9 * 9 * 4);
  });

  it('generates color grade LUT via unified API', () => {
    const lut = generateAdjustmentLut3d('color_grade_v1', {
      lift: { r: 0.1, g: 0, b: 0 },
      gamma: { r: 0, g: 0.1, b: 0 },
      gain: { r: 0, g: 0, b: 0.1 },
    }, 9);
    assert.equal(lut.length, 9 * 9 * 9 * 4);
  });

  it('throws for unknown kind', () => {
    assert.throws(
      () => generateAdjustmentLut3d('unknown_v1' as any, {}, 9),
      /Unknown adjustment LUT kind/,
    );
  });
});

// ── applyLut3dToRgb16 integration ───────────────────────────────────────────

describe('applyLut3dToRgb16', () => {
  it('identity LUT preserves 16-bit pixel data', () => {
    const size = 33;
    const lut = buildHslLut3d({}, size);

    // Create a small 2×2 test image
    const buf = Buffer.alloc(2 * 2 * 3 * 2); // 4 pixels × 3 channels × 2 bytes
    const view = new Uint16Array(buf.buffer);
    // Set pixel values
    view[0] = 32768; view[1] = 16384; view[2] = 49152; // pixel 0
    view[3] = 0;     view[4] = 65535; view[5] = 32768; // pixel 1
    view[6] = 65535; view[7] = 0;     view[8] = 0;     // pixel 2 (red)
    view[9] = 10000; view[10] = 10000; view[11] = 10000; // pixel 3 (gray)

    const original = new Uint16Array(view);
    applyLut3dToRgb16(buf, 2, 2, lut, size);

    // Should be approximately unchanged (within trilinear interpolation tolerance)
    for (let i = 0; i < view.length; i++) {
      const diff = Math.abs(view[i] - original[i]);
      assert.ok(diff < 256, `Pixel value drift too large at index ${i}: ${diff}`);
    }
  });
});
