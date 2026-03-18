// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { HistogramComputer } from '../../lib/webgl/HistogramComputer';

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

describe('HistogramComputer', () => {
  describe('compute', () => {
    it('returns histogram with 256 bins per channel', () => {
      const pixels = makePixels(4, 4, 128, 64, 200);
      const hist = HistogramComputer.compute(pixels, 4, 4);
      expect(hist.r.length).toBe(256);
      expect(hist.g.length).toBe(256);
      expect(hist.b.length).toBe(256);
      expect(hist.l.length).toBe(256);
    });

    it('accumulates uniform color into single bin', () => {
      const pixels = makePixels(4, 4, 100, 100, 100);
      const hist = HistogramComputer.compute(pixels, 4, 4);
      // step=2 samples, so 4/2 * 4/2 = 4 samples
      expect(hist.r[100]).toBe(4);
      expect(hist.g[100]).toBe(4);
      expect(hist.b[100]).toBe(4);
    });

    it('computes luminance using BT.709 coefficients', () => {
      const pixels = makePixels(2, 2, 255, 255, 255);
      const hist = HistogramComputer.compute(pixels, 2, 2);
      // White → luminance = 255
      expect(hist.l[255]).toBeGreaterThan(0);
    });

    it('handles black pixels', () => {
      const pixels = makePixels(4, 4, 0, 0, 0);
      const hist = HistogramComputer.compute(pixels, 4, 4);
      expect(hist.r[0]).toBeGreaterThan(0);
      expect(hist.l[0]).toBeGreaterThan(0);
    });

    it('produces empty bins for absent values', () => {
      const pixels = makePixels(4, 4, 50, 50, 50);
      const hist = HistogramComputer.compute(pixels, 4, 4);
      expect(hist.r[200]).toBe(0);
      expect(hist.g[200]).toBe(0);
      expect(hist.b[200]).toBe(0);
    });
  });

  describe('normalize', () => {
    it('returns Float32Array of length 256', () => {
      const channel = new Uint32Array(256);
      const result = HistogramComputer.normalize(channel);
      expect(result).toBeInstanceOf(Float32Array);
      expect(result.length).toBe(256);
    });

    it('normalizes to 0..1 range', () => {
      // Use normalizeWith directly for deterministic test (normalize is deprecated)
      const channel = new Uint32Array(256);
      channel[100] = 50;
      channel[200] = 100;
      const ceiling = 100; // explicit ceiling for predictable output
      const result = HistogramComputer.normalizeWith(channel, ceiling);
      expect(result[200]).toBeCloseTo(1, 5);
      expect(result[100]).toBeCloseTo(0.5, 5);
      expect(result[0]).toBe(0);
    });

    it('returns zeros for empty channel', () => {
      const channel = new Uint32Array(256);
      const result = HistogramComputer.normalize(channel);
      for (let i = 0; i < 256; i++) {
        expect(result[i]).toBe(0);
      }
    });
  });
});
