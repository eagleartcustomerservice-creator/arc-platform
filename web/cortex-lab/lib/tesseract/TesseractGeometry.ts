import type { Vec4, RotationAngles, ProjectedVertex } from './types';

/* 16 vertices of a 4D hypercube (±1 in each dimension) */
export const VERTICES: Vec4[] = [];
for (let i = 0; i < 16; i++) {
  VERTICES.push([
    (i & 1) ? 1 : -1,
    (i & 2) ? 1 : -1,
    (i & 4) ? 1 : -1,
    (i & 8) ? 1 : -1,
  ]);
}

/* 32 edges: connect vertices differing in exactly one coordinate */
export const EDGES: [number, number][] = [];
for (let i = 0; i < 16; i++) {
  for (let j = i + 1; j < 16; j++) {
    let diff = 0;
    for (let k = 0; k < 4; k++) {
      if (VERTICES[i][k] !== VERTICES[j][k]) diff++;
    }
    if (diff === 1) EDGES.push([i, j]);
  }
}

/* Adjacency list for BFS path finding */
const ADJ: number[][] = Array.from({ length: 16 }, () => []);
for (const [i, j] of EDGES) {
  ADJ[i].push(j);
  ADJ[j].push(i);
}

/** Rotate a 4D point through four rotation planes */
export function rotate4D(v: Vec4, angles: RotationAngles): Vec4 {
  let [x, y, z, w] = v;
  let c = Math.cos(angles.xw), s = Math.sin(angles.xw);
  [x, w] = [x * c - w * s, x * s + w * c];
  c = Math.cos(angles.yz); s = Math.sin(angles.yz);
  [y, z] = [y * c - z * s, y * s + z * c];
  c = Math.cos(angles.xz); s = Math.sin(angles.xz);
  [x, z] = [x * c - z * s, x * s + z * c];
  c = Math.cos(angles.yw); s = Math.sin(angles.yw);
  [y, w] = [y * c - w * s, y * s + w * c];
  return [x, y, z, w];
}

/** Stereographic 4D→3D→2D projection.
 *  viewDist4D = 4 gives a gentler perspective (2:1 near/far ratio
 *  instead of 5:1 at 3) so vertices don't appear to cross. */
export function project4Dto2D(v: Vec4, viewDist4D = 4, viewDist3D = 5, breathScale = 1.0): { x: number; y: number; depth: number } {
  const s4 = viewDist4D / (viewDist4D - v[3]);
  const x3 = v[0] * s4, y3 = v[1] * s4, z3 = v[2] * s4;
  const s3 = viewDist3D / (viewDist3D - z3);
  return { x: x3 * s3 * breathScale, y: y3 * s3 * breathScale, depth: s4 * s3 };
}

/** Hit-test: find the nearest vertex within hitRadius of (mx, my). Returns vertex index or null. */
export function hitTestVertex(
  mx: number, my: number,
  projected: ProjectedVertex[],
  hitRadius: number,
): number | null {
  let bestIdx: number | null = null;
  let bestDist = hitRadius;
  for (const p of projected) {
    const dx = mx - p.x, dy = my - p.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = p.index;
    }
  }
  return bestIdx;
}

/** BFS shortest path between two vertices through the edge graph. Returns vertex index array. */
export function findEdgePath(from: number, to: number): number[] {
  if (from === to) return [from];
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
        while (n !== from) {
          n = parent.get(n)!;
          path.unshift(n);
        }
        return path;
      }
      queue.push(neighbor);
    }
  }
  return [from, to];
}
