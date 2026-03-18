# Dodecahedron Brain Phase 2: Event Bridge + InteractiveBrain + Wiring

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create the `BrainEventBridge` (20-vertex SSE event mapping), `InteractiveBrain` component (animation loop + pointer handlers + panels), update `topologyConfig` with vertex indices, add subsystem neuron positions, and swap `CortexBrainViz` from tesseract to dodecahedron.

**Architecture:** `BrainEventBridge` maps 6 SSE event types to module vertex pairs (20 vertices instead of 16). `InteractiveBrain` replaces `InteractiveTesseract` — same structure, swapped geometry imports. `topologyConfig` adds `vertexIndex` to each module and `SUBSYSTEM_NEURONS` for the inner layer. `CortexBrainViz` swaps one import.

**Tech Stack:** React 19, TypeScript, HTML5 Canvas, Vitest

**Spec:** `docs/superpowers/specs/2026-03-14-dodecahedron-brain-redesign.md` (Phase 2)

**Test command:** `cd web && npx vitest run cortex/tests/tesseract`

---

### Task 1: Create BrainEventBridge with tests

**Files:**
- Create: `web/cortex/lib/tesseract/BrainEventBridge.ts`
- Create: `web/cortex/tests/tesseract/BrainEventBridge.test.ts`

- [ ] **Step 1: Write the tests**

Create `web/cortex/tests/tesseract/BrainEventBridge.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { BrainEventBridge } from '../../lib/tesseract/BrainEventBridge';

describe('BrainEventBridge', () => {
  it('triggers onPulse for known event types', () => {
    const bridge = new BrainEventBridge();
    const pulses: Array<{ fromVertex: number; toVertex: number }> = [];
    bridge.onPulse = (cmd) => pulses.push({ fromVertex: cmd.fromVertex, toVertex: cmd.toVertex });

    bridge.handleEvent({ type: 'task:completed', timestamp: '1', data: {} });
    expect(pulses).toHaveLength(1);
    expect(pulses[0].fromVertex).toBeGreaterThanOrEqual(0);
    expect(pulses[0].fromVertex).toBeLessThan(20);
  });

  it('ignores unknown event types', () => {
    const bridge = new BrainEventBridge();
    const pulses: any[] = [];
    bridge.onPulse = (cmd) => pulses.push(cmd);

    bridge.handleEvent({ type: 'unknown:event', timestamp: '1', data: {} });
    expect(pulses).toHaveLength(0);
  });

  it('boosts intensities on event', () => {
    const bridge = new BrainEventBridge();
    bridge.handleEvent({ type: 'task:completed', timestamp: '1', data: {} });
    const intensities = bridge.getIntensities();
    const hasBoost = Array.from(intensities).some(v => v > 0);
    expect(hasBoost).toBe(true);
  });

  it('returns Float32Array of length 20', () => {
    const bridge = new BrainEventBridge();
    const intensities = bridge.getIntensities();
    expect(intensities).toBeInstanceOf(Float32Array);
    expect(intensities).toHaveLength(20);
  });

  it('decays intensities over time', () => {
    const bridge = new BrainEventBridge();
    bridge.handleEvent({ type: 'task:completed', timestamp: '1', data: {} });
    const before = Math.max(...Array.from(bridge.getIntensities()));
    bridge.tick(1.0);
    const after = Math.max(...Array.from(bridge.getIntensities()));
    expect(after).toBeLessThan(before);
  });

  it('handles all 6 event types', () => {
    const types = [
      'agent:dispatched', 'task:completed', 'task:failed',
      'goal:progress', 'goal:completed', 'learning:experience',
    ];
    const bridge = new BrainEventBridge();
    let count = 0;
    bridge.onPulse = () => count++;
    for (const type of types) {
      bridge.handleEvent({ type, timestamp: String(count), data: {} });
    }
    expect(count).toBe(6);
  });
});
```

- [ ] **Step 2: Create the event bridge**

Create `web/cortex/lib/tesseract/BrainEventBridge.ts`:

```typescript
import type { PulseCommand } from './types';
import { MODULE_NEURONS } from './topologyConfig';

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

// Build module ID → array index lookup
const MODULE_IDX: Record<string, number> = {};
MODULE_NEURONS.forEach((m, i) => { MODULE_IDX[m.id] = i; });

// Map SSE events to module vertex pairs
const EVENT_MAP: Record<string, EventMapping> = {
  'agent:dispatched':    { from: MODULE_IDX['fraud-detection'] ?? 0,       to: MODULE_IDX['cortex-ai-engine'] ?? 0,      color: [214, 177, 94] },
  'task:completed':      { from: MODULE_IDX['print-state-machine'] ?? 0,   to: MODULE_IDX['derivative-factory'] ?? 0,    color: [110, 231, 183] },
  'task:failed':         { from: MODULE_IDX['print-state-machine'] ?? 0,   to: MODULE_IDX['quality-scoring'] ?? 0,       color: [239, 68, 68] },
  'goal:progress':       { from: MODULE_IDX['cortex-ai-engine'] ?? 0,      to: MODULE_IDX['recommendation-engine'] ?? 0, color: [103, 232, 249] },
  'goal:completed':      { from: MODULE_IDX['cortex-ai-engine'] ?? 0,      to: MODULE_IDX['etl-orchestrator'] ?? 0,      color: [110, 231, 183] },
  'learning:experience': { from: MODULE_IDX['hybrid-search'] ?? 0,         to: MODULE_IDX['cortex-ai-engine'] ?? 0,      color: [196, 181, 253] },
};

const INTENSITY_BOOST = 0.6;
const INTENSITY_DECAY = 0.3;

export class BrainEventBridge {
  onPulse: ((cmd: PulseCommand) => void) | null = null;

  private intensities = new Float32Array(20);

  handleEvent(event: CortexEvent): void {
    const mapping = EVENT_MAP[event.type];
    if (!mapping) return;

    if (this.onPulse) {
      this.onPulse({
        fromVertex: mapping.from,
        toVertex: mapping.to,
        color: mapping.color,
        speed: 0.4,
      });
    }

    this.intensities[mapping.from] = Math.min(1, this.intensities[mapping.from] + INTENSITY_BOOST);
    this.intensities[mapping.to] = Math.min(1, this.intensities[mapping.to] + INTENSITY_BOOST * 0.5);
  }

  tick(dt: number): void {
    for (let i = 0; i < 20; i++) {
      if (this.intensities[i] > 0) {
        this.intensities[i] = Math.max(0, this.intensities[i] - INTENSITY_DECAY * dt);
      }
    }
  }

  getIntensities(): Float32Array {
    return this.intensities;
  }
}
```

- [ ] **Step 3: Run tests**

Run: `cd web && npx vitest run cortex/tests/tesseract/BrainEventBridge.test.ts`
Expected: All tests PASS

- [ ] **Step 4: Commit**

```bash
git add web/cortex/lib/tesseract/BrainEventBridge.ts web/cortex/tests/tesseract/BrainEventBridge.test.ts
git commit -m "feat(cortex): BrainEventBridge — 20-vertex SSE event mapping"
```

---

### Task 2: Update topologyConfig with vertexIndex and subsystem neurons

**Files:**
- Modify: `web/cortex/lib/tesseract/topologyConfig.ts`

- [ ] **Step 1: Add vertexIndex to ModuleNeuron interface**

In the `ModuleNeuron` interface, add `vertexIndex: number` and remove `angle` and `radius` (no longer needed — position comes from the dodecahedron vertex):

Change the interface to:
```typescript
export interface ModuleNeuron {
  id: string;
  name: string;
  shortName: string;
  description: string;
  domain: 'recognition' | 'production' | 'commerce' | 'intelligence' | 'infrastructure';
  vertexIndex: number;
  subsystems: number[];
}
```

Update each of the 20 module entries: remove `angle` and `radius` fields, add `vertexIndex` (0-19). Assign vertex indices by domain band — sort dodecahedron vertices by Y coordinate and assign:
- Recognition (5 modules): vertices 0-4 (top band)
- Production (6 modules): vertices 5-10
- Commerce (5 modules): vertices 11-15
- Intelligence (3 modules): vertices 16-18
- Infrastructure (1 module): vertex 19

