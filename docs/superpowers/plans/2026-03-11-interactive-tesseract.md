# Interactive Tesseract Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform the passive Cortex chat portal tesseract into an interactive cognitive dashboard with drag-to-rotate momentum trackball, clickable vertices mapped to 16 subsystems with dynamic intensity, and real-time edge data pulses driven by SSE events.

**Architecture:** Six focused modules replace the inline tesseract drawing code in `CortexBrainViz.tsx`. Pure math (geometry) is separated from input handling (trackball), rendering, event bridging, and UI (panel). An orchestrator component wires them together with a single rAF loop.

**Tech Stack:** React 19, Canvas 2D API, SSE via `useEventStream` hook, Cortex chat API via `useStreamingChat`/`useCortexChat`, Vitest + jsdom for tests.

**Spec:** `docs/superpowers/specs/2026-03-11-interactive-tesseract-design.md`

---

## File Structure

| Action | Path | Responsibility |
|--------|------|----------------|
| CREATE | `web/cortex/lib/tesseract/TesseractGeometry.ts` | 4D vertex/edge constants, rotation, projection, hit testing, BFS path finding |
| CREATE | `web/cortex/lib/tesseract/TesseractTrackball.ts` | Pointer event → rotation deltas, velocity tracking, inertia, friction, state machine |
| CREATE | `web/cortex/lib/tesseract/TesseractRenderer.ts` | Canvas 2D drawing: edges, ambient particles, event bursts, vertices with intensity, hover labels |
| CREATE | `web/cortex/lib/tesseract/TesseractEventBridge.ts` | Maps SSE CortexEvent → PulseCommand + subsystem intensity levels |
| CREATE | `web/cortex/lib/tesseract/types.ts` | Shared types: Vec4, RotationAngles, ProjectedVertex, PulseCommand, SubsystemDef, etc. |
| CREATE | `web/cortex/components/tesseract/InteractiveTesseract.tsx` | Orchestrator: canvas ref, rAF loop, trackball + renderer + bridge composition, panel state |
| CREATE | `web/cortex/components/tesseract/SubsystemPanel.tsx` | Floating panel: stats grid + scoped mini chat, anchored to vertex screen coords |
| MODIFY | `web/cortex/components/CortexBrainViz.tsx:118-224,326-335` | Replace `useTesseract` hook + tesseract canvas with `<InteractiveTesseract>` component |
| CREATE | `web/cortex/tests/tesseract/TesseractGeometry.test.ts` | Unit tests for geometry module |
| CREATE | `web/cortex/tests/tesseract/TesseractTrackball.test.ts` | Unit tests for trackball state machine |
| CREATE | `web/cortex/tests/tesseract/TesseractEventBridge.test.ts` | Unit tests for event bridge |

---

## Chunk 1: Core Geometry + Types

### Task 1: Shared Types

**Files:**
- Create: `web/cortex/lib/tesseract/types.ts`

- [ ] **Step 1: Create the types file**

```typescript
// web/cortex/lib/tesseract/types.ts

export type Vec4 = [number, number, number, number];

export interface RotationAngles {
  xw: number;
  yz: number;
  xz: number;
  yw: number;
}

export interface ProjectedVertex {
  x: number;
  y: number;
  depth: number;
  index: number;
}

export interface SubsystemDef {
  index: number;
  name: string;
  slug: string;
}

export interface PulseCommand {
  fromVertex: number;
  toVertex: number;
  color: [number, number, number];
  speed: number; // seconds per edge
}

export interface AmbientParticle {
  edgeIdx: number;
  t: number;       // 0-1 progress along edge
  speed: number;   // t units per second
  opacity: number;
}

export interface BurstParticle {
  path: number[];          // vertex indices to traverse
  pathIdx: number;         // current segment index
  t: number;               // 0-1 progress along current segment
  speed: number;           // t units per second
  color: [number, number, number];
  trail: { x: number; y: number; a: number }[];
}

export interface SubsystemActivity {
  vertexIndex: number;
  intensity: number; // 0.0-1.0
}

/** The 16 Cortex cognitive subsystems mapped to tesseract vertices */
export const SUBSYSTEMS: SubsystemDef[] = [
  { index: 0,  name: 'Memory',        slug: 'memory' },
  { index: 1,  name: 'Goals',         slug: 'goals' },
  { index: 2,  name: 'Agents',        slug: 'agents' },
  { index: 3,  name: 'Tasks',         slug: 'tasks' },
  { index: 4,  name: 'Knowledge',     slug: 'knowledge' },
  { index: 5,  name: 'Strategy',      slug: 'strategy' },
  { index: 6,  name: 'Learning',      slug: 'learning' },
  { index: 7,  name: 'Intent',        slug: 'intent' },
  { index: 8,  name: 'Orchestration', slug: 'orchestration' },
  { index: 9,  name: 'World Model',   slug: 'world-model' },
  { index: 10, name: 'Planning',      slug: 'planning' },
  { index: 11, name: 'Governance',    slug: 'governance' },
  { index: 12, name: 'Audit',         slug: 'audit' },
  { index: 13, name: 'Simulation',    slug: 'simulation' },
  { index: 14, name: 'Tools',         slug: 'tools' },
  { index: 15, name: 'Runtime',       slug: 'runtime' },
];
```

- [ ] **Step 2: Commit**

```bash
git add web/cortex/lib/tesseract/types.ts
git commit -m "feat(cortex): add shared types for interactive tesseract"
```

---

### Task 2: TesseractGeometry — vertices, edges, rotation, projection

**Files:**
- Create: `web/cortex/lib/tesseract/TesseractGeometry.ts`
- Test: `web/cortex/tests/tesseract/TesseractGeometry.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// web/cortex/tests/tesseract/TesseractGeometry.test.ts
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
      // mouse at (105, 100) → closer to index 1 (dist=3) than index 0 (dist=5)
      expect(hitTestVertex(105, 100, projected, 16)).toBe(1);
    });
  });

  describe('findEdgePath', () => {
    it('returns direct edge for adjacent vertices', () => {
      // vertex 0 and vertex 1 differ in one coordinate → direct edge
      const path = findEdgePath(0, 1);
      expect(path).toEqual([0, 1]);
    });

    it('returns multi-hop path for non-adjacent vertices', () => {
      // vertex 0 ([-1,-1,-1,-1]) and vertex 15 ([1,1,1,1]) differ in 4 coordinates
      const path = findEdgePath(0, 15);
      expect(path.length).toBeGreaterThan(2);
      expect(path[0]).toBe(0);
      expect(path[path.length - 1]).toBe(15);
      // each consecutive pair should be connected by an edge
      for (let i = 0; i < path.length - 1; i++) {
        const hasEdge = EDGES.some(
          ([a, b]) => (a === path[i] && b === path[i+1]) || (b === path[i] && a === path[i+1])
        );
        expect(hasEdge).toBe(true);
      }
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx vitest run cortex/tests/tesseract/TesseractGeometry.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement TesseractGeometry**

```typescript
// web/cortex/lib/tesseract/TesseractGeometry.ts
import type { Vec4, RotationAngles, ProjectedVertex } from './types';

