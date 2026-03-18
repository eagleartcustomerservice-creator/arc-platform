// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { Eyedropper } from '../../lib/color/Eyedropper';

function makePixels(width: number, height: number, r: number, g: number, b: number): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = r;
    data[i * 4 + 1] = g;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = 255;
  }
  return data;
}

describe('Eyedropper', () => {
  describe('activate/deactivate', () => {
    it('starts inactive', () => {
      const eye = new Eyedropper();
      expect(eye.isActive()).toBe(false);
    });

    it('activates and deactivates', () => {
      const eye = new Eyedropper();
      eye.activate();
      expect(eye.isActive()).toBe(true);
      eye.deactivate();
      expect(eye.isActive()).toBe(false);
    });
  });

  describe('sample', () => {
    it('returns correct hex for pure red', () => {
      const eye = new Eyedropper();
      const pixels = makePixels(4, 4, 255, 0, 0);
      const result = eye.sample(pixels, 4, 0, 0);
      expect(result.hex).toBe('#ff0000');
      expect(result.srgb.r).toBeCloseTo(1, 2);
      expect(result.srgb.g).toBeCloseTo(0, 2);
      expect(result.srgb.b).toBeCloseTo(0, 2);
    });

    it('returns correct hex for pure white', () => {
      const eye = new Eyedropper();
      const pixels = makePixels(4, 4, 255, 255, 255);
      const result = eye.sample(pixels, 4, 1, 1);
      expect(result.hex).toBe('#ffffff');
    });

    it('returns correct hex for pure black', () => {
      const eye = new Eyedropper();
      const pixels = makePixels(4, 4, 0, 0, 0);
      const result = eye.sample(pixels, 4, 0, 0);
      expect(result.hex).toBe('#000000');
    });

    it('computes Lab values for white', () => {
      const eye = new Eyedropper();
      const pixels = makePixels(4, 4, 255, 255, 255);
      const result = eye.sample(pixels, 4, 0, 0);
      // White in Lab should be L≈100, a≈0, b≈0
      expect(result.lab.l).toBeCloseTo(100, 0);
      expect(Math.abs(result.lab.a)).toBeLessThan(1);
      expect(Math.abs(result.lab.b)).toBeLessThan(2);
    });

    it('computes Lab values for black', () => {
      const eye = new Eyedropper();
      const pixels = makePixels(4, 4, 0, 0, 0);
      const result = eye.sample(pixels, 4, 0, 0);
      expect(result.lab.l).toBeCloseTo(0, 0);
    });

    it('computes HSB values for pure red', () => {
      const eye = new Eyedropper();
      const pixels = makePixels(4, 4, 255, 0, 0);
      const result = eye.sample(pixels, 4, 0, 0);
      expect(result.hsb.h).toBe(0);
      expect(result.hsb.s).toBe(100);
      expect(result.hsb.b).toBe(100);
    });

    it('computes HSB values for pure green', () => {
      const eye = new Eyedropper();
      const pixels = makePixels(4, 4, 0, 255, 0);
      const result = eye.sample(pixels, 4, 0, 0);
      expect(result.hsb.h).toBe(120);
      expect(result.hsb.s).toBe(100);
      expect(result.hsb.b).toBe(100);
    });

    it('computes HSB values for pure blue', () => {
      const eye = new Eyedropper();
      const pixels = makePixels(4, 4, 0, 0, 255);
      const result = eye.sample(pixels, 4, 0, 0);
      expect(result.hsb.h).toBe(240);
      expect(result.hsb.s).toBe(100);
      expect(result.hsb.b).toBe(100);
    });

    it('stores last sample', () => {
      const eye = new Eyedropper();
      expect(eye.getLastSample()).toBeNull();
      const pixels = makePixels(4, 4, 128, 128, 128);
      eye.sample(pixels, 4, 0, 0);
      expect(eye.getLastSample()).not.toBeNull();
      expect(eye.getLastSample()?.hex).toBe('#808080');
    });
  });
});
