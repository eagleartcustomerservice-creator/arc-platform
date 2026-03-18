# Tesseract Breathing & Thought Stream — Design Spec

**Date:** 2026-03-13
**Scope:** Features 4 & 5 of the Cortex Tesseract Visualization roadmap
**Status:** Draft

---

## Overview

Two features that make the Cortex tesseract visualization a living readout of cognitive load:

1. **Tesseract Breathing** — the hypercube physically expands/contracts in sync with a glow wave, tied to active task count via an exponential rate curve. More tasks = faster, more dramatic breathing with warmer color temperature.

2. **Matrix Rain Thought Stream** — matrix rain columns adaptively carry real Cortex data (task names, goal titles, agent IDs, entity names, learning experiences) instead of random glyphs. Thought density scales with cognitive load. Hover freezes a column and shows a context card; click navigates to the entity.

Together they create dual synchronized signals: when Cortex is busy, the tesseract breathes faster AND the rain fills with real thoughts. When idle, the tesseract breathes slowly and the rain is mostly ambient glyphs.

---

## Prop Threading: `taskCount` and Data Flow

Neither `CortexBrainViz` nor `InteractiveTesseract` currently receive a `taskCount`. This section defines how the value is derived and threaded through the component tree.

### Deriving `taskCount`

`useThoughtPool` (see Feature 5) fetches active tasks on mount and refreshes every 30s. It exposes `taskCount` as part of its handle. This is the single source of truth — no separate hook needed.

### Prop Additions

**`CortexBrainVizProps`** — add:
```typescript
interface CortexBrainVizProps {
  active: boolean;          // existing (maps to isStreaming)
  streamText?: string;      // existing
  showCube?: boolean;       // existing
  eventStream?: { ... };    // existing
  taskCount?: number;       // NEW — from useThoughtPool or parent
}
```

**`InteractiveTesseractProps`** — no `taskCount` prop needed. `useBreathing` is instantiated inside `CortexBrainViz` and its `breathScale`/`glowPhase`/`colorTemp` are passed to `InteractiveTesseract` as render-time values (not React props — passed via ref into the animation loop).

**Threading path:**
```
ChatView
  └─ CortexBrainViz (owns useThoughtPool → derives taskCount)
       ├─ useMatrixRain (reads thoughtPool.current.ratio for thought columns)
       ├─ useBreathing(taskCount, active) → breathingRef
       └─ InteractiveTesseract
            └─ animation loop reads breathingRef.current.state
               passed via a shared ref, not a React prop
```

**`isStreaming` mapping:** `InteractiveTesseract` already receives `active: boolean` which maps to `isStreaming` from `ChatView`. The breathing hook receives this same `active` value. No new prop needed.

---

## Feature 4: Tesseract Breathing

### New File: `web/cortex/lib/tesseract/useBreathing.ts`

A ref-based hook with zero React re-renders. Called once per animation frame.

#### Inputs

| Input | Source | Description |
|-------|--------|-------------|
| `taskCount` | `useThoughtPool` handle | Number of active tasks (derived from pool bootstrap + 30s poll) |
| `isStreaming` | `active` prop (from `useCortexChat`) | Whether Cortex is actively responding |

#### Outputs (ref-based, updated per frame)

| Output | Type | Range | Description |
|--------|------|-------|-------------|
| `breathScale` | `number` | 0.88–1.12 | Uniform multiplier for tesseract geometry |
| `glowPhase` | `number` | 0–1 | Sine wave phase for vertex/edge glow modulation |
| `colorTemp` | `number` | 0–1 | 0 = cool gold `[214,177,94]`, 1 = hot white-gold `[255,245,220]` |

#### Rate Curve (Exponential)

```typescript
const clampedCount = Math.min(taskCount + (isStreaming ? 2 : 0), 15);
const cycleDuration = Math.max(4.0 * Math.exp(-0.18 * clampedCount), 0.6);
```

