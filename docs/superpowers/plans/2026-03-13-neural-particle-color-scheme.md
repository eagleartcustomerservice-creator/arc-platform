# Neural Particle Color Scheme Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the single gold color on neural particles with a soft pastel palette mapped to 4 subsystem categories, with activity-weighted spawning and blended connection lines.

**Architecture:** Add group constants to `types.ts`, expose intensities from `InteractiveTesseract` via a shared ref, update `useParticles` to assign groups on spawn and render with group colors. ~50 lines across 3 files.

**Tech Stack:** React 19, TypeScript, Vitest, HTML5 Canvas

**Spec:** `docs/superpowers/specs/2026-03-13-neural-particle-color-scheme-design.md`

**Test command:** `cd web && npx vitest run cortex/tests/tesseract`

---

## Chunk 1: Constants, Data Threading, and Particle Rendering

### Task 1: Add group constants to `types.ts` with tests

**Files:**
- Modify: `web/cortex/lib/tesseract/types.ts`
- Create: `web/cortex/tests/tesseract/particleGroups.test.ts`

- [ ] **Step 1: Write the tests**

Create `web/cortex/tests/tesseract/particleGroups.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { SUBSYSTEM_GROUP, GROUP_COLORS } from '../../lib/tesseract/types';

describe('particle group constants', () => {
  it('SUBSYSTEM_GROUP has 16 entries', () => {
    expect(SUBSYSTEM_GROUP).toHaveLength(16);
  });

  it('all group indices are 0–3', () => {
    for (const g of SUBSYSTEM_GROUP) {
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThanOrEqual(3);
    }
  });

  it('GROUP_COLORS has 4 entries', () => {
    expect(GROUP_COLORS).toHaveLength(4);
  });

  it('each color is a valid RGB triple', () => {
    for (const c of GROUP_COLORS) {
      expect(c).toHaveLength(3);
      for (const v of c) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(255);
      }
    }
  });

  it('maps Memory (0) to Cognitive (0)', () => {
    expect(SUBSYSTEM_GROUP[0]).toBe(0);
  });

  it('maps Tasks (3) to Execution (1)', () => {
    expect(SUBSYSTEM_GROUP[3]).toBe(1);
  });

  it('maps Goals (1) to Strategic (2)', () => {
    expect(SUBSYSTEM_GROUP[1]).toBe(2);
  });

  it('maps Governance (11) to Governance (3)', () => {
    expect(SUBSYSTEM_GROUP[11]).toBe(3);
  });
});

describe('pickGroup — weighted selection', () => {
  function pickGroup(intensities: Float32Array, subsystemGroup: number[]): number {
    let sum = 0;
    const active: number[] = [];
    for (let i = 0; i < 16; i++) {
      if (intensities[i] > 0.2) { active.push(i); sum += intensities[i]; }
    }
    if (active.length === 0) return Math.floor(Math.random() * 4);
    let r = Math.random() * sum;
    for (const idx of active) {
      r -= intensities[idx];
      if (r <= 0) return subsystemGroup[idx];
    }
    return subsystemGroup[active[active.length - 1]];
  }

  it('returns random 0–3 when all intensities are zero', () => {
    const intensities = new Float32Array(16);
    const results = new Set<number>();
    for (let i = 0; i < 100; i++) results.add(pickGroup(intensities, SUBSYSTEM_GROUP));
    // Should produce at least 2 different groups over 100 tries
    expect(results.size).toBeGreaterThanOrEqual(2);
  });

  it('returns random 0–3 when all intensities are below threshold', () => {
    const intensities = new Float32Array(16).fill(0.15);
    const results = new Set<number>();
    for (let i = 0; i < 100; i++) results.add(pickGroup(intensities, SUBSYSTEM_GROUP));
    expect(results.size).toBeGreaterThanOrEqual(2);
  });

  it('heavily favors execution group when only execution subsystems are active', () => {
    const intensities = new Float32Array(16).fill(0);
    // Tasks (3), Agents (2), Orchestration (8), Runtime (15) → all Execution (group 1)
    intensities[3] = 0.8;
    intensities[2] = 0.6;
    let execCount = 0;
    for (let i = 0; i < 1000; i++) {
      if (pickGroup(intensities, SUBSYSTEM_GROUP) === 1) execCount++;
    }
    expect(execCount).toBeGreaterThan(800);
  });
});
```

