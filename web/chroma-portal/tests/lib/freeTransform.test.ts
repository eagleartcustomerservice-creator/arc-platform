// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { FreeTransform } from '../../lib/transform/FreeTransform';

describe('FreeTransform', () => {
  describe('constructor', () => {
    it('initializes with correct position and size', () => {
      const ft = new FreeTransform(10, 20, 100, 50);
      expect(ft.state.x).toBe(10);
      expect(ft.state.y).toBe(20);
      expect(ft.state.width).toBe(100);
      expect(ft.state.height).toBe(50);
    });

    it('initializes with identity transform', () => {
      const ft = new FreeTransform(0, 0, 100, 100);
      expect(ft.state.rotation).toBe(0);
      expect(ft.state.scaleX).toBe(1);
      expect(ft.state.scaleY).toBe(1);
      expect(ft.state.skewX).toBe(0);
      expect(ft.state.skewY).toBe(0);
    });

    it('default anchor is center (0.5, 0.5)', () => {
      const ft = new FreeTransform(0, 0, 100, 100);
      expect(ft.state.anchorX).toBe(0.5);
      expect(ft.state.anchorY).toBe(0.5);
    });
  });

  describe('getMatrix', () => {
    it('returns a 6-element affine matrix', () => {
      const ft = new FreeTransform(0, 0, 100, 100);
      const m = ft.getMatrix();
      expect(m).toHaveLength(6);
    });

    it('identity transform produces near-identity matrix', () => {
      const ft = new FreeTransform(0, 0, 100, 100);
      const [a, b, c, d] = ft.getMatrix();
      expect(a).toBeCloseTo(1, 5);
      expect(b).toBeCloseTo(0, 5);
      expect(c).toBeCloseTo(0, 5);
      expect(d).toBeCloseTo(1, 5);
    });
  });

  describe('getHandles', () => {
    it('returns 8 handles', () => {
      const ft = new FreeTransform(10, 20, 100, 50);
      const handles = ft.getHandles();
      expect(handles).toHaveLength(8);
    });

    it('tl handle is at (x, y)', () => {
      const ft = new FreeTransform(10, 20, 100, 50);
      const tl = ft.getHandles().find((h) => h.handle === 'tl');
      expect(tl?.x).toBe(10);
      expect(tl?.y).toBe(20);
    });

    it('br handle is at (x+w, y+h)', () => {
      const ft = new FreeTransform(10, 20, 100, 50);
      const br = ft.getHandles().find((h) => h.handle === 'br');
      expect(br?.x).toBe(110);
      expect(br?.y).toBe(70);
    });

    it('tc handle is at (x+w/2, y)', () => {
      const ft = new FreeTransform(10, 20, 100, 50);
      const tc = ft.getHandles().find((h) => h.handle === 'tc');
      expect(tc?.x).toBe(60);
      expect(tc?.y).toBe(20);
    });
  });

  describe('drag operations', () => {
    it('body drag moves position', () => {
      const ft = new FreeTransform(10, 20, 100, 50);
      ft.startDrag('body', 0, 0);
      ft.updateDrag(30, 15, false);
      expect(ft.state.x).toBe(40);
      expect(ft.state.y).toBe(35);
      ft.endDrag();
      expect(ft.isActive()).toBe(false);
    });

    it('br handle resizes width and height', () => {
      const ft = new FreeTransform(0, 0, 100, 80);
      ft.startDrag('br', 100, 80);
      ft.updateDrag(150, 120, false);
      expect(ft.state.width).toBe(150);
      expect(ft.state.height).toBe(120);
    });

    it('br handle with shift constrains proportions', () => {
      const ft = new FreeTransform(0, 0, 100, 50);
      ft.startDrag('br', 100, 50);
      ft.updateDrag(150, 999, true);
      expect(ft.state.width).toBe(150);
      expect(ft.state.height).toBe(75); // 150 * (50/100)
    });

    it('mr handle only changes width', () => {
      const ft = new FreeTransform(0, 0, 100, 80);
      ft.startDrag('mr', 100, 40);
      ft.updateDrag(120, 50, false);
      expect(ft.state.width).toBe(120);
      expect(ft.state.height).toBe(80); // unchanged
    });

    it('bc handle only changes height', () => {
      const ft = new FreeTransform(0, 0, 100, 80);
      ft.startDrag('bc', 50, 80);
      ft.updateDrag(50, 100, false);
      expect(ft.state.height).toBe(100);
      expect(ft.state.width).toBe(100); // unchanged
    });

    it('width and height clamp to minimum 1', () => {
      const ft = new FreeTransform(0, 0, 100, 80);
      ft.startDrag('br', 100, 80);
      ft.updateDrag(-200, -200, false);
      expect(ft.state.width).toBeGreaterThanOrEqual(1);
      expect(ft.state.height).toBeGreaterThanOrEqual(1);
    });

    it('rotation with shift snaps to 15-degree increments', () => {
      const ft = new FreeTransform(0, 0, 100, 100);
      // Center is at (50, 50)
      ft.startDrag('rotate', 150, 50); // 0 degrees (right of center)
      ft.updateDrag(50, -50, true); // ~-45 degrees
      // Should snap to nearest 15-degree increment
      expect(Math.abs(ft.state.rotation % 15)).toBe(0);
    });
  });

  describe('setAnchor', () => {
    it('sets the reference point', () => {
      const ft = new FreeTransform(0, 0, 100, 100);
      ft.setAnchor(0, 0);
      expect(ft.state.anchorX).toBe(0);
      expect(ft.state.anchorY).toBe(0);
    });
  });
});
