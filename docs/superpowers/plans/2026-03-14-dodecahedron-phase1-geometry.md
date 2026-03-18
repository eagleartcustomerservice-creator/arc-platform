# Dodecahedron Brain Phase 1: Geometry + Renderer + Trackball

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create the core dodecahedron geometry, renderer, and trackball modules that replace the tesseract foundation — 20 vertices, 30 edges, 3D rotation, domain-colored rendering.

**Architecture:** Three new files replace three old ones. `DodecahedronGeometry.ts` provides 20 golden-ratio vertices, 30 edges, 3D rotation, and perspective projection. `BrainTrackball.ts` provides 3-axis rotation with auto-spin and drag inertia. `BrainRenderer.ts` draws domain-colored module vertices, medium-opacity edges, and subsystem neuron dots. All are pure modules with no React dependency (except the trackball which is a plain class).

**Tech Stack:** TypeScript, HTML5 Canvas, Vitest

**Spec:** `docs/superpowers/specs/2026-03-14-dodecahedron-brain-redesign.md`

**Test command:** `cd web && npx vitest run cortex/tests/tesseract`

---

### Task 1: Add Vec3 and RotationAngles3D types

**Files:**
- Modify: `web/cortex/lib/tesseract/types.ts`

- [ ] **Step 1: Add new types**

Append to `web/cortex/lib/tesseract/types.ts`:

```typescript
/* ── Dodecahedron Brain ────────────────────────────────── */

export type Vec3 = [number, number, number];

export interface RotationAngles3D {
  x: number;
  y: number;
  z: number;
}

export interface SubsystemNeuron {
  index: number;
  name: string;
  slug: string;
  angle: number;
  radius: number;
}
```

- [ ] **Step 2: Commit**

```bash
git add web/cortex/lib/tesseract/types.ts
git commit -m "feat(cortex): add Vec3, RotationAngles3D, SubsystemNeuron types"
```

---

### Task 2: Create DodecahedronGeometry with tests

**Files:**
- Create: `web/cortex/lib/tesseract/DodecahedronGeometry.ts`
- Create: `web/cortex/tests/tesseract/DodecahedronGeometry.test.ts`

- [ ] **Step 1: Write the tests**