- [ ] **Step 2: Add SUBSYSTEM_NEURONS array**

Append to the file:

```typescript
import type { SubsystemNeuron } from './types';

/** 16 subsystem neurons — inner layer of the brain */
export const SUBSYSTEM_NEURONS: SubsystemNeuron[] = [
  { index: 0,  name: 'Memory',        slug: 'memory',        angle: 0.0,   radius: 20 },
  { index: 1,  name: 'Goals',         slug: 'goals',         angle: 0.39,  radius: 24 },
  { index: 2,  name: 'Agents',        slug: 'agents',        angle: 0.79,  radius: 18 },
  { index: 3,  name: 'Tasks',         slug: 'tasks',         angle: 1.18,  radius: 22 },
  { index: 4,  name: 'Knowledge',     slug: 'knowledge',     angle: 1.57,  radius: 26 },
  { index: 5,  name: 'Strategy',      slug: 'strategy',      angle: 1.96,  radius: 19 },
  { index: 6,  name: 'Learning',      slug: 'learning',      angle: 2.36,  radius: 23 },
  { index: 7,  name: 'Intent',        slug: 'intent',        angle: 2.75,  radius: 17 },
  { index: 8,  name: 'Orchestration', slug: 'orchestration', angle: 3.14,  radius: 25 },
  { index: 9,  name: 'World Model',   slug: 'world-model',   angle: 3.53,  radius: 20 },
  { index: 10, name: 'Planning',      slug: 'planning',      angle: 3.93,  radius: 22 },
  { index: 11, name: 'Governance',    slug: 'governance',     angle: 4.32,  radius: 18 },
  { index: 12, name: 'Audit',         slug: 'audit',         angle: 4.71,  radius: 24 },
  { index: 13, name: 'Simulation',    slug: 'simulation',    angle: 5.11,  radius: 21 },
  { index: 14, name: 'Tools',         slug: 'tools',         angle: 5.50,  radius: 19 },
  { index: 15, name: 'Runtime',       slug: 'runtime',       angle: 5.89,  radius: 23 },
];
```

- [ ] **Step 3: Commit**

```bash
git add web/cortex/lib/tesseract/topologyConfig.ts
git commit -m "feat(cortex): add vertexIndex to modules + SUBSYSTEM_NEURONS array"
```

---

### Task 3: Create InteractiveBrain component

**Files:**
- Create: `web/cortex/components/tesseract/InteractiveBrain.tsx`

- [ ] **Step 1: Create the component**

Create `web/cortex/components/tesseract/InteractiveBrain.tsx` — this mirrors `InteractiveTesseract.tsx` but uses the dodecahedron geometry. Key differences:

- Imports from `DodecahedronGeometry` instead of `TesseractGeometry`
- Uses `BrainTrackball` instead of `TesseractTrackball`
- Uses `BrainEventBridge` instead of `TesseractEventBridge`
- Uses `drawBrain` instead of `drawTesseract`
- Uses `RotationAngles3D` instead of `RotationAngles`
- 20 vertices instead of 16
- Computes subsystem neuron positions (inner orbit + parallax) each frame
- Hit-tests both module vertices AND subsystem neurons
- Renders both SubsystemPanel (for subsystem clicks) and EntityPanel (for module clicks)

The component should:
1. Import `VERTICES, EDGES, rotate3D, project3Dto2D, hitTestVertex, findEdgePath` from `DodecahedronGeometry`
2. Import `BrainTrackball` and `BrainEventBridge`
3. Import `drawBrain, type BrainRenderState, type ProjectedVertex` from `BrainRenderer`
4. Import `SUBSYSTEM_NEURONS` from `topologyConfig`
5. Import `SubsystemPanel` and `EntityPanel`
6. Import types: `AmbientParticle, BurstParticle, BreathingHandle, RotationAngles3D` from `types`
7. Import `ModuleStatsData` from `useModuleStatsCortex`

Props interface:
```typescript
interface InteractiveBrainProps {
  active: boolean;
  intensity: number;
  showCube: boolean;
  eventStream?: {
    events: Array<{ type: string; timestamp: string; data: Record<string, unknown> }>;
    latest: { type: string; timestamp: string; data: Record<string, unknown> } | null;
  };
  breathingRef?: React.RefObject<BreathingHandle | null>;
  intensitiesRef?: React.MutableRefObject<Float32Array>;
  moduleStatsRef?: React.RefObject<Record<string, ModuleStatsData>>;
}
```