- [ ] **Step 2: Add constants to `types.ts`**

Append to the end of `web/cortex/lib/tesseract/types.ts`:

```typescript
/* ── Particle Groups ───────────────────────────────────── */

/** Maps each of the 16 subsystem vertex indices to one of 4 groups */
export const SUBSYSTEM_GROUP: number[] = [
  0, // 0  Memory       → Cognitive
  2, // 1  Goals        → Strategic
  1, // 2  Agents       → Execution
  1, // 3  Tasks        → Execution
  0, // 4  Knowledge    → Cognitive
  2, // 5  Strategy     → Strategic
  0, // 6  Learning     → Cognitive
  2, // 7  Intent       → Strategic
  1, // 8  Orchestration→ Execution
  0, // 9  World Model  → Cognitive
  2, // 10 Planning     → Strategic
  3, // 11 Governance   → Governance
  3, // 12 Audit        → Governance
  3, // 13 Simulation   → Governance
  3, // 14 Tools        → Governance
  1, // 15 Runtime      → Execution
];

/** Soft pastel colors per group: Cognitive, Execution, Strategic, Governance */
export const GROUP_COLORS: [number, number, number][] = [
  [147, 197, 253], // Cognitive  — light blue
  [253, 186, 116], // Execution  — peach
  [110, 231, 183], // Strategic  — mint
  [196, 181, 253], // Governance — lavender
];
```

- [ ] **Step 3: Run tests**

Run: `cd web && npx vitest run cortex/tests/tesseract/particleGroups.test.ts`
Expected: All tests PASS

- [ ] **Step 4: Commit**

```bash
git add web/cortex/lib/tesseract/types.ts web/cortex/tests/tesseract/particleGroups.test.ts
git commit -m "feat(cortex): add particle group constants and color palette"
```

---

### Task 2: Expose intensities from InteractiveTesseract

**Files:**
- Modify: `web/cortex/components/tesseract/InteractiveTesseract.tsx`
- Modify: `web/cortex/components/CortexBrainViz.tsx` (create the ref + pass it)

- [ ] **Step 1: Add `intensitiesRef` prop to InteractiveTesseract**

In `web/cortex/components/tesseract/InteractiveTesseract.tsx`, update the props interface (after `breathingRef`):

```typescript
  intensitiesRef?: React.MutableRefObject<Float32Array>;
```

Update the function signature:
```typescript
function InteractiveTesseractInner({ active, intensity, showCube, eventStream, breathingRef, intensitiesRef }: InteractiveTesseractProps) {
```

- [ ] **Step 2: Write merged intensities to the shared ref each frame**

In the animation loop, after line 178 (`merged[i] = Math.min(1, Math.max(intensities[i], 0.15));`), add:

```typescript
      if (intensitiesRef) intensitiesRef.current = merged;
```

- [ ] **Step 3: Create the ref in CortexBrainViz and pass it through**

In `CortexBrainVizInner` (around line 299), add:

```typescript
  const intensitiesRef = useRef(new Float32Array(16));
```

Update the `InteractiveTesseract` JSX to pass it:

```tsx
          <InteractiveTesseract
            active={active}
            intensity={intensity}
            showCube={showCube}
            eventStream={eventStream}
            breathingRef={breathingRef}
            intensitiesRef={intensitiesRef}
          />
```

- [ ] **Step 4: Verify compilation**

Run: `cd web && npx tsc --noEmit --project cortex/tsconfig.json 2>&1 | grep -i "intensitiesRef\|error" | head -10`
Expected: No new errors

- [ ] **Step 5: Commit**

```bash
git add web/cortex/components/tesseract/InteractiveTesseract.tsx web/cortex/components/CortexBrainViz.tsx
git commit -m "feat(cortex): expose subsystem intensities via shared ref"
```

---

### Task 3: Update useParticles with group colors and blended connections

**Files:**
- Modify: `web/cortex/components/CortexBrainViz.tsx` (`useParticles` hook)

- [ ] **Step 1: Add intensitiesRef parameter to useParticles**

Update the `useParticles` signature (line 206):

```typescript
function useParticles(
  ref: React.RefObject<HTMLCanvasElement | null>,
  active: boolean,
  _ready?: boolean,
  intensitiesRef?: React.RefObject<Float32Array | null>,
) {
```

