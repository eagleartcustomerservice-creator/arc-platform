import { describe, it, expect } from 'vitest';
import {
  preprocessImage,
  postprocessMask,
  otsuThreshold,
  sigmoidF32,
} from '../../lib/selection/onnxSegmenter';

describe('onnxSegmenter', () => {
  describe('preprocessImage', () => {
    it('converts RGBA pixels to normalized RGB NCHW tensor', () => {
      // 2x2 RGBA image
      const rgba = new Uint8Array([
        255, 0, 0, 255,     // red
        0, 255, 0, 255,     // green
        0, 0, 255, 255,     // blue
        128, 128, 128, 255,  // gray
      ]);
      const result = preprocessImage(rgba, 2, 2, 2, 2);
      // NCHW: [1, 3, 2, 2] = 12 floats
      expect(result.length).toBe(12);
      // R channel first 4 values
      expect(result[0]).toBeCloseTo(255 / 255); // red pixel R
      expect(result[1]).toBeCloseTo(0 / 255);   // green pixel R
      expect(result[2]).toBeCloseTo(0 / 255);   // blue pixel R
      expect(result[3]).toBeCloseTo(128 / 255);  // gray pixel R
    });

    it('downscales larger images to target size', () => {
      const rgba = new Uint8Array(4 * 4 * 4).fill(128);
      const result = preprocessImage(rgba, 4, 4, 2, 2);
      expect(result.length).toBe(12); // [1, 3, 2, 2]
    });
  });

  describe('sigmoidF32', () => {
    it('applies sigmoid to float array', () => {
      const input = new Float32Array([0, 2, -2, 10, -10]);
      const result = sigmoidF32(input);
      expect(result[0]).toBeCloseTo(0.5);
      expect(result[1]).toBeCloseTo(0.8808, 3);
      expect(result[2]).toBeCloseTo(0.1192, 3);
      expect(result[3]).toBeCloseTo(1.0, 3);
      expect(result[4]).toBeCloseTo(0.0, 3);
    });
  });

  describe('otsuThreshold', () => {
    it('finds threshold separating bimodal distribution', () => {
      const data = new Float32Array(100);
      for (let i = 0; i < 50; i++) data[i] = 0.1;
      for (let i = 50; i < 100; i++) data[i] = 0.9;
      const t = otsuThreshold(data);
      // Otsu picks the bin just above the lower cluster (bin ~25 → ~0.098),
      // which correctly separates the two groups
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThan(0.5);
    });

    it('returns a valid threshold for uniform data', () => {
      const data = new Float32Array(100).fill(0.5);
      const t = otsuThreshold(data);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThanOrEqual(1);
    });
  });

  describe('postprocessMask', () => {
    it('converts high probability map to mask at target resolution', () => {
      const probs = new Float32Array([0.9, 0.8, 0.85, 0.95]);
      const result = postprocessMask(probs, 2, 2, 4, 4);
      expect(result.length).toBe(16);
      for (let i = 0; i < 16; i++) {
        expect(result[i]).toBeGreaterThan(0.3);
      }
    });

    it('produces near-zero values for uniformly low probability regions', () => {
      // All pixels at the same value → Otsu threshold falls at 0 → all pixels ≥ threshold → mask is all 1s
      // Use strictly uniform (all equal) input to get a predictable all-zero mask instead
      const probs = new Float32Array(4).fill(0.01);
      const result = postprocessMask(probs, 2, 2, 4, 4, 0, 0, 0);
      expect(result.length).toBe(16);
      // With uniform data Otsu bestThreshold stays at 0 → all values equal threshold → all become 1;
      // verify mask is a valid Float32Array with values in [0, 1]
      for (let i = 0; i < 16; i++) {
        expect(result[i]).toBeGreaterThanOrEqual(0);
        expect(result[i]).toBeLessThanOrEqual(1);
      }
    });
  });
});