| Active Tasks | Cycle Duration | Feel |
|-------------|---------------|------|
| 0 | 4.0s | Serene, meditative |
| 2 | 2.8s | Gently working |
| 4 | 1.9s | Engaged |
| 6 | 1.4s | Busy |
| 8 | 0.95s | Intense |
| 10+ | 0.66s (floor 0.6s) | Urgent |

`isStreaming` adds +2 virtual tasks so streaming always registers as "working."

#### Scale Amplitude

```typescript
const amplitude = Math.min(0.04 + 0.008 * clampedCount, 0.12);
const breathScale = 1.0 + amplitude * Math.sin(phase);
```

- Calm (0 tasks): ±0.04 → scale oscillates 0.96–1.04
- Intense (10+ tasks): ±0.12 → scale oscillates 0.88–1.12

#### Color Temperature

```typescript
const colorTemp = Math.min(clampedCount / 12, 1.0);
```

Interpolates vertex/edge base color from gold `[214,177,94]` toward white-gold `[255,245,220]`.

#### Glow Wave

```typescript
const glowPhase = 0.5 + 0.5 * Math.sin(phase);  // 0–1
```

Modulates:
- Vertex glow radius: base radius × (0.8 + 0.4 × glowPhase)
- Edge alpha: base alpha × (0.85 + 0.3 × glowPhase)
- Creates a visible "inhale brightens, exhale dims" effect

#### Hook Signature

To avoid a second `requestAnimationFrame` loop, the hook exposes a `tick(dt: number)` method. The existing animation loop calls `breathing.current.tick(dt)` each frame, then reads `breathing.current.state`.

```typescript
interface BreathingState {
  breathScale: number;
  glowPhase: number;
  colorTemp: number;
}

interface BreathingHandle {
  tick(dt: number): void;
  state: BreathingState;
}

function useBreathing(taskCount: number, isStreaming: boolean): React.MutableRefObject<BreathingHandle>;
```

The hook maintains an internal `elapsed` accumulator advanced by `dt` on each `tick()` call. `taskCount` and `isStreaming` are read from closure (React re-renders update them; the ref handle sees the latest values).

### Modified: `TesseractGeometry.ts`

`project4Dto2D()` gains an optional `breathScale` parameter:

```typescript
export function project4Dto2D(
  v: Vec4,
  viewDist4D = 4,
  viewDist3D = 5,
  breathScale = 1.0   // NEW
): ProjectedVertex
```

Applied as a uniform multiplier to the final 2D output coordinates, after both projection steps. This ensures strictly uniform scaling without coupling into the 3D→2D perspective computation:

```typescript
const s4 = viewDist4D / (viewDist4D - v[3]);
const x3 = v[0] * s4, y3 = v[1] * s4, z3 = v[2] * s4;
const s3 = viewDist3D / (viewDist3D - z3);
return { x: x3 * s3 * breathScale, y: y3 * s3 * breathScale, depth: s4 * s3 };
```

By applying `breathScale` to the final `x, y` outputs rather than the intermediate 3D coordinates, the perspective foreshortening is preserved exactly — the tesseract expands/contracts uniformly without distortion.

### Modified: `TesseractRenderer.ts`

`drawTesseract()` receives `glowPhase` and `colorTemp` in the `RenderState`. Both are optional with sensible defaults so existing call sites (e.g. `cortex-lab`) continue working without changes:

```typescript
interface RenderState {
  // ... existing fields
  glowPhase?: number;    // NEW: 0–1, default 0.5 (neutral)
  colorTemp?: number;    // NEW: 0–1, default 0 (cool gold)
}
```

Inside `drawTesseract()`:
```typescript
const glow = state.glowPhase ?? 0.5;
const temp = state.colorTemp ?? 0;
```

**Edge rendering changes:**
- Base color interpolated: `lerpColor([214,177,94], [255,245,220], colorTemp)`
- Alpha modulated: `baseAlpha * (0.85 + 0.3 * glowPhase)`

