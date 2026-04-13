// web/chroma-engine/tests/AdjustmentRenderer.test.ts
import { describe, it } from 'vitest';
import { expect } from 'vitest';
import {
  AdjustmentRenderer,
  applyLevelsCpu,
  applyHueSatCpu,
  applyBrightnessContrastCpu,
  ADJUSTMENT_DEFAULTS,
  interpolateCurveLUT,
  type LevelsParams,
  type HueSatParams,
  type BrightnessContrastParams,
} from '../src/AdjustmentRenderer';

// CPU fallback functions are used in tests (no WebGL in jsdom).
// They mirror the GLSL shader logic exactly so tests validate the math.

describe('AdjustmentRenderer CPU fallbacks', () => {
  it('applyLevelsCpu clamps white point — full white stays white', () => {
    const px = new Uint8ClampedArray([255, 255, 255, 255]);
    applyLevelsCpu(px, { blackPoint: 0, whitePoint: 255, gamma: 1.0 });
    expect(px[0]).toBe(255);
  });

  it('applyLevelsCpu raises black point — mid-grey darkens', () => {
    const px = new Uint8ClampedArray([128, 128, 128, 255]);
    applyLevelsCpu(px, { blackPoint: 64, whitePoint: 255, gamma: 1.0 });
    // value 128 with blackPoint=64, whitePoint=255: (128-64)/(255-64) = 64/191 ≈ 0.335 → ~85
    expect(px[0]).toBeGreaterThan(50);
    expect(px[0]).toBeLessThan(120);
  });

  it('applyLevelsCpu full black stays black regardless of blackPoint', () => {
    const px = new Uint8ClampedArray([0, 0, 0, 255]);
    applyLevelsCpu(px, { blackPoint: 20, whitePoint: 240, gamma: 1.0 });
    expect(px[0]).toBe(0);
  });

  it('applyHueSatCpu hue shift: 180deg shift changes red to cyan', () => {
    // red pixel
    const px = new Uint8ClampedArray([255, 0, 0, 255]);
    applyHueSatCpu(px, { hue: 180, saturation: 0, lightness: 0 });
    expect(px[2]).toBeGreaterThan(180); // blue/cyan channel high
    expect(px[0]).toBeLessThan(100);     // red channel low
  });

  it('applyHueSatCpu saturation: 0 desaturates to grey', () => {
    const px = new Uint8ClampedArray([255, 0, 0, 255]);
    applyHueSatCpu(px, { hue: 0, saturation: -100, lightness: 0 });
    // fully desaturated red (luma ≈ 0.299*255 ≈ 76)
    expect(px[0]).toBe(px[1]);
    expect(px[1]).toBe(px[2]);
  });

  it('applyBrightnessContrastCpu brightness +50 brightens mid-grey', () => {
    const px = new Uint8ClampedArray([128, 128, 128, 255]);
    applyBrightnessContrastCpu(px, { brightness: 50, contrast: 0 });
    expect(px[0]).toBeGreaterThan(128);
  });

  it('AdjustmentRenderer constructs type mapping without throwing', () => {
    const r = new AdjustmentRenderer();
    expect(r.getAvailableTypes()).toContain('levels');
    expect(r.getAvailableTypes()).toContain('hue_sat');
  });
});

describe('ADJUSTMENT_DEFAULTS', () => {
  it('has an identity entry for every AdjustmentType', () => {
    expect(ADJUSTMENT_DEFAULTS.levels).toEqual({ blackPoint: 0, whitePoint: 255, gamma: 1.0, outputBlack: 0, outputWhite: 255 });
    expect(ADJUSTMENT_DEFAULTS.hue_sat).toEqual({ hue: 0, saturation: 0, lightness: 0 });
    expect(ADJUSTMENT_DEFAULTS.brightness_contrast).toEqual({ brightness: 0, contrast: 0 });
    expect(ADJUSTMENT_DEFAULTS.color_balance).toEqual({
      shadows: [0, 0, 0], midtones: [0, 0, 0], highlights: [0, 0, 0],
    });
    expect(ADJUSTMENT_DEFAULTS.vibrance).toEqual({ vibrance: 0, saturation: 0 });
    expect(ADJUSTMENT_DEFAULTS.curves).toEqual({
      composite: [[0,0],[255,255]], r: [[0,0],[255,255]],
      g: [[0,0],[255,255]], b: [[0,0],[255,255]],
    });
  });
});

describe('AdjustmentRenderer.applyGpu', () => {
  it('does not throw when called without an engine (test env)', () => {
    const r = new AdjustmentRenderer(); // no engine
    expect(() => r.applyGpu(
      null as any, null as any,
      'hue_sat', { hue: 0, saturation: 0, lightness: 0 },
    )).not.toThrow();
  });
});

describe('interpolateCurveLUT', () => {
  it('identity curve: [[0,0],[255,255]] produces lut[i] === i for all i', () => {
    const lut = interpolateCurveLUT([[0, 0], [255, 255]]);
    expect(lut.length).toBe(256);
    for (let i = 0; i < 256; i++) {
      expect(lut[i]).toBe(i);
    }
  });

  it('empty points: produces identity lut', () => {
    const lut = interpolateCurveLUT([]);
    for (let i = 0; i < 256; i++) expect(lut[i]).toBe(i);
  });

  it('single point at 128,0 clamps below and extrapolates', () => {
    const lut = interpolateCurveLUT([[128, 0]]);
    // Only one point — all values clamp to that output
    for (let i = 0; i < 256; i++) expect(lut[i]).toBe(0);
  });

  it('two-point invert curve [[0,255],[255,0]] produces lut[i] === 255-i', () => {
    const lut = interpolateCurveLUT([[0, 255], [255, 0]]);
    expect(lut[0]).toBe(255);
    expect(lut[255]).toBe(0);
    expect(lut[128]).toBeCloseTo(127, 0);
  });

  it('midpoint boost [[0,0],[128,200],[255,255]] brightens midtones', () => {
    const lut = interpolateCurveLUT([[0, 0], [128, 200], [255, 255]]);
    expect(lut[0]).toBe(0);
    expect(lut[128]).toBe(200);
    expect(lut[255]).toBe(255);
    // Midtone (64) should be brighter than identity
    expect(lut[64]).toBeGreaterThan(64);
  });

  it('all values clamped to 0-255 range', () => {
    const lut = interpolateCurveLUT([[0, 0], [255, 255]]);
    for (const v of lut) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(255);
    }
  });
});