/* ── 16 vertices of a 4D hypercube (±1 in each dimension) ── */
export const VERTICES: Vec4[] = [];
for (let i = 0; i < 16; i++) {
  VERTICES.push([
    (i & 1) ? 1 : -1,
    (i & 2) ? 1 : -1,
    (i & 4) ? 1 : -1,
    (i & 8) ? 1 : -1,
  ]);
}

/* ── 32 edges: connect vertices differing in exactly one coordinate ── */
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

/* ── Adjacency list for BFS path finding ── */
const ADJ: number[][] = Array.from({ length: 16 }, () => []);
for (const [i, j] of EDGES) {
  ADJ[i].push(j);
  ADJ[j].push(i);
}

/** Rotate a 4D point through four rotation planes */
export function rotate4D(v: Vec4, angles: RotationAngles): Vec4 {
  let [x, y, z, w] = v;
  // XW plane
  let c = Math.cos(angles.xw), s = Math.sin(angles.xw);
  [x, w] = [x * c - w * s, x * s + w * c];
  // YZ plane
  c = Math.cos(angles.yz); s = Math.sin(angles.yz);
  [y, z] = [y * c - z * s, y * s + z * c];
  // XZ plane
  c = Math.cos(angles.xz); s = Math.sin(angles.xz);
  [x, z] = [x * c - z * s, x * s + z * c];
  // YW plane
  c = Math.cos(angles.yw); s = Math.sin(angles.yw);
  [y, w] = [y * c - w * s, y * s + w * c];
  return [x, y, z, w];
}

