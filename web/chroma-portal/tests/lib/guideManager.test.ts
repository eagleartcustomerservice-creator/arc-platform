// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { GuideManager } from '../../lib/guides/GuideManager';

describe('GuideManager', () => {
  describe('guides CRUD', () => {
    it('adds a guide and returns it', () => {
      const mgr = new GuideManager();
      const guide = mgr.addGuide('vertical', 100);
      expect(guide.orientation).toBe('vertical');
      expect(guide.position).toBe(100);
      expect(mgr.getGuides()).toHaveLength(1);
    });

    it('assigns unique IDs', () => {
      const mgr = new GuideManager();
      const a = mgr.addGuide('horizontal', 50);
      const b = mgr.addGuide('vertical', 75);
      expect(a.id).not.toBe(b.id);
    });

    it('removes a guide by id', () => {
      const mgr = new GuideManager();
      const guide = mgr.addGuide('horizontal', 100);
      mgr.removeGuide(guide.id);
      expect(mgr.getGuides()).toHaveLength(0);
    });

    it('moves a guide', () => {
      const mgr = new GuideManager();
      const guide = mgr.addGuide('horizontal', 100);
      mgr.moveGuide(guide.id, 200);
      expect(mgr.getGuides()[0].position).toBe(200);
    });

    it('clears all guides', () => {
      const mgr = new GuideManager();
      mgr.addGuide('horizontal', 50);
      mgr.addGuide('vertical', 75);
      mgr.clearGuides();
      expect(mgr.getGuides()).toHaveLength(0);
    });
  });

  describe('toggles', () => {
    it('toggles rulers', () => {
      const mgr = new GuideManager();
      expect(mgr.rulersVisible).toBe(true);
      mgr.toggleRulers();
      expect(mgr.rulersVisible).toBe(false);
      mgr.toggleRulers();
      expect(mgr.rulersVisible).toBe(true);
    });

    it('toggles guides visibility', () => {
      const mgr = new GuideManager();
      mgr.toggleGuides();
      expect(mgr.guidesVisible).toBe(false);
    });

    it('toggles grid', () => {
      const mgr = new GuideManager();
      expect(mgr.grid.enabled).toBe(false);
      mgr.toggleGrid();
      expect(mgr.grid.enabled).toBe(true);
    });
  });

  describe('findSnapPoint', () => {
    it('returns unsnapped coordinates when snap is disabled', () => {
      const mgr = new GuideManager();
      mgr.snapEnabled = false;
      const result = mgr.findSnapPoint(50, 50, 1000, 1000);
      expect(result).toEqual({ x: 50, y: 50, snappedX: false, snappedY: false });
    });

    it('snaps to a vertical guide', () => {
      const mgr = new GuideManager();
      mgr.addGuide('vertical', 100);
      const result = mgr.findSnapPoint(102, 50, 1000, 1000);
      expect(result.x).toBe(100);
      expect(result.snappedX).toBe(true);
      expect(result.snappedY).toBe(false);
    });

    it('snaps to a horizontal guide', () => {
      const mgr = new GuideManager();
      mgr.addGuide('horizontal', 200);
      const result = mgr.findSnapPoint(50, 198, 1000, 1000);
      expect(result.y).toBe(200);
      expect(result.snappedY).toBe(true);
    });

    it('snaps to grid when enabled', () => {
      const mgr = new GuideManager();
      mgr.grid.enabled = true;
      mgr.grid.spacing = 50;
      const result = mgr.findSnapPoint(52, 101, 1000, 1000);
      expect(result.x).toBe(50);
      expect(result.y).toBe(100);
      expect(result.snappedX).toBe(true);
      expect(result.snappedY).toBe(true);
    });

    it('snaps to image edges', () => {
      const mgr = new GuideManager();
      const result = mgr.findSnapPoint(3, 997, 1000, 1000);
      expect(result.x).toBe(0);
      expect(result.snappedX).toBe(true);
      expect(result.y).toBe(1000);
      expect(result.snappedY).toBe(true);
    });

    it('snaps to image center', () => {
      const mgr = new GuideManager();
      const result = mgr.findSnapPoint(502, 498, 1000, 1000);
      expect(result.x).toBe(500);
      expect(result.y).toBe(500);
    });

    it('guide snap takes priority over grid snap', () => {
      const mgr = new GuideManager();
      mgr.grid.enabled = true;
      mgr.grid.spacing = 50;
      mgr.addGuide('vertical', 103);
      const result = mgr.findSnapPoint(102, 50, 1000, 1000);
      expect(result.x).toBe(103); // Guide, not grid (100)
    });
  });

  describe('getGridLines', () => {
    it('returns thirds grid', () => {
      const mgr = new GuideManager();
      mgr.setGridPreset('thirds');
      const lines = mgr.getGridLines(900, 600);
      expect(lines.horizontal).toEqual([200, 400]);
      expect(lines.vertical).toEqual([300, 600]);
    });

    it('returns center grid', () => {
      const mgr = new GuideManager();
      mgr.setGridPreset('center');
      const lines = mgr.getGridLines(1000, 800);
      expect(lines.horizontal).toEqual([400]);
      expect(lines.vertical).toEqual([500]);
    });

    it('returns golden ratio grid', () => {
      const mgr = new GuideManager();
      mgr.setGridPreset('golden');
      const lines = mgr.getGridLines(1000, 1000);
      expect(lines.horizontal).toHaveLength(2);
      expect(lines.vertical).toHaveLength(2);
      // Golden ratio ≈ 1.618
      expect(lines.horizontal[0]).toBeCloseTo(1000 / 1.618, 0);
    });

    it('returns custom spaced grid', () => {
      const mgr = new GuideManager();
      mgr.setGridPreset('custom');
      mgr.grid.spacing = 100;
      const lines = mgr.getGridLines(500, 300);
      expect(lines.vertical).toEqual([100, 200, 300, 400]);
      expect(lines.horizontal).toEqual([100, 200]);
    });
  });
});
