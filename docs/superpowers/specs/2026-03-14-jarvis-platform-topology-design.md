# Cortex Platform Topology — Design Spec

**Date:** 2026-03-14
**Scope:** Evolve the Cortex tesseract visualization into a living platform topology map
**Status:** Draft

---

## Overview

Transform the Cortex brain visualization from an abstract 4D hypercube into a living platform topology. Portals become **nodes** orbiting outside the tesseract. Modules become **neurons** floating inside it. The 16 tesseract subsystem vertices become **connection points** (synapses) bridging frontend and backend. The tesseract is the membrane between the two worlds.

**Three layers:**
1. **Neurons (inner)** — 20 backend modules inside the tesseract volume, colored by domain group
2. **Tesseract (membrane)** — existing 16 subsystem vertices, unchanged
3. **Nodes (outer)** — 18 frontend portals orbiting outside the tesseract (17 in current atlas config + ARC Community, recently scaffolded)

**Connections** are visible paths from nodes/neurons through subsystem vertices, revealed on hover and pulsed on live SSE activity.

**Implementation phases:** Neurons first → Nodes → Connections (each phase is a separate plan/implementation cycle).

---

## Spatial Layout

### Coordinate System

All positions are relative to the tesseract center (`cx = w/2, cy = h*0.42` in the existing canvas). Entities are positioned using polar coordinates (`angle`, `radius`) converted to screen x/y.

### Layer Radii

| Layer | Radius Range | Description |
|-------|-------------|-------------|
| Neurons (modules) | 25–50px | Deep inside the tesseract core (well clear of vertex projections) |
| Tesseract vertices | ~70–85px (scale = 70 + intensity*15) | The existing 16 vertices |
| Nodes (portals) | 190–230px | Outside the tesseract, wide orbit |

### 2.5D Parallax

Nodes and neurons do NOT rotate with the tesseract. Instead, they shift slightly in response to the tesseract's current rotation angles:

```typescript
// Parallax offset — combines auto-rotation (xw/yz) AND user drag (xz/yw)
const parallaxStrength = isNode ? 8 : 4; // portals shift more than modules
const px = (Math.sin(angles.xw) + Math.sin(angles.xz) * 0.5) * parallaxStrength;
const py = (Math.cos(angles.yz) + Math.cos(angles.yw) * 0.5) * parallaxStrength;
const screenX = cx + Math.cos(entity.angle) * entity.radius + px;
const screenY = cy + Math.sin(entity.angle) * entity.radius + py;
```