/** Stereographic 4D→3D→2D projection */
export function project4Dto2D(v: Vec4, viewDist4D = 3, viewDist3D = 4): { x: number; y: number; depth: number } {
  const s4 = viewDist4D / (viewDist4D - v[3]);
  const x3 = v[0] * s4, y3 = v[1] * s4, z3 = v[2] * s4;
  const s3 = viewDist3D / (viewDist3D - z3);
  return { x: x3 * s3, y: y3 * s3, depth: s4 * s3 };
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
        // Reconstruct path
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
  return [from, to]; // fallback
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx vitest run cortex/tests/tesseract/TesseractGeometry.test.ts`
Expected: All tests PASS

- [ ] **Step 5: Commit**

```bash
git add web/cortex/lib/tesseract/TesseractGeometry.ts web/cortex/tests/tesseract/TesseractGeometry.test.ts
git commit -m "feat(cortex): TesseractGeometry — 4D math, projection, hit testing, BFS paths"
```

---

### Task 3: TesseractTrackball — momentum rotation with inertia

**Files:**
- Create: `web/cortex/lib/tesseract/TesseractTrackball.ts`
- Test: `web/cortex/tests/tesseract/TesseractTrackball.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// web/cortex/tests/tesseract/TesseractTrackball.test.ts
import { describe, it, expect } from 'vitest';
import { TesseractTrackball } from '../../lib/tesseract/TesseractTrackball';

describe('TesseractTrackball', () => {
  it('starts in AUTO_ROTATE state', () => {
    const tb = new TesseractTrackball();
    expect(tb.state).toBe('auto');
  });

  it('transitions to DRAGGING on pointerDown', () => {
    const tb = new TesseractTrackball();
    tb.pointerDown(100, 100);
    expect(tb.state).toBe('dragging');
  });

  it('accumulates rotation during drag', () => {
    const tb = new TesseractTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(120, 110);
    const angles = tb.getUserAngles();
    // horizontal drag → XY rotation (positive)
    expect(angles.xy).not.toBe(0);
    // vertical drag → XZ rotation (positive)
    expect(angles.xz).not.toBe(0);
  });

  it('transitions to INERTIA on pointerUp', () => {
    const tb = new TesseractTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(120, 110);
    tb.pointerUp();
    expect(tb.state).toBe('inertia');
  });

  it('detects click (not drag) when movement < 4px', () => {
    const tb = new TesseractTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(102, 101); // dist ~2.2px
    const wasClick = tb.pointerUp();
    expect(wasClick).toBe(true);
  });

  it('detects drag (not click) when movement >= 4px', () => {
    const tb = new TesseractTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(110, 110); // dist ~14px
    const wasClick = tb.pointerUp();
    expect(wasClick).toBe(false);
  });

  it('velocity decays during inertia update', () => {
    const tb = new TesseractTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(130, 100);
    tb.pointerUp();
    const v1 = tb.getVelocity();
    tb.update(1 / 60);
    const v2 = tb.getVelocity();
    expect(Math.abs(v2.vx)).toBeLessThan(Math.abs(v1.vx));
  });

  it('transitions to blend_back when velocity below threshold', () => {
    const tb = new TesseractTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(101, 100); // tiny movement → tiny velocity
    tb.pointerUp();
    // run many frames to decay velocity below threshold
    for (let i = 0; i < 300; i++) tb.update(1 / 60);
    expect(['blend_back', 'auto']).toContain(tb.state);
  });

  it('auto-rotate W planes always advance', () => {
    const tb = new TesseractTrackball();
    const before = tb.getAutoAngles();
    tb.update(1.0); // 1 second
    const after = tb.getAutoAngles();
    expect(after.xw).toBeGreaterThan(before.xw);
    expect(after.yw).toBeGreaterThan(before.yw);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx vitest run cortex/tests/tesseract/TesseractTrackball.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement TesseractTrackball**

```typescript
// web/cortex/lib/tesseract/TesseractTrackball.ts

export type TrackballState = 'auto' | 'dragging' | 'inertia' | 'blend_back';

const SENSITIVITY = 0.004;    // rad/px
const FRICTION = 0.95;        // per frame at 60fps
const STOP_THRESHOLD = 0.001; // rad/frame
const MAX_VELOCITY = 0.15;    // rad/frame
const BLEND_BACK_DURATION = 1.5; // seconds
const CLICK_THRESHOLD = 4;    // px
const VELOCITY_SAMPLES = 5;

// Auto-rotation speeds for W-planes (always running)
const AUTO_XW_SPEED = 0.5;
const AUTO_YW_SPEED = 0.41;
// Auto-rotation speeds for XY/XZ (when in auto state)
const AUTO_XY_SPEED = 0.33;
const AUTO_XZ_SPEED = 0.22;

export class TesseractTrackball {
  state: TrackballState = 'auto';

  // User-controlled angles (accumulated from drag)
  private userXY = 0;
  private userXZ = 0;
  // Velocity
  private vx = 0;
  private vy = 0;
  // Auto-rotation phase
  private autoTime = 0;
  // Blend-back
  private blendProgress = 0;
  private blendStartXY = 0;
  private blendStartXZ = 0;
  // Pointer tracking
  private downX = 0;
  private downY = 0;
  private lastX = 0;
  private lastY = 0;
  private maxDist = 0;
  private samples: { dx: number; dy: number }[] = [];

  pointerDown(x: number, y: number): void {
    this.state = 'dragging';
    this.downX = x;
    this.downY = y;
    this.lastX = x;
    this.lastY = y;
    this.maxDist = 0;
    this.vx = 0;
    this.vy = 0;
    this.samples = [];
  }

  pointerMove(x: number, y: number): void {
    if (this.state !== 'dragging') return;
    const dx = x - this.lastX;
    const dy = y - this.lastY;
    this.userXY += dx * SENSITIVITY;
    this.userXZ += dy * SENSITIVITY;
    this.lastX = x;
    this.lastY = y;
    // Track max distance from down point for click detection
    const distFromDown = Math.sqrt((x - this.downX) ** 2 + (y - this.downY) ** 2);
    if (distFromDown > this.maxDist) this.maxDist = distFromDown;
    // Store velocity samples
    this.samples.push({ dx, dy });
    if (this.samples.length > VELOCITY_SAMPLES) this.samples.shift();
  }

  /** Returns true if the gesture was a click (not a drag) */
  pointerUp(): boolean {
    const wasClick = this.maxDist < CLICK_THRESHOLD;
    if (wasClick) {
      this.state = 'auto';
      return true;
    }
    // Compute release velocity from recent samples
    if (this.samples.length > 0) {
      let sx = 0, sy = 0;
      for (const s of this.samples) { sx += s.dx; sy += s.dy; }
      this.vx = Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, (sx / this.samples.length) * SENSITIVITY));
      this.vy = Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, (sy / this.samples.length) * SENSITIVITY));
    }
    this.state = 'inertia';
    return false;
  }

  /** Called every frame with delta time in seconds */
  update(dt: number): void {
    // W-planes always auto-rotate
    this.autoTime += dt;

    if (this.state === 'inertia') {
      // Apply velocity to user angles
      this.userXY += this.vx;
      this.userXZ += this.vy;
      // Apply friction (normalized to 60fps)
      const frictionPerFrame = Math.pow(FRICTION, dt * 60);
      this.vx *= frictionPerFrame;
      this.vy *= frictionPerFrame;
      // Check if velocity is below threshold
      if (Math.abs(this.vx) < STOP_THRESHOLD && Math.abs(this.vy) < STOP_THRESHOLD) {
        this.state = 'blend_back';
        this.blendProgress = 0;
        this.blendStartXY = this.userXY;
        this.blendStartXZ = this.userXZ;
      }
    } else if (this.state === 'blend_back') {
      this.blendProgress += dt / BLEND_BACK_DURATION;
      if (this.blendProgress >= 1) {
        this.state = 'auto';
        this.userXY = 0;
        this.userXZ = 0;
      } else {
        // Ease-in-out blend user angles back toward auto-rotate
        const t = this.blendProgress;
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        this.userXY = this.blendStartXY * (1 - ease);
        this.userXZ = this.blendStartXZ * (1 - ease);
      }
    }
  }

  /** User-controlled rotation angles (from drag + inertia) */
  getUserAngles(): { xy: number; xz: number } {
    return { xy: this.userXY, xz: this.userXZ };
  }

  /** Auto-rotation angles (W-planes always, XY/XZ when in auto state) */
  getAutoAngles(): { xw: number; yw: number; xy: number; xz: number } {
    const sp = this.state === 'auto' ? 1.0 : 0.35;
    return {
      xw: this.autoTime * AUTO_XW_SPEED,
      yw: this.autoTime * AUTO_YW_SPEED,
      xy: this.autoTime * AUTO_XY_SPEED * sp,
      xz: this.autoTime * AUTO_XZ_SPEED * sp,
    };
  }

  /** Current velocity (for testing) */
  getVelocity(): { vx: number; vy: number } {
    return { vx: this.vx, vy: this.vy };
  }

  /** Combine user + auto angles into final RotationAngles */
  getCombinedAngles(): { xw: number; yz: number; xz: number; yw: number } {
    const auto = this.getAutoAngles();
    const user = this.getUserAngles();
    return {
      xw: auto.xw,
      yz: auto.xy + user.xy,
      xz: auto.xz + user.xz,
      yw: auto.yw,
    };
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx vitest run cortex/tests/tesseract/TesseractTrackball.test.ts`
Expected: All tests PASS

- [ ] **Step 5: Commit**

```bash
git add web/cortex/lib/tesseract/TesseractTrackball.ts web/cortex/tests/tesseract/TesseractTrackball.test.ts
git commit -m "feat(cortex): TesseractTrackball — momentum drag with inertia and blend-back"
```

---

## Chunk 2: Event Bridge + Renderer

### Task 4: TesseractEventBridge — SSE events to pulse commands

**Files:**
- Create: `web/cortex/lib/tesseract/TesseractEventBridge.ts`
- Test: `web/cortex/tests/tesseract/TesseractEventBridge.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// web/cortex/tests/tesseract/TesseractEventBridge.test.ts
import { describe, it, expect } from 'vitest';
import { TesseractEventBridge } from '../../lib/tesseract/TesseractEventBridge';
import type { PulseCommand } from '../../lib/tesseract/types';

describe('TesseractEventBridge', () => {
  it('maps agent:dispatched to Orchestration→Agents pulse', () => {
    const bridge = new TesseractEventBridge();
    const pulses: PulseCommand[] = [];
    bridge.onPulse = (p) => pulses.push(p);
    bridge.handleEvent({ type: 'agent:dispatched', timestamp: '', data: {} });
    expect(pulses).toHaveLength(1);
    expect(pulses[0].fromVertex).toBe(8);  // Orchestration
    expect(pulses[0].toVertex).toBe(2);    // Agents
    expect(pulses[0].color).toEqual([214, 177, 94]); // Gold
  });

  it('maps task:completed to Tasks→Goals pulse', () => {
    const bridge = new TesseractEventBridge();
    const pulses: PulseCommand[] = [];
    bridge.onPulse = (p) => pulses.push(p);
    bridge.handleEvent({ type: 'task:completed', timestamp: '', data: {} });
    expect(pulses).toHaveLength(1);
    expect(pulses[0].fromVertex).toBe(3);  // Tasks
    expect(pulses[0].toVertex).toBe(1);    // Goals
    expect(pulses[0].color).toEqual([74, 191, 122]); // Green
  });

  it('maps task:failed to Tasks→Governance pulse (red)', () => {
    const bridge = new TesseractEventBridge();
    const pulses: PulseCommand[] = [];
    bridge.onPulse = (p) => pulses.push(p);
    bridge.handleEvent({ type: 'task:failed', timestamp: '', data: {} });
    expect(pulses).toHaveLength(1);
    expect(pulses[0].fromVertex).toBe(3);   // Tasks
    expect(pulses[0].toVertex).toBe(11);    // Governance
    expect(pulses[0].color).toEqual([239, 68, 68]); // Red
  });

  it('ignores unknown event types without crashing', () => {
    const bridge = new TesseractEventBridge();
    const pulses: PulseCommand[] = [];
    bridge.onPulse = (p) => pulses.push(p);
    bridge.handleEvent({ type: 'unknown:event', timestamp: '', data: {} });
    expect(pulses).toHaveLength(0);
  });

  it('boosts vertex intensity on relevant events', () => {
    const bridge = new TesseractEventBridge();
    bridge.handleEvent({ type: 'agent:dispatched', timestamp: '', data: {} });
    const intensities = bridge.getIntensities();
    // Orchestration (8) and Agents (2) should have elevated intensity
    expect(intensities[8]).toBeGreaterThan(0);
    expect(intensities[2]).toBeGreaterThan(0);
  });

  it('intensity decays over time', () => {
    const bridge = new TesseractEventBridge();
    bridge.handleEvent({ type: 'agent:dispatched', timestamp: '', data: {} });
    const before = bridge.getIntensities()[8];
    bridge.tick(2.0); // 2 seconds
    const after = bridge.getIntensities()[8];
    expect(after).toBeLessThan(before);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx vitest run cortex/tests/tesseract/TesseractEventBridge.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement TesseractEventBridge**

```typescript
// web/cortex/lib/tesseract/TesseractEventBridge.ts
import type { PulseCommand } from './types';

interface CortexEvent {
  type: string;
  timestamp: string;
  data: Record<string, unknown>;
}

interface EventMapping {
  from: number;
  to: number;
  color: [number, number, number];
}

const EVENT_MAP: Record<string, EventMapping> = {
  'agent:dispatched':  { from: 8,  to: 2,  color: [214, 177, 94] },   // Orchestration → Agents (Gold)
  'task:completed':    { from: 3,  to: 1,  color: [74, 191, 122] },   // Tasks → Goals (Green)
  'task:failed':       { from: 3,  to: 11, color: [239, 68, 68] },    // Tasks → Governance (Red)
  'goal:progress':     { from: 5,  to: 1,  color: [0, 180, 216] },    // Strategy → Goals (Cyan)
  'goal:completed':    { from: 1,  to: 12, color: [74, 191, 122] },   // Goals → Audit (Green)
  'learning:experience': { from: 6, to: 0, color: [168, 85, 247] },   // Learning → Memory (Purple)
};

const INTENSITY_BOOST = 0.6;
const INTENSITY_DECAY = 0.3; // per second

export class TesseractEventBridge {
  onPulse: ((cmd: PulseCommand) => void) | null = null;

  private intensities = new Float32Array(16); // 0.0-1.0 per vertex

  handleEvent(event: CortexEvent): void {
    const mapping = EVENT_MAP[event.type];
    if (!mapping) return;

    // Emit pulse
    if (this.onPulse) {
      this.onPulse({
        fromVertex: mapping.from,
        toVertex: mapping.to,
        color: mapping.color,
        speed: 0.4,
      });
    }

    // Boost intensity on source and destination vertices
    this.intensities[mapping.from] = Math.min(1, this.intensities[mapping.from] + INTENSITY_BOOST);
    this.intensities[mapping.to] = Math.min(1, this.intensities[mapping.to] + INTENSITY_BOOST * 0.5);
  }

  /** Decay intensities over time. Call every frame with dt in seconds. */
  tick(dt: number): void {
    for (let i = 0; i < 16; i++) {
      if (this.intensities[i] > 0) {
        this.intensities[i] = Math.max(0, this.intensities[i] - INTENSITY_DECAY * dt);
      }
    }
  }

  /** Get current intensity array (0.0-1.0 per vertex) */
  getIntensities(): Float32Array {
    return this.intensities;
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx vitest run cortex/tests/tesseract/TesseractEventBridge.test.ts`
Expected: All tests PASS

- [ ] **Step 5: Commit**

```bash
git add web/cortex/lib/tesseract/TesseractEventBridge.ts web/cortex/tests/tesseract/TesseractEventBridge.test.ts
git commit -m "feat(cortex): TesseractEventBridge — SSE events to edge pulses + vertex intensity"
```

---

### Task 5: TesseractRenderer — Canvas 2D drawing

**Files:**
- Create: `web/cortex/lib/tesseract/TesseractRenderer.ts`

This module is pure Canvas 2D drawing — hard to unit test meaningfully without a real canvas. We'll verify it visually during integration (Task 7).

- [ ] **Step 1: Implement TesseractRenderer**

```typescript
// web/cortex/lib/tesseract/TesseractRenderer.ts
import { EDGES } from './TesseractGeometry';
import { SUBSYSTEMS, type ProjectedVertex, type AmbientParticle, type BurstParticle } from './types';

const G  = [214, 177, 94] as const;   // arc-gold-1
const G2 = [227, 199, 122] as const;  // arc-gold-2

export interface RenderState {
  projected: ProjectedVertex[];
  intensities: Float32Array;
  ambientParticles: AmbientParticle[];
  burstParticles: BurstParticle[];
  hoveredVertex: number | null;
  active: boolean;
}

export function drawTesseract(ctx: CanvasRenderingContext2D, w: number, h: number, state: RenderState): void {
  const { projected, intensities, ambientParticles, burstParticles, hoveredVertex, active } = state;
  ctx.clearRect(0, 0, w, h);
  if (projected.length === 0) return;

  // 1. Draw edges (depth-sorted by average depth, back to front)
  const edgeData = EDGES.map(([i, j]) => {
    const a = projected[i], b = projected[j];
    const avgD = (a.depth + b.depth) / 2;
    return { a, b, avgD };
  }).sort((a, b) => a.avgD - b.avgD);

  for (const { a, b, avgD } of edgeData) {
    const alpha = Math.max(0.08, Math.min(1, avgD * 0.45)) * (active ? 0.7 : 0.4);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = `rgba(${G[0]},${G[1]},${G[2]},${alpha})`;
    ctx.lineWidth = active ? 1.0 + avgD * 0.2 : 0.7 + avgD * 0.15;
    ctx.stroke();
  }

  // 2. Draw ambient particles
  for (const p of ambientParticles) {
    const [i, j] = EDGES[p.edgeIdx];
    const a = projected[i], b = projected[j];
    const px = a.x + (b.x - a.x) * p.t;
    const py = a.y + (b.y - a.y) * p.t;
    ctx.beginPath();
    ctx.arc(px, py, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${G[0]},${G[1]},${G[2]},${p.opacity})`;
    ctx.fill();
  }

  // 3. Draw burst particles with trails
  for (const bp of burstParticles) {
    // Draw trail
    for (const tp of bp.trail) {
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, 2, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${bp.color[0]},${bp.color[1]},${bp.color[2]},${tp.a})`;
      ctx.fill();
    }
    // Draw head with glow
    if (bp.pathIdx < bp.path.length - 1) {
      const fromV = projected[bp.path[bp.pathIdx]];
      const toV = projected[bp.path[bp.pathIdx + 1]];
      const px = fromV.x + (toV.x - fromV.x) * bp.t;
      const py = fromV.y + (toV.y - fromV.y) * bp.t;
      // Glow halo
      ctx.beginPath();
      ctx.arc(px, py, 8, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${bp.color[0]},${bp.color[1]},${bp.color[2]},0.15)`;
      ctx.fill();
      // Core
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${bp.color[0]},${bp.color[1]},${bp.color[2]},0.9)`;
      ctx.fill();
    }
  }

  // 4. Draw vertices with intensity-based glow
  // Sort by depth (back to front)
  const sortedVerts = [...projected].sort((a, b) => a.depth - b.depth);
  for (const p of sortedVerts) {
    const intensity = intensities[p.index] ?? 0;
    const baseAlpha = Math.max(0.15, Math.min(1, p.depth * 0.55));
    const alpha = baseAlpha * (0.15 + intensity * 0.85);
    const r = 2 + intensity * 5; // 2px idle → 7px active

    // Glow halo for medium+ intensity
    if (intensity > 0.4) {
      const glowR = r * 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${G[0]},${G[1]},${G[2]},${intensity * 0.12})`;
      ctx.fill();
    }

    // Core vertex circle
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${G2[0]},${G2[1]},${G2[2]},${alpha})`;
    ctx.fill();
  }

  // 5. Hover label
  if (hoveredVertex !== null) {
    const p = projected[hoveredVertex];
    if (p) {
      const sub = SUBSYSTEMS[hoveredVertex];
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(${G2[0]},${G2[1]},${G2[2]},0.9)`;
      ctx.fillText(sub.name, p.x, p.y - 14);
      ctx.textAlign = 'start'; // reset
    }
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add web/cortex/lib/tesseract/TesseractRenderer.ts
git commit -m "feat(cortex): TesseractRenderer — Canvas 2D drawing with intensity glow and particles"
```

---

## Chunk 3: React Components + Integration

### Task 6: SubsystemPanel — floating stats + mini chat

**Files:**
- Create: `web/cortex/components/tesseract/SubsystemPanel.tsx`

- [ ] **Step 1: Implement SubsystemPanel**

```tsx
// web/cortex/components/tesseract/SubsystemPanel.tsx
'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { SUBSYSTEMS } from '../../lib/tesseract/types';

interface SubsystemPanelProps {
  vertexIndex: number;
  anchorX: number;
  anchorY: number;
  containerRect: DOMRect;
  onClose: () => void;
}

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
}

export function SubsystemPanel({ vertexIndex, anchorX, anchorY, containerRect, onClose }: SubsystemPanelProps) {
  const sub = SUBSYSTEMS[vertexIndex];
  const [stats, setStats] = useState<Record<string, number | string> | null>(null);
  const [loading, setLoading] = useState(true);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const chatRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Fetch stats on mount
  useEffect(() => {
    let cancelled = false;
    const token = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
    fetch(`/api/v1/cortex/subsystem/${sub.slug}/status`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!cancelled && data?.stats) setStats(data.stats);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [sub.slug]);

  // Scroll chat to bottom
  useEffect(() => {
    chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose]);

  const sendMessage = useCallback(async () => {
    const text = input.trim();
    if (!text || streaming) return;
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: text }]);
    setStreaming(true);

    try {
      const token = localStorage.getItem('arc_access_token');
      const res = await fetch('/api/v1/cortex/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ text: `[${sub.name}] ${text}` }),
      });
      const data = await res.json();
      setMessages(prev => [...prev, { role: 'assistant', content: data?.response ?? 'No response' }]);
    } catch {
      setMessages(prev => [...prev, { role: 'assistant', content: 'Failed to reach Cortex.' }]);
    } finally {
      setStreaming(false);
    }
  }, [input, streaming, sub.name]);

  // Position: clamp to viewport
  const panelW = 300, panelH = 380;
  let left = anchorX + 20;
  let top = anchorY - panelH / 2;
  if (left + panelW > containerRect.width) left = anchorX - panelW - 20;
  if (top < 0) top = 8;
  if (top + panelH > containerRect.height) top = containerRect.height - panelH - 8;

  return (
    <div
      ref={panelRef}
      className="absolute z-50 animate-in fade-in zoom-in-95 duration-200"
      style={{ left, top, width: panelW }}
    >
      <div className="rounded-[10px] border border-arc-gold-border/25 bg-[rgba(12,12,12,0.97)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-arc-gold-border/15">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-arc-gold-1/80 shadow-[0_0_8px_rgba(214,177,94,0.4)]" />
            <span className="text-[13px] font-semibold text-arc-gold-2">{sub.name}</span>
          </div>
          <button onClick={onClose} className="text-arc-text-3 hover:text-arc-text-1 text-sm px-1">✕</button>
        </div>

        {/* Stats */}
        <div className="px-4 py-3 border-b border-arc-gold-border/10">
          {loading ? (
            <div className="text-[11px] text-arc-text-3 text-center py-4">Loading...</div>
          ) : stats ? (
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(stats).slice(0, 4).map(([key, val]) => (
                <div key={key} className="rounded-md bg-arc-gold-dim/[0.06] p-2 text-center">
                  <div className="text-lg font-bold text-arc-gold-2">{val}</div>
                  <div className="text-[9px] text-arc-text-3 uppercase tracking-wide">{key.replace(/_/g, ' ')}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[11px] text-arc-text-3 text-center py-2">
              <span className="inline-block px-2 py-0.5 rounded bg-arc-bg-2 border border-arc-border-1 text-[10px]">Live data unavailable</span>
            </div>
          )}
        </div>

        {/* Mini chat */}
        <div className="px-4 py-3">
          <div className="text-[10px] text-arc-text-3 uppercase tracking-wide mb-2">Ask Cortex about {sub.name}</div>
          <div ref={chatRef} className="max-h-[120px] overflow-y-auto space-y-2 mb-2">
            {messages.map((m, i) => (
              <div key={i}>
                <div className={`text-[10px] mb-0.5 ${m.role === 'user' ? 'text-arc-text-3' : 'text-arc-gold-1'}`}>
                  {m.role === 'user' ? 'You' : 'Cortex'}
                </div>
                <div className={`text-[11px] px-2.5 py-1.5 rounded-md ${
                  m.role === 'user'
                    ? 'bg-arc-gold-dim/[0.08] text-arc-text-2 rounded-tl-sm'
                    : 'bg-arc-bg-2/50 text-arc-text-1 rounded-tl-sm'
                }`}>
                  {m.content}
                </div>
              </div>
            ))}
            {streaming && (
              <div className="text-[11px] text-arc-text-3 animate-pulse">Thinking...</div>
            )}
          </div>
          <div className="flex gap-1.5">
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && sendMessage()}
              placeholder={`Ask about ${sub.slug}...`}
              className="flex-1 bg-[rgba(30,30,30,0.8)] border border-arc-gold-border/15 rounded-md px-2.5 py-1.5 text-[11px] text-arc-text-2 outline-none placeholder:text-arc-text-3/50 focus:border-arc-gold-border/40"
            />
            <button
              onClick={sendMessage}
              disabled={streaming || !input.trim()}
              className="bg-arc-gold-dim/20 border border-arc-gold-border/30 rounded-md px-2.5 text-arc-gold-1 text-[11px] hover:bg-arc-gold-dim/40 disabled:opacity-30"
            >→</button>
          </div>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add web/cortex/components/tesseract/SubsystemPanel.tsx
git commit -m "feat(cortex): SubsystemPanel — floating stats grid + scoped mini chat"
```

---

### Task 7: InteractiveTesseract — orchestrator component

**Files:**
- Create: `web/cortex/components/tesseract/InteractiveTesseract.tsx`

- [ ] **Step 1: Implement InteractiveTesseract**

```tsx
// web/cortex/components/tesseract/InteractiveTesseract.tsx
'use client';

import { useRef, useEffect, useState, useCallback, memo } from 'react';
import { VERTICES, EDGES, rotate4D, project4Dto2D, hitTestVertex, findEdgePath } from '../../lib/tesseract/TesseractGeometry';
import { TesseractTrackball } from '../../lib/tesseract/TesseractTrackball';
import { TesseractEventBridge } from '../../lib/tesseract/TesseractEventBridge';
import { drawTesseract, type RenderState } from '../../lib/tesseract/TesseractRenderer';
import type { ProjectedVertex, AmbientParticle, BurstParticle } from '../../lib/tesseract/types';
import { SubsystemPanel } from './SubsystemPanel';

interface InteractiveTesseractProps {
  active: boolean;
  intensity: number;
  showCube: boolean;
  eventStream?: { events: Array<{ type: string; timestamp: string; data: Record<string, unknown> }>; latest: { type: string; timestamp: string; data: Record<string, unknown> } | null };
}

function InteractiveTesseractInner({ active, intensity, showCube, eventStream }: InteractiveTesseractProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const trackballRef = useRef(new TesseractTrackball());
  const bridgeRef = useRef(new TesseractEventBridge());
  const ambientRef = useRef<AmbientParticle[]>([]);
  const burstsRef = useRef<BurstParticle[]>([]);
  const projectedRef = useRef<ProjectedVertex[]>([]);
  const rafRef = useRef(0);
  const lastTimeRef = useRef(0);
  const hoveredRef = useRef<number | null>(null);
  const processedEventsRef = useRef(new Set<string>());

  const [openPanel, setOpenPanel] = useState<{ vertexIndex: number; x: number; y: number } | null>(null);

  // Wire bridge pulse handler
  useEffect(() => {
    bridgeRef.current.onPulse = (cmd) => {
      const path = findEdgePath(cmd.fromVertex, cmd.toVertex);
      burstsRef.current.push({
        path,
        pathIdx: 0,
        t: 0,
        speed: 1 / cmd.speed, // convert seconds-per-edge to t-units-per-second
        color: cmd.color,
        trail: [],
      });
    };
  }, []);

  // Feed SSE events to bridge
  useEffect(() => {
    if (!eventStream?.latest) return;
    const key = `${eventStream.latest.type}-${eventStream.latest.timestamp}`;
    if (processedEventsRef.current.has(key)) return;
    processedEventsRef.current.add(key);
    // Keep set bounded
    if (processedEventsRef.current.size > 200) {
      const arr = [...processedEventsRef.current];
      processedEventsRef.current = new Set(arr.slice(-100));
    }
    bridgeRef.current.handleEvent(eventStream.latest);
  }, [eventStream?.latest]);

  // Close panel when dragging starts
  const closePanel = useCallback(() => setOpenPanel(null), []);

  // Pointer handlers
  const onPointerDown = useCallback((e: React.PointerEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    trackballRef.current.pointerDown(x, y);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (trackballRef.current.state === 'dragging') {
      trackballRef.current.pointerMove(x, y);
      if (openPanel) closePanel(); // close panel during drag
    } else {
      // Hover detection
      hoveredRef.current = hitTestVertex(x, y, projectedRef.current, 16);
    }
  }, [openPanel, closePanel]);

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    const wasClick = trackballRef.current.pointerUp();
    if (wasClick) {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const hit = hitTestVertex(x, y, projectedRef.current, 16);
      if (hit !== null) {
        if (openPanel?.vertexIndex === hit) {
          closePanel();
        } else {
          setOpenPanel({ vertexIndex: hit, x, y });
        }
      } else {
        closePanel();
      }
    }
  }, [openPanel, closePanel]);

  // Animation loop
  useEffect(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    let w = 0, h = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const r = cvs.getBoundingClientRect();
      w = r.width; h = r.height;
      cvs.width = w * dpr; cvs.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    lastTimeRef.current = performance.now() / 1000;

    const loop = () => {
      const now = performance.now() / 1000;
      const dt = Math.min(now - lastTimeRef.current, 0.1); // cap at 100ms
      lastTimeRef.current = now;

      // Update trackball
      trackballRef.current.update(dt);

      // Update event bridge intensities
      bridgeRef.current.tick(dt);

      // Get combined rotation angles
      const angles = trackballRef.current.getCombinedAngles();

      // Project vertices
      const scale = 39 + intensity * 8;
      const cx = w / 2, cy = h / 2;
      projectedRef.current = VERTICES.map((v, idx) => {
        const rotated = rotate4D(v, angles);
        const p = project4Dto2D(rotated);
        return { x: cx + p.x * scale, y: cy + p.y * scale, depth: p.depth, index: idx };
      });

      // Merge bridge intensities with base intensity
      const intensities = bridgeRef.current.getIntensities();
      const merged = new Float32Array(16);
      for (let i = 0; i < 16; i++) {
        merged[i] = Math.min(1, Math.max(intensities[i], active ? 0.1 : 0.02));
      }

      // Tick ambient particles
      tickAmbient(ambientRef.current, dt, active, merged);

      // Tick burst particles
      tickBursts(burstsRef.current, dt, projectedRef.current);

      // Draw
      const renderState: RenderState = {
        projected: projectedRef.current,
        intensities: merged,
        ambientParticles: ambientRef.current,
        burstParticles: burstsRef.current,
        hoveredVertex: hoveredRef.current,
        active,
      };
      drawTesseract(ctx, w, h, renderState);

      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('resize', resize);
    };
  }, [active, intensity]);

  const containerRect = containerRef.current?.getBoundingClientRect() ?? new DOMRect(0, 0, 800, 600);

  return (
    <div ref={containerRef} className="absolute inset-0 w-full h-full" style={{ transform: 'translateY(-20vh)' }}>
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full"
        style={{
          opacity: showCube ? 1 : 0,
          transition: 'opacity 0.6s cubic-bezier(0.4,0,0.2,1)',
          cursor: trackballRef.current.state === 'dragging' ? 'grabbing' : 'grab',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      />
      {openPanel && showCube && (
        <SubsystemPanel
          vertexIndex={openPanel.vertexIndex}
          anchorX={openPanel.x}
          anchorY={openPanel.y}
          containerRect={containerRect}
          onClose={closePanel}
        />
      )}
    </div>
  );
}

/* ── Particle tick helpers ── */

function tickAmbient(particles: AmbientParticle[], dt: number, active: boolean, intensities: Float32Array): void {
  const targetCount = active ? 6 : 3;
  // Spawn if needed
  while (particles.length < targetCount) {
    // Bias toward edges connecting active vertices
    let edgeIdx = Math.floor(Math.random() * EDGES.length);
    const [i, j] = EDGES[edgeIdx];
    const maxIntensity = Math.max(intensities[i], intensities[j]);
    // 60% chance to reroll toward active edges
    if (maxIntensity < 0.2 && Math.random() < 0.6) {
      edgeIdx = Math.floor(Math.random() * EDGES.length);
    }
    particles.push({
      edgeIdx,
      t: 0,
      speed: 1 / (2.5 + Math.random()), // ~2.5-3.5s per edge
      opacity: 0.12 + Math.random() * 0.13,
    });
  }
  // Advance and cull
  for (let i = particles.length - 1; i >= 0; i--) {
    particles[i].t += particles[i].speed * dt;
    if (particles[i].t > 1) {
      particles.splice(i, 1);
    }
  }
}

function tickBursts(particles: BurstParticle[], dt: number, projected: ProjectedVertex[]): void {
  for (let i = particles.length - 1; i >= 0; i--) {
    const bp = particles[i];
    bp.t += bp.speed * dt;

    // Record trail point
    if (bp.pathIdx < bp.path.length - 1) {
      const fromV = projected[bp.path[bp.pathIdx]];
      const toV = projected[bp.path[bp.pathIdx + 1]];
      if (fromV && toV) {
        const px = fromV.x + (toV.x - fromV.x) * bp.t;
        const py = fromV.y + (toV.y - fromV.y) * bp.t;
        bp.trail.push({ x: px, y: py, a: 0.6 });
      }
    }

    // Decay trail
    for (let t = bp.trail.length - 1; t >= 0; t--) {
      bp.trail[t].a -= dt * 2;
      if (bp.trail[t].a <= 0) bp.trail.splice(t, 1);
    }
    // Keep trail bounded
    if (bp.trail.length > 8) bp.trail.splice(0, bp.trail.length - 8);

    // Advance to next edge segment
    if (bp.t >= 1) {
      bp.pathIdx++;
      bp.t = 0;
      if (bp.pathIdx >= bp.path.length - 1) {
        particles.splice(i, 1); // burst complete
      }
    }
  }
}

export const InteractiveTesseract = memo(InteractiveTesseractInner);
```

- [ ] **Step 2: Commit**

```bash
git add web/cortex/components/tesseract/InteractiveTesseract.tsx
git commit -m "feat(cortex): InteractiveTesseract — orchestrator with rAF loop, trackball, and panel"
```

---

### Task 8: Wire into CortexBrainViz — replace inline tesseract

**Files:**
- Modify: `web/cortex/components/CortexBrainViz.tsx:1-354`

This is the integration step. We remove the `useTesseract` hook and the tesseract canvas, replacing them with the `<InteractiveTesseract>` component. The matrix rain and particles stay.

- [ ] **Step 1: Modify CortexBrainViz.tsx**

Replace the entire file with the updated version. Key changes:
1. Remove lines 19-40 (inline `TESS_VERTS` / `TESS_EDGES`) — moved to `TesseractGeometry.ts`
2. Remove lines 115-224 (`useTesseract` hook) — replaced by `InteractiveTesseract`
3. Replace the tesseract `<canvas>` element (lines 326-335) with `<InteractiveTesseract>`
4. Remove `tesseractRef` — no longer needed
5. Add `useEventStream` import from shared hooks and pass to InteractiveTesseract

The modified component:

```tsx
// web/cortex/components/CortexBrainViz.tsx
'use client';

import { useRef, useEffect, useState, memo } from 'react';
import { InteractiveTesseract } from './tesseract/InteractiveTesseract';

interface CortexBrainVizProps {
  active: boolean;
  streamText?: string;
  showCube?: boolean;
  eventStream?: { events: Array<{ type: string; timestamp: string; data: Record<string, unknown> }>; latest: { type: string; timestamp: string; data: Record<string, unknown> } | null };
}

/* ── Palette ───────────────────────────────────────────── */
const C      = [34, 211, 238] as const;
const C_BR   = [103, 232, 249] as const;
const G      = [214, 177, 94] as const;
const GLYPHS = 'CORTEX01アイウエオカキクケコサシスセソタチツテトナニヌネノ≡∑∏∫∂√∞≈≠±∇∆∈⊂∧∨¬⊕⊗λμσΩπφψ';

/* ── Matrix Rain (unchanged) ── */
function useMatrixRain(
  ref: React.RefObject<HTMLCanvasElement | null>,
  active: boolean,
  intensity: number,
  _ready?: boolean,
) {
  const cols = useRef<number[]>([]);
  const raf  = useRef(0);

  useEffect(() => {
    const cvs = ref.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    const fs = 13;
    let w = 0, h = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const r = cvs.getBoundingClientRect();
      w = r.width; h = r.height;
      cvs.width = w * dpr; cvs.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.ceil(w / fs);
      if (cols.current.length !== n) {
        cols.current = Array.from({ length: n }, () => Math.random() * h / fs);
      }
    };
    resize();
    window.addEventListener('resize', resize);

    let last = 0;
    const draw = (t: number) => {
      const iv = active ? 35 : 70;
      if (t - last < iv) { raf.current = requestAnimationFrame(draw); return; }
      last = t;

      const fade = active ? 0.08 + intensity * 0.03 : 0.06;
      ctx.fillStyle = `rgba(7,7,10,${fade})`;
      ctx.fillRect(0, 0, w, h);
      ctx.font = `${fs}px 'JetBrains Mono',monospace`;

      for (let i = 0; i < cols.current.length; i++) {
        const ch = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        const x = i * fs, y = cols.current[i] * fs;

        const br = active
          ? 0.7 + Math.random() * 0.3 + intensity * 0.2
          : 0.55 + Math.random() * 0.45;

        if (Math.random() < 0.10) {
          ctx.fillStyle = `rgba(${C_BR[0]},${C_BR[1]},${C_BR[2]},${Math.min(1, br + 0.2)})`;
        } else {
          ctx.fillStyle = `rgba(${C[0]},${C[1]},${C[2]},${Math.min(1, br)})`;
        }
        ctx.fillText(ch, x, y);

        if (y > h && Math.random() > 0.975) cols.current[i] = 0;
        else cols.current[i] += active ? 0.6 + Math.random() * 0.5 : 0.25 + Math.random() * 0.2;
      }
      raf.current = requestAnimationFrame(draw);
    };
    raf.current = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf.current); window.removeEventListener('resize', resize); };
  }, [ref, active, intensity, _ready]);
}

/* ── Neural Particles (unchanged) ── */
function useParticles(
  ref: React.RefObject<HTMLCanvasElement | null>,
  active: boolean,
  _ready?: boolean,
) {
  const pts = useRef<Array<{x:number;y:number;vx:number;vy:number;life:number;max:number;s:number}>>([]);
  const raf = useRef(0);

  useEffect(() => {
    const cvs = ref.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    let w = 0, h = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const r = cvs.getBoundingClientRect();
      w = r.width; h = r.height;
      cvs.width = w * dpr; cvs.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const spawn = () => {
      const a = Math.random() * Math.PI * 2;
      const r = 40 + Math.random() * 80;
      return { x: w/2+Math.cos(a)*r, y: h/2+Math.sin(a)*r, vx: (Math.random()-0.5)*2, vy: (Math.random()-0.5)*2, life: 0, max: 80+Math.random()*120, s: 1+Math.random()*2 };
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const maxPts = active ? 70 : 30;
      const spawnRate = active ? 3 : 1;
      if (pts.current.length < maxPts) {
        for (let i = 0; i < spawnRate; i++) pts.current.push(spawn());
      }
      const alive: typeof pts.current = [];
      for (const p of pts.current) {
        p.x += p.vx; p.y += p.vy; p.life++;
        if (p.life > p.max) continue;
        const prog = p.life / p.max;
        const a = prog < 0.15 ? prog / 0.15 : 1 - (prog - 0.15) / 0.85;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, Math.PI*2);
        ctx.fillStyle = `rgba(${G[0]},${G[1]},${G[2]},${a*0.8})`; ctx.fill();
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s*4, 0, Math.PI*2);
        ctx.fillStyle = `rgba(${G[0]},${G[1]},${G[2]},${a*0.08})`; ctx.fill();
        alive.push(p);
      }
      for (let i = 0; i < alive.length; i++) {
        for (let j = i+1; j < alive.length; j++) {
          const dx = alive[i].x-alive[j].x, dy = alive[i].y-alive[j].y;
          const d = Math.sqrt(dx*dx+dy*dy);
          if (d < 90) {
            ctx.beginPath(); ctx.moveTo(alive[i].x, alive[i].y); ctx.lineTo(alive[j].x, alive[j].y);
            ctx.strokeStyle = `rgba(${G[0]},${G[1]},${G[2]},${(1-d/90)*0.2})`; ctx.lineWidth = 0.5; ctx.stroke();
          }
        }
      }
      pts.current = alive;
      raf.current = requestAnimationFrame(draw);
    };
    raf.current = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf.current); window.removeEventListener('resize', resize); };
  }, [ref, active, _ready]);
}

/* ── Main Component ── */
function CortexBrainVizInner({ active, streamText = '', showCube = true, eventStream }: CortexBrainVizProps) {
  const matrixRef = useRef<HTMLCanvasElement>(null);
  const particleRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => setReady(true), []);

  const intensity = Math.min(1, (streamText.length || 0) / 200);

  useMatrixRain(matrixRef, active, intensity, ready);
  useParticles(particleRef, active, ready);

  if (!ready) return null;

  return (
    <div className="relative w-full h-full select-none overflow-hidden">
      {/* Matrix rain — full bleed background */}
      <canvas
        ref={matrixRef}
        className="absolute inset-0 w-full h-full"
        style={{ opacity: active ? 1 : 0.85, transition: 'opacity 0.6s ease' }}
      />

      {/* Interactive Tesseract — replaces the old static canvas */}
      <InteractiveTesseract
        active={active}
        intensity={intensity}
        showCube={showCube}
        eventStream={eventStream}
      />

      {/* Particles — also fade with cube */}
      <canvas
        ref={particleRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{
          opacity: showCube ? (active ? 1 : 0.6) : 0,
          transform: 'translateY(-20vh)',
          transition: 'opacity 0.6s ease',
        }}
      />
    </div>
  );
}

const CortexBrainViz = memo(CortexBrainVizInner);
export default CortexBrainViz;
```

- [ ] **Step 2: Wire useEventStream in the parent component**

Check how `CortexBrainViz` is rendered in the page/shell component (likely `web/cortex/app/page.tsx` or `web/cortex/components/CortexAIShell.tsx`). Add `useEventStream()` there and pass the result as the `eventStream` prop.

Look for the pattern:
```tsx
import { useEventStream } from '@arc/shared/hooks/useEventStream';
// ...
const eventStream = useEventStream();
// ...
<CortexBrainViz active={...} streamText={...} eventStream={eventStream} />
```

- [ ] **Step 3: Verify the build compiles**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/cortex && npx next build`
Expected: Build succeeds with no TypeScript errors

- [ ] **Step 4: Verify all tests pass**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx vitest run cortex/tests/tesseract/`
Expected: All tests from Tasks 2-4 still pass

- [ ] **Step 5: Manual visual test**

Run the dev server: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/cortex && npx next dev`

Verify:
1. Tesseract renders with matrix rain behind it
2. Drag the tesseract — it rotates with momentum and friction
3. Release after flick — inertia spin, then smooth blend back to auto-rotate
4. W-axis continues morphing during/after drag
5. Hover a vertex — subsystem name label appears
6. Click a vertex — SubsystemPanel opens with stats + chat input
7. Click outside panel — panel closes
8. Click different vertex — panel swaps
9. Drag while panel is open — panel closes, rotation starts

- [ ] **Step 6: Commit**

```bash
git add web/cortex/components/CortexBrainViz.tsx web/cortex/components/tesseract/
git commit -m "feat(cortex): wire InteractiveTesseract into CortexBrainViz — drag, click, pulses"
```

---

## Summary

| Task | Component | Tests | Est. Lines |
|------|-----------|-------|-----------|
| 1 | Shared types | — | ~60 |
| 2 | TesseractGeometry | 10 tests | ~80 |
| 3 | TesseractTrackball | 9 tests | ~120 |
| 4 | TesseractEventBridge | 6 tests | ~60 |
| 5 | TesseractRenderer | visual | ~120 |
| 6 | SubsystemPanel | visual | ~140 |
| 7 | InteractiveTesseract | visual | ~180 |
| 8 | CortexBrainViz integration | build + visual | ~30 changed |

**Total:** ~760 new lines, 25 tests, 8 commits