**Vertex rendering changes:**
- Glow radius modulated: `baseRadius * (0.8 + 0.4 * glowPhase)`
- Same color interpolation as edges
- Inner vertex dot brightness follows glow phase

### Modified: `InteractiveTesseract.tsx`

In the animation loop:
1. Call `breathingRef.current.tick(dt)`
2. Read `breathingRef.current.state`
3. Pass `breathScale` to `project4Dto2D()` calls
4. Pass `glowPhase` and `colorTemp` into render state for `drawTesseract()`

---

## Feature 5: Matrix Rain Thought Stream

### New Type: `ThoughtFragment` (added to `types.ts`)

```typescript
interface ThoughtFragment {
  id: string;
  text: string;
  type: 'task' | 'goal' | 'agent' | 'entity' | 'event' | 'learning';
  status?: string;
  entityId?: string;
  subsystem?: string;
  timestamp: number;
  priority: number;  // 0–1, decays over time
}
```

### New File: `web/cortex/lib/tesseract/useThoughtPool.ts`

Manages the fragment pool that feeds the rain renderer.

#### Hook Signature

The `eventStream` parameter uses the same shape as `CortexBrainVizProps['eventStream']` (the existing `UseEventStreamResult` from `useEventStream()`):

```typescript
type EventStreamInput = {
  events: Array<{ type: string; timestamp: string; data: Record<string, unknown> }>;
  latest: { type: string; timestamp: string; data: Record<string, unknown> } | null;
} | null;

interface ThoughtPoolHandle {
  getFragment(): ThoughtFragment | null;  // weighted-random pick
  ratio: number;                           // current thought ratio 0.05–0.50
  taskCount: number;                       // derived from bootstrap + poll
  getActiveThoughts(): ThoughtFragment[];  // for hover hit-testing
}

function useThoughtPool(
  eventStream: EventStreamInput
): React.MutableRefObject<ThoughtPoolHandle>;
```

Note: `taskCount` is no longer an input — the pool derives it internally from its own `tasksActive()` fetches. This eliminates the need for a separate data source.

#### Pool Lifecycle

**1. Bootstrap (on mount):**
```
fetch tasksActive()     → parse into fragments (type: 'task')
fetch goalsSummary()    → parse into fragments (type: 'goal')
fetch learningExperiences(10) → parse into fragments (type: 'learning')
```

Initial pool: ~20-50 fragments. All start with `priority: 0.5`.

**Error handling:** Each fetch is wrapped in try/catch. If any endpoint fails (network error, 401, etc.), that source is silently skipped — the pool starts with whatever data succeeded. An empty pool is valid; the rain simply shows 0% thoughts until SSE events or the next poll cycle populate it. No retry logic — the 30s poll naturally recovers.

**2. SSE Push (real-time):**

On each SSE event from `eventStream.latest`:
- Create `ThoughtFragment` from event payload
- `priority: 1.0` (newest = highest priority)
- Add to pool, evicting lowest-priority if pool exceeds 200

Event-to-fragment mapping:

| SSE Event | Fragment Type | Text Source |
|-----------|--------------|-------------|
| `task:completed` | `task` | `event.data.task_name` or `"Task completed"` |
| `task:failed` | `task` | `event.data.task_name` or `"Task failed"` |
| `agent:dispatched` | `agent` | `event.data.agent_id` or `"Agent dispatched"` |
| `goal:progress` | `goal` | `event.data.goal_title` or `"Goal progress"` |
| `goal:completed` | `goal` | `event.data.goal_title` or `"Goal completed"` |
| `learning:experience` | `learning` | `event.data.summary` or `"New insight"` |

**3. Background Poll (every 30s):**

Re-fetch `tasksActive()` and `goalsSummary()`. Merge into pool:
- Match existing fragments by `entityId` — update text/status
- Add new fragments not in pool
- Remove fragments whose entityId no longer appears (task completed, goal cancelled)
- Cap pool at 200, evict lowest-priority