This produces ambient drift from auto-rotation (xw/yz) plus responsive shift when the user drags the tesseract (xz/yw at 50% weight so it doesn't overpower). Labels always face the camera (no rotation).

---

## Topology Config

### File: `web/cortex/lib/tesseract/topologyConfig.ts`

Single source of truth for the full platform mapping.

```typescript
export interface PortalNode {
  id: string;
  name: string;
  shortName: string;
  description: string;
  port: number;
  angle: number;      // radians, position on outer orbit
  radius: number;     // px from center (190–230)
  subsystems: number[]; // vertex indices this portal connects to
}

export interface ModuleNeuron {
  id: string;
  name: string;
  shortName: string;
  description: string;
  domain: 'recognition' | 'production' | 'commerce' | 'intelligence' | 'infrastructure';
  angle: number;      // radians, position on inner orbit
  radius: number;     // px from center (25–50)
  subsystems: number[]; // vertex indices this module connects to
}
```

### Subsystem Index Reference

```
0=Memory, 1=Goals, 2=Agents, 3=Tasks, 4=Knowledge, 5=Strategy,
6=Learning, 7=Intent, 8=Orchestration, 9=World Model, 10=Planning,
11=Governance, 12=Audit, 13=Simulation, 14=Tools, 15=Runtime
```

### Portal → Subsystem Mapping (18 portals)

| Portal | Subsystems |
|--------|-----------|
| Marketplace | Tasks(3), Knowledge(4), Strategy(5) |
| Artist Portal | Tasks(3), Goals(1), Knowledge(4), Audit(12) |
| ARC Portal | Governance(11), Audit(12), Tasks(3), Tools(14) |
| Admin | Governance(11), Audit(12), Runtime(15), Tools(14) |
| Chroma Studio | Tools(14), Knowledge(4), Tasks(3) |
| Chroma Public | Tasks(3), Intent(7) |
| Licensing Portal | Governance(11), Strategy(5), Knowledge(4) |
| Eagle Production | Tasks(3), Orchestration(8), Runtime(15), Tools(14) |
| Eagle Customer | Tasks(3), Intent(7) |
| Eagle Public | Intent(7), Knowledge(4) |
| Developer Portal | Tools(14), Knowledge(4), Runtime(15) |
| Cortex Dashboard | Memory(0), Goals(1), Agents(2), Tasks(3), Knowledge(4), Learning(6) |
| Cortex AI | Memory(0), Goals(1), Agents(2), Tasks(3), Intent(7), Orchestration(8) |
| Cortex Lab | Simulation(13), Learning(6), Knowledge(4) |
| Gallery Exchange | Strategy(5), Governance(11), Tasks(3) |
| ARC Exchange | Strategy(5), Tasks(3), Governance(11) |
| Public Portal | Knowledge(4), Audit(12) |
| ARC Community | Knowledge(4), Goals(1), Learning(6) |

### Module → Subsystem Mapping (20 modules)

| Module | Subsystems |
|--------|-----------|
| Vision Analysis | Knowledge(4), Tools(14) |
| Defect Detection | Tools(14), Audit(12) |
| Fingerprint Service | Knowledge(4), Audit(12) |
| Metadata Extractor | Knowledge(4), Memory(0) |
| Quality Scoring | Audit(12), Tools(14) |
| Derivative Factory | Tasks(3), Tools(14), Governance(11) |
| Print State Machine | Tasks(3), Orchestration(8), Runtime(15) |
| STCC Engine | Tools(14), Runtime(15) |
| Sublimation Pipeline | Orchestration(8), Runtime(15), Tools(14) |
| Deep Zoom Tiles | Tools(14) |
| Certificate PDF | Audit(12), Governance(11) |
| Fraud Detection | Agents(2), Knowledge(4), Audit(12) |
| Rights Engine | Governance(11), Strategy(5) |
| Order Matching Engine | Tasks(3), Strategy(5) |
| Recommendation Engine | Knowledge(4), Learning(6), Strategy(5) |
| Passport Service | Audit(12), Knowledge(4), Governance(11) |
| Cortex AI Engine | Memory(0), Goals(1), Agents(2), Tasks(3), Planning(10), Learning(6) |
| Turnaround Prediction | Learning(6), Simulation(13) |
| Hybrid Search | Knowledge(4), Memory(0) |
| ETL Orchestrator | Orchestration(8), Runtime(15) |

### Angular Positions

Portals are distributed evenly around the outer orbit (360° / 18 ≈ 20° apart). Modules are distributed around the inner orbit, grouped by domain so related neurons cluster together. Exact angles are defined in the config file — they can be tuned visually after implementation.

---

## Rendering

### File: `web/cortex/lib/tesseract/TopologyRenderer.ts`

A pure rendering module (no React, no state) that draws all three layers onto the existing canvas.

```typescript
export interface TopologyRenderState {
  portals: Array<PortalNode & { status: 'online' | 'offline' | 'unknown' }>;
  modules: Array<ModuleNeuron & { stats: ModuleStats; status: 'active' | 'idle' }>;
  projected: ProjectedVertex[];  // tesseract vertices (existing)
  angles: RotationAngles;        // for parallax computation
  cx: number; cy: number;        // canvas center
  hovered: { type: 'portal' | 'module'; id: string } | null;
  activeConnections: Array<{ entityType: 'portal' | 'module'; entityId: string; subsystemIdx: number; color: string; progress: number }>;
}

export function drawTopology(ctx: CanvasRenderingContext2D, state: TopologyRenderState): void;
export function hitTestTopology(mx: number, my: number, state: TopologyRenderState): { type: 'portal' | 'module'; id: string } | null;
```

### Portal Nodes (outer orbit)

- **Dot:** 5px radius, cyan `#67e8f9`, subtle glow halo (8px radius, 0.1 opacity)
- **Health dot:** 3px inner dot — green (`#4ade80`) if online, red (`#ef4444`) if offline, pulsing gray if unknown
- **Label:** 10px `JetBrains Mono`, `rgba(103,232,249,0.8)`, positioned 10px right of dot (or left if near right edge)
- **Parallax:** ±8px shift based on `sin(angles.xw)` / `cos(angles.yz)`
- **Hover state:** dot scales to 7px, label brightens to 1.0 opacity, connections fade in

### Module Neurons (inner core)

- **Dot:** 4px radius, colored by module domain. Domain-to-color mapping (extends `GROUP_COLORS` to 5):
  - `recognition` → `[147, 197, 253]` (light blue — matches Cognitive)
  - `production` → `[253, 186, 116]` (peach — matches Execution)
  - `commerce` → `[110, 231, 183]` (mint — matches Strategic)
  - `intelligence` → `[196, 181, 253]` (lavender — matches Governance)
  - `infrastructure` → `[200, 200, 210]` (silver — new, distinct from the 4 groups)
- **Label:** 9px `JetBrains Mono`, `rgba(200,200,210,0.6)`, positioned 8px right of dot
- **Parallax:** ±4px shift (subtler — closer to center)
- **Hover state:** dot scales to 6px, label brightens to 0.9 opacity, connections fade in

### Connections (hover-reveal + activity pulse)

- **Path shape:** quadratic bezier curve from entity position → subsystem vertex position. Control point offset perpendicular to the line by 20px for organic curvature.
- **Color:** matches subsystem group color (cognitive blue, execution peach, strategic mint, governance lavender) at 0.4 opacity
- **Hover animation:** connections fade in over 200ms (`opacity: 0 → 0.4`). Non-connected entities dim to 0.3 opacity. Transition progress tracked per-entity as a `dimFactor: number` (0=full brightness, 1=dimmed) ticked each frame in the animation loop. This state lives in a `Map<string, number>` ref in `InteractiveTesseract`, passed to the renderer — the renderer itself remains stateless.
- **Activity pulse:** bright dot (3px, full opacity) travels along the curve over 800ms, then fades. Triggered when an SSE event targets a subsystem vertex that a module/portal is connected to.

### Render Order

1. `ctx.clearRect()` (moved OUT of `drawTesseract()` into the animation loop — this is a breaking change to the renderer)
2. Connections (back-most, so they don't occlude entities)
3. Module neurons (inside tesseract)
4. Tesseract edges + vertices (`drawTesseract()` — modified to remove its internal `clearRect`)
5. Portal nodes (frontmost, outside tesseract)

**Breaking change:** `drawTesseract()` currently calls `ctx.clearRect(0, 0, w, h)` on its first line. This must be moved to the animation loop in `InteractiveTesseract.tsx` so that topology layers drawn before the tesseract are not wiped. The `clearRect` happens once at the start of the frame, before any drawing.

### Dim Effect

When any entity is hovered:
- The hovered entity + its connections render at full brightness
- Connected subsystem vertices brighten (intensity boost +0.3)
- All other entities render at 0.3 opacity
- Transition: 200ms ease-in-out

---

## Interaction

### Hit-Testing

Priority order (front to back): portal nodes (12px radius) → module neurons (10px radius) → tesseract vertices (existing 16px). First hit wins.

### Hover

In the existing `onPointerMove` handler in `InteractiveTesseract.tsx`:

1. If not dragging, run `hitTestTopology()` before `hitTestVertex()`
2. If a topology entity is hit, set `hoveredTopology.current = { type, id }`
3. If no topology hit, fall through to existing vertex hit-test
4. On mouse leave, clear hover state

### Click

In the existing `onPointerUp` handler:

1. If `hoveredTopology.current` is set, open `EntityPanel` instead of `SubsystemPanel`
2. Only one panel open at a time (clicking a new entity closes any existing panel)
3. Click on empty space closes all panels (existing behavior)

### EntityPanel Component

File: `web/cortex/components/tesseract/EntityPanel.tsx`

Mirrors the existing `SubsystemPanel` pattern:

**Portal panel:**
- Header: portal name + health status dot
- Description text
- Port number
- "Open Portal →" link button (opens in new tab)

**Module panel:**
- Header: module name + domain badge (colored)
- Description text
- Stats grid: requests, errors, latency, last active (same as ModuleCard)

Positioned relative to the clicked entity's screen position, clamped to viewport bounds (same logic as SubsystemPanel).

---

## Data Flow

### Data Sources

| Data | Source | Already Exists |
|------|--------|---------------|
| Portal health | New `usePortalHealth` hook in cortex (mirrors `useAtlas` pattern from arc-hub — lightweight `fetch` to each portal URL) | New (but pattern exists in arc-hub) |
| Module stats | New `useModuleStatsCortex` hook in cortex (calls `GET /v1/hub/modules/stats` — endpoint already exists) | New (but endpoint exists) |
| SSE events | `eventStream` prop | Yes |
| Tesseract rotation | `trackballRef` | Yes |
| Projected vertices | `projectedRef` | Yes |
| Topology config | Static import | New (config file) |

### Threading Through Components

```
ChatView
  └─ CortexBrainViz (owns usePortalHealth + useModuleStatsCortex — new lightweight hooks)
       └─ InteractiveTesseract
            ├─ reads topologyConfig (static import)
            ├─ reads portalStatusRef (from useAtlas via prop)
            ├─ reads moduleStatsRef (from useModuleStats via prop)
            ├─ reads eventStream (existing prop)
            ├─ runs hitTestTopology() in pointer handlers
            ├─ calls drawTopology() in animation loop
            └─ renders EntityPanel on click
```

**New props on InteractiveTesseract:**
```typescript
portalStatusRef?: React.RefObject<PortalStatus[]>;
moduleStatsRef?: React.RefObject<ModuleStatus[]>;
```

`CortexBrainViz` creates refs from the hook data and passes them down, same pattern as `breathingRef` and `intensitiesRef`.

---

## Files

### New Files (5)

| File | Purpose | Est. Lines |
|------|---------|-----------|
| `web/cortex/lib/tesseract/topologyConfig.ts` | Portal + module definitions with subsystem mappings, angles | ~150 |
| `web/cortex/lib/tesseract/TopologyRenderer.ts` | `drawTopology()` + `hitTestTopology()` — pure canvas rendering | ~280 |
| `web/cortex/components/tesseract/EntityPanel.tsx` | Info panel for portals/modules (mirrors SubsystemPanel) | ~120 |
| `web/cortex/hooks/usePortalHealth.ts` | Polls portal URLs for online/offline status (mirrors arc-hub's useAtlas) | ~40 |
| `web/cortex/hooks/useModuleStatsCortex.ts` | Polls `GET /v1/hub/modules/stats` for live activity data | ~40 |

**Note:** `useAtlas` and `useModuleStats` live in `web/arc-hub/` and are not importable from `web/cortex/`. The new hooks are lightweight duplicates that call the same endpoints. This is intentional — portals are independent deployment units and should not cross-import hooks.

### Modified Files (2)

| File | Change |
|------|--------|
| `web/cortex/components/tesseract/InteractiveTesseract.tsx` | Add topology rendering to animation loop, topology hit-testing to pointer handlers, EntityPanel rendering |
| `web/cortex/components/CortexBrainViz.tsx` | Create portal/module status refs, pass to InteractiveTesseract |

---

## Implementation Phases

### Phase 1: Neurons (modules inside tesseract)

- `topologyConfig.ts` — both `PortalNode` and `ModuleNeuron` interfaces defined, but only module entries populated. Portal array is empty `[]` — Phase 2 fills it. This avoids interface changes when Phase 2 lands.
- `TopologyRenderer.ts` — `drawNeurons()` + `hitTestNeurons()`
- `EntityPanel.tsx` — module panel only
- Wire into `InteractiveTesseract` animation loop + pointer handlers
- Wire `moduleStatsRef` from `CortexBrainViz`

### Phase 2: Nodes (portals outside tesseract)

- Extend `topologyConfig.ts` with portal node entries
- Extend `TopologyRenderer.ts` with `drawNodes()` + `hitTestNodes()`
- Extend `EntityPanel.tsx` with portal panel
- Wire `portalStatusRef` from `CortexBrainViz`

### Phase 3: Connections

- Add subsystem mappings to config entries
- Add `drawConnections()` to renderer (bezier curves)
- Add hover dim/brighten logic
- Add SSE activity pulse particles along connection paths

---

## What We're NOT Building

- No drag-to-rearrange node/neuron positions
- No zoom/pan on the topology layer
- No node/neuron filtering or search
- No 3D rotation of nodes/neurons (parallax only)
- No connection labels or bandwidth indicators
- No topology persistence or user customization
- No changes to `cortex-lab` copy
- No new backend endpoints (reuses existing Atlas + Module Stats)

---

## Testing Strategy

**TopologyRenderer:**
- Unit test: `hitTestTopology` returns correct entity when mouse is within radius
- Unit test: `hitTestTopology` returns null when mouse is outside all entities
- Unit test: portal hit-test takes priority over module at same position
- Unit test: parallax offset computed correctly at known rotation angles

**topologyConfig:**
- Unit test: all 18 portals defined with valid angles and subsystem indices
- Unit test: all 20 modules defined with valid angles, domains, and subsystem indices
- Unit test: all subsystem indices are 0–15
- Unit test: no angular overlap (minimum 10° separation within each layer)

**Integration:**
- Visual: neurons visible inside tesseract with group colors
- Visual: portal nodes orbit outside with health status dots
- Visual: hover reveals connections as bezier curves
- Visual: SSE pulses travel along connections
- Visual: click opens correct panel (portal vs module vs subsystem)
