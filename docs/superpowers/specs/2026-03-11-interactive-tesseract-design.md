# Interactive Tesseract Design

**Goal:** Transform the passive Cortex chat portal tesseract into an interactive cognitive dashboard with drag-to-rotate, clickable vertices mapped to subsystems, and real-time edge data pulses.

**Target:** Canvas 2D Tesseract in `web/cortex/components/CortexBrainViz.tsx`

---

## Architecture

Six focused modules replace the inline tesseract drawing code (~lines 115-225) in `CortexBrainViz.tsx`:

| Module | Path | Responsibility |
|--------|------|----------------|
| TesseractGeometry | `lib/tesseract/TesseractGeometry.ts` | 4D vertex/edge math, projection, rotation, hit testing |
| TesseractTrackball | `lib/tesseract/TesseractTrackball.ts` | Pointer events, velocity tracking, inertia, friction |
| TesseractRenderer | `lib/tesseract/TesseractRenderer.ts` | Canvas 2D drawing — vertices, edges, particles, labels |
| TesseractEventBridge | `lib/tesseract/TesseractEventBridge.ts` | SSE event → pulse command + vertex intensity mapping |
| InteractiveTesseract | `components/tesseract/InteractiveTesseract.tsx` | Orchestrator — canvas ref, rAF loop, state, panel toggle |
| SubsystemPanel | `components/tesseract/SubsystemPanel.tsx` | Floating panel with stats grid + scoped mini chat |

All paths relative to `web/cortex/`.

---

## 1. Geometry + Vertex Mapping

### TesseractGeometry.ts

Pure math module — no DOM, no React.

**Exports:**
- `VERTICES: Vec4[16]` — unit hypercube corners (±1 in each of 4 dimensions)
- `EDGES: [number, number][32]` — vertex index pairs (vertices differing in exactly one coordinate)
- `rotate4D(v: Vec4, angles: RotationAngles): Vec4` — applies rotations in XW, YZ, XZ, YW planes
- `project4Dto2D(v: Vec4, viewDistance: number): { x, y, depth }` — stereographic 4D→3D→2D projection
- `hitTestVertex(mouseXY, projectedVertices, hitRadius): number | null` — returns index of nearest vertex within hit radius

### Vertex → Subsystem Map (Fixed)

Each of the 16 vertices is permanently assigned to a Cortex subsystem:

| Index | Subsystem | Stats shown |
|-------|-----------|-------------|
| 0 | Memory | Total entries, recalled today, avg recall latency |
| 1 | Goals | Active / completed / failed, progress % |
| 2 | Agents | Active / total, utilization %, tasks queued |
| 3 | Tasks | Pending / running / completed / failed today |
| 4 | Knowledge | Entities, relations, last subgraph query |
| 5 | Strategy | Active strategies, risk distribution |
| 6 | Learning | Feedback count, adaptation rate, model version |
| 7 | Intent | Intents parsed today, avg confidence |
| 8 | Orchestration | Dispatches today, avg latency, queue depth |
| 9 | World Model | Tracked artists, artworks, market signals |
| 10 | Planning | Plans generated, steps completed, success rate |
| 11 | Governance | Policy violations, overrides, approvals |
| 12 | Audit | Events logged today, alerts triggered |
| 13 | Simulation | Runs today, avg confidence, outcomes |
| 14 | Tools | Available tools, invocations today, failures |
| 15 | Runtime | Uptime, connections, messages processed |

### Dynamic Intensity

Each vertex's visual properties scale with its subsystem's activity level (0.0–1.0):

| Intensity | Radius | Alpha | Glow | Pulse |
|-----------|--------|-------|------|-------|
| 0.0 (idle) | 2px | 0.15 | none | none |
| 0.3 (low) | 3px | 0.4 | none | none |
| 0.6 (medium) | 5px | 0.7 | 8px halo | none |
| 1.0 (active) | 7px | 0.95 | 16px halo | yes |