- [ ] **Step 2: Import GROUP_COLORS and SUBSYSTEM_GROUP**

At the top of `CortexBrainViz.tsx`, update the import from types to include:

```typescript
import type { RainColumn, ThoughtFragment } from '../lib/tesseract/types';
import { SUBSYSTEM_GROUP, GROUP_COLORS } from '../lib/tesseract/types';
```

- [ ] **Step 3: Add pickGroup helper and update particle type**

Inside the `useParticles` `useEffect`, before the `spawn` function, add the `pickGroup` helper:

```typescript
    function pickGroup(): number {
      const ints = intensitiesRef?.current;
      if (!ints) return Math.floor(Math.random() * 4);
      let sum = 0;
      const active_subs: number[] = [];
      for (let i = 0; i < 16; i++) {
        if (ints[i] > 0.2) { active_subs.push(i); sum += ints[i]; }
      }
      if (active_subs.length === 0) return Math.floor(Math.random() * 4);
      let r = Math.random() * sum;
      for (const idx of active_subs) {
        r -= ints[idx];
        if (r <= 0) return SUBSYSTEM_GROUP[idx];
      }
      return SUBSYSTEM_GROUP[active_subs[active_subs.length - 1]];
    }
```

- [ ] **Step 4: Update particle type to include `group`**

Change the pts ref type (line 211):

```typescript
  const pts = useRef<Array<{x:number;y:number;vx:number;vy:number;life:number;max:number;s:number;group:number}>>([]);
```

Update the `spawn` function to assign a group:

```typescript
    const spawn = () => {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * bound * 0.8;
      return { x: tcx()+Math.cos(a)*r, y: tcy()+Math.sin(a)*r, vx: (Math.random()-0.5)*1.2, vy: (Math.random()-0.5)*1.2, life: 0, max: 80+Math.random()*120, s: 1+Math.random()*2, group: pickGroup() };
    };
```

- [ ] **Step 5: Update particle core and glow rendering**

Replace the particle rendering (lines 264-267):

```typescript
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, Math.PI*2);
        ctx.fillStyle = `rgba(${G[0]},${G[1]},${G[2]},${a*0.8})`; ctx.fill();
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s*4, 0, Math.PI*2);
        ctx.fillStyle = `rgba(${G[0]},${G[1]},${G[2]},${a*0.08})`; ctx.fill();
```

With:

```typescript
        const c = GROUP_COLORS[p.group];
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, Math.PI*2);
        ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${a*0.8})`; ctx.fill();
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s*4, 0, Math.PI*2);
        ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${a*0.08})`; ctx.fill();
```

- [ ] **Step 6: Update connection line rendering with blended colors**

Replace the connection line rendering (lines 274-276):

```typescript
            ctx.beginPath(); ctx.moveTo(alive[i].x, alive[i].y); ctx.lineTo(alive[j].x, alive[j].y);
            ctx.strokeStyle = `rgba(${G[0]},${G[1]},${G[2]},${(1-d/90)*0.2})`; ctx.lineWidth = 0.5; ctx.stroke();
```

With:

```typescript
            const ca = GROUP_COLORS[alive[i].group];
            const cb = GROUP_COLORS[alive[j].group];
            const mr = (ca[0] + cb[0]) >> 1;
            const mg = (ca[1] + cb[1]) >> 1;
            const mb = (ca[2] + cb[2]) >> 1;
            ctx.beginPath(); ctx.moveTo(alive[i].x, alive[i].y); ctx.lineTo(alive[j].x, alive[j].y);
            ctx.strokeStyle = `rgba(${mr},${mg},${mb},${(1-d/90)*0.2})`; ctx.lineWidth = 0.5; ctx.stroke();
```

- [ ] **Step 7: Update useParticles call site to pass intensitiesRef**

In `CortexBrainVizInner`, update the `useParticles` call (line 316):

```typescript
  useParticles(particleRef, active, ready, intensitiesRef);
```

- [ ] **Step 8: Run all tesseract tests**

Run: `cd web && npx vitest run cortex/tests/tesseract`
Expected: All tests PASS

- [ ] **Step 9: Commit**

```bash
git add web/cortex/components/CortexBrainViz.tsx
git commit -m "feat(cortex): role-based particle colors with blended connections"
```
