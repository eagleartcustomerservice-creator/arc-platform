import { describe, it, expect } from 'vitest';
import {
  VERTICES,
  EDGES,
  rotate3D,
  project3Dto2D,
  hitTestVertex,
  findEdgePath,
} from '../../lib/tesseract/DodecahedronGeometry';

describe('DodecahedronGeometry', () => {
  describe('VERTICES', () => {
    it('has 30 vertices (icosidodecahedron)', () => {
      expect(VERTICES).toHaveLength(30);
    });

    it('all vertices are at equal distance from origin (unit sphere)', () => {
      const r0 = Math.sqrt(VERTICES[0][0] ** 2 + VERTICES[0][1] ** 2 + VERTICES[0][2] ** 2);
      for (const v of VERTICES) {
        const r = Math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2);
        expect(r).toBeCloseTo(r0, 8);
      }
    });

    it('all vertices are unique', () => {
      const set = new Set(VERTICES.map(v => v.map(c => c.toFixed(10)).join(',')));
      expect(set.size).toBe(30);
    });
  });

  describe('EDGES', () => {
    it('has 60 edges (icosidodecahedron)', () => {
      expect(EDGES).toHaveLength(60);
    });

    it('all edges have equal length', () => {
      const lengths = EDGES.map(([i, j]) => {
        const [ax, ay, az] = VERTICES[i];
        const [bx, by, bz] = VERTICES[j];
        return Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2 + (az - bz) ** 2);
      });
      const base = lengths[0];
      for (const len of lengths) {
        expect(len).toBeCloseTo(base, 8);
      }
    });

    it('each vertex has exactly 4 edges (icosidodecahedron is 4-regular)', () => {
      const degree = new Array(30).fill(0);
      for (const [i, j] of EDGES) {
        degree[i]++;
        degree[j]++;
      }
      for (const d of degree) {
        expect(d).toBe(4);
      }
    });
  });

  describe('rotate3D', () => {
    it('identity rotation returns the same vertex', () => {
      const v = VERTICES[0];
      const r = rotate3D(v, { x: 0, y: 0, z: 0 });
      expect(r[0]).toBeCloseTo(v[0], 10);
      expect(r[1]).toBeCloseTo(v[1], 10);
      expect(r[2]).toBeCloseTo(v[2], 10);
    });

    it('90° Y rotation swaps x and z (with sign flip)', () => {
      const v: [number, number, number] = [1, 0, 0];
      const r = rotate3D(v, { x: 0, y: Math.PI / 2, z: 0 });
      expect(r[0]).toBeCloseTo(0, 5);
      expect(r[1]).toBeCloseTo(0, 5);
      expect(r[2]).toBeCloseTo(-1, 5);
    });

    it('preserves magnitude under rotation', () => {
      const v: [number, number, number] = [0.5, 0.7, -0.3];
      const mag = (u: [number, number, number]) =>
        Math.sqrt(u[0] ** 2 + u[1] ** 2 + u[2] ** 2);
      const r = rotate3D(v, { x: 1.1, y: 2.3, z: 0.7 });
      expect(mag(r)).toBeCloseTo(mag(v), 10);
    });
  });

  describe('project3Dto2D', () => {
    it('origin projects to (0, 0)', () => {
      const p = project3Dto2D([0, 0, 0]);
      expect(p.x).toBeCloseTo(0);
      expect(p.y).toBeCloseTo(0);
    });

    it('returns positive depth for points in front of camera', () => {
      const p = project3Dto2D([0.5, 0.5, 0.5]);
      expect(p.depth).toBeGreaterThan(0);
    });

    it('breathScale scales x and y uniformly', () => {
      const v: [number, number, number] = [0.5, 0.3, 0.1];
      const base = project3Dto2D(v, 5, 1.0);
      const scaled = project3Dto2D(v, 5, 2.0);
      expect(scaled.x).toBeCloseTo(base.x * 2.0, 5);
      expect(scaled.y).toBeCloseTo(base.y * 2.0, 5);
      expect(scaled.depth).toBeCloseTo(base.depth, 10);
    });
  });

  describe('hitTestVertex', () => {
    const projected = [
      { x: 100, y: 100, depth: 1, index: 0 },
      { x: 200, y: 200, depth: 1, index: 1 },
    ];

    it('returns vertex index when mouse is within radius', () => {
      expect(hitTestVertex(102, 99, projected, 16)).toBe(0);
    });

    it('returns null when mouse is outside all radii', () => {
      expect(hitTestVertex(300, 300, projected, 16)).toBeNull();
    });

    it('returns closest vertex when multiple are in range', () => {
      const close = [
        { x: 100, y: 100, depth: 1, index: 0 },
        { x: 108, y: 100, depth: 1, index: 1 },
      ];
      // mouse at 105, 100 — closer to index 1 (dist=3) than index 0 (dist=5)
      expect(hitTestVertex(105, 100, close, 16)).toBe(1);
    });
  });

  describe('findEdgePath', () => {
    it('same vertex returns [from]', () => {
      expect(findEdgePath(0, 0)).toEqual([0]);
    });

    it('adjacent pair returns direct two-vertex path', () => {
      // EDGES contains [0, something] — find a neighbor of 0
      const neighbor = EDGES.find(([a]) => a === 0)![1];
      const path = findEdgePath(0, neighbor);
      expect(path).toHaveLength(2);
      expect(path[0]).toBe(0);
      expect(path[1]).toBe(neighbor);
    });

    it('distant pair returns multi-hop path with all valid edges', () => {
      // Pick two vertices that are not directly connected
      const neighborSet = new Set(
        EDGES.filter(([a, b]) => a === 0 || b === 0).flatMap(([a, b]) => [a, b]),
      );
      // Find a vertex not adjacent to 0
      let target = -1;
      for (let i = 1; i < 30; i++) {
        if (!neighborSet.has(i)) { target = i; break; }
      }
      expect(target).toBeGreaterThan(0);

      const path = findEdgePath(0, target);
      expect(path.length).toBeGreaterThan(2);
      expect(path[0]).toBe(0);
      expect(path[path.length - 1]).toBe(target);

      for (let i = 0; i < path.length - 1; i++) {
        const hasEdge = EDGES.some(
          ([a, b]) =>
            (a === path[i] && b === path[i + 1]) ||
            (b === path[i] && a === path[i + 1]),
        );
        expect(hasEdge).toBe(true);
      }
    });
  });
});
