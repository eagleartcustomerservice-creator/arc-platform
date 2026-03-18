/**
 * Icosidodecahedron Geometry — 30 vertices, 60 edges
 *
 * Upgraded from 20-vertex dodecahedron to accommodate 30 module neurons.
 * An icosidodecahedron is an Archimedean solid with vertices at the midpoints
 * of an icosahedron's edges. It has 30 vertices, 60 edges, and 32 faces.
 *
 * File retains its original name for import compatibility.
 */

import type { Vec3, RotationAngles3D } from './types';

const PHI = (1 + Math.sqrt(5)) / 2;

// ── Icosidodecahedron vertices ─────────────────────────────────────────
// 30 vertices from three families of coordinates (all even permutations):
//   (0, 0, ±φ)           — 6 vertices
//   (±1/2, ±φ/2, ±(1+φ)/2) — 24 vertices (all sign combos of each)

const RAW: Vec3[] = [
  // Family 1: (0, 0, ±φ) and cyclic permutations — 6 vertices
  [0, 0, PHI],
  [0, 0, -PHI],
  [PHI, 0, 0],
  [-PHI, 0, 0],
  [0, PHI, 0],
  [0, -PHI, 0],

  // Family 2: (±1/2, ±φ/2, ±(1+φ)/2) and cyclic — 24 vertices
  [0.5, PHI / 2, (1 + PHI) / 2],
  [0.5, PHI / 2, -(1 + PHI) / 2],
  [0.5, -PHI / 2, (1 + PHI) / 2],
  [0.5, -PHI / 2, -(1 + PHI) / 2],
  [-0.5, PHI / 2, (1 + PHI) / 2],
  [-0.5, PHI / 2, -(1 + PHI) / 2],
  [-0.5, -PHI / 2, (1 + PHI) / 2],
  [-0.5, -PHI / 2, -(1 + PHI) / 2],

  [(1 + PHI) / 2, 0.5, PHI / 2],
  [(1 + PHI) / 2, 0.5, -PHI / 2],
  [(1 + PHI) / 2, -0.5, PHI / 2],
  [(1 + PHI) / 2, -0.5, -PHI / 2],
  [-(1 + PHI) / 2, 0.5, PHI / 2],
  [-(1 + PHI) / 2, 0.5, -PHI / 2],
  [-(1 + PHI) / 2, -0.5, PHI / 2],
  [-(1 + PHI) / 2, -0.5, -PHI / 2],

  [PHI / 2, (1 + PHI) / 2, 0.5],
  [PHI / 2, (1 + PHI) / 2, -0.5],
  [PHI / 2, -(1 + PHI) / 2, 0.5],
  [PHI / 2, -(1 + PHI) / 2, -0.5],
  [-PHI / 2, (1 + PHI) / 2, 0.5],
  [-PHI / 2, (1 + PHI) / 2, -0.5],
  [-PHI / 2, -(1 + PHI) / 2, 0.5],
  [-PHI / 2, -(1 + PHI) / 2, -0.5],
];

// Normalize all vertices to unit sphere
const R0 = Math.sqrt(RAW[0][0] ** 2 + RAW[0][1] ** 2 + RAW[0][2] ** 2);
export const VERTICES: Vec3[] = RAW.map(v => {
  const r = Math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2);
  return [v[0] / r, v[1] / r, v[2] / r];
});

export const VERTEX_COUNT = VERTICES.length; // 30

// ── Edge detection ─────────────────────────────────────────────────────
// Find the shortest edge length, then connect all vertex pairs at that distance
const allDists: number[] = [];
for (let i = 0; i < VERTEX_COUNT; i++) {
  for (let j = i + 1; j < VERTEX_COUNT; j++) {
    const d = Math.sqrt(
      (VERTICES[i][0] - VERTICES[j][0]) ** 2 +
      (VERTICES[i][1] - VERTICES[j][1]) ** 2 +
      (VERTICES[i][2] - VERTICES[j][2]) ** 2,
    );
    allDists.push(d);
  }
}
const minDist = Math.min(...allDists);
const EDGE_EPS = 0.05;

export const EDGES: [number, number][] = [];
for (let i = 0; i < VERTEX_COUNT; i++) {
  for (let j = i + 1; j < VERTEX_COUNT; j++) {
    const d = Math.sqrt(
      (VERTICES[i][0] - VERTICES[j][0]) ** 2 +
      (VERTICES[i][1] - VERTICES[j][1]) ** 2 +
      (VERTICES[i][2] - VERTICES[j][2]) ** 2,
    );
    if (Math.abs(d - minDist) < EDGE_EPS) EDGES.push([i, j]);
  }
}

// ── Adjacency list ─────────────────────────────────────────────────────
const ADJ: number[][] = Array.from({ length: VERTEX_COUNT }, () => []);
for (const [i, j] of EDGES) {
  ADJ[i].push(j);
  ADJ[j].push(i);
}

// ── 3D rotation (unchanged) ───────────────────────────────────────────
export function rotate3D(v: Vec3, angles: RotationAngles3D): Vec3 {
  let [x, y, z] = v;
  let c = Math.cos(angles.x), s = Math.sin(angles.x);
  [y, z] = [y * c - z * s, y * s + z * c];
  c = Math.cos(angles.y); s = Math.sin(angles.y);
  [x, z] = [x * c + z * s, -x * s + z * c];
  c = Math.cos(angles.z); s = Math.sin(angles.z);
  [x, y] = [x * c - y * s, x * s + y * c];
  return [x, y, z];
}

// ── Projection (unchanged) ────────────────────────────────────────────
export function project3Dto2D(
  v: Vec3, viewDist: number = 5, breathScale: number = 1.0,
): { x: number; y: number; depth: number } {
  const s = viewDist / (viewDist - v[2]);
  return { x: v[0] * s * breathScale, y: v[1] * s * breathScale, depth: s };
}

export interface ProjectedVertex {
  x: number; y: number; depth: number; index: number;
}

// ── Hit testing (unchanged) ───────────────────────────────────────────
export function hitTestVertex(
  mx: number, my: number, projected: ProjectedVertex[], hitRadius: number,
): number | null {
  let bestIdx: number | null = null;
  let bestDist = hitRadius;
  for (const p of projected) {
    const d = Math.sqrt((mx - p.x) ** 2 + (my - p.y) ** 2);
    if (d < bestDist) { bestDist = d; bestIdx = p.index; }
  }
  return bestIdx;
}

// ── BFS pathfinding (unchanged, works with any vertex count) ──────────
export function findEdgePath(from: number, to: number): number[] {
  if (from === to) return [from];
  if (from >= VERTEX_COUNT || to >= VERTEX_COUNT) return [from, to];
  const visited = new Set<number>([from]);
  const parent = new Map<number, number>();
  const queue = [from];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const neighbor of ADJ[cur]) {
      if (visited.has(neighbor)) continue;
      visited.add(neighbor);
      parent.set(neighbor, cur);
      if (neighbor === to) {
        const path: number[] = [to];
        let n = to;
        while (n !== from) { n = parent.get(n)!; path.unshift(n); }
        return path;
      }
      queue.push(neighbor);
    }
  }
  return [from, to];
}