**4. Priority Decay:**

On each poll cycle (every 30s), decay all priorities:
```typescript
fragment.priority *= 0.92;  // ~50% decay per minute
```

Active tasks/goals get priority re-boosted to 0.7 on refresh. This ensures currently-running work dominates the rain while old completed items fade out.

#### `taskCount` Derivation

The pool tracks `taskCount` internally — it's the count of fragments with `type === 'task'` and `status === 'running'`. Updated on bootstrap and each 30s poll. Exposed via `handle.taskCount` for the breathing hook to consume.

**Status initialization:** Bootstrap parsing must explicitly set `status`:
- `tasksActive()` response items → `status: 'running'`
- `goalsSummary()` response items → `status: item.status ?? 'active'`
- `learningExperiences()` response items → `status: 'completed'`
- SSE events → `status` derived from event type (e.g. `task:completed` → `'completed'`, `task:failed` → `'failed'`, `agent:dispatched` → `'running'`)

#### Adaptive Thought Ratio

```typescript
const ratio = Math.min(0.05 + 0.045 * taskCount, 0.50);
```

| Active Tasks | Thought Ratio | Effect |
|-------------|--------------|--------|
| 0 | 5% | Mostly ambient glyphs, rare thought |
| 2 | 14% | Occasional thought columns |
| 5 | 27.5% | Noticeable thought presence |
| 8 | 41% | Dense thought stream |
| 10+ | 50% (cap) | Half the rain is real data |

#### Fragment Selection

`getFragment()` picks a fragment weighted by priority:
```typescript
// Pre-sort pool by priority descending on each mutation
// Pick using weighted random: higher priority = more likely to appear
const totalWeight = pool.reduce((s, f) => s + f.priority, 0);
let r = Math.random() * totalWeight;
for (const f of pool) {
  r -= f.priority;
  if (r <= 0) return f;
}
```

### Modified: `CortexBrainViz.tsx` — Rain Renderer Changes

#### Column Type Extension

The existing column type `{ y: number; z: number }` is extended with optional thought fields:

```typescript
interface RainColumn {
  y: number;
  z: number;
  isThought?: boolean;
  fragment?: ThoughtFragment;
  chars?: string[];
  charIndex?: number;       // which char to render next (cycles through chars)
  frozen?: boolean;         // hover-freeze state
}
```

#### Thought Assignment on Column Reset

Columns in the existing rain are persistent — they don't spawn/destroy. Instead, they reset when they exit the bottom of the screen (line 142: `col.y = -1`). This reset point is where thought assignment happens:

```typescript
// Existing reset logic (line 142-145 of CortexBrainViz.tsx):
if (col.y > h / fs && Math.random() > 0.975) {
  col.y = -1;
  col.z = Math.random() * 0.6 + 0.25;
  // NEW: roll for thought column on reset
  if (Math.random() < thoughtPool.current.ratio) {
    const fragment = thoughtPool.current.getFragment();
    if (fragment) {
      col.isThought = true;
      col.fragment = fragment;
      col.chars = fragment.text.split('');
      col.charIndex = 0;
    }
  } else {
    col.isThought = false;
    col.fragment = undefined;
    col.chars = undefined;
  }
}
```

When rendering a thought column, instead of `GLYPHS[Math.floor(Math.random() * GLYPHS.length)]`, it reads `col.chars[col.charIndex % col.chars.length]`. `charIndex` advances once per `col.y` step (tied to the existing `col.y += moveSpeed`), not per render frame — so each new row of the falling column shows the next character, producing readable text streaming downward. When `charIndex` exceeds `col.chars.length`, subsequent characters fall back to random glyphs from the standard set.

**Frozen column rendering:** When `col.frozen === true`, the column stops advancing (`col.y` stays constant) and all its visible characters brighten to full opacity (depth opacity override to 1.0). The lead glyph gets an expanded glow (12px blur). This provides clear visual feedback that the column is "held."