Animation loop structure:
```
1. trackball.update(dt)
2. bridge.tick(dt)
3. breathing.tick(dt)
4. Demo pulses (same pattern as InteractiveTesseract)
5. Get combined angles (RotationAngles3D)
6. Project 20 vertices: rotate3D → project3Dto2D → screen coords
7. Compute subsystem neuron positions (inner orbit + parallax):
   for each SUBSYSTEM_NEURONS entry:
     sx = cx + cos(neuron.angle) * neuron.radius + sin(angles.y) * 3
     sy = cy + sin(neuron.angle) * neuron.radius + cos(angles.x) * 3
8. Get merged intensities (Float32Array(20), floor at 0.15)
9. Write to intensitiesRef
10. Tick ambient + burst particles (same helpers, but cap edgeIdx to EDGES.length)
11. ctx.clearRect()
12. drawBrain(ctx, w, h, renderState) — includes subsystemPositions + hoveredSubsystem
```

Pointer handlers:
- `onPointerMove`: hit-test module vertices first (hitTestVertex with 12px), then subsystem neurons (check distance to each neuron position, 10px radius). Set `hoveredRef` or `hoveredSubsystemRef`.
- `onPointerUp` (click): if module vertex hit → open EntityPanel. If subsystem neuron hit → open SubsystemPanel. If empty → close all.

The `tickAmbient` and `tickBursts` helpers can be copied from `InteractiveTesseract.tsx` with the EDGES import changed to `DodecahedronGeometry`.

- [ ] **Step 2: Verify compilation**

Run: `cd web && npx tsc --noEmit --project cortex/tsconfig.json 2>&1 | grep -i "InteractiveBrain\|error" | head -10`
Expected: No new errors

- [ ] **Step 3: Commit**

```bash
git add web/cortex/components/tesseract/InteractiveBrain.tsx
git commit -m "feat(cortex): InteractiveBrain — dodecahedron animation loop + pointer handlers"
```

---

### Task 4: Swap CortexBrainViz to use InteractiveBrain

**Files:**
- Modify: `web/cortex/components/CortexBrainViz.tsx`

- [ ] **Step 1: Swap the import**

Change:
```typescript
import { InteractiveTesseract } from './tesseract/InteractiveTesseract';
```
To:
```typescript
import { InteractiveBrain } from './tesseract/InteractiveBrain';
```

- [ ] **Step 2: Swap the JSX**

Replace all occurrences of `<InteractiveTesseract` with `<InteractiveBrain` and `</InteractiveTesseract>` or `/>` accordingly.

The props stay the same: `active`, `intensity`, `showCube`, `eventStream`, `breathingRef`, `intensitiesRef`, `moduleStatsRef`.

- [ ] **Step 3: Run all tests**

Run: `cd web && npx vitest run cortex/tests/tesseract`
Expected: All tests PASS

- [ ] **Step 4: Commit**

```bash
git add web/cortex/components/CortexBrainViz.tsx
git commit -m "feat(cortex): swap CortexBrainViz from tesseract to dodecahedron brain"
```

---

### Task 5: Final verification

- [ ] **Step 1: Run all tesseract tests**

Run: `cd web && npx vitest run cortex/tests/tesseract`
Expected: All tests PASS

- [ ] **Step 2: Visual smoke test**

Open Cortex portal in browser:
1. Verify a dodecahedron shape (pentagons visible) instead of a hypercube
2. Verify 20 domain-colored dots at vertices with labels
3. Verify edges at medium opacity (0.35), brightening on pulses
4. Verify 16 smaller gold dots inside (subsystem neurons)
5. Verify the shape rotates slowly (auto-spin)
6. Drag to rotate — verify it responds
7. Click a module vertex — verify EntityPanel opens
8. Click a subsystem neuron — verify SubsystemPanel opens
9. Verify matrix rain, starfield, and particles still work
10. Verify breathing still modulates the shape
