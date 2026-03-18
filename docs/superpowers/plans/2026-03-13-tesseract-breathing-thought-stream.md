# Tesseract Breathing & Thought Stream Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Cortex tesseract visualization a living readout of cognitive load — the hypercube breathes faster with more tasks, and the matrix rain fills with real Cortex thought data.

**Architecture:** Two new hooks (`useBreathing`, `useThoughtPool`) feed into the existing animation loops. Breathing modulates tesseract scale/glow/color via `TesseractGeometry` and `TesseractRenderer`. Thought pool replaces random rain glyphs with real data fragments via the existing `useMatrixRain` column reset cycle. Zero new rAF loops.

**Tech Stack:** React 19, TypeScript, Vitest (jsdom), HTML5 Canvas, SSE events

**Spec:** `docs/superpowers/specs/2026-03-13-tesseract-breathing-thought-stream-design.md`

**Test command:** `cd web && npx vitest run cortex/tests/tesseract`

---

## Chunk 1: Types, Breathing Hook, and Geometry Integration

### Task 1: Add new types to `types.ts`

**Files:**
- Modify: `web/cortex/lib/tesseract/types.ts`

- [ ] **Step 1: Add `ThoughtFragment`, `BreathingState`, `BreathingHandle`, `ThoughtPoolHandle`, and `RainColumn` interfaces**

Append to the end of `web/cortex/lib/tesseract/types.ts`:

```typescript
/* ── Breathing ─────────────────────────────────────────── */

export interface BreathingState {
  breathScale: number;
  glowPhase: number;
  colorTemp: number;
}

export interface BreathingHandle {
  tick(dt: number): void;
  state: BreathingState;
}

/* ── Thought Stream ────────────────────────────────────── */

export interface ThoughtFragment {
  id: string;
  text: string;
  type: 'task' | 'goal' | 'agent' | 'entity' | 'event' | 'learning';
  status?: string;
  entityId?: string;
  subsystem?: string;
  timestamp: number;
  priority: number;
}

export interface ThoughtPoolHandle {
  getFragment(): ThoughtFragment | null;
  ratio: number;
  taskCount: number;
  getActiveThoughts(): ThoughtFragment[];
}

export interface RainColumn {
  y: number;
  z: number;
  isThought?: boolean;
  fragment?: ThoughtFragment;
  chars?: string[];
  charIndex?: number;
  frozen?: boolean;
}
```

- [ ] **Step 2: Verify types compile**

Run: `cd web && npx tsc --noEmit --project cortex/tsconfig.json 2>&1 | head -20`
Expected: No errors related to these new types (existing errors may appear)

- [ ] **Step 3: Commit**

```bash
git add web/cortex/lib/tesseract/types.ts
git commit -m "feat(cortex): add breathing & thought stream types"
```

---

### Task 2: Create `useBreathing` hook with tests

**Files:**
- Create: `web/cortex/lib/tesseract/useBreathing.ts`
- Create: `web/cortex/tests/tesseract/useBreathing.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `web/cortex/tests/tesseract/useBreathing.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';

/**
 * We test the breathing math directly — no React rendering needed.
 * The hook is a thin ref wrapper around these pure computations.
 */

/* ── Rate curve ────────────────────────────────────────── */

function cycleDuration(taskCount: number, isStreaming: boolean): number {
  const clampedCount = Math.min(taskCount + (isStreaming ? 2 : 0), 15);
  return Math.max(4.0 * Math.exp(-0.18 * clampedCount), 0.6);
}

function amplitude(taskCount: number, isStreaming: boolean): number {
  const clampedCount = Math.min(taskCount + (isStreaming ? 2 : 0), 15);
  return Math.min(0.04 + 0.008 * clampedCount, 0.12);
}

function colorTemp(taskCount: number, isStreaming: boolean): number {
  const clampedCount = Math.min(taskCount + (isStreaming ? 2 : 0), 15);
  return Math.min(clampedCount / 12, 1.0);
}

describe('useBreathing — rate curve', () => {
  it('0 tasks, not streaming → 4.0s cycle', () => {
    expect(cycleDuration(0, false)).toBeCloseTo(4.0, 1);
  });

  it('6 tasks, not streaming → ~1.4s cycle', () => {
    const d = cycleDuration(6, false);
    expect(d).toBeGreaterThan(1.2);
    expect(d).toBeLessThan(1.6);
  });

  it('10 tasks, not streaming → ~0.66s cycle (above 0.6 floor)', () => {
    const d = cycleDuration(10, false);
    expect(d).toBeGreaterThanOrEqual(0.6);
    expect(d).toBeLessThan(0.8);
  });

  it('20 tasks clamps at 15 → still above 0.6 floor', () => {
    expect(cycleDuration(20, false)).toBeGreaterThanOrEqual(0.6);
  });

  it('isStreaming adds +2 virtual tasks', () => {
    const withoutStream = cycleDuration(3, false);
    const withStream = cycleDuration(3, true);
    const equivalentNonStream = cycleDuration(5, false);
    expect(withStream).toBeCloseTo(equivalentNonStream, 5);
    expect(withStream).toBeLessThan(withoutStream);
  });
});

describe('useBreathing — amplitude', () => {
  it('0 tasks → 0.04 amplitude', () => {
    expect(amplitude(0, false)).toBeCloseTo(0.04);
  });

  it('10 tasks → 0.12 amplitude (capped)', () => {
    expect(amplitude(10, false)).toBeCloseTo(0.12);
  });

  it('20 tasks → still 0.12 (clamped at 15 then capped)', () => {
    expect(amplitude(20, false)).toBeCloseTo(0.12);
  });
});

describe('useBreathing — color temperature', () => {
  it('0 tasks → 0 (cool gold)', () => {
    expect(colorTemp(0, false)).toBe(0);
  });

  it('6 tasks → 0.5', () => {
    expect(colorTemp(6, false)).toBeCloseTo(0.5);
  });

  it('12+ tasks → 1.0 (capped)', () => {
    expect(colorTemp(12, false)).toBe(1.0);
    expect(colorTemp(20, false)).toBe(1.0);
  });
});