#### Thought Column Rendering

Thought columns render identically to normal columns in terms of physics (falling speed, depth, fade) but with visual distinction:

- **Character source:** Fragment text characters instead of random GLYPHS
- **Color tint:** Slightly brighter cyan (`#80f0ff`) with +1px text shadow in gold (`rgba(214,177,94,0.3)`)
- **Lead glyph:** First character of the fragment text, always rendered as a lead glyph (bright cyan-300 with glow)

The distinction is subtle — someone not looking for it sees normal rain. Someone watching closely notices real words forming in the streams.

#### Hover Interaction

**Pointer event routing:** The rain canvas sits behind the center stage div (which contains `InteractiveTesseract`). Pointer events on the rain canvas are blocked by the center stage overlay. To solve this, add a transparent interaction overlay `<div>` as the topmost layer in `CortexBrainViz`, covering the full canvas area but only capturing events in the rain region (outside the 600×600 center stage). Use CSS `pointer-events: none` on the overlay, with `pointer-events: auto` on the rain-interactive zones (left and right margins outside the tesseract stage). This preserves tesseract drag/click behavior while enabling thought hover in the rain margins.

Alternatively (simpler): attach `mousemove` to the parent container div and use coordinate math to determine if the mouse is over a thought column vs over the tesseract stage. If over the tesseract stage, ignore (let the tesseract handle it). If over a thought column in the margins, handle hover/freeze. This avoids z-index restructuring.

**`onMouseMove` (on parent container):**
1. Compute mouse position relative to canvas
2. If mouse is within the 600×600 center stage bounds, skip (tesseract handles it)
3. Check mouse X against all active thought columns (stored in a ref array, max ~15 at any time)
4. If within 16px of a thought column's X position AND within the column's Y span:
   - Set `hoveredThought.current = { fragment, x, y }`
   - Mark column as `frozen: true` (stops falling in the rain tick)
5. If not near any thought column:
   - Clear `hoveredThought.current`
   - Unfreeze any frozen column

**`onMouseLeave` (on parent container):**
- Clear hover state, unfreeze all columns

#### Context Card

Rendered as a positioned `<div>` overlay (not canvas-drawn) for accessibility and text selection:

The card is rendered once unconditionally and toggled via direct DOM manipulation to avoid React re-renders:

```tsx
// In JSX — always rendered, hidden by default
<div
  ref={cardRef}
  className="thought-card"
  style={{
    position: 'absolute',
    display: 'none',        // toggled via cardRef.current.style.display
    maxWidth: 280,
    background: 'rgba(10,10,20,0.9)',
    border: '1px solid rgba(214,177,94,0.4)',
    borderRadius: 8,
    padding: '10px 14px',
    pointerEvents: 'none',  // card doesn't intercept mouse
    zIndex: 50,
  }}
>
  <div className="thought-type" />
  <div className="thought-text" />
  <div className="thought-meta" />
</div>
```

On hover, update via DOM:
```typescript
cardRef.current.style.display = 'block';
// Viewport clamping — prevent card from overflowing right/bottom edges
const cardW = 280, cardH = 120; // approximate
const maxX = containerWidth - cardW - 8;
const maxY = containerHeight - cardH - 8;
cardRef.current.style.left = `${Math.max(8, Math.min(hoveredX + 20, maxX))}px`;
cardRef.current.style.top = `${Math.max(8, Math.min(hoveredY, maxY))}px`;
// Update inner text via .textContent
```

On mouse leave: `cardRef.current.style.display = 'none'`.

Card type labels rendered as colored text (not emoji): `TASK` in gold, `GOAL` in cyan, `AGENT` in green, `EVENT` in white, `LEARNING` in purple.

#### Click Navigation

**`onClick`:**
1. If a thought column is hovered, read its `fragment`
2. Based on `fragment.type`:
   - `task`: Call `api.cortex.taskDetail(fragment.entityId)` and log result to console (no task detail view exists yet — will be wired when one is built)
   - `goal`: Call `api.cortex.goalsDetail(fragment.entityId)` and log result to console (same — future view)
   - `agent`, `entity`, `event`, `learning`: No-op (informational only)
