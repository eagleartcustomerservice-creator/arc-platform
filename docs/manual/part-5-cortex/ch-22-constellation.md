---
chapter: 22
title: "Constellation"
part: "5 — Cortex"
cluster: "Cortex"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 22 — Constellation

**Part:** 5 — Cortex | **Cluster:** Cortex | **Last updated:** 2026-04-05

---

## 1. Overview

The Constellation is the visual nerve center of the Cortex AI Shell. It renders all 22 ARC portals as glowing orbital nodes grouped into five clusters, 30 backend module neurons embedded in a 3D brain mesh, and 16 subsystem neurons (Memory, Goals, Agents, Tasks, …) orbiting the brain's surface. Everything is painted onto an HTML5 canvas at 60 fps inside `InteractiveBrain.tsx`.

The Constellation serves two purposes. Visually, it gives operators a live ambient view of platform activity — nodes pulse when SSE events arrive, modules glow brighter when they are actively processing, and portal health status is encoded as node brightness. Functionally, it is the navigation layer: clicking a portal node opens it, clicking a module neuron opens an info panel with live request/error/latency stats and a link to the relevant admin route.

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| **Operator** | Full | Primary daily navigation tool |
| **Administrator** | Full | Uses module neurons to spot errors and route to admin pages |
| **Any authenticated user** | Full | Accessible to anyone who can reach the Cortex portal |

No additional capabilities beyond Cortex portal access are required to interact with the Constellation. Module admin links route to Arc Portal (port 3300) and require the appropriate portal-level auth at the destination.

---

## 3. Architecture

The Constellation is rendered entirely on the client. There is no dedicated backend route for it; data flows in from three polling sources and one real-time stream.

```
InteractiveBrain.tsx (canvas rendering loop)
  ├── topologyConfig.ts        — static node/edge definitions (PORTAL_NODES, MODULE_NEURONS, SUBSYSTEM_NEURONS)
  ├── BrainRenderer.ts         — drawBrain() — all canvas painting for a single frame
  ├── DodecahedronGeometry.ts  — 3D vertex positions, edge list, projection, hit-testing
  ├── BrainTrackball.ts        — mouse drag → 3D rotation matrix
  ├── BrainEventBridge.ts      — SSE event type → burst pulse routing across edges
  ├── usePortalHealth          — no-cors fetch × 16 portals, every 30 s → status per portal
  ├── useModuleStatsCortex     — GET /v1/hub/modules/stats, every 30 s → requests/errors/latency per module
  ├── useEventStream           — SSE stream from backend → latest event drives BrainEventBridge
  ├── EntityPanel.tsx          — draggable floating panel for module or portal node detail
  └── SubsystemPanel.tsx       — hover panel for subsystem neurons
```

**Rendering pipeline:** Every animation frame the render loop calls `drawBrain(ctx, w, h, state)` where `state` is assembled from the current refs (projected vertices, hovered node, portal positions, health map, module stats, SSE phase, PTT regime class). The function draws — in order — edges, ambient particles, burst particles, module neurons, subsystem neurons, portal nodes, and hover tooltips.

**Portal positions:** Portal nodes orbit the brain at `radius: 280` CSS pixels from the canvas center. Default positions are computed from each node's `angle` field in `topologyConfig.ts`. Operators can drag nodes to custom positions; those positions are saved as `{ xPct, yPct }` (percentage of viewport dimensions) in `localStorage` under the key `cortex-portal-positions`.

---

## 4. Interface Walkthrough

### Portal nodes

Each of the 16 portal nodes is drawn as a glowing circle with a short label below it. The circle color comes from `PORTAL_CLUSTER_COLORS` (see table below). Brightness is modulated by portal health status:

| Health Status | Visual |
|--------------|--------|
| `online` | Full cluster color, bright |
| `offline` | Cluster color at ~30% opacity |
| `unknown` | Cluster color at ~60% opacity (initial state before first health check) |

**Portal clusters and colors:**