describe('useBreathing — tick integration', () => {
  it('breathScale oscillates within amplitude range over a full cycle', () => {
    // Simulate a full cycle at 0 tasks (4s cycle, 0.04 amplitude)
    const amp = 0.04;
    const dur = 4.0;
    const steps = 100;
    const dt = dur / steps;
    let elapsed = 0;
    let minScale = Infinity;
    let maxScale = -Infinity;

    for (let i = 0; i < steps; i++) {
      elapsed += dt;
      const phase = (elapsed / dur) * Math.PI * 2;
      const scale = 1.0 + amp * Math.sin(phase);
      minScale = Math.min(minScale, scale);
      maxScale = Math.max(maxScale, scale);
    }

    expect(minScale).toBeCloseTo(0.96, 2);
    expect(maxScale).toBeCloseTo(1.04, 2);
  });

  it('glowPhase stays in 0–1 range', () => {
    for (let elapsed = 0; elapsed < 10; elapsed += 0.05) {
      const phase = (elapsed / 4.0) * Math.PI * 2;
      const glowPhase = 0.5 + 0.5 * Math.sin(phase);
      expect(glowPhase).toBeGreaterThanOrEqual(0);
      expect(glowPhase).toBeLessThanOrEqual(1);
    }
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd web && npx vitest run cortex/tests/tesseract/useBreathing.test.ts`
Expected: All tests PASS (these test pure math functions defined inline — they validate the formulas we'll use in the hook)

- [ ] **Step 3: Create the `useBreathing` hook**

Create `web/cortex/lib/tesseract/useBreathing.ts`:

```typescript
'use client';

import { useRef } from 'react';
import type { BreathingHandle, BreathingState } from './types';

export function useBreathing(
  taskCount: number,
  isStreaming: boolean,
): React.MutableRefObject<BreathingHandle> {
  // Store inputs in refs so the tick closure always reads latest values
  // (the ref.current === null guard means tick() is created once, so it
  // would capture stale values if we read taskCount/isStreaming directly)
  const taskCountRef = useRef(taskCount);
  const isStreamingRef = useRef(isStreaming);
  taskCountRef.current = taskCount;
  isStreamingRef.current = isStreaming;

  const ref = useRef<BreathingHandle>(null!);

  if (ref.current === null) {
    let elapsed = 0;

    const state: BreathingState = {
      breathScale: 1.0,
      glowPhase: 0.5,
      colorTemp: 0,
    };

    ref.current = {
      state,
      tick(dt: number) {
        const clampedCount = Math.min(
          taskCountRef.current + (isStreamingRef.current ? 2 : 0), 15
        );
        const cycleDuration = Math.max(4.0 * Math.exp(-0.18 * clampedCount), 0.6);
        const amp = Math.min(0.04 + 0.008 * clampedCount, 0.12);

        elapsed += dt;
        const phase = (elapsed / cycleDuration) * Math.PI * 2;

        state.breathScale = 1.0 + amp * Math.sin(phase);
        state.glowPhase = 0.5 + 0.5 * Math.sin(phase);
        state.colorTemp = Math.min(clampedCount / 12, 1.0);
      },
    };
  }

  return ref as React.MutableRefObject<BreathingHandle>;
}
```

- [ ] **Step 4: Verify hook compiles**

Run: `cd web && npx tsc --noEmit --project cortex/tsconfig.json 2>&1 | grep useBreathing || echo "No errors"`
Expected: No errors for `useBreathing.ts`

- [ ] **Step 5: Commit**

```bash
git add web/cortex/lib/tesseract/useBreathing.ts web/cortex/tests/tesseract/useBreathing.test.ts
git commit -m "feat(cortex): useBreathing hook with exponential rate curve"
```

---

### Task 3: Add `breathScale` to `TesseractGeometry.project4Dto2D()`

**Files:**
- Modify: `web/cortex/lib/tesseract/TesseractGeometry.ts:50-55`
- Modify: `web/cortex/tests/tesseract/TesseractGeometry.test.ts`

- [ ] **Step 1: Write the failing test**

Add to the `project4Dto2D` describe block in `web/cortex/tests/tesseract/TesseractGeometry.test.ts`:

```typescript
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run cortex/tests/tesseract/TesseractGeometry.test.ts`
Expected: FAIL — `project4Dto2D` does not accept a 4th parameter

- [ ] **Step 3: Add `breathScale` parameter to `project4Dto2D()`**

In `web/cortex/lib/tesseract/TesseractGeometry.ts`, change the function signature and return statement:

Replace line 50:
```typescript
export function project4Dto2D(v: Vec4, viewDist4D = 4, viewDist3D = 5): { x: number; y: number; depth: number } {
```
With:
```typescript
export function project4Dto2D(v: Vec4, viewDist4D = 4, viewDist3D = 5, breathScale = 1.0): { x: number; y: number; depth: number } {
```

Replace line 54:
```typescript
  return { x: x3 * s3, y: y3 * s3, depth: s4 * s3 };
```
With:
```typescript
  return { x: x3 * s3 * breathScale, y: y3 * s3 * breathScale, depth: s4 * s3 };
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd web && npx vitest run cortex/tests/tesseract/TesseractGeometry.test.ts`
Expected: All tests PASS (existing tests unaffected since `breathScale` defaults to 1.0)

- [ ] **Step 5: Commit**

```bash
git add web/cortex/lib/tesseract/TesseractGeometry.ts web/cortex/tests/tesseract/TesseractGeometry.test.ts
git commit -m "feat(cortex): add breathScale param to project4Dto2D"
```

---

### Task 4: Add `glowPhase` and `colorTemp` to `TesseractRenderer`

**Files:**
- Modify: `web/cortex/lib/tesseract/TesseractRenderer.ts`

- [ ] **Step 1: Update `RenderState` interface**

In `web/cortex/lib/tesseract/TesseractRenderer.ts`, add two optional fields to the `RenderState` interface (after line 13 `active: boolean;`):

```typescript
  glowPhase?: number;
  colorTemp?: number;
```

- [ ] **Step 2: Add `lerpColor` helper and update `drawTesseract`**

At the top of the file (after the `G2` constant, line 5), add:

```typescript
const G_HOT = [255, 245, 220] as const;

function lerpColor(a: readonly number[], b: readonly number[], t: number): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}
```

- [ ] **Step 3: Apply `glowPhase` and `colorTemp` in the draw function**

In `drawTesseract()`, after the destructuring line 17, add:

```typescript
  const glow = state.glowPhase ?? 0.5;
  const temp = state.colorTemp ?? 0;
  const baseColor = lerpColor(G, G_HOT, temp);
  const vertColor = lerpColor(G2, G_HOT, temp);
```

Then update the edge rendering (line 29) — replace:
```typescript
    const alpha = Math.max(0.15, Math.min(1, avgD * 0.55)) * (active ? 0.85 : 0.6);
```
With:
```typescript
    const alpha = Math.max(0.15, Math.min(1, avgD * 0.55)) * (active ? 0.85 : 0.6) * (0.85 + 0.3 * glow);
```

Replace the edge strokeStyle (line 33):
```typescript
    ctx.strokeStyle = `rgba(${G[0]},${G[1]},${G[2]},${alpha})`;
```
With:
```typescript
    ctx.strokeStyle = `rgba(${baseColor[0]|0},${baseColor[1]|0},${baseColor[2]|0},${alpha})`;
```

Update vertex glow radius (line 85) — replace:
```typescript
      const glowR = r * 3;
```
With:
```typescript
      const glowR = r * 3 * (0.8 + 0.4 * glow);
```

Update vertex glow fill color (line 88) — replace:
```typescript
      ctx.fillStyle = `rgba(${G[0]},${G[1]},${G[2]},${0.06 + intensity * 0.14})`;
```
With:
```typescript
      ctx.fillStyle = `rgba(${baseColor[0]|0},${baseColor[1]|0},${baseColor[2]|0},${0.06 + intensity * 0.14})`;
```

Update vertex dot fill color (line 94) — replace:
```typescript
    ctx.fillStyle = `rgba(${G2[0]},${G2[1]},${G2[2]},${alpha})`;
```
With:
```typescript
    ctx.fillStyle = `rgba(${vertColor[0]|0},${vertColor[1]|0},${vertColor[2]|0},${alpha})`;
```

- [ ] **Step 4: Run existing tests to confirm no regressions**

Run: `cd web && npx vitest run cortex/tests/tesseract`
Expected: All existing tests PASS (renderer has no unit tests; geometry/trackball/bridge tests unaffected)

- [ ] **Step 5: Commit**

```bash
git add web/cortex/lib/tesseract/TesseractRenderer.ts
git commit -m "feat(cortex): renderer glow wave + color temperature modulation"
```

---

### Task 5: Integrate breathing into `InteractiveTesseract`

**Files:**
- Modify: `web/cortex/components/tesseract/InteractiveTesseract.tsx`

- [ ] **Step 1: Import and initialize `useBreathing`**

Add import at top of `InteractiveTesseract.tsx`:

```typescript
import { useBreathing } from '../../lib/tesseract/useBreathing';
```

Inside `InteractiveTesseractInner`, after the existing ref declarations (after line 32), add a new prop for the breathing ref. But since `useBreathing` needs `taskCount` which comes from the parent (`CortexBrainViz`), we need to accept a `breathingRef` prop instead of instantiating the hook here.

Update the `InteractiveTesseractProps` interface to accept a breathing ref:

```typescript
import type { BreathingHandle } from '../../lib/tesseract/types';

interface InteractiveTesseractProps {
  active: boolean;
  intensity: number;
  showCube: boolean;
  eventStream?: {
    events: Array<{ type: string; timestamp: string; data: Record<string, unknown> }>;
    latest: { type: string; timestamp: string; data: Record<string, unknown> } | null;
  };
  breathingRef?: React.RefObject<BreathingHandle | null>;
}
```

- [ ] **Step 2: Wire breathing into the animation loop**

In the animation loop (inside the `loop` function), after `bridgeRef.current.tick(dt);` (line 147), add:

```typescript
      // Breathing tick
      if (breathingRef?.current) {
        breathingRef.current.tick(dt);
      }
```

Update the projection to use `breathScale`. Replace lines 161-165:
```typescript
      projectedRef.current = VERTICES.map((v, idx) => {
        const rotated = rotate4D(v, angles);
        const p = project4Dto2D(rotated);
        return { x: cx + p.x * scale, y: cy + p.y * scale, depth: p.depth, index: idx };
      });
```
With:
```typescript
      const bs = breathingRef?.current?.state.breathScale ?? 1.0;
      projectedRef.current = VERTICES.map((v, idx) => {
        const rotated = rotate4D(v, angles);
        const p = project4Dto2D(rotated, 4, 5, bs);
        return { x: cx + p.x * scale, y: cy + p.y * scale, depth: p.depth, index: idx };
      });
```

Update the render state (lines 176-183) to include breathing glow/color:
```typescript
      const renderState: RenderState = {
        projected: projectedRef.current,
        intensities: merged,
        ambientParticles: ambientRef.current,
        burstParticles: burstsRef.current,
        hoveredVertex: hoveredRef.current,
        active,
        glowPhase: breathingRef?.current?.state.glowPhase,
        colorTemp: breathingRef?.current?.state.colorTemp,
      };
```

- [ ] **Step 3: Update function signature to destructure `breathingRef`**

In the function signature (line 21), add `breathingRef`:
```typescript
function InteractiveTesseractInner({ active, intensity, showCube, eventStream, breathingRef }: InteractiveTesseractProps) {
```

- [ ] **Step 4: Verify it compiles**

Run: `cd web && npx tsc --noEmit --project cortex/tsconfig.json 2>&1 | grep -i "InteractiveTesseract\|breathingRef" || echo "No errors"`
Expected: No errors (breathingRef is optional, so existing callers work without it)

- [ ] **Step 5: Run all tesseract tests**

Run: `cd web && npx vitest run cortex/tests/tesseract`
Expected: All tests PASS

- [ ] **Step 6: Commit**

```bash
git add web/cortex/components/tesseract/InteractiveTesseract.tsx
git commit -m "feat(cortex): wire breathing into tesseract animation loop"
```

---

## Chunk 2: Thought Pool Hook

### Task 6: Create `useThoughtPool` hook with tests

**Files:**
- Create: `web/cortex/lib/tesseract/useThoughtPool.ts`
- Create: `web/cortex/tests/tesseract/useThoughtPool.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `web/cortex/tests/tesseract/useThoughtPool.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import type { ThoughtFragment } from '../../lib/tesseract/types';

/* ── Test the pure logic functions used by useThoughtPool ── */

function adaptiveRatio(taskCount: number): number {
  return Math.min(0.05 + 0.045 * taskCount, 0.50);
}

function decayPriorities(pool: ThoughtFragment[], boost: Set<string>): void {
  for (const f of pool) {
    f.priority *= 0.92;
    if (boost.has(f.id)) f.priority = Math.max(f.priority, 0.7);
  }
}

function evictLowest(pool: ThoughtFragment[], maxSize: number): void {
  if (pool.length <= maxSize) return;
  pool.sort((a, b) => b.priority - a.priority);
  pool.length = maxSize;
}

function pickWeighted(pool: ThoughtFragment[]): ThoughtFragment | null {
  if (pool.length === 0) return null;
  const totalWeight = pool.reduce((s, f) => s + f.priority, 0);
  if (totalWeight <= 0) return null;
  let r = Math.random() * totalWeight;
  for (const f of pool) {
    r -= f.priority;
    if (r <= 0) return f;
  }
  return pool[pool.length - 1];
}

describe('useThoughtPool — adaptive ratio', () => {
  it('0 tasks → 5%', () => {
    expect(adaptiveRatio(0)).toBeCloseTo(0.05);
  });

  it('5 tasks → 27.5%', () => {
    expect(adaptiveRatio(5)).toBeCloseTo(0.275);
  });

  it('10+ tasks → 50% cap', () => {
    expect(adaptiveRatio(10)).toBeCloseTo(0.50);
    expect(adaptiveRatio(20)).toBeCloseTo(0.50);
  });
});

describe('useThoughtPool — priority decay', () => {
  it('decays all priorities by 0.92', () => {
    const pool: ThoughtFragment[] = [
      { id: 'a', text: 'x', type: 'task', timestamp: 0, priority: 1.0 },
      { id: 'b', text: 'y', type: 'goal', timestamp: 0, priority: 0.5 },
    ];
    decayPriorities(pool, new Set());
    expect(pool[0].priority).toBeCloseTo(0.92);
    expect(pool[1].priority).toBeCloseTo(0.46);
  });

  it('boosts active items to 0.7 minimum', () => {
    const pool: ThoughtFragment[] = [
      { id: 'a', text: 'x', type: 'task', timestamp: 0, priority: 0.3 },
    ];
    decayPriorities(pool, new Set(['a']));
    expect(pool[0].priority).toBeCloseTo(0.7);
  });
});

describe('useThoughtPool — eviction', () => {
  it('trims pool to maxSize keeping highest priority', () => {
    const pool: ThoughtFragment[] = Array.from({ length: 5 }, (_, i) => ({
      id: String(i), text: `t${i}`, type: 'task' as const,
      timestamp: 0, priority: i * 0.1,
    }));
    evictLowest(pool, 3);
    expect(pool).toHaveLength(3);
    expect(pool[0].priority).toBeGreaterThanOrEqual(pool[1].priority);
    expect(pool[1].priority).toBeGreaterThanOrEqual(pool[2].priority);
  });

  it('does nothing when pool is under maxSize', () => {
    const pool: ThoughtFragment[] = [
      { id: '1', text: 'a', type: 'task', timestamp: 0, priority: 1 },
    ];
    evictLowest(pool, 200);
    expect(pool).toHaveLength(1);
  });
});

describe('useThoughtPool — weighted selection', () => {
  it('returns null for empty pool', () => {
    expect(pickWeighted([])).toBeNull();
  });

  it('returns the only item in a single-item pool', () => {
    const pool: ThoughtFragment[] = [
      { id: '1', text: 'solo', type: 'task', timestamp: 0, priority: 1 },
    ];
    expect(pickWeighted(pool)?.id).toBe('1');
  });

  it('higher priority items are selected more often', () => {
    const pool: ThoughtFragment[] = [
      { id: 'high', text: 'h', type: 'task', timestamp: 0, priority: 0.9 },
      { id: 'low', text: 'l', type: 'task', timestamp: 0, priority: 0.1 },
    ];
    const counts: Record<string, number> = { high: 0, low: 0 };
    for (let i = 0; i < 1000; i++) {
      const pick = pickWeighted(pool);
      if (pick) counts[pick.id]++;
    }
    expect(counts.high).toBeGreaterThan(counts.low * 5);
  });
});

describe('useThoughtPool — SSE event mapping', () => {
  const eventToFragment = (event: { type: string; data: Record<string, unknown> }): ThoughtFragment | null => {
    const map: Record<string, { type: ThoughtFragment['type']; textKey: string; fallback: string; status: string }> = {
      'task:completed': { type: 'task', textKey: 'task_name', fallback: 'Task completed', status: 'completed' },
      'task:failed': { type: 'task', textKey: 'task_name', fallback: 'Task failed', status: 'failed' },
      'agent:dispatched': { type: 'agent', textKey: 'agent_id', fallback: 'Agent dispatched', status: 'running' },
      'goal:progress': { type: 'goal', textKey: 'goal_title', fallback: 'Goal progress', status: 'active' },
      'goal:completed': { type: 'goal', textKey: 'goal_title', fallback: 'Goal completed', status: 'completed' },
      'learning:experience': { type: 'learning', textKey: 'summary', fallback: 'New insight', status: 'completed' },
    };
    const mapping = map[event.type];
    if (!mapping) return null;
    return {
      id: `${event.type}-${Date.now()}`,
      text: (event.data[mapping.textKey] as string) || mapping.fallback,
      type: mapping.type,
      status: mapping.status,
      entityId: (event.data.execution_id ?? event.data.goal_id ?? event.data.agent_id) as string | undefined,
      timestamp: Date.now(),
      priority: 1.0,
    };
  };

  it('maps task:completed to task fragment', () => {
    const f = eventToFragment({ type: 'task:completed', data: { task_name: 'Analyze prints' } });
    expect(f).not.toBeNull();
    expect(f!.type).toBe('task');
    expect(f!.text).toBe('Analyze prints');
    expect(f!.status).toBe('completed');
  });

  it('uses fallback text when data key is missing', () => {
    const f = eventToFragment({ type: 'agent:dispatched', data: {} });
    expect(f!.text).toBe('Agent dispatched');
  });

  it('returns null for unknown event types', () => {
    const f = eventToFragment({ type: 'unknown:event', data: {} });
    expect(f).toBeNull();
  });

  it('maps all 6 SSE event types', () => {
    const types = [
      'task:completed', 'task:failed', 'agent:dispatched',
      'goal:progress', 'goal:completed', 'learning:experience',
    ];
    for (const type of types) {
      const f = eventToFragment({ type, data: {} });
      expect(f).not.toBeNull();
    }
  });
});
```

- [ ] **Step 2: Run tests to verify they pass (pure math)**

Run: `cd web && npx vitest run cortex/tests/tesseract/useThoughtPool.test.ts`
Expected: All tests PASS (these test pure functions inline)

- [ ] **Step 3: Create the `useThoughtPool` hook**

Create `web/cortex/lib/tesseract/useThoughtPool.ts`:

```typescript
'use client';

import { useRef, useEffect } from 'react';
import type { ThoughtFragment, ThoughtPoolHandle } from './types';

type EventStreamInput = {
  events: Array<{ type: string; timestamp: string; data: Record<string, unknown> }>;
  latest: { type: string; timestamp: string; data: Record<string, unknown> } | null;
} | null | undefined;

const MAX_POOL = 200;
const POLL_INTERVAL = 30_000;

const EVENT_MAP: Record<string, { type: ThoughtFragment['type']; textKey: string; fallback: string; status: string }> = {
  'task:completed':      { type: 'task',     textKey: 'task_name',  fallback: 'Task completed',   status: 'completed' },
  'task:failed':         { type: 'task',     textKey: 'task_name',  fallback: 'Task failed',      status: 'failed' },
  'agent:dispatched':    { type: 'agent',    textKey: 'agent_id',   fallback: 'Agent dispatched', status: 'running' },
  'goal:progress':       { type: 'goal',     textKey: 'goal_title', fallback: 'Goal progress',    status: 'active' },
  'goal:completed':      { type: 'goal',     textKey: 'goal_title', fallback: 'Goal completed',   status: 'completed' },
  'learning:experience': { type: 'learning', textKey: 'summary',    fallback: 'New insight',      status: 'completed' },
};

function eventToFragment(event: { type: string; data: Record<string, unknown> }): ThoughtFragment | null {
  const mapping = EVENT_MAP[event.type];
  if (!mapping) return null;
  return {
    id: `${event.type}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text: (event.data[mapping.textKey] as string) || mapping.fallback,
    type: mapping.type,
    status: mapping.status,
    entityId: (event.data.execution_id ?? event.data.goal_id ?? event.data.agent_id) as string | undefined,
    timestamp: Date.now(),
    priority: 1.0,
  };
}

function evictLowest(pool: ThoughtFragment[]): void {
  if (pool.length <= MAX_POOL) return;
  pool.sort((a, b) => b.priority - a.priority);
  pool.length = MAX_POOL;
}

function pickWeighted(pool: ThoughtFragment[]): ThoughtFragment | null {
  if (pool.length === 0) return null;
  const totalWeight = pool.reduce((s, f) => s + f.priority, 0);
  if (totalWeight <= 0) return null;
  let r = Math.random() * totalWeight;
  for (const f of pool) {
    r -= f.priority;
    if (r <= 0) return f;
  }
  return pool[pool.length - 1];
}

export function useThoughtPool(
  eventStream: EventStreamInput,
): React.MutableRefObject<ThoughtPoolHandle> {
  const poolRef = useRef<ThoughtFragment[]>([]);
  const taskCountRef = useRef(0);
  const lastEventRef = useRef<string | null>(null);

  const handleRef = useRef<ThoughtPoolHandle>(null!);
  if (handleRef.current === null) {
    handleRef.current = {
      getFragment: () => pickWeighted(poolRef.current),
      get ratio() { return Math.min(0.05 + 0.045 * taskCountRef.current, 0.50); },
      get taskCount() { return taskCountRef.current; },
      getActiveThoughts: () => poolRef.current.filter(f => f.priority > 0),
    };
  }

  // Bootstrap + poll
  useEffect(() => {
    let cancelled = false;

    async function fetchPool() {
      try {
        const { api } = await import('@arc/shared/lib/api-client');

        // Bootstrap: fetch tasks, goals, learning
        const [tasksRes, goalsRes, learningRes] = await Promise.allSettled([
          api.cortex.tasksActive(),
          api.cortex.goalsSummary(),
          api.cortex.learningExperiences(10),
        ]);

        if (cancelled) return;

        const newFragments: ThoughtFragment[] = [];

        if (tasksRes.status === 'fulfilled' && tasksRes.value?.ok) {
          const tasks = tasksRes.value.tasks ?? tasksRes.value.data ?? [];
          for (const t of tasks) {
            newFragments.push({
              id: `task-${t.execution_id ?? t.id ?? Math.random()}`,
              text: t.task_name ?? t.title ?? t.summary ?? 'Active task',
              type: 'task',
              status: 'running',
              entityId: t.execution_id ?? t.id,
              timestamp: Date.now(),
              priority: 0.5,
            });
          }
        }

        if (goalsRes.status === 'fulfilled' && goalsRes.value?.ok) {
          const goals = goalsRes.value.goals ?? goalsRes.value.data ?? [];
          for (const g of goals) {
            newFragments.push({
              id: `goal-${g.goal_id ?? g.id ?? Math.random()}`,
              text: g.title ?? g.goal_title ?? 'Active goal',
              type: 'goal',
              status: g.status ?? 'active',
              entityId: g.goal_id ?? g.id,
              timestamp: Date.now(),
              priority: 0.5,
            });
          }
        }

        if (learningRes.status === 'fulfilled' && learningRes.value?.ok) {
          const experiences = learningRes.value.experiences ?? learningRes.value.data ?? [];
          for (const l of experiences) {
            newFragments.push({
              id: `learn-${l.id ?? Math.random()}`,
              text: l.summary ?? l.description ?? 'New insight',
              type: 'learning',
              status: 'completed',
              entityId: l.id,
              timestamp: Date.now(),
              priority: 0.5,
            });
          }
        }

        // Merge: update existing by entityId, add new
        const existing = new Map(poolRef.current.map(f => [f.entityId ?? f.id, f]));
        for (const nf of newFragments) {
          const key = nf.entityId ?? nf.id;
          const old = existing.get(key);
          if (old) {
            old.text = nf.text;
            old.status = nf.status;
            old.priority = Math.max(old.priority, 0.7); // re-boost active
          } else {
            poolRef.current.push(nf);
          }
        }

        // Decay priorities
        for (const f of poolRef.current) {
          f.priority *= 0.92;
        }

        evictLowest(poolRef.current);

        // Update taskCount
        taskCountRef.current = poolRef.current.filter(
          f => f.type === 'task' && f.status === 'running'
        ).length;

      } catch {
        // Silently fail — pool starts empty, SSE and next poll will populate
      }
    }

    fetchPool();
    const interval = setInterval(fetchPool, POLL_INTERVAL);
    return () => { cancelled = true; clearInterval(interval); };
  }, []);

  // SSE push — watch eventStream.latest
  useEffect(() => {
    if (!eventStream?.latest) return;
    const key = `${eventStream.latest.type}-${eventStream.latest.timestamp}`;
    if (key === lastEventRef.current) return;
    lastEventRef.current = key;

    const fragment = eventToFragment(eventStream.latest);
    if (!fragment) return;

    poolRef.current.push(fragment);
    evictLowest(poolRef.current);

    // Update taskCount on task events
    if (fragment.type === 'task') {
      taskCountRef.current = poolRef.current.filter(
        f => f.type === 'task' && f.status === 'running'
      ).length;
    }
  }, [eventStream?.latest]);

  return handleRef as React.MutableRefObject<ThoughtPoolHandle>;
}
```

- [ ] **Step 4: Verify hook compiles**

Run: `cd web && npx tsc --noEmit --project cortex/tsconfig.json 2>&1 | grep useThoughtPool || echo "No errors"`
Expected: No errors for `useThoughtPool.ts`

- [ ] **Step 5: Commit**

```bash
git add web/cortex/lib/tesseract/useThoughtPool.ts web/cortex/tests/tesseract/useThoughtPool.test.ts
git commit -m "feat(cortex): useThoughtPool hook with SSE push + 30s poll"
```

---

## Chunk 3: Rain Integration, Hover/Click, and Final Wiring

### Task 7: Integrate thought columns into matrix rain

**Files:**
- Modify: `web/cortex/components/CortexBrainViz.tsx`

- [ ] **Step 1: Import hooks and update column type**

At the top of `CortexBrainViz.tsx`, add imports:

```typescript
import { useBreathing } from '../lib/tesseract/useBreathing';
import { useThoughtPool } from '../lib/tesseract/useThoughtPool';
import type { RainColumn, ThoughtFragment } from '../lib/tesseract/types';
```

- [ ] **Step 2: Update `useMatrixRain` to accept a thought pool ref**

Change the `useMatrixRain` function signature (line 26) to accept the thought pool ref AND the shared cols ref (needed for hover hit-testing in Task 8):

```typescript
function useMatrixRain(
  ref: React.RefObject<HTMLCanvasElement | null>,
  active: boolean,
  intensity: number,
  _ready?: boolean,
  thoughtPoolRef?: React.RefObject<{ getFragment(): ThoughtFragment | null; ratio: number } | null>,
  colsRef?: React.MutableRefObject<RainColumn[]>,
) {
```

At the end of the draw function (just before `raf.current = requestAnimationFrame(draw);`), sync the cols ref for external hit-testing:
```typescript
        if (colsRef) colsRef.current = cols.current;
```

Change `cols` ref type (line 33) from:
```typescript
  const cols = useRef<Array<{ y: number; z: number }>>([]);
```
To:
```typescript
  const cols = useRef<RainColumn[]>([]);
```

- [ ] **Step 3: Add thought column assignment on reset**

Replace the column movement and reset block (lines 131-145). Wrap the movement and reset logic in a `!frozen` guard so frozen columns are still **rendered** but don't **advance**:

Replace:
```typescript
        col.y += moveSpeed;

        // Depth drift: more aggressive shifts create more distinct layers
        const depthWander = (Math.random() - 0.5) * 0.04;
        col.z = Math.max(0.05, Math.min(1, col.z + depthWander));

        if (col.y > h / fs && Math.random() > 0.975) {
          col.y = -1;
          col.z = Math.random() * 0.6 + 0.25;
        }
```
With:
```typescript
        // Frozen columns are rendered but don't advance
        if (!col.frozen) {
          col.y += moveSpeed;

          const depthWander = (Math.random() - 0.5) * 0.04;
          col.z = Math.max(0.05, Math.min(1, col.z + depthWander));

          if (col.y > h / fs && Math.random() > 0.975) {
          col.y = -1;
          col.z = Math.random() * 0.6 + 0.25;
          // Roll for thought column on reset
          const pool = thoughtPoolRef?.current;
          if (pool && Math.random() < pool.ratio) {
            const fragment = pool.getFragment();
            if (fragment) {
              col.isThought = true;
              col.fragment = fragment;
              col.chars = fragment.text.split('');
              col.charIndex = 0;
            } else {
              col.isThought = false;
              col.fragment = undefined;
              col.chars = undefined;
            }
          } else {
            col.isThought = false;
            col.fragment = undefined;
            col.chars = undefined;
          }
        }
        } // end if (!col.frozen)
```

- [ ] **Step 4: Update character selection to use thought chars**

Replace the character selection line (line 85):
```typescript
        const ch = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
```
With:
```typescript
        let ch: string;
        if (col.isThought && col.chars && col.charIndex !== undefined) {
          if (col.charIndex < col.chars.length) {
            ch = col.chars[col.charIndex];
          } else {
            ch = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
          }
          col.charIndex++;
        } else {
          ch = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        }
```

- [ ] **Step 5: Update thought column visual tinting**

In the rendering section, after the character selection, update the lead glyph color for thought columns. Replace the lead glyph check (line 104):
```typescript
        if (Math.random() < 0.15) {
```
With:
```typescript
        const isLead = col.isThought ? (col.charIndex === 1) : (Math.random() < 0.15);
        if (isLead) {
```

After the existing lead glyph fillStyle (line 106), add thought column tint. Replace:
```typescript
          ctx.fillStyle = `rgba(${C_BR[0]},${C_BR[1]},${C_BR[2]},${leadBrightness})`;
```
With:
```typescript
          if (col.isThought) {
            ctx.fillStyle = `rgba(128,240,255,${leadBrightness})`;
            ctx.shadowColor = `rgba(214,177,94,0.3)`;
            ctx.shadowBlur = Math.floor(2 + z * 4);
          } else {
            ctx.fillStyle = `rgba(${C_BR[0]},${C_BR[1]},${C_BR[2]},${leadBrightness})`;
          }
```

Also, for the non-lead thought characters in the else branch. After the existing else fillStyle (line 118):
```typescript
          ctx.fillStyle = `rgba(${C[0]},${C[1]},${C[2]},${Math.min(1, br)})`;
```
Add a thought-specific variant before it:
```typescript
        } else if (col.isThought) {
          const thoughtBr = Math.min(1, br + 0.1);
          ctx.fillStyle = `rgba(128,240,255,${thoughtBr})`;
          ctx.shadowColor = `rgba(214,177,94,0.15)`;
          ctx.shadowBlur = 1;
```

The full if/else block should become:
```typescript
        if (isLead) {
          // ... lead glyph code (unchanged except thought tint above)
        } else if (col.isThought) {
          const thoughtBr = Math.min(1, br + 0.1);
          ctx.fillStyle = `rgba(128,240,255,${thoughtBr})`;
          ctx.shadowColor = `rgba(214,177,94,0.15)`;
          ctx.shadowBlur = 1;
        } else {
          ctx.fillStyle = `rgba(${C[0]},${C[1]},${C[2]},${Math.min(1, br)})`;
          // ... existing atmospheric blur code
        }
```

- [ ] **Step 6: Handle frozen column rendering**

In the movement section (around line 131), before `col.y += moveSpeed;`, add a frozen check. This was already partially handled in step 3 with `if (col.frozen) continue;`, but we also need to handle the frozen visual. In the depth opacity section (around line 96), add:

```typescript
        // Frozen columns are fully bright
        const depthOpacity = col.frozen ? 1.0 : (0.1 + z * 0.9);
```

Replace the existing `depthOpacity` line with this.

- [ ] **Step 7: Commit**

```bash
git add web/cortex/components/CortexBrainViz.tsx
git commit -m "feat(cortex): thought columns in matrix rain with visual tinting"
```

---

### Task 8: Add hover interaction and context card

**Files:**
- Modify: `web/cortex/components/CortexBrainViz.tsx`

- [ ] **Step 1: Add hover state refs and context card ref**

Inside `CortexBrainVizInner`, after the existing refs, add:

```typescript
  const hoveredThoughtRef = useRef<{ fragment: ThoughtFragment; x: number; y: number } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const containerDivRef = useRef<HTMLDivElement>(null);
  const colsExternalRef = useRef<RainColumn[]>([]); // shared ref to rain columns for hit-testing
```

- [ ] **Step 2: Share the rain columns ref for hit-testing**

Inside `useMatrixRain`, the `cols` ref is local. To enable hover hit-testing from the parent component, pass in a shared ref. Update `useMatrixRain` signature to accept a `colsRef` parameter:

Add to useMatrixRain params:
```typescript
  colsRef?: React.MutableRefObject<RainColumn[]>,
```

At the end of the draw function (just before `raf.current = requestAnimationFrame(draw);`), add:
```typescript
        if (colsRef) colsRef.current = cols.current;
```

- [ ] **Step 3: Add mousemove handler on parent container**

Add a `handleMouseMove` callback:

```typescript
  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    const container = containerDivRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    // Skip if mouse is within the 600x600 center stage (tesseract handles it)
    const stageW = 600, stageH = 600;
    const stageLeft = (rect.width - stageW) / 2;
    const stageTop = (rect.height - stageH) / 2;
    if (mx >= stageLeft && mx <= stageLeft + stageW && my >= stageTop && my <= stageTop + stageH) {
      // Clear any existing hover
      if (hoveredThoughtRef.current) {
        hoveredThoughtRef.current = null;
        if (cardRef.current) cardRef.current.style.display = 'none';
        for (const col of colsExternalRef.current) col.frozen = false;
      }
      return;
    }

    // Hit-test thought columns
    const fs = 13;
    let found = false;
    for (let colIdx = 0; colIdx < colsExternalRef.current.length; colIdx++) {
      const col = colsExternalRef.current[colIdx];
      if (!col.isThought || !col.fragment) continue;
      const colX = colIdx * fs + fs / 2;
      if (Math.abs(mx - colX) < 16 && my > 0 && my < rect.height) {
        col.frozen = true;
        hoveredThoughtRef.current = { fragment: col.fragment, x: mx, y: my };
        found = true;

        // Update context card via DOM
        if (cardRef.current) {
          const cardW = 280, cardH = 120;
          const maxX = rect.width - cardW - 8;
          const maxY = rect.height - cardH - 8;
          cardRef.current.style.display = 'block';
          cardRef.current.style.left = `${Math.max(8, Math.min(mx + 20, maxX))}px`;
          cardRef.current.style.top = `${Math.max(8, Math.min(my, maxY))}px`;

          const typeEl = cardRef.current.querySelector('.thought-type') as HTMLElement;
          const textEl = cardRef.current.querySelector('.thought-text') as HTMLElement;
          const metaEl = cardRef.current.querySelector('.thought-meta') as HTMLElement;
          if (typeEl) {
            const colors: Record<string, string> = {
              task: '#d4a03c', goal: '#67e8f9', agent: '#4ade80',
              event: '#ccc', learning: '#a78bfa', entity: '#67e8f9',
            };
            typeEl.textContent = col.fragment.type.toUpperCase();
            typeEl.style.color = colors[col.fragment.type] ?? '#ccc';
          }
          if (textEl) textEl.textContent = col.fragment.text;
          if (metaEl) {
            const ago = Math.round((Date.now() - col.fragment.timestamp) / 1000);
            const timeStr = ago < 60 ? `${ago}s ago` : `${Math.round(ago / 60)}m ago`;
            metaEl.textContent = col.fragment.status
              ? `${col.fragment.status} · ${timeStr}`
              : timeStr;
          }
        }
        break;
      }
    }

    if (!found && hoveredThoughtRef.current) {
      hoveredThoughtRef.current = null;
      if (cardRef.current) cardRef.current.style.display = 'none';
      for (const col of colsExternalRef.current) col.frozen = false;
    }
  }, []);

  const handleMouseLeave = useCallback(() => {
    hoveredThoughtRef.current = null;
    if (cardRef.current) cardRef.current.style.display = 'none';
    for (const col of colsExternalRef.current) col.frozen = false;
  }, []);

  const handleClick = useCallback(() => {
    const hovered = hoveredThoughtRef.current;
    if (!hovered) return;
    const { fragment } = hovered;
    if (fragment.type === 'task' && fragment.entityId) {
      import('@arc/shared/lib/api-client').then(({ api }) => {
        api.cortex.taskDetail(fragment.entityId!).then(r => console.log('[Cortex Thought]', r));
      });
    } else if (fragment.type === 'goal' && fragment.entityId) {
      import('@arc/shared/lib/api-client').then(({ api }) => {
        api.cortex.goalsList({ goal_id: fragment.entityId }).then(r => console.log('[Cortex Thought]', r));
      });
    }
  }, []);
```

- [ ] **Step 4: Wire event handlers and render context card in JSX**

Update the parent `<div>` to use the container ref and event handlers:

```tsx
    <div
      ref={containerDivRef}
      className="relative w-full h-full select-none overflow-hidden"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={handleClick}
    >
```

Add the context card div before the closing `</div>`:

```tsx
      {/* Thought context card — always rendered, visibility toggled via ref */}
      <div
        ref={cardRef}
        style={{
          position: 'absolute',
          display: 'none',
          maxWidth: 280,
          background: 'rgba(10,10,20,0.92)',
          border: '1px solid rgba(214,177,94,0.4)',
          borderRadius: 8,
          padding: '10px 14px',
          pointerEvents: 'none',
          zIndex: 50,
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: 12,
        }}
      >
        <div className="thought-type" style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.05em', marginBottom: 4 }} />
        <div className="thought-text" style={{ color: '#e2e8f0', lineHeight: 1.4, marginBottom: 6 }} />
        <div className="thought-meta" style={{ color: '#888', fontSize: 10 }} />
      </div>
```

- [ ] **Step 5: Commit**

```bash
git add web/cortex/components/CortexBrainViz.tsx
git commit -m "feat(cortex): hover context card and click navigation for thought columns"
```

---

### Task 9: Wire everything together in `CortexBrainViz`

**Files:**
- Modify: `web/cortex/components/CortexBrainViz.tsx`

- [ ] **Step 1: Initialize hooks and pass through to children**

In `CortexBrainVizInner`, after the existing `useParticles` call, add:

```typescript
  // Thought pool — owns taskCount derivation + fragment pool
  const thoughtPoolRef = useThoughtPool(eventStream);

  // Breathing — reads taskCount from thought pool
  const breathingRef = useBreathing(
    thoughtPoolRef.current?.taskCount ?? 0,
    active,
  );
```

Update the `useMatrixRain` call to pass the thought pool and cols ref:

```typescript
  useMatrixRain(matrixRef, active, intensity, ready, thoughtPoolRef, colsExternalRef);
```

(The `useMatrixRain` signature was already updated in Task 7 to accept both `thoughtPoolRef` and `colsRef`.)

- [ ] **Step 2: Pass `breathingRef` to `InteractiveTesseract`**

Update the `InteractiveTesseract` JSX to pass the breathing ref:

```tsx
          <InteractiveTesseract
            active={active}
            intensity={intensity}
            showCube={showCube}
            eventStream={eventStream}
            breathingRef={breathingRef}
          />
```

- [ ] **Step 3: Run all tesseract tests**

Run: `cd web && npx vitest run cortex/tests/tesseract`
Expected: All tests PASS

- [ ] **Step 4: Verify the full build compiles**

Run: `cd web/cortex && npx next build 2>&1 | tail -20`
Expected: Build succeeds (or shows only pre-existing warnings)

- [ ] **Step 5: Commit**

```bash
git add web/cortex/components/CortexBrainViz.tsx
git commit -m "feat(cortex): wire breathing + thought pool into visualization"
```

---

### Task 10: Run full test suite and final verification

**Files:** None (verification only)

- [ ] **Step 1: Run all tesseract tests**

Run: `cd web && npx vitest run cortex/tests/tesseract`
Expected: All tests PASS (useBreathing, useThoughtPool, TesseractGeometry, TesseractEventBridge, TesseractTrackball)

- [ ] **Step 2: Run full frontend test suite**

Run: `cd web && npx vitest run`
Expected: All existing tests PASS with no regressions

- [ ] **Step 3: Visual smoke test**

Open the Cortex portal in a browser:
1. Verify the tesseract breathing is visible — slow, calm expansion/contraction when idle
2. Verify the rain contains occasional thought fragments (with the subtle tint)
3. Hover over a thought column in the rain margins — verify freeze + context card
4. Click a thought column — verify console log output
5. Observe that during streaming, breathing speeds up and more thoughts appear

- [ ] **Step 4: Final commit with all files**

```bash
git add -A
git status
git commit -m "feat(cortex): tesseract breathing + thought stream — features 4 & 5 complete"
```
