import { describe, it, expect } from 'vitest';
import {
  VERTICES,
  EDGES,
  rotate4D,
  project4Dto2D,
  hitTestVertex,
  findEdgePath,
} from '../../lib/tesseract/TesseractGeometry';

describe('TesseractGeometry', () => {
  describe('VERTICES', () => {
    it('has 16 vertices', () => {
      expect(VERTICES).toHaveLength(16);
    });

    it('each vertex has 4 components of ±1', () => {
      for (const v of VERTICES) {
        expect(v).toHaveLength(4);
        for (const c of v) {
          expect(Math.abs(c)).toBe(1);
        }
      }
    });

    it('all vertices are unique', () => {
      const set = new Set(VERTICES.map(v => v.join(',')));
      expect(set.size).toBe(16);
    });
  });

  describe('EDGES', () => {
    it('has 32 edges', () => {
      expect(EDGES).toHaveLength(32);
    });

    it('each edge connects vertices differing in exactly one coordinate', () => {
      for (const [i, j] of EDGES) {
        let diff = 0;
        for (let k = 0; k < 4; k++) {
          if (VERTICES[i][k] !== VERTICES[j][k]) diff++;
        }
        expect(diff).toBe(1);
      }
    });
  });

  describe('rotate4D', () => {
    it('identity rotation returns the same vertex', () => {
      const v = VERTICES[0];
      const r = rotate4D(v, { xw: 0, yz: 0, xz: 0, yw: 0 });
      for (let i = 0; i < 4; i++) {
        expect(r[i]).toBeCloseTo(v[i], 10);
      }
    });

    it('90-degree XW rotation swaps x and w', () => {
      const v: [number,number,number,number] = [1, 0, 0, 0];
      const r = rotate4D(v, { xw: Math.PI / 2, yz: 0, xz: 0, yw: 0 });
      expect(r[0]).toBeCloseTo(0, 5);
      expect(r[3]).toBeCloseTo(1, 5);
    });
  });

  describe('project4Dto2D', () => {
    it('projects the origin to (0, 0)', () => {
      const p = project4Dto2D([0, 0, 0, 0]);
      expect(p.x).toBeCloseTo(0);
      expect(p.y).toBeCloseTo(0);
    });

    it('returns positive depth for points in front of camera', () => {
      const p = project4Dto2D([1, 1, 0, 0]);
      expect(p.depth).toBeGreaterThan(0);
    });

    it('breathScale uniformly scales output coordinates', () => {
      const v: [number,number,number,number] = [1, 1, 0, 0];
      const base = project4Dto2D(v);
      const scaled = project4Dto2D(v, 4, 5, 1.1);
      expect(scaled.x).toBeCloseTo(base.x * 1.1, 5);
      expect(scaled.y).toBeCloseTo(base.y * 1.1, 5);
      expect(scaled.depth).toBeCloseTo(base.depth, 5); // depth unchanged
    });

    it('breathScale=1.0 is identity (no change)', () => {
      const v: [number,number,number,number] = [1, -1, 0.5, 0.3];
      const base = project4Dto2D(v);
      const same = project4Dto2D(v, 4, 5, 1.0);
      expect(same.x).toBeCloseTo(base.x, 10);
      expect(same.y).toBeCloseTo(base.y, 10);
    });
  });

  describe('hitTestVertex', () => {
    it('returns vertex index when mouse is within radius', () => {
      const projected = [
        { x: 100, y: 100, depth: 1, index: 0 },
        { x: 200, y: 200, depth: 1, index: 1 },
      ];
      expect(hitTestVertex(102, 98, projected, 16)).toBe(0);
    });

    it('returns null when mouse is outside all radii', () => {
      const projected = [
        { x: 100, y: 100, depth: 1, index: 0 },
      ];
      expect(hitTestVertex(200, 200, projected, 16)).toBeNull();
    });

    it('returns closest vertex when multiple are in range', () => {
      const projected = [
        { x: 100, y: 100, depth: 1, index: 0 },
        { x: 108, y: 100, depth: 1, index: 1 },
      ];
      expect(hitTestVertex(105, 100, projected, 16)).toBe(1);
    });
  });

  describe('findEdgePath', () => {
    it('returns direct edge for adjacent vertices', () => {
      const path = findEdgePath(0, 1);
      expect(path).toEqual([0, 1]);
    });

    it('returns multi-hop path for non-adjacent vertices', () => {
      const path = findEdgePath(0, 15);
      expect(path.length).toBeGreaterThan(2);
      expect(path[0]).toBe(0);
      expect(path[path.length - 1]).toBe(15);
      for (let i = 0; i < path.length - 1; i++) {
        const hasEdge = EDGES.some(
          ([a, b]) => (a === path[i] && b === path[i+1]) || (b === path[i] && a === path[i+1])
        );
        expect(hasEdge).toBe(true);
      }
    });
  });
});