Hit test radius is always 16px minimum regardless of visual size — ensures clickability for idle vertices.

---

## 2. Momentum Trackball

### TesseractTrackball.ts

State machine with four states:

```
AUTO_ROTATE → (pointerdown) → DRAGGING → (pointerup) → INERTIA → (velocity < threshold) → BLEND_BACK → (blend complete) → AUTO_ROTATE
```

### Physics Parameters

| Parameter | Value | Description |
|-----------|-------|-------------|
| Sensitivity | 0.004 rad/px | Mouse delta → rotation angle multiplier |
| Friction | 0.95 | Velocity multiplier per frame (60fps) |
| Stop threshold | 0.001 rad/frame | Below this → transition to blend-back |
| Blend-back | 1.5s ease-in-out | Smooth transition to auto-rotate |
| Velocity sampling | last 5 events | Averaged for release velocity |
| Max velocity | 0.15 rad/frame | Clamp to prevent insane spin |

### W-Axis Behavior

The 4th dimension always auto-rotates — not user-controllable. Preserves the hyperdimensional morphing effect.

- **User-controlled:** XY rotation (drag horizontal), XZ rotation (drag vertical)
- **Always auto:** XW plane (0.5t speed), YW plane (0.41t speed)

### Edge Cases

- **Click vs drag:** Pointer moves < 4px between down/up → click (hit-test vertices). Otherwise → drag.
- **Panel open + drag:** Dragging while panel is open → close panel first, then rotate.
- **Pointer leaves canvas:** Treat as pointerup → enter inertia with current velocity.
- **Touch:** Single-finger = rotate. No pinch/zoom.

---

## 3. Edge Data Pulses

### Two-Layer Particle System

**Ambient Layer:**
- 3–6 particles active at any time
- Speed: ~3s to traverse one edge
- Color: arc-gold-1, rgba(214,177,94), opacity 0.12–0.25
- Size: 1.5px radius, no trail
- Edge selection: random, biased toward active subsystem vertices
- Lifecycle: spawn → drift → fade out → respawn on new edge

**Event Burst Layer:**
- Triggered by real SSE events from `useEventStream`
- Speed: ~0.4s per edge
- Color: event-type specific (see below)
- Size: 3px radius + 8px glow halo + 4-point fading trail
- Direction: source vertex → destination vertex
- On arrival: destination vertex flashes briefly

### Event → Edge Color Map

| SSE Event | Color | From | To |
|-----------|-------|------|-----|
| agent:dispatched | Gold (214,177,94) | Orchestration | Agents |
| task:completed | Green (74,191,122) | Tasks | Goals |
| task:failed | Red (239,68,68) | Tasks | Governance |
| goal:progress | Cyan (0,180,216) | Strategy | Goals |
| goal:completed | Green (74,191,122) | Goals | Audit |
| memory:recall | Purple (168,85,247) | Memory | Knowledge |

**Edge path finding:** If source and destination aren't directly connected, the pulse traverses the shortest path (BFS) through intermediate vertices — each hop takes 0.4s.

### TesseractEventBridge.ts

```typescript
interface PulseCommand {
  fromVertex: number;
  toVertex: number;
  color: [number, number, number];
  speed: number; // seconds per edge
}

interface SubsystemActivity {
  vertexIndex: number;
  intensity: number; // 0.0–1.0
}
```

**Fallback:** When no SSE connection exists (demo mode, offline), ambient pulses still run with default low intensity. The tesseract never looks dead.

---

## 4. Subsystem Panel

### SubsystemPanel.tsx

Floating DOM element (not canvas) anchored near the clicked vertex. Two zones: stats grid + scoped mini chat.

**Layout:**
- Header: subsystem name + activity badge + close button
- Stats zone: 2×2 grid of metric cards (value + label)
- Chat zone: scrollable message thread + text input

### Panel Behavior