| Cluster | RGB Color | Nodes |
|---------|-----------|-------|
| Community | (251, 191, 36) amber | ARC Community (3055), Marketplace (3100), Creator Portal (3200) |
| Production | (251, 146, 60) orange | Eagle Production (3700), Eagle Merch (3850), Eagle Customer (3800), Eagle Print (3820) |
| Creative | (103, 232, 249) cyan | Chroma Public (3900), CMS Studio (3950), Chroma Artist (3510) |
| Governance | (52, 211, 153) emerald | Trust Center (3400), Licensing Portal (4200), Developer Portal (4100), ARC Exchange (4400), Gallery Exchange (4300) |
| Cortex | (167, 139, 250) violet | Cortex Lab (3960) |

**Portal node interactions:**
- **Hover** — renders the full portal name and description as a tooltip adjacent to the node.
- **Click** — if the portal does not have an open preview window, opens an `EntityPanel` (type `portal`) anchored near the click position. If a window is already open for that portal, closes it instead.
- **Drag** — hold and drag to reposition the node. The new position is saved to `localStorage` in `cortex-portal-positions`. Clear this key to reset all nodes to their default orbit positions.

### Module neurons

30 backend service modules are mapped to vertices on a dodecahedron mesh that forms the brain shape. Each vertex is projected from 3D to screen coordinates each frame using the current trackball rotation matrix.

Module neurons are drawn as smaller circles. Color comes from `MODULE_DOMAIN_COLORS`:

| Domain | RGB Color | Example modules |
|--------|-----------|-----------------|
| Recognition | (147, 197, 253) light blue | Vision Analysis, Fingerprint Service, Quality Scoring |
| Production | (253, 186, 116) light orange | Derivative Factory, Print State Machine, Sublimation Pipeline |
| Commerce | (110, 231, 183) mint | Fraud Detection, Rights Engine, Passport Service |
| Intelligence | (196, 181, 253) lavender | Cortex AI Engine, Hybrid Search, Autonomous Curator |
| Infrastructure | (200, 200, 210) silver | ETL Orchestrator, Global Orchestration |
| Governance | (239, 134, 142) rose | Content Moderation (AVMS), Visual Governance (VGS) |

Module brightness scales with the `intensities` Float32Array — when the module is actively processing (SSE events are flowing), the corresponding vertex intensity rises.

**Module neuron interactions:**
- **Hover** — shows the module name and short description.
- **Click** — opens an `EntityPanel` (type `module`) with live stats from the last `/v1/hub/modules/stats` poll: request count, error count and error rate, average latency, and time since last activity. Alert cards surface high error rates (>20% → red), high latency (>500 ms → amber), and stale modules (>1 hour inactive). An admin link routes to the module's relevant admin page in Arc Portal.

### Subsystem neurons

16 cognitive subsystem nodes (Memory, Goals, Agents, Tasks, Knowledge, Strategy, Learning, Intent, Orchestration, World Model, Planning, Governance, Audit, Simulation, Tools, Runtime) orbit the brain surface at small radii. They are drawn as smaller dots with distinct colors and serve as conceptual labels for Cortex's internal architecture.

**Subsystem neuron interactions:**
- **Hover** — shows a `SubsystemPanel` with the subsystem name and connected portals/modules.
- **Click** — opens the `SubsystemPanel` as a persistent panel anchored near the click position.

### 3D brain and trackball

The brain mesh is a dodecahedron. Operators can rotate it by clicking and dragging directly on the canvas (not on any node). The `BrainTrackball` accumulates pointer deltas into a rotation matrix. The mesh edges are drawn as faint lines connecting the projected vertices, giving the brain its structure. A breathing animation slowly scales the mesh in and out.

### Event pulses

When an SSE event arrives from the backend, `BrainEventBridge` maps the event type to a vertex-to-vertex route across the mesh and spawns a `BurstParticle` — a glowing point that travels along the route at speed. The color and destination vertex are determined by the event type:

| Event type pattern | Sound effect | Behavior |
|-------------------|-------------|---------|
| `*:completed`, `*:approved` | `task-complete` | Green pulse |
| `*:failed`, `*:blocked` | `task-fail` | Red pulse |
| `goal:*completed` | `goal-complete` | Gold pulse |
| `*:dispatched`, `*:agent` | `agent-dispatch` | Violet pulse |
| Any other | `pulse` | Default cyan pulse |

### PTT regime overlay

When the PTT (Push-To-Think) system is active, it reports a regime class (`D`, `Q`, `X`, `C`, `A`, `T`, `T_core`). The renderer applies domain-selective glow emphasis:

| Regime | Emphasized domains |
|--------|--------------------|
| D | Infrastructure, Governance |
| Q / X | Intelligence, Production |
| C | Intelligence, Infrastructure |
| A | Infrastructure, Governance, Intelligence |
| T / T_core | All domains — full constellation glow |

In `T_core`, a lock ring animates around the brain to signal threshold state.

### Entity panel

Both module and portal detail panels are rendered as floating `EntityPanel` components positioned relative to the click anchor. Panels are draggable by their title bar (pointer capture). Up to 4 panels can be open simultaneously; when a 5th is opened, the request is ignored. Each open panel has a `z` index that is incremented on focus (click). Close buttons dismiss individual panels.

---

## 5. Key Workflows

### Workflow 1 — Checking a Module's Health

1. In the Cortex AI Shell, observe the brain mesh. Modules with elevated brightness or red glow have active errors.
2. Click a glowing module neuron to open its `EntityPanel`.
3. Read the stats: request count, error count, error rate, average latency, last active.
4. If error or latency alert cards appear, click the alert link to navigate to the relevant admin page in Arc Portal.
5. Close the panel when done.

### Workflow 2 — Resetting Custom Portal Node Positions

1. Portal nodes that have been dragged save their positions to `localStorage`.
2. To reset all nodes to their default orbit positions, open the browser console and run:
   ```js
   localStorage.removeItem('cortex-portal-positions');
   location.reload();
   ```
3. All portal nodes return to their default angles defined in `topologyConfig.ts`.

### Workflow 3 — Navigating to a Portal via the Constellation

1. Identify the target portal's cluster color.
2. Hover the target node to confirm the name.
3. Click the node to open the EntityPanel with portal description and a link.
4. Click the portal link to open it in a new tab, or navigate directly to `http://localhost:{port}`.

### Workflow 4 — Rotating the Brain to Reveal Hidden Nodes

Some module neurons may be on the far side of the dodecahedron mesh and project behind other nodes.

1. Click and drag on an empty area of the canvas (not on a node) to rotate the brain mesh.
2. Rotate until the target module neuron becomes visible and its projected position separates from other nodes.
3. Click the neuron to open its detail panel.

### Workflow 5 — Interpreting Live Event Pulses

1. Watch for colored burst particles traveling between mesh vertices.
2. Green pulses = completed tasks or approved actions.
3. Red pulses = failed or blocked events — these warrant investigation.
4. Violet pulses = agent dispatch events — Cortex is routing a new autonomous task.
5. If red pulses are frequent, open the affected module's `EntityPanel` to see the error rate, then navigate to the admin route.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `cortex-portal-positions` | `localStorage` | `{}` | Custom drag positions for portal nodes. Clear to reset to defaults. |
| Portal node default angles | `topologyConfig.ts — PORTAL_NODES[*].angle` | Per node (0.05–5.89 rad) | Default orbit angle for each portal. Modify source to change layout. |
| Portal orbit radius | `topologyConfig.ts — PORTAL_NODES[*].radius` | `280` (all nodes) | Distance from canvas center for portal orbit in CSS pixels. |
| Health poll interval | `usePortalHealth` (hardcoded) | 30 s (initial: 2 s) | Frequency of portal health checks via no-cors fetch. |
| Module stats interval | `useModuleStatsCortex` (hardcoded) | 30 s | Frequency of `/v1/hub/modules/stats` polling. |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| All portal nodes dim / show as `unknown` | Health checks haven't run yet (first 2 s) or all portals are offline | Wait 2–30 s for first health check. If still dim, run `npm run dev:all`. |
| Module stats show "never" for last active | Module has not processed any requests since the last stats refresh | Normal for newly started servers or unused modules. No action needed if expected. |
| Portal node not returning to default position | Custom position saved in `localStorage` | Clear `localStorage.removeItem('cortex-portal-positions')` in the browser console. |
| Entity panel opens off-screen | Panel positioning calculation uses `window.innerWidth/Height` from the init render | Resize the browser window to a wider viewport, or drag the panel back into view. |
| Burst pulses stop appearing | SSE stream is disconnected | Check the "Offline" indicator in the Cortex topbar. Restart the backend. |
| Module error rate shows 100% | No successful requests from the module — all requests failed | Check backend service health for that module. View admin route linked in the entity panel. |
| Clicking a portal node opens its panel but the link 404s | Portal is not running at the expected port | Start the portal: `cd web && npm run dev:{portal-name}`. |

