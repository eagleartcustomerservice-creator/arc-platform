# Dodecahedron Brain Redesign — Design Spec

**Date:** 2026-03-14
**Scope:** Replace the 4D tesseract with a 3D dodecahedron where 20 modules are the vertices and 16 subsystems become inner neurons
**Status:** Draft

---

## Overview

Replace the Cortex tesseract visualization with a **dodecahedron** (20 vertices, 30 edges, 12 pentagonal faces). The 20 backend modules become the primary shape vertices — the visible brain structure. The 16 subsystems move inside as smaller neurons. This creates better spatial distribution, reduces dot overlap, and better represents a living brain.

**Key changes:**
- 4D hypercube → 3D dodecahedron (simpler math, clearer shape)
- Modules = vertices (outer structure, domain-colored)
- Subsystems = neurons (inner layer, gold dots)
- 30 edges at medium base opacity (0.3-0.4), brightening on activity
- 3D rotation (xyz) replaces 4D rotation (xw/yz/xz/yw)

**What stays unchanged:** Matrix rain, thought stream, starfield, breathing hook, particle system, useThoughtPool, useModuleStatsCortex, EntityPanel, SubsystemPanel.

---

## Dodecahedron Geometry

### File: `web/cortex/lib/tesseract/DodecahedronGeometry.ts`

Replaces `TesseractGeometry.ts`.

### 20 Vertices

Standard dodecahedron coordinates using the golden ratio φ = (1+√5)/2 ≈ 1.618:

```typescript
const PHI = (1 + Math.sqrt(5)) / 2;
const INV_PHI = 1 / PHI;

export const VERTICES: Vec3[] = [
  // 8 cube vertices
  [1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1],
  [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1],
  // 4 vertices (0, ±φ, ±1/φ)
  [0, PHI, INV_PHI], [0, PHI, -INV_PHI], [0, -PHI, INV_PHI], [0, -PHI, -INV_PHI],
  // 4 vertices (±1/φ, 0, ±φ)
  [INV_PHI, 0, PHI], [-INV_PHI, 0, PHI], [INV_PHI, 0, -PHI], [-INV_PHI, 0, -PHI],
  // 4 vertices (±φ, ±1/φ, 0)
  [PHI, INV_PHI, 0], [PHI, -INV_PHI, 0], [-PHI, INV_PHI, 0], [-PHI, -INV_PHI, 0],
];
```

All vertices are at distance √3 from the origin. Normalized to unit sphere for consistent scale.

### 30 Edges

Two vertices are connected if their Euclidean distance equals 2/φ (the dodecahedron edge length). Pre-computed at module load:

```typescript
const EDGE_LENGTH = 2 / PHI;
const EPSILON = 0.01;

export const EDGES: [number, number][] = [];
for (let i = 0; i < 20; i++) {
  for (let j = i + 1; j < 20; j++) {
    const d = Math.sqrt(
      (VERTICES[i][0] - VERTICES[j][0]) ** 2 +
      (VERTICES[i][1] - VERTICES[j][1]) ** 2 +
      (VERTICES[i][2] - VERTICES[j][2]) ** 2
    );
    if (Math.abs(d - EDGE_LENGTH) < EPSILON) EDGES.push([i, j]);
  }
}
```

### 3D Rotation

```typescript
export type Vec3 = [number, number, number];

export interface RotationAngles3D {
  x: number;  // pitch
  y: number;  // yaw
  z: number;  // roll
}

export function rotate3D(v: Vec3, angles: RotationAngles3D): Vec3 {
  let [x, y, z] = v;

  // Rotate around X axis
  let c = Math.cos(angles.x), s = Math.sin(angles.x);
  [y, z] = [y * c - z * s, y * s + z * c];

  // Rotate around Y axis
  c = Math.cos(angles.y); s = Math.sin(angles.y);
  [x, z] = [x * c + z * s, -x * s + z * c];

  // Rotate around Z axis
  c = Math.cos(angles.z); s = Math.sin(angles.z);
  [x, y] = [x * c - y * s, x * s + y * c];

  return [x, y, z];
}
```

### Perspective Projection

```typescript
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
```