Create `web/cortex/tests/tesseract/DodecahedronGeometry.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import {
  VERTICES,
  EDGES,
  rotate3D,
  project3Dto2D,
  hitTestVertex,
  findEdgePath,
} from '../../lib/tesseract/DodecahedronGeometry';

describe('DodecahedronGeometry — VERTICES', () => {
  it('has 20 vertices', () => {
    expect(VERTICES).toHaveLength(20);
  });

  it('all vertices are at equal distance from origin', () => {
    const dists = VERTICES.map(v => Math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2));
    const first = dists[0];
    for (const d of dists) {
      expect(d).toBeCloseTo(first, 5);
    }
  });

  it('all vertices are unique', () => {
    const set = new Set(VERTICES.map(v => v.join(',')));
    expect(set.size).toBe(20);
  });
});

describe('DodecahedronGeometry — EDGES', () => {
  it('has 30 edges', () => {
    expect(EDGES).toHaveLength(30);
  });

  it('all edges connect vertices at equal distance', () => {
    const edgeLengths = EDGES.map(([i, j]) => {
      const a = VERTICES[i], b = VERTICES[j];
      return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
    });
    const first = edgeLengths[0];
    for (const d of edgeLengths) {
      expect(d).toBeCloseTo(first, 3);
    }
  });

  it('each vertex has exactly 3 edges (dodecahedron is 3-regular)', () => {
    const degree = new Array(20).fill(0);
    for (const [i, j] of EDGES) {
      degree[i]++;
      degree[j]++;
    }
    for (const d of degree) {
      expect(d).toBe(3);
    }
  });
});

describe('DodecahedronGeometry — rotate3D', () => {
  it('identity rotation returns the same vertex', () => {
    const v: [number, number, number] = [1, 2, 3];
    const r = rotate3D(v, { x: 0, y: 0, z: 0 });
    for (let i = 0; i < 3; i++) {
      expect(r[i]).toBeCloseTo(v[i], 10);
    }
  });

  it('90° Y rotation swaps x and z', () => {
    const v: [number, number, number] = [1, 0, 0];
    const r = rotate3D(v, { x: 0, y: Math.PI / 2, z: 0 });
    expect(r[0]).toBeCloseTo(0, 5);
    expect(r[1]).toBeCloseTo(0, 5);
    expect(r[2]).toBeCloseTo(-1, 5);
  });

  it('preserves vector magnitude', () => {
    const v: [number, number, number] = [1, 2, 3];
    const r = rotate3D(v, { x: 0.5, y: 1.2, z: 0.8 });
    const magOrig = Math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2);
    const magRot = Math.sqrt(r[0] ** 2 + r[1] ** 2 + r[2] ** 2);
    expect(magRot).toBeCloseTo(magOrig, 8);
  });
});

describe('DodecahedronGeometry — project3Dto2D', () => {
  it('projects the origin to (0, 0)', () => {
    const p = project3Dto2D([0, 0, 0]);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(0);
  });

  it('returns positive depth for points in front of camera', () => {
    const p = project3Dto2D([1, 1, 0]);
    expect(p.depth).toBeGreaterThan(0);
  });

  it('breathScale uniformly scales output coordinates', () => {
    const v: [number, number, number] = [1, 1, 0];
    const base = project3Dto2D(v);
    const scaled = project3Dto2D(v, 5, 1.1);
    expect(scaled.x).toBeCloseTo(base.x * 1.1, 5);
    expect(scaled.y).toBeCloseTo(base.y * 1.1, 5);
    expect(scaled.depth).toBeCloseTo(base.depth, 5);
  });
});

describe('DodecahedronGeometry — hitTestVertex', () => {
  it('returns vertex index when mouse is within radius', () => {
    const projected = [
      { x: 100, y: 100, depth: 1, index: 0 },
      { x: 200, y: 200, depth: 1, index: 1 },
    ];
    expect(hitTestVertex(102, 98, projected, 16)).toBe(0);
  });

  it('returns null when mouse is outside all radii', () => {
    const projected = [{ x: 100, y: 100, depth: 1, index: 0 }];
    expect(hitTestVertex(200, 200, projected, 16)).toBeNull();
  });
});

describe('DodecahedronGeometry — findEdgePath', () => {
  it('returns direct path for adjacent vertices', () => {
    // Find an actual edge from the EDGES array
    const [a, b] = EDGES[0];
    const path = findEdgePath(a, b);
    expect(path).toEqual([a, b]);
  });

  it('returns multi-hop path for distant vertices', () => {
    const path = findEdgePath(0, 19);
    expect(path.length).toBeGreaterThan(2);
    expect(path[0]).toBe(0);
    expect(path[path.length - 1]).toBe(19);
    // Verify each step is a valid edge
    for (let i = 0; i < path.length - 1; i++) {
      const hasEdge = EDGES.some(
        ([a, b]) => (a === path[i] && b === path[i + 1]) || (b === path[i] && a === path[i + 1])
      );
      expect(hasEdge).toBe(true);
    }
  });
});
```

- [ ] **Step 2: Create the geometry module**

Create `web/cortex/lib/tesseract/DodecahedronGeometry.ts`:

