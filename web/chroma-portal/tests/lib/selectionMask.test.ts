// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { SelectionMask } from '../../lib/selection/SelectionMask';

describe('SelectionMask', () => {
  describe('constructor', () => {
    it('creates a mask of correct dimensions', () => {
      const mask = new SelectionMask(10, 20);
      expect(mask.width).toBe(10);
      expect(mask.height).toBe(20);
      expect(mask.data.length).toBe(200);
    });

    it('initializes all values to 0', () => {
      const mask = new SelectionMask(5, 5);
      for (let i = 0; i < mask.data.length; i++) {
        expect(mask.data[i]).toBe(0);
      }
    });
  });

  describe('get/set', () => {
    it('sets and retrieves a value', () => {
      const mask = new SelectionMask(10, 10);
      mask.set(3, 4, 0.75);
      expect(mask.get(3, 4)).toBeCloseTo(0.75);
    });

    it('clamps values to [0, 1]', () => {
      const mask = new SelectionMask(10, 10);
      mask.set(0, 0, 2.5);
      expect(mask.get(0, 0)).toBe(1);
      mask.set(0, 0, -0.5);
      expect(mask.get(0, 0)).toBe(0);
    });

    it('returns 0 for out-of-bounds get', () => {
      const mask = new SelectionMask(10, 10);
      expect(mask.get(-1, 0)).toBe(0);
      expect(mask.get(0, -1)).toBe(0);
      expect(mask.get(10, 0)).toBe(0);
      expect(mask.get(0, 10)).toBe(0);
    });

    it('ignores out-of-bounds set', () => {
      const mask = new SelectionMask(10, 10);
      mask.set(-1, 0, 1); // should not throw
      mask.set(10, 0, 1);
      expect(mask.get(-1, 0)).toBe(0);
    });
  });

  describe('fill', () => {
    it('fills all pixels with the given value', () => {
      const mask = new SelectionMask(5, 5);
      mask.fill(1);
      for (let i = 0; i < mask.data.length; i++) {
        expect(mask.data[i]).toBe(1);
      }
    });
  });

  describe('compose', () => {
    it('new mode replaces the mask', () => {
      const a = new SelectionMask(4, 4);
      a.fill(0.5);
      const b = new SelectionMask(4, 4);
      b.fill(0.8);
      a.compose(b, 'new');
      expect(a.get(0, 0)).toBeCloseTo(0.8);
    });

    it('add mode sums clamped to 1', () => {
      const a = new SelectionMask(4, 4);
      a.fill(0.6);
      const b = new SelectionMask(4, 4);
      b.fill(0.7);
      a.compose(b, 'add');
      expect(a.get(0, 0)).toBe(1);
    });

    it('add mode sums correctly below 1', () => {
      const a = new SelectionMask(4, 4);
      a.fill(0.3);
      const b = new SelectionMask(4, 4);
      b.fill(0.4);
      a.compose(b, 'add');
      expect(a.get(0, 0)).toBeCloseTo(0.7);
    });

    it('subtract mode subtracts clamped to 0', () => {
      const a = new SelectionMask(4, 4);
      a.fill(0.3);
      const b = new SelectionMask(4, 4);
      b.fill(0.5);
      a.compose(b, 'subtract');
      expect(a.get(0, 0)).toBe(0);
    });

    it('subtract mode subtracts correctly above 0', () => {
      const a = new SelectionMask(4, 4);
      a.fill(0.8);
      const b = new SelectionMask(4, 4);
      b.fill(0.3);
      a.compose(b, 'subtract');
      expect(a.get(0, 0)).toBeCloseTo(0.5);
    });

    it('intersect mode takes minimum', () => {
      const a = new SelectionMask(4, 4);
      a.fill(0.8);
      const b = new SelectionMask(4, 4);
      b.fill(0.3);
      a.compose(b, 'intersect');
      expect(a.get(0, 0)).toBeCloseTo(0.3);
    });
  });

  describe('invert', () => {
    it('inverts all values', () => {
      const mask = new SelectionMask(4, 4);
      mask.set(0, 0, 0.2);
      mask.set(1, 0, 0.8);
      mask.set(2, 0, 0);
      mask.set(3, 0, 1);
      mask.invert();
      expect(mask.get(0, 0)).toBeCloseTo(0.8);
      expect(mask.get(1, 0)).toBeCloseTo(0.2);
      expect(mask.get(2, 0)).toBeCloseTo(1);
      expect(mask.get(3, 0)).toBeCloseTo(0);
    });
  });

  describe('hasSelection', () => {
    it('returns false for empty mask', () => {
      const mask = new SelectionMask(4, 4);
      expect(mask.hasSelection()).toBe(false);
    });

    it('returns true when any pixel is selected', () => {
      const mask = new SelectionMask(4, 4);
      mask.set(2, 2, 0.1);
      expect(mask.hasSelection()).toBe(true);
    });
  });

  describe('getBounds', () => {
    it('returns null for empty mask', () => {
      const mask = new SelectionMask(10, 10);
      expect(mask.getBounds()).toBeNull();
    });

    it('returns correct bounding box for a single pixel', () => {
      const mask = new SelectionMask(10, 10);
      mask.set(5, 7, 1);
      expect(mask.getBounds()).toEqual({ x: 5, y: 7, w: 1, h: 1 });
    });

    it('returns correct bounding box for a region', () => {
      const mask = new SelectionMask(10, 10);
      mask.set(2, 3, 1);
      mask.set(6, 8, 1);
      expect(mask.getBounds()).toEqual({ x: 2, y: 3, w: 5, h: 6 });
    });
  });

  describe('clone', () => {
    it('creates an independent copy', () => {
      const mask = new SelectionMask(4, 4);
      mask.set(1, 1, 0.5);
      const copy = mask.clone();
      expect(copy.get(1, 1)).toBeCloseTo(0.5);

      // Mutating original does not affect clone
      mask.set(1, 1, 0);
      expect(copy.get(1, 1)).toBeCloseTo(0.5);
    });

    it('preserves dimensions', () => {
      const mask = new SelectionMask(7, 3);
      const copy = mask.clone();
      expect(copy.width).toBe(7);
      expect(copy.height).toBe(3);
    });
  });

  describe('feather', () => {
    it('does not change an empty mask', () => {
      const mask = new SelectionMask(10, 10);
      mask.feather(2);
      expect(mask.hasSelection()).toBe(false);
    });

    it('does not change a fully-selected mask', () => {
      const mask = new SelectionMask(10, 10);
      mask.fill(1);
      mask.feather(2);
      // Interior pixels should remain at ~1
      expect(mask.get(5, 5)).toBeCloseTo(1, 1);
    });

    it('blurs the edge of a selection', () => {
      const mask = new SelectionMask(20, 20);
      // Fill center 10x10
      for (let y = 5; y < 15; y++) {
        for (let x = 5; x < 15; x++) {
          mask.set(x, y, 1);
        }
      }
      mask.feather(2);
      // Center should still be ~1
      expect(mask.get(10, 10)).toBeCloseTo(1, 1);
      // Edge should be between 0 and 1
      const edgeVal = mask.get(5, 10);
      expect(edgeVal).toBeGreaterThan(0);
      expect(edgeVal).toBeLessThan(1);
    });

    it('radius 0 has no effect', () => {
      const mask = new SelectionMask(10, 10);
      mask.set(5, 5, 1);
      const before = mask.clone();
      mask.feather(0);
      for (let i = 0; i < mask.data.length; i++) {
        expect(mask.data[i]).toBeCloseTo(before.data[i], 5);
      }
    });
  });
});