| Aspect | Behavior |
|--------|----------|
| Positioning | Anchored to vertex screen coords, offset 20px. Clamped to viewport edges. |
| Open animation | Scale 0.9→1.0, opacity 0→1, 200ms ease-out. Origin from vertex position. |
| Close triggers | Click ✕, click outside, click another vertex, start dragging tesseract. |
| Stats refresh | Fetched on open, polled every 5s while visible. |
| Mini chat scope | Auto-prefixes messages with subsystem context. Uses existing Cortex chat API. Ephemeral thread (not persisted). |
| Max one panel | Only one open at a time. Clicking different vertex swaps. |
| While rotating | Panel stays anchored to vertex's projected screen position. Fades out if vertex rotates behind projection. |

### Stats API

```
GET /v1/cortex/subsystem/:name/status

Response:
{
  "name": "agents",
  "intensity": 0.42,
  "stats": {
    "active": 3,
    "total": 8,
    "utilization": 0.42,
    "queued": 7
  }
}
```

**Fallback:** If API unavailable (demo mode), show placeholder stats with "Live data unavailable" badge. Panel still opens, chat still works.

---

## 5. Renderer + Orchestrator

### TesseractRenderer.ts

Render order (back to front):
1. Edges — depth-sorted, alpha 0.15–0.5 based on depth
2. Ambient particles — dim dots drifting along edges
3. Event burst particles — bright with glow trail
4. Vertices — intensity-scaled circles with glow halos
5. Hover label — subsystem name text near hovered vertex

Hover labels render in Canvas 2D (not DOM) — 10px font, arc-gold-2, centered above vertex.

### InteractiveTesseract.tsx — Orchestrator

Component tree:
```
<CortexBrainViz>           ← existing, keeps matrix + particles
  <InteractiveTesseract>   ← new orchestrator
    <canvas ref />         ← tesseract + edges + particles
    {openPanel && <SubsystemPanel />}
  </InteractiveTesseract>
</CortexBrainViz>
```

**Animation loop (rAF):**
1. `trackball.update(dt)` → rotation angles
2. `geometry.rotate4D(vertices, angles)` → rotated vertices
3. `geometry.project4Dto2D(rotated)` → screen coords + depth
4. `renderer.draw(ctx, projected, intensities, particles, hovered)`
5. `particles.tick(dt)` → advance ambient + burst positions

### Integration with CortexBrainViz

- **What stays:** Matrix rain canvas, neural particle canvas, showCube/active/intensity props, overall layout.
- **What changes:** Tesseract drawing code (~lines 115-225) replaced with `<InteractiveTesseract>` component rendering its own canvas.
- **Props passed down:** `active`, `showCube`, `intensity` from parent. `InteractiveTesseract` also receives `eventStream` from `useEventStream` hook.
- **Canvas layering:** Matrix rain (z:0) → InteractiveTesseract (z:1) → Neural particles (z:2).
- **SubsystemPanel:** DOM element positioned absolutely above the canvas stack for proper text rendering, scrolling, and input fields.

---

## File Summary

| Action | Path | Est. Lines |
|--------|------|-----------|
| CREATE | `web/cortex/lib/tesseract/TesseractGeometry.ts` | ~80 |
| CREATE | `web/cortex/lib/tesseract/TesseractTrackball.ts` | ~100 |
| CREATE | `web/cortex/lib/tesseract/TesseractRenderer.ts` | ~120 |
| CREATE | `web/cortex/lib/tesseract/TesseractEventBridge.ts` | ~60 |
| CREATE | `web/cortex/components/tesseract/InteractiveTesseract.tsx` | ~150 |
| CREATE | `web/cortex/components/tesseract/SubsystemPanel.tsx` | ~180 |
| MODIFY | `web/cortex/components/CortexBrainViz.tsx` | Replace tesseract section |

Total new code: ~690 lines across 6 files + minor edit to existing file.