---

## 8. Troubleshooting

**Problem:** Constellation canvas is blank — no nodes, no brain mesh visible
**Check:** Is the `InteractiveBrain` canvas element mounting? Check browser console for WebGL or canvas errors.
**Fix:** This usually means the canvas container has zero height. Verify `CortexBrainViz` has a full-bleed parent container with `h-full`. Clear the Next.js cache (`rm -rf web/cortex/.next`) and restart.

---

**Problem:** Module neurons are all the same color (gray/silver) and labels are not showing
**Check:** Are the `MODULE_NEURONS` and `MODULE_DOMAIN_COLORS` being imported correctly? Check browser console for import errors.
**Fix:** This indicates a TypeScript/module import failure. Check `web/cortex/lib/tesseract/topologyConfig.ts` and ensure no circular imports.

---

**Problem:** Drag-and-drop portal positioning works but resets on every page load
**Check:** Is `localStorage` accessible? Some browser privacy modes block it.
**Fix:** In private/incognito mode, custom positions are session-only. Use standard browsing mode for persistent positions.

---

**Problem:** Many red pulses but no specific portal or module shows errors
**Check:** Are the `eventStream` SSE events firing event types that match the `*:failed` pattern?
**Fix:** Red pulses are triggered by any event type containing `failed` or `blocked`. Check the SSE event stream in browser devtools → Network for the event source connection. Review recent events in the Cortex Dashboard at port 3950.

---

**Problem:** The brain stops rotating when dragging near portal nodes
**Check:** Is the pointer hitting a portal node (12px radius hit area) instead of the empty canvas?
**Fix:** Drag from a clearly empty area of the canvas, away from node positions. The hit area for portal nodes is 12px radius; the trackball activates only when the pointer-down does not land in a node hit area.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **Constellation** | The full interactive canvas in `InteractiveBrain.tsx`. Renders portal nodes, module neurons, subsystem neurons, and the 3D brain mesh in a unified 60fps animation loop. |
| **Portal node** | One of the 16 glowing circles orbiting the brain, each representing an ARC frontend portal. Defined in `PORTAL_NODES` in `topologyConfig.ts`. |
| **Module neuron** | One of the 30 backend service modules mapped to a vertex on the dodecahedron brain mesh. Defined in `MODULE_NEURONS`. |
| **Subsystem neuron** | One of the 16 cognitive subsystem nodes (Memory, Goals, Agents, …) orbiting the brain surface. Defined in `SUBSYSTEM_NEURONS`. |
| **Portal cluster** | A named grouping of related portals with a shared color. The five clusters are: Community (amber), Production (orange), Creative (cyan), Governance (emerald), Cortex (violet). |
| **BrainRenderer** | The `drawBrain()` function in `BrainRenderer.ts` that paints all canvas content for one frame given a `BrainRenderState` snapshot. |
| **BrainTrackball** | The `BrainTrackball` class that accumulates pointer drag deltas into a rotation matrix applied to the dodecahedron vertices each frame. |
| **BrainEventBridge** | The `BrainEventBridge` class that maps SSE event types to vertex-to-vertex burst particle routes on the brain mesh. |
| **Burst particle** | A glowing point that travels along a mesh edge path from one vertex to another, spawned in response to an SSE event. |
| **EntityPanel** | The draggable floating info panel (`EntityPanel.tsx`) that appears when a module or portal node is clicked. Shows live stats and admin links. |
| **Intensities** | A `Float32Array` with one slot per subsystem region. Values rise when SSE events target that region and decay over time. Module neuron brightness is driven by this array. |
| **PTT regime** | A class label (`D`, `Q`, `X`, `C`, `A`, `T`, `T_core`) from the PTT system that shifts which domain-colored module neurons receive elevated glow. See Chapter 23 for PTT details. |
| **Custom portal positions** | Per-portal `{ xPct, yPct }` viewport-percentage offsets stored in `localStorage['cortex-portal-positions']`. Override the default orbit angles when present. |
| **topologyConfig.ts** | The single source of truth for all node definitions, cluster colors, domain colors, and subsystem layout. Located at `web/cortex/lib/tesseract/topologyConfig.ts`. |