Single-step projection (not two-step like the tesseract). `viewDist = 5` gives a gentle perspective. `breathScale` applied to final x,y (same pattern as the tesseract).

### Preserved Utilities

`hitTestVertex()` and `findEdgePath()` are geometry-agnostic — they work on projected coordinates and adjacency graphs. They move into `DodecahedronGeometry.ts` unchanged except `Vec4` → `Vec3` in any type signatures.

---

## Module → Vertex Mapping

### Domain Clustering by Spatial Band

The dodecahedron's 20 vertices naturally cluster into bands when sorted by Y coordinate. We assign modules to vertices so that each domain occupies a spatial region:

| Band | Y Range | Domain | Modules (5 per domain except infra) |
|------|---------|--------|-------------------------------------|
| Top cap | highest 5 | Recognition | Vision Analysis, Defect Detection, Fingerprint, Metadata Extractor, Quality Scoring |
| Upper ring | next 5 | Production | Derivative Factory, Print State Machine, STCC Engine, Sublimation Pipeline, Deep Zoom Tiles |
| Middle | next 5 | Commerce + 1 Production | Certificate PDF, Fraud Detection, Rights Engine, Order Matching, Recommendation Engine |
| Lower ring | next 4 | Commerce + Intelligence | Passport Service, Cortex AI Engine, Turnaround Prediction, Hybrid Search |
| Bottom | last 1 | Infrastructure | ETL Orchestrator |

**Note:** The exact vertex-to-module mapping will be assigned by sorting vertices by Y coordinate and distributing modules in domain order. The `topologyConfig.ts` file stores the mapping as `vertexIndex: number` on each `ModuleNeuron`.

### Updated topologyConfig.ts

Each module entry gains a `vertexIndex` field (0-19) replacing the `angle`/`radius` fields:

```typescript
export interface ModuleNeuron {
  id: string;
  name: string;
  shortName: string;
  description: string;
  domain: 'recognition' | 'production' | 'commerce' | 'intelligence' | 'infrastructure';
  vertexIndex: number;  // index into VERTICES array (0-19)
  subsystems: number[]; // subsystem neuron indices this module connects to
}
```

---

## Subsystem Neurons (Inner Layer)

The 16 subsystems move from being the primary shape vertices to floating neurons inside the dodecahedron.

### Positioning

Each subsystem is positioned at a fixed angle on an inner orbit (radius 15-30px from center), same parallax approach as before:

```typescript
export interface SubsystemNeuron {
  index: number;    // 0-15
  name: string;
  slug: string;
  angle: number;    // radians, position on inner orbit
  radius: number;   // 15-30px from center
}
```

### Rendering

- 3px gold dots (`[214, 177, 94]`) with 0.5 opacity
- 8px labels, dimmer than module labels
- Parallax: ±3px shift based on rotation angles
- Click → existing SubsystemPanel (unchanged)

### Hit-Testing