```typescript
import type { Vec3, RotationAngles3D } from './types';

/* ── 20 vertices of a regular dodecahedron ──────────────── */
const PHI = (1 + Math.sqrt(5)) / 2;
const INV = 1 / PHI;

const RAW: Vec3[] = [
  // 8 cube vertices (±1, ±1, ±1)
  [1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1],
  [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1],
  // (0, ±φ, ±1/φ)
  [0, PHI, INV], [0, PHI, -INV], [0, -PHI, INV], [0, -PHI, -INV],
  // (±1/φ, 0, ±φ)
  [INV, 0, PHI], [-INV, 0, PHI], [INV, 0, -PHI], [-INV, 0, -PHI],
  // (±φ, ±1/φ, 0)
  [PHI, INV, 0], [PHI, -INV, 0], [-PHI, INV, 0], [-PHI, -INV, 0],
];

// Normalize to unit sphere
const R0 = Math.sqrt(RAW[0][0] ** 2 + RAW[0][1] ** 2 + RAW[0][2] ** 2);
export const VERTICES: Vec3[] = RAW.map(v => [v[0] / R0, v[1] / R0, v[2] / R0]);

/* ── 30 edges: connect vertices at distance 2/(φ·R0) ───── */
const EDGE_LEN = (2 / PHI) / R0; // normalized edge length
const EPS = 0.01;

export const EDGES: [number, number][] = [];
for (let i = 0; i < 20; i++) {
  for (let j = i + 1; j < 20; j++) {
    const d = Math.sqrt(
      (VERTICES[i][0] - VERTICES[j][0]) ** 2 +
      (VERTICES[i][1] - VERTICES[j][1]) ** 2 +
      (VERTICES[i][2] - VERTICES[j][2]) ** 2,
    );
    if (Math.abs(d - EDGE_LEN) < EPS) EDGES.push([i, j]);
  }
}

/* ── Adjacency list for BFS path finding ────────────────── */
const ADJ: number[][] = Array.from({ length: 20 }, () => []);
for (const [i, j] of EDGES) {
  ADJ[i].push(j);
  ADJ[j].push(i);
}

/** Rotate a 3D point through xyz axes */
export function rotate3D(v: Vec3, angles: RotationAngles3D): Vec3 {
  let [x, y, z] = v;

  // X axis (pitch)
  let c = Math.cos(angles.x), s = Math.sin(angles.x);
  [y, z] = [y * c - z * s, y * s + z * c];

  // Y axis (yaw)
  c = Math.cos(angles.y); s = Math.sin(angles.y);
  [x, z] = [x * c + z * s, -x * s + z * c];

  // Z axis (roll)
  c = Math.cos(angles.z); s = Math.sin(angles.z);
  [x, y] = [x * c - y * s, x * s + y * c];

  return [x, y, z];
}

/** Perspective projection from 3D to 2D screen coordinates */
export function project3Dto2D(
  v: Vec3,
  viewDist: number = 5,
  breathScale: number = 1.0,
): { x: number; y: number; depth: number } {
  const s = viewDist / (viewDist - v[2]);
  return {
    x: v[0] * s * breathScale,
    y: v[1] * s * breathScale,
    depth: s,
  };
}

export interface ProjectedVertex {
  x: number;
  y: number;
  depth: number;
  index: number;
}

/** Hit-test: find nearest vertex within hitRadius */
export function hitTestVertex(
  mx: number,
  my: number,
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

/** BFS shortest path between two vertices */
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
```

- [ ] **Step 3: Run tests**

Run: `cd web && npx vitest run cortex/tests/tesseract/DodecahedronGeometry.test.ts`
Expected: All tests PASS

- [ ] **Step 4: Commit**

```bash
git add web/cortex/lib/tesseract/DodecahedronGeometry.ts web/cortex/tests/tesseract/DodecahedronGeometry.test.ts
git commit -m "feat(cortex): DodecahedronGeometry — 20 vertices, 30 edges, 3D rotation"
```

---

### Task 3: Create BrainTrackball with tests

**Files:**
- Create: `web/cortex/lib/tesseract/BrainTrackball.ts`
- Create: `web/cortex/tests/tesseract/BrainTrackball.test.ts`

- [ ] **Step 1: Write the tests**

Create `web/cortex/tests/tesseract/BrainTrackball.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { BrainTrackball } from '../../lib/tesseract/BrainTrackball';

describe('BrainTrackball', () => {
  it('starts in auto state', () => {
    const tb = new BrainTrackball();
    expect(tb.state).toBe('auto');
  });

  it('auto-rotation advances y and x angles', () => {
    const tb = new BrainTrackball();
    const before = tb.getCombinedAngles();
    tb.update(1.0);
    const after = tb.getCombinedAngles();
    expect(after.y).toBeGreaterThan(before.y);
    expect(after.x).toBeGreaterThan(before.x);
  });

  it('transitions to dragging on pointerDown', () => {
    const tb = new BrainTrackball();
    tb.pointerDown(100, 100);
    expect(tb.state).toBe('dragging');
  });

  it('accumulates rotation during drag', () => {
    const tb = new BrainTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(150, 120);
    const angles = tb.getCombinedAngles();
    expect(angles.y).not.toBe(0);
  });

  it('transitions to inertia on pointerUp', () => {
    const tb = new BrainTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(150, 120);
    tb.pointerUp();
    expect(tb.state).toBe('inertia');
  });

  it('detects click (not drag) when movement < 4px', () => {
    const tb = new BrainTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(102, 101);
    const wasClick = tb.pointerUp();
    expect(wasClick).toBe(true);
  });

  it('detects drag (not click) when movement >= 4px', () => {
    const tb = new BrainTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(110, 110);
    const wasClick = tb.pointerUp();
    expect(wasClick).toBe(false);
  });

  it('velocity decays during inertia update', () => {
    const tb = new BrainTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(150, 100);
    tb.pointerUp();
    const a1 = tb.getCombinedAngles();
    tb.update(0.1);
    const a2 = tb.getCombinedAngles();
    tb.update(0.1);
    const a3 = tb.getCombinedAngles();
    const delta1 = Math.abs(a2.y - a1.y);
    const delta2 = Math.abs(a3.y - a2.y);
    expect(delta2).toBeLessThan(delta1);
  });

  it('z rotation stays zero', () => {
    const tb = new BrainTrackball();
    tb.update(5.0);
    expect(tb.getCombinedAngles().z).toBe(0);
  });
});
```