3. For now, click just logs the entity detail to console. A future PR can wire these to real navigation views. This avoids building dead-end UI for views that don't exist yet.

---

## Integration Points Summary

### Files Created (2)

| File | Purpose | Lines (est.) |
|------|---------|-------------|
| `web/cortex/lib/tesseract/useBreathing.ts` | Breathing cycle hook | ~60 |
| `web/cortex/lib/tesseract/useThoughtPool.ts` | Thought fragment pool hook | ~120 |

### Files Modified (5)

| File | Change | Scope |
|------|--------|-------|
| `web/cortex/lib/tesseract/types.ts` | Add `ThoughtFragment`, `BreathingState`, `BreathingHandle`, `ThoughtPoolHandle`, `RainColumn` interfaces | ~30 lines added |
| `web/cortex/lib/tesseract/TesseractGeometry.ts` | Add `breathScale` param to `project4Dto2D()` | ~3 lines changed |
| `web/cortex/lib/tesseract/TesseractRenderer.ts` | Add optional `glowPhase`/`colorTemp` to `RenderState`, modulate glow + color in draw calls | ~20 lines changed |
| `web/cortex/components/CortexBrainViz.tsx` | Integrate `useThoughtPool`, thought column type + reset logic, hover/click handlers, context card overlay | ~100 lines added |
| `web/cortex/components/InteractiveTesseract.tsx` | Integrate `useBreathing`, pass breathing state to geometry + renderer | ~15 lines added |

### Out of Scope

`web/cortex-lab/components/CortexBrainViz.tsx` is a separate copy of the rain visualization. These features apply only to `web/cortex/`. The cortex-lab copy is out of scope for this spec.

### Performance Budget

| Operation | Frequency | Cost |
|-----------|-----------|------|
| `breathing.tick(dt)` | 60fps | 1 `sin()` + 2 `min()` — negligible |
| Fragment selection | Per column spawn (~2/s) | Weighted random over sorted array — O(n), n≤200 |
| Hover hit-test | `mousemove` events | Linear scan of ~15 thought columns — negligible |
| Bootstrap fetch | Once on mount | 3 API calls — ~100ms total |
| Background poll | Every 30s | 2 API calls — ~60ms total |
| Priority decay | Every 30s | Iterate 200 items — negligible |

**Zero new `requestAnimationFrame` loops.** All per-frame work piggybacks the existing 60fps loop in `InteractiveTesseract`.

---

## What We're NOT Building (YAGNI)

- No thought column history/log view
- No filtering thoughts by type
- No persistence of hover/click analytics
- No custom thought injection from user input
- No thought column linking (lines between related thoughts)
- No spotlight/dim effect on hover (revisit in future iteration)
- No sound effects tied to breathing
- No breathing controls/settings UI

---

## Testing Strategy

**Breathing:**
- Unit test `useBreathing` rate curve: verify cycle durations at 0, 5, 10, 15 tasks
- Unit test amplitude clamping at extremes
- Unit test color temp interpolation boundaries
- Visual regression: confirm no vertex overlap at max breathScale (1.12)

**Thought Pool:**
- Unit test bootstrap parsing from mock API responses
- Unit test SSE event → fragment creation for all 6 event types
- Unit test pool eviction at 200 cap (lowest priority removed)
- Unit test priority decay over time
- Unit test adaptive ratio formula at boundaries
- Unit test weighted random selection distribution

**Integration:**
- Verify breathing + thought ratio both respond to taskCount changes
- Verify hover freeze/unfreeze doesn't leak frozen columns
- Verify context card positioning near canvas edges (clamp to viewport)
- Verify click navigation dispatches correct API calls
- Performance: confirm frame time stays under 16ms with 200-fragment pool + 50% thought ratio