Subsystem neurons are hit-tested AFTER module vertices (modules take priority since they're the primary structure).

---

## Renderer

### File: `web/cortex/lib/tesseract/BrainRenderer.ts`

Replaces `TesseractRenderer.ts`.

```typescript
export interface BrainRenderState {
  projected: ProjectedVertex[];      // 20 module vertices
  intensities: Float32Array;         // Float32Array(20) — per-module
  ambientParticles: AmbientParticle[];
  burstParticles: BurstParticle[];
  hoveredVertex: number | null;
  active: boolean;
  glowPhase?: number;
  colorTemp?: number;
  // Subsystem neurons
  subsystemPositions: Array<{ x: number; y: number }>;
  hoveredSubsystem: number | null;
}
```

### Edge Rendering

- Base opacity: **0.35** (medium — clearly visible shape)
- Active edges: opacity scales up to **0.85** based on endpoint module intensities
- Edge color: domain color of the higher-intensity endpoint vertex, interpolated with gold `[214, 177, 94]` via `colorTemp`
- Line width: 1.5 base, scaling to 2.5 on high intensity
- Depth-sorted back-to-front (same approach as tesseract)

### Vertex Rendering

- Module vertices: domain-colored dots, 4px radius, glow halo when intensity > 0.2
- Labels: 9px JetBrains Mono, positioned beside each vertex, edge-clamped
- Hover: dot scales to 7px, label brightens

### Subsystem Neurons

- Drawn after edges, before module vertices (visual layering: edges → neurons → vertices)
- Gold dots at inner orbit positions with parallax

---

## Trackball

### File: `web/cortex/lib/tesseract/BrainTrackball.ts`

Replaces `TesseractTrackball.ts`. Simplified from 4-plane to 3-axis rotation.

### Auto-Rotation

- Y axis: 0.05 rad/s (slow horizontal spin — the brain gently rotates)
- X axis: 0.02 rad/s (slight head-tilt, gives dimensionality)
- Z axis: 0 (no roll)

### User Drag

- Horizontal drag → Y rotation (yaw)
- Vertical drag → X rotation (pitch)
- Sensitivity: 0.004 rad/px (same as current)
- Inertia decay: 0.95 friction (same as current)

### State Machine

Same as current: `auto → dragging → inertia → auto`. Click detection (< 4px movement). Velocity sampling (last 5 frames).

### Combined Angles

```typescript
getCombinedAngles(): RotationAngles3D {
  return {
    x: this.autoX + this.userX,
    y: this.autoY + this.userY,
    z: 0,
  };
}
```

---

## Event Bridge

### File: `web/cortex/lib/tesseract/BrainEventBridge.ts`

Replaces `TesseractEventBridge.ts`. Maps SSE events to **module vertex indices** (0-19) instead of subsystem indices (0-15).

### Event Map

```typescript
const EVENT_MAP: Record<string, { from: number; to: number; color: [number, number, number]; speed: number }> = {
  'agent:dispatched':    { from: fraudDetectionIdx, to: cortexAiIdx, color: [214, 177, 94], speed: 0.4 },
  'task:completed':      { from: printStateMachineIdx, to: derivativeFactoryIdx, color: [110, 231, 183], speed: 0.5 },
  'task:failed':         { from: printStateMachineIdx, to: qualityScoringIdx, color: [239, 68, 68], speed: 0.3 },
  'goal:progress':       { from: cortexAiIdx, to: recommendationIdx, color: [103, 232, 249], speed: 0.4 },
  'goal:completed':      { from: cortexAiIdx, to: etlOrchestratorIdx, color: [110, 231, 183], speed: 0.5 },
  'learning:experience': { from: hybridSearchIdx, to: cortexAiIdx, color: [196, 181, 253], speed: 0.3 },
};
```

The exact vertex indices will be resolved from the `topologyConfig` module-to-vertex mapping.

### Intensities

`getIntensities()` returns `Float32Array(20)` — one per module vertex. Same decay logic (exponential, 0.3 * dt per frame).

---

## InteractiveBrain Component

### File: `web/cortex/components/tesseract/InteractiveBrain.tsx`

Replaces `InteractiveTesseract.tsx`. Same structure, swapped imports:

- `DodecahedronGeometry` instead of `TesseractGeometry`
- `BrainRenderer` instead of `TesseractRenderer`
- `BrainTrackball` instead of `TesseractTrackball`
- `BrainEventBridge` instead of `TesseractEventBridge`
- `RotationAngles3D` instead of `RotationAngles`
- `Vec3` instead of `Vec4`
- 20 vertices instead of 16
- Subsystem neuron rendering in the animation loop
- Both module vertex and subsystem neuron hit-testing

### Animation Loop Changes

```
1. trackball.update(dt)
2. bridge.tick(dt)
3. breathing.tick(dt)
4. Compute 3D rotation angles
5. Project 20 vertices (rotate3D → project3Dto2D)
6. Compute subsystem neuron positions (inner orbit + parallax)
7. Merge 20 intensities
8. ctx.clearRect()
9. drawBrain(ctx, w, h, renderState)  // edges → subsystem neurons → module vertices
10. requestAnimationFrame
```

---

## CortexBrainViz Changes

`CortexBrainViz.tsx` — minimal change:

```typescript
// Old
import { InteractiveTesseract } from './tesseract/InteractiveTesseract';
// New
import { InteractiveBrain } from './tesseract/InteractiveBrain';
```

And update the JSX to use `<InteractiveBrain>`. All props stay the same.

---

## Files Summary

### New Files (4)

| File | Replaces | Purpose |
|------|----------|---------|
| `DodecahedronGeometry.ts` | `TesseractGeometry.ts` | 20 vertices, 30 edges, 3D rotation, projection |
| `BrainRenderer.ts` | `TesseractRenderer.ts` | Draw edges, vertices, subsystem neurons |
| `BrainTrackball.ts` | `TesseractTrackball.ts` | 3-axis rotation with auto-spin |
| `BrainEventBridge.ts` | `TesseractEventBridge.ts` | SSE → module vertex mapping |

### Modified Files (3)

| File | Change |
|------|--------|
| `types.ts` | Add `Vec3`, `RotationAngles3D`, `SubsystemNeuron`. Keep `Vec4`/`RotationAngles` (old files still exist until cleanup) |
| `topologyConfig.ts` | Replace `angle`/`radius` with `vertexIndex` on `ModuleNeuron`. Add `SUBSYSTEM_NEURONS` array |
| `CortexBrainViz.tsx` | Import `InteractiveBrain` instead of `InteractiveTesseract` |

### New Component (1)

| File | Replaces | Purpose |
|------|----------|---------|
| `InteractiveBrain.tsx` | `InteractiveTesseract.tsx` | Main interactive component with dodecahedron |

### Old Files (kept, not deleted)

`TesseractGeometry.ts`, `TesseractRenderer.ts`, `TesseractTrackball.ts`, `TesseractEventBridge.ts`, `InteractiveTesseract.tsx` — kept for reference. Can be removed in a cleanup PR later. `TopologyRenderer.ts` is superseded (neuron rendering moves into `BrainRenderer.ts`).

---

## Implementation Phases

### Phase 1: Geometry + Renderer

- `DodecahedronGeometry.ts` with full tests (20 vertices, 30 edges, rotation, projection)
- `BrainRenderer.ts` (edges + module vertices with domain colors + subsystem neurons)
- `BrainTrackball.ts` (3-axis rotation, auto-spin, drag, inertia)
- Tests for all three

### Phase 2: Event Bridge + InteractiveBrain

- `BrainEventBridge.ts` (remap SSE events to 20 module vertices)
- `InteractiveBrain.tsx` (full animation loop, pointer handlers, panels)
- Update `topologyConfig.ts` with `vertexIndex` mapping
- Update `types.ts` with `Vec3`, `RotationAngles3D`, `SubsystemNeuron`
- Wire into `CortexBrainViz.tsx`

### Phase 3: Polish

- Restore ambient edge particles on dodecahedron edges
- Restore burst pulse particles along edge paths
- Tune subsystem neuron positions for visual clarity
- Verify breathing, thought stream, particles all work correctly

---

## What We're NOT Building

- No 4D rotation (dodecahedron is 3D only)
- No portal nodes in this redesign (future Phase)
- No connection reveal on hover (future Phase)
- No edge labels or bandwidth indicators
- No animated vertex transitions during domain highlighting
- No deletion of old tesseract files (kept for reference)

---

## Testing Strategy

**DodecahedronGeometry:**
- Unit test: 20 vertices produced
- Unit test: 30 edges produced
- Unit test: all vertices at equal distance from origin
- Unit test: all edges have equal length (2/φ)
- Unit test: identity rotation returns same vertex
- Unit test: 90° Y rotation swaps x and z
- Unit test: projection of origin returns (0, 0)
- Unit test: breathScale uniformly scales output
- Unit test: hitTestVertex finds nearest within radius
- Unit test: findEdgePath returns valid path through edges

**BrainTrackball:**
- Unit test: starts in auto state
- Unit test: auto-rotation advances y angle
- Unit test: drag accumulates user rotation
- Unit test: inertia decays velocity
- Unit test: click detection (< 4px)

**BrainRenderer:**
- Visual: 20 domain-colored dots forming a dodecahedron
- Visual: 30 edges at medium opacity
- Visual: 16 gold subsystem neurons inside
- Visual: edges brighten on activity
- Visual: breathing glow wave modulates edges/vertices

**BrainEventBridge:**
- Unit test: known event type produces correct vertex pair
- Unit test: unknown event type is ignored
- Unit test: intensities decay over time
- Unit test: Float32Array(20) returned