- [ ] **Step 2: Create the trackball**

Create `web/cortex/lib/tesseract/BrainTrackball.ts`:

```typescript
import type { RotationAngles3D } from './types';

type TrackballState = 'auto' | 'dragging' | 'inertia';

const AUTO_SPEED_Y = 0.05;  // rad/s — slow horizontal spin
const AUTO_SPEED_X = 0.02;  // rad/s — slight head-tilt
const DRAG_SENSITIVITY = 0.004;
const FRICTION = 0.95;
const VELOCITY_THRESHOLD = 0.001;
const CLICK_THRESHOLD = 4;
const VELOCITY_SAMPLES = 5;

export class BrainTrackball {
  state: TrackballState = 'auto';

  private autoTime = 0;
  private userX = 0;
  private userY = 0;

  private lastX = 0;
  private lastY = 0;
  private downX = 0;
  private downY = 0;
  private velX = 0;
  private velY = 0;
  private velHistory: Array<{ vx: number; vy: number }> = [];

  update(dt: number): void {
    if (this.state === 'auto' || this.state === 'inertia') {
      this.autoTime += dt;
    }

    if (this.state === 'inertia') {
      this.userY += this.velY * dt;
      this.userX += this.velX * dt;
      this.velX *= FRICTION;
      this.velY *= FRICTION;
      if (Math.abs(this.velX) < VELOCITY_THRESHOLD && Math.abs(this.velY) < VELOCITY_THRESHOLD) {
        this.state = 'auto';
        this.velX = 0;
        this.velY = 0;
      }
    }
  }

  pointerDown(x: number, y: number): void {
    this.state = 'dragging';
    this.lastX = x;
    this.lastY = y;
    this.downX = x;
    this.downY = y;
    this.velHistory = [];
  }

  pointerMove(x: number, y: number): void {
    if (this.state !== 'dragging') return;
    const dx = x - this.lastX;
    const dy = y - this.lastY;
    this.userY += dx * DRAG_SENSITIVITY;
    this.userX += dy * DRAG_SENSITIVITY;

    this.velHistory.push({ vx: dy * DRAG_SENSITIVITY * 60, vy: dx * DRAG_SENSITIVITY * 60 });
    if (this.velHistory.length > VELOCITY_SAMPLES) this.velHistory.shift();

    this.lastX = x;
    this.lastY = y;
  }

  /** Returns true if this was a click (not a drag) */
  pointerUp(): boolean {
    const dist = Math.sqrt((this.lastX - this.downX) ** 2 + (this.lastY - this.downY) ** 2);
    const isClick = dist < CLICK_THRESHOLD;

    if (isClick) {
      this.state = 'auto';
      return true;
    }

    // Average velocity from recent samples
    if (this.velHistory.length > 0) {
      this.velX = this.velHistory.reduce((s, v) => s + v.vx, 0) / this.velHistory.length;
      this.velY = this.velHistory.reduce((s, v) => s + v.vy, 0) / this.velHistory.length;
    }
    this.state = 'inertia';
    return false;
  }

  getCombinedAngles(): RotationAngles3D {
    return {
      x: this.autoTime * AUTO_SPEED_X + this.userX,
      y: this.autoTime * AUTO_SPEED_Y + this.userY,
      z: 0,
    };
  }
}
```

- [ ] **Step 3: Run tests**

Run: `cd web && npx vitest run cortex/tests/tesseract/BrainTrackball.test.ts`
Expected: All tests PASS

- [ ] **Step 4: Commit**

```bash
git add web/cortex/lib/tesseract/BrainTrackball.ts web/cortex/tests/tesseract/BrainTrackball.test.ts
git commit -m "feat(cortex): BrainTrackball — 3-axis rotation with auto-spin and drag inertia"
```

---

### Task 4: Create BrainRenderer

**Files:**
- Create: `web/cortex/lib/tesseract/BrainRenderer.ts`

- [ ] **Step 1: Create the renderer**

Create `web/cortex/lib/tesseract/BrainRenderer.ts`:

```typescript
import { EDGES } from './DodecahedronGeometry';
import { MODULE_NEURONS, MODULE_DOMAIN_COLORS } from './topologyConfig';
import type { AmbientParticle, BurstParticle } from './types';

const G = [214, 177, 94] as const;   // gold — subsystem neurons + fallback
const G_HOT = [255, 245, 220] as const;

function lerpColor(a: readonly number[], b: readonly number[], t: number): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export interface ProjectedVertex {
  x: number;
  y: number;
  depth: number;
  index: number;
}

export interface BrainRenderState {
  projected: ProjectedVertex[];
  intensities: Float32Array;
  ambientParticles: AmbientParticle[];
  burstParticles: BurstParticle[];
  hoveredVertex: number | null;
  active: boolean;
  glowPhase?: number;
  colorTemp?: number;
  // Subsystem neurons (inner layer)
  subsystemPositions?: Array<{ x: number; y: number; index: number }>;
  hoveredSubsystem?: number | null;
}

export function drawBrain(ctx: CanvasRenderingContext2D, w: number, h: number, state: BrainRenderState): void {
  const { projected, intensities, ambientParticles, burstParticles, hoveredVertex, active } = state;
  if (projected.length === 0) return;

  const glow = state.glowPhase ?? 0.5;
  const temp = state.colorTemp ?? 0;

  // ── 1. Draw edges (depth-sorted, medium base opacity) ──
  const edgeData = EDGES.map(([i, j]) => {
    const a = projected[i], b = projected[j];
    const avgD = (a.depth + b.depth) / 2;
    return { a, b, i, j, avgD };
  }).sort((a, b) => a.avgD - b.avgD);

  for (const { a, b, i, j, avgD } of edgeData) {
    const maxIntensity = Math.max(intensities[i] ?? 0, intensities[j] ?? 0);
    // Base opacity 0.35, scales up to 0.85 with activity
    const baseAlpha = 0.35 + maxIntensity * 0.5;
    const alpha = Math.min(0.85, baseAlpha * (0.85 + 0.3 * glow));

    // Edge color: domain color of higher-intensity endpoint, interpolated with gold via colorTemp
    const highIdx = (intensities[i] ?? 0) >= (intensities[j] ?? 0) ? i : j;
    const module = MODULE_NEURONS[highIdx];
    const domainColor = module ? (MODULE_DOMAIN_COLORS[module.domain] ?? G) : G;
    const edgeColor = lerpColor(domainColor, G_HOT, temp);

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = `rgba(${edgeColor[0] | 0},${edgeColor[1] | 0},${edgeColor[2] | 0},${alpha})`;
    ctx.lineWidth = active ? 1.5 + maxIntensity * 1.0 : 1.2;
    ctx.stroke();
  }

  // ── 2. Draw ambient particles on edges ──
  for (const p of ambientParticles) {
    if (p.edgeIdx >= EDGES.length) continue;
    const [i, j] = EDGES[p.edgeIdx];
    const a = projected[i], b = projected[j];
    if (!a || !b) continue;
    const px = a.x + (b.x - a.x) * p.t;
    const py = a.y + (b.y - a.y) * p.t;
    ctx.beginPath();
    ctx.arc(px, py, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${G[0]},${G[1]},${G[2]},${p.opacity})`;
    ctx.fill();
  }

  // ── 3. Draw burst particles with trails ──
  for (const bp of burstParticles) {
    for (const tp of bp.trail) {
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, 2, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${bp.color[0]},${bp.color[1]},${bp.color[2]},${tp.a})`;
      ctx.fill();
    }
    if (bp.pathIdx < bp.path.length - 1) {
      const fromV = projected[bp.path[bp.pathIdx]];
      const toV = projected[bp.path[bp.pathIdx + 1]];
      if (fromV && toV) {
        const px = fromV.x + (toV.x - fromV.x) * bp.t;
        const py = fromV.y + (toV.y - fromV.y) * bp.t;
        ctx.beginPath();
        ctx.arc(px, py, 8, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${bp.color[0]},${bp.color[1]},${bp.color[2]},0.15)`;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py, 3, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${bp.color[0]},${bp.color[1]},${bp.color[2]},0.9)`;
        ctx.fill();
      }
    }
  }

  // ── 4. Draw subsystem neurons (inner layer, gold dots) ──
  if (state.subsystemPositions) {
    for (const sp of state.subsystemPositions) {
      const isHovered = state.hoveredSubsystem === sp.index;
      const r = isHovered ? 5 : 3;

      // Glow halo
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r * 2.5, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${G[0]},${G[1]},${G[2]},0.06)`;
      ctx.fill();

      // Dot
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${G[0]},${G[1]},${G[2]},0.5)`;
      ctx.fill();
    }
  }

  // ── 5. Draw module vertices (domain-colored, with intensity glow) ──
  const sortedVerts = [...projected].sort((a, b) => a.depth - b.depth);
  for (const p of sortedVerts) {
    const intensity = intensities[p.index] ?? 0;
    const module = MODULE_NEURONS[p.index];
    const color = module ? (MODULE_DOMAIN_COLORS[module.domain] ?? G) : G;
    const vertColor = lerpColor(color, G_HOT, temp);
    const isHovered = hoveredVertex === p.index;

    const baseAlpha = Math.max(0.4, Math.min(1, p.depth * 0.6));
    const alpha = baseAlpha * (0.5 + intensity * 0.5);
    const r = isHovered ? 7 : (4 + intensity * 3);

    // Glow halo when active
    if (intensity > 0.2) {
      const glowR = r * 3 * (0.8 + 0.4 * glow);
      ctx.beginPath();
      ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${vertColor[0] | 0},${vertColor[1] | 0},${vertColor[2] | 0},${0.06 + intensity * 0.12})`;
      ctx.fill();
    }

    // Core dot
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${vertColor[0] | 0},${vertColor[1] | 0},${vertColor[2] | 0},${alpha})`;
    ctx.fill();

    // Label
    if (module) {
      const labelAlpha = isHovered ? 0.9 : 0.55;
      ctx.font = `${isHovered ? 'bold ' : ''}9px 'JetBrains Mono', monospace`;
      ctx.fillStyle = `rgba(${vertColor[0] | 0},${vertColor[1] | 0},${vertColor[2] | 0},${labelAlpha})`;
      const labelX = p.x + r + 6;
      if (labelX + 60 > w) {
        ctx.textAlign = 'right';
        ctx.fillText(module.shortName, p.x - r - 6, p.y + 3);
      } else {
        ctx.textAlign = 'left';
        ctx.fillText(module.shortName, labelX, p.y + 3);
      }
      ctx.textAlign = 'left';
    }
  }

  // ── 6. Hover label for subsystem neurons ──
  if (state.hoveredSubsystem !== null && state.hoveredSubsystem !== undefined && state.subsystemPositions) {
    const sp = state.subsystemPositions.find(s => s.index === state.hoveredSubsystem);
    if (sp) {
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(${G[0]},${G[1]},${G[2]},0.9)`;
      const { SUBSYSTEMS } = require('./types');
      const sub = SUBSYSTEMS?.[state.hoveredSubsystem];
      if (sub) ctx.fillText(sub.name, sp.x, sp.y - 12);
      ctx.textAlign = 'left';
    }
  }
}
```

- [ ] **Step 2: Run all tests to ensure no regressions**

Run: `cd web && npx vitest run cortex/tests/tesseract`
Expected: All tests PASS

- [ ] **Step 3: Commit**

```bash
git add web/cortex/lib/tesseract/BrainRenderer.ts
git commit -m "feat(cortex): BrainRenderer — domain-colored dodecahedron with subsystem neurons"
```

---

### Task 5: Run full test suite and verify

- [ ] **Step 1: Run all tesseract tests**

Run: `cd web && npx vitest run cortex/tests/tesseract`
Expected: All new tests PASS (DodecahedronGeometry, BrainTrackball, plus existing tests)

- [ ] **Step 2: Verify type compilation**

Run: `cd web && npx tsc --noEmit --project cortex/tsconfig.json 2>&1 | grep -i "Dodecahedron\|BrainRender\|BrainTrack" | head -10`
Expected: No new errors
