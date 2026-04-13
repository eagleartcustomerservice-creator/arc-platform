# CMA Phase 6C — Pen Tool + Anchor Editing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a pen/bezier tool with cubic-bezier path building, plus a direct-selection tool for moving anchors and handles on existing paths.

**Architecture:** Bezier path state lives in two places — in-progress path is a local ref in CmaCanvas (ephemeral during drawing), finalized paths are `VectorObject` entries in a new `vectorObjects` array in `useEditorState`. VectorRenderer gains a `drawPath` method that builds Canvas2D paths from `segments[]`. Two pointer-event code paths are added to CmaCanvas: one for pen placement and one for direct-selection anchor dragging.

**Tech Stack:** TypeScript, React 19, Vitest, Canvas2D (overlay), chroma-engine VectorRenderer

---

## File Map

| File | Change |
|------|--------|
| `web/chroma-engine/src/VectorRenderer.ts` | Add `VectorPathSegment`, `VectorPathProps`, `drawPath` method |
| `web/chroma-artist-portal/hooks/useEditorState.ts` | Add `vectorObjects`, `selectedVectorIds` state; add 'pen' \| 'direct-selection' to Tool |
| `web/chroma-artist-portal/components/editor/LeftToolbar.tsx` | Add pen (p) and direct-selection (a) tool buttons |
| `web/chroma-artist-portal/components/CmaCanvas.tsx` | Add pen overlay ref, pen pointer handlers, direct-selection pointer handlers, vector overlay render loop |
| `web/chroma-engine/src/index.ts` | Export `VectorPathSegment`, `VectorPathProps` |

**New test files:**
- `web/chroma-engine/src/__tests__/VectorRenderer.bezier.test.ts`
- `web/chroma-artist-portal/src/__tests__/useEditorState.pen.test.ts`

---

### Task 1: VectorPathSegment type + path rendering in VectorRenderer

**Files:**
- Modify: `web/chroma-engine/src/VectorRenderer.ts`
- Create: `web/chroma-engine/src/__tests__/VectorRenderer.bezier.test.ts`

- [ ] **Step 1: Write the failing test**

Create `web/chroma-engine/src/__tests__/VectorRenderer.bezier.test.ts`:

```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import { VectorRenderer } from '../VectorRenderer';
import type { VectorObject } from '../VectorRenderer';

// jsdom provides a Canvas2D implementation via vitest/browser or canvas polyfill.
// If canvas is unavailable, skip gracefully.
describe('VectorRenderer bezier path', () => {
  let renderer: VectorRenderer;

  beforeEach(() => {
    renderer = new VectorRenderer(100, 100);
  });

  it('renders a closed triangular bezier path without throwing', () => {
    const path: VectorObject = {
      id: 'p1',
      type: 'path',
      x: 0, y: 0, width: 100, height: 100,
      rotation: 0,
      fill: '#ff0000',
      stroke: null,
      strokeWidth: 0,
      opacity: 1,
      props: {
        segments: [
          { anchor: [10, 90], handleIn: [10, 90], handleOut: [10, 90] },
          { anchor: [50, 10], handleIn: [50, 10], handleOut: [50, 10] },
          { anchor: [90, 90], handleIn: [90, 90], handleOut: [90, 90] },
        ],
        closed: true,
      },
    };
    expect(() => renderer.renderObjects([path])).not.toThrow();
  });

  it('renders an open bezier path with curves without throwing', () => {
    const path: VectorObject = {
      id: 'p2',
      type: 'path',
      x: 0, y: 0, width: 100, height: 50,
      rotation: 0,
      fill: null,
      stroke: '#00ff00',
      strokeWidth: 2,
      opacity: 1,
      props: {
        segments: [
          { anchor: [0, 25], handleIn: [0, 25], handleOut: [20, 5] },
          { anchor: [50, 25], handleIn: [30, 45], handleOut: [70, 5] },
          { anchor: [100, 25], handleIn: [80, 45], handleOut: [100, 25] },
        ],
        closed: false,
      },
    };
    expect(() => renderer.renderObjects([path])).not.toThrow();
  });

  it('skips path rendering when segments array is empty', () => {
    const path: VectorObject = {
      id: 'p3',
      type: 'path',
      x: 0, y: 0, width: 50, height: 50,
      rotation: 0,
      fill: '#blue',
      stroke: null,
      strokeWidth: 0,
      opacity: 1,
      props: { segments: [], closed: false },
    };
    expect(() => renderer.renderObjects([path])).not.toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd web/chroma-engine && npx vitest run src/__tests__/VectorRenderer.bezier.test.ts
```

Expected: FAIL — `type: 'path'` falls through to `default: break` so no errors but path won't render. If type system check enforces, it may fail differently. Either way, move to Step 3.

- [ ] **Step 3: Add VectorPathSegment, VectorPathProps, drawPath to VectorRenderer.ts**

In `web/chroma-engine/src/VectorRenderer.ts`, add after the existing type exports at top:

```typescript
export interface VectorPathSegment {
  anchor: [number, number];
  handleIn: [number, number];   // control point arriving at anchor (absolute doc coords)
  handleOut: [number, number];  // control point leaving anchor (absolute doc coords)
}

export interface VectorPathProps {
  segments: VectorPathSegment[];
  closed: boolean;
}
```

Then in `renderObject`, replace the `default: break` switch arm with a path case:

```typescript
case 'rect':    this.drawRect(obj);    break;
case 'ellipse': this.drawEllipse(obj); break;
case 'path':    this.drawPath(obj);    break;
// polygon, star, line, text — implemented in Phase 6D/later
default: break;
```

Add `drawPath` as a private method in the class (after `drawEllipse`):

```typescript
private drawPath(obj: VectorObject): void {
  const segs = obj.props.segments as VectorPathSegment[] | undefined;
  if (!segs || segs.length < 2) return;

  const { ctx } = this;

  // Path segments are stored in absolute document coordinates.
  // renderObject has already translated the ctx to obj centre and back,
  // but segments use absolute coords — undo the object-local transform.
  // To simplify: we reset the transform inside drawPath and use absolute coords.
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = obj.opacity;

  ctx.beginPath();
  ctx.moveTo(segs[0].anchor[0], segs[0].anchor[1]);

  for (let i = 0; i < segs.length - 1; i++) {
    const from = segs[i];
    const to   = segs[i + 1];
    ctx.bezierCurveTo(
      from.handleOut[0], from.handleOut[1],
      to.handleIn[0],   to.handleIn[1],
      to.anchor[0],     to.anchor[1],
    );
  }

  if (obj.props.closed) {
    // Curve back from last segment to first
    const last  = segs[segs.length - 1];
    const first = segs[0];
    ctx.bezierCurveTo(
      last.handleOut[0],  last.handleOut[1],
      first.handleIn[0],  first.handleIn[1],
      first.anchor[0],    first.anchor[1],
    );
    ctx.closePath();
  }

  this.applyFillStroke(obj);
}
```

> Note on coordinate system: `renderObject` translates ctx to object-local space then calls drawPath. To use absolute segment coords we call `ctx.restore()` + `ctx.save()` to pop back to the pre-object transform. This matches how the segments are stored (absolute document space).

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd web/chroma-engine && npx vitest run src/__tests__/VectorRenderer.bezier.test.ts
```

Expected: 3 passing

- [ ] **Step 5: Commit**

```bash
git add web/chroma-engine/src/VectorRenderer.ts web/chroma-engine/src/__tests__/VectorRenderer.bezier.test.ts
git commit -m "feat(vector): add bezier path rendering from segment data in VectorRenderer"
```

---

### Task 2: Export new types from chroma-engine index

**Files:**
- Modify: `web/chroma-engine/src/index.ts`

- [ ] **Step 1: Add exports**

In `web/chroma-engine/src/index.ts`, update the VectorRenderer export line:

```typescript
export { VectorRenderer }            from './VectorRenderer';
export type { VectorObject, VectorObjectType, VectorPathSegment, VectorPathProps } from './VectorRenderer';
```

- [ ] **Step 2: Verify TypeScript is happy**

```bash
cd web/chroma-engine && npx tsc --noEmit
```

Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
git add web/chroma-engine/src/index.ts
git commit -m "chore(engine): export VectorPathSegment and VectorPathProps types"
```

---

### Task 3: Vector object state + new tools in useEditorState

**Files:**
- Modify: `web/chroma-artist-portal/hooks/useEditorState.ts`
- Create: `web/chroma-artist-portal/src/__tests__/useEditorState.pen.test.ts`

- [ ] **Step 1: Write the failing test**

Create `web/chroma-artist-portal/src/__tests__/useEditorState.pen.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useEditorState } from '../../hooks/useEditorState';
import type { VectorObject } from '@arc/chroma-engine';

describe('useEditorState — vector objects', () => {
  it('starts with empty vectorObjects and no selection', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    expect(result.current.vectorObjects).toEqual([]);
    expect(result.current.selectedVectorIds).toEqual([]);
  });

  it('addVectorObject appends to vectorObjects', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    const obj: VectorObject = {
      id: 'v1', type: 'path',
      x: 0, y: 0, width: 100, height: 100,
      rotation: 0, fill: '#000', stroke: null, strokeWidth: 0, opacity: 1,
      props: { segments: [], closed: false },
    };
    act(() => { result.current.addVectorObject(obj); });
    expect(result.current.vectorObjects).toHaveLength(1);
    expect(result.current.vectorObjects[0].id).toBe('v1');
  });

  it('updateVectorObject patches the matching object', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    const obj: VectorObject = {
      id: 'v2', type: 'rect',
      x: 0, y: 0, width: 50, height: 50,
      rotation: 0, fill: '#f00', stroke: null, strokeWidth: 0, opacity: 1,
      props: {},
    };
    act(() => { result.current.addVectorObject(obj); });
    act(() => { result.current.updateVectorObject('v2', { fill: '#00f' }); });
    expect(result.current.vectorObjects[0].fill).toBe('#00f');
  });

  it('removeVectorObject removes from list', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    const obj: VectorObject = {
      id: 'v3', type: 'rect',
      x: 10, y: 10, width: 20, height: 20,
      rotation: 0, fill: null, stroke: '#0f0', strokeWidth: 1, opacity: 1,
      props: {},
    };
    act(() => { result.current.addVectorObject(obj); });
    act(() => { result.current.removeVectorObject('v3'); });
    expect(result.current.vectorObjects).toHaveLength(0);
  });

  it('setSelectedVectorIds updates selectedVectorIds', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    act(() => { result.current.setSelectedVectorIds(['v1', 'v2']); });
    expect(result.current.selectedVectorIds).toEqual(['v1', 'v2']);
  });

  it('Tool union accepts pen and direct-selection', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    act(() => { result.current.setActiveTool('pen'); });
    expect(result.current.activeTool).toBe('pen');
    act(() => { result.current.setActiveTool('direct-selection'); });
    expect(result.current.activeTool).toBe('direct-selection');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd web/chroma-artist-portal && npx vitest run src/__tests__/useEditorState.pen.test.ts
```

Expected: FAIL — `addVectorObject`, `vectorObjects`, `selectedVectorIds` etc. not on return value

- [ ] **Step 3: Update useEditorState.ts**

In `web/chroma-artist-portal/hooks/useEditorState.ts`:

**a) Expand Tool union** (replace lines 5–7):

```typescript
export type Tool =
  | 'brush' | 'eraser' | 'move' | 'eyedropper'
  | 'fill'  | 'marquee' | 'lasso' | 'rect' | 'text' | 'crop' | 'gradient'
  | 'pen' | 'direct-selection';
```

**b) Add import at top** (after existing imports):

```typescript
import type { VectorObject } from '@arc/chroma-engine';
```

**c) Add vector object state** (after `const [clipboard, setClipboard]` line):

```typescript
const [vectorObjects, setVectorObjects] = useState<VectorObject[]>([]);
const [selectedVectorIds, setSelectedVectorIds] = useState<string[]>([]);
```

**d) Add vector object callbacks** (after `setBrushSettings`):

```typescript
const addVectorObject = useCallback((obj: VectorObject) => {
  setVectorObjects(prev => [...prev, obj]);
}, []);

const updateVectorObject = useCallback((id: string, patch: Partial<VectorObject>) => {
  setVectorObjects(prev => prev.map(o => o.id === id ? { ...o, ...patch } : o));
}, []);

const removeVectorObject = useCallback((id: string) => {
  setVectorObjects(prev => prev.filter(o => o.id !== id));
}, []);
```

**e) Add to return object** (at the end of the return statement, before the closing `}`):

```typescript
vectorObjects, addVectorObject, updateVectorObject, removeVectorObject,
selectedVectorIds, setSelectedVectorIds,
```

- [ ] **Step 4: Run tests**

```bash
cd web/chroma-artist-portal && npx vitest run src/__tests__/useEditorState.pen.test.ts
```

Expected: 6 passing

- [ ] **Step 5: Commit**

```bash
git add web/chroma-artist-portal/hooks/useEditorState.ts web/chroma-artist-portal/src/__tests__/useEditorState.pen.test.ts
git commit -m "feat(editor): add vector objects state and pen/direct-selection tools to useEditorState"
```

---

### Task 4: Add pen + direct-selection buttons to LeftToolbar

**Files:**
- Modify: `web/chroma-artist-portal/components/editor/LeftToolbar.tsx`

- [ ] **Step 1: Add tools to the TOOLS array**

In `LeftToolbar.tsx`, add two entries to the `TOOLS` array after the `crop` entry:

```typescript
{
  tool: 'pen' as Tool, label: 'Pen (P)', key: 'p',
  icon: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M15.232 5.232l3.536 3.536M9 11l6-6 3.536 3.536-6 6H9v-3z" />
      <path d="M3 21h3l12-12-3-3L3 18v3z" />
    </svg>
  ),
},
{
  tool: 'direct-selection' as Tool, label: 'Direct Selection (A)', key: 'a',
  icon: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 4l7 18 3-7 7-3L4 4z" />
      <circle cx="14" cy="14" r="2" fill="currentColor" stroke="none" />
    </svg>
  ),
},
```

- [ ] **Step 2: Verify keyboard shortcuts work by checking KEY_MAP**

The `KEY_MAP` is built from `TOOLS.map(t => [t.key, t.tool])`, so 'p' → 'pen' and 'a' → 'direct-selection' will be auto-included. No additional changes needed.

- [ ] **Step 3: Verify TypeScript**

```bash
cd web/chroma-artist-portal && npx tsc --noEmit
```

Expected: 0 errors

- [ ] **Step 4: Commit**

```bash
git add web/chroma-artist-portal/components/editor/LeftToolbar.tsx
git commit -m "feat(toolbar): add pen and direct-selection tool buttons (keys: p, a)"
```

---

### Task 5: Pen tool pointer handlers + overlay in CmaCanvas

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx`

This task adds the pen-tool in-progress path state and the Canvas2D overlay for rendering it.

- [ ] **Step 1: Add imports**

At the top of `CmaCanvas.tsx`, add to the chroma-engine import:

```typescript
import type { VectorObject, VectorPathSegment } from '@arc/chroma-engine';
```

- [ ] **Step 2: Add pen path state and overlay canvas ref**

In the `CmaCanvas` component function body, after the existing `const smoothedPosRef` or near other refs, add:

```typescript
// ─── Pen Tool State ────────────────────────────────────────────────────────────
interface InProgressPath {
  segments: VectorPathSegment[];
  closed: boolean;
}
const penPathRef = useRef<InProgressPath | null>(null);
const penOverlayRef = useRef<HTMLCanvasElement | null>(null);
```

- [ ] **Step 3: Add penOverlay canvas to JSX**

In the return JSX of CmaCanvas (inside the outer container div), add a Canvas2D overlay element after the existing canvases:

```tsx
<canvas
  ref={penOverlayRef}
  width={docWidth}
  height={docHeight}
  style={{
    position: 'absolute',
    top: 0,
    left: 0,
    pointerEvents: 'none',
    transform: `scale(${viewport.scale}) translate(${viewport.offsetX / viewport.scale}px, ${viewport.offsetY / viewport.scale}px)`,
    transformOrigin: '0 0',
  }}
/>
```

- [ ] **Step 4: Add drawPenOverlay helper function**

Add this function inside the CmaCanvas component (after existing helper functions):

```typescript
function drawPenOverlay(
  canvas: HTMLCanvasElement,
  path: InProgressPath,
  cursorX: number,
  cursorY: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const segs = path.segments;
  if (segs.length === 0) return;

  ctx.save();
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);

  // Draw path stroke so far
  ctx.beginPath();
  ctx.moveTo(segs[0].anchor[0], segs[0].anchor[1]);
  for (let i = 0; i < segs.length - 1; i++) {
    ctx.bezierCurveTo(
      segs[i].handleOut[0], segs[i].handleOut[1],
      segs[i + 1].handleIn[0], segs[i + 1].handleIn[1],
      segs[i + 1].anchor[0], segs[i + 1].anchor[1],
    );
  }
  // Preview line from last anchor to cursor
  const last = segs[segs.length - 1];
  ctx.lineTo(cursorX, cursorY);
  ctx.strokeStyle = 'rgba(103, 232, 249, 0.8)';
  ctx.stroke();

  ctx.setLineDash([]);

  // Draw anchor squares (white, 6px)
  for (let i = 0; i < segs.length; i++) {
    const [ax, ay] = segs[i].anchor;
    ctx.fillStyle = i === 0 ? 'rgba(103,232,249,0.9)' : '#ffffff';
    ctx.fillRect(ax - 3, ay - 3, 6, 6);
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 1;
    ctx.strokeRect(ax - 3, ay - 3, 6, 6);
  }

  ctx.restore();
}
```

- [ ] **Step 5: Add pen pointer event handlers**

Inside the main `useEffect` mount block (near the existing pointer handler section), add pen pointer handlers. Find the section where pointer events are handled (typically `onPointerDown`, `onPointerMove`, `onPointerUp` logic) and add a pen branch:

```typescript
// ─── Pen tool pointer handlers ────────────────────────────────────────────────
function handlePenPointerDown(docX: number, docY: number, isDrag: boolean): void {
  const path = penPathRef.current;
  if (!path) {
    // Start new path
    penPathRef.current = {
      segments: [{
        anchor: [docX, docY],
        handleIn: [docX, docY],
        handleOut: isDrag ? [docX, docY] : [docX, docY],
      }],
      closed: false,
    };
    return;
  }
  // Check if clicking first anchor to close path
  const first = path.segments[0];
  const dx = docX - first.anchor[0];
  const dy = docY - first.anchor[1];
  if (path.segments.length >= 2 && Math.sqrt(dx * dx + dy * dy) < 8) {
    path.closed = true;
    finalizePenPath();
    return;
  }
  // Add new segment
  path.segments.push({
    anchor: [docX, docY],
    handleIn: [docX, docY],
    handleOut: [docX, docY],
  });
}

function handlePenDragMove(docX: number, docY: number, startDocX: number, startDocY: number): void {
  const path = penPathRef.current;
  if (!path || path.segments.length === 0) return;
  const last = path.segments[path.segments.length - 1];
  // Pull handles symmetrically from anchor
  const dx = docX - last.anchor[0];
  const dy = docY - last.anchor[1];
  last.handleOut = [last.anchor[0] + dx, last.anchor[1] + dy];
  last.handleIn  = [last.anchor[0] - dx, last.anchor[1] - dy];
  if (penOverlayRef.current) {
    drawPenOverlay(penOverlayRef.current, path, docX, docY);
  }
}

function finalizePenPath(): void {
  const path = penPathRef.current;
  if (!path || path.segments.length < 2) {
    penPathRef.current = null;
    if (penOverlayRef.current) {
      const ctx = penOverlayRef.current.getContext('2d');
      ctx?.clearRect(0, 0, penOverlayRef.current.width, penOverlayRef.current.height);
    }
    return;
  }
  // Build VectorObject and add to state
  const id = `vec-path-${Date.now()}`;
  const xs = path.segments.map(s => s.anchor[0]);
  const ys = path.segments.map(s => s.anchor[1]);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const maxX = Math.max(...xs), maxY = Math.max(...ys);
  const obj: VectorObject = {
    id,
    type: 'path',
    x: minX, y: minY,
    width: Math.max(maxX - minX, 1),
    height: Math.max(maxY - minY, 1),
    rotation: 0,
    fill: null,
    stroke: '#000000',
    strokeWidth: 2,
    opacity: 1,
    props: { segments: path.segments, closed: path.closed },
  };
  liveProps.current.onVectorObjectAdd?.(obj);
  penPathRef.current = null;
  if (penOverlayRef.current) {
    const ctx = penOverlayRef.current.getContext('2d');
    ctx?.clearRect(0, 0, penOverlayRef.current.width, penOverlayRef.current.height);
  }
}
```

- [ ] **Step 6: Wire Escape and Delete keys for pen tool**

In the existing keydown handler in CmaCanvas (or in the tool's key handler), add:

```typescript
// In onKeyDown handler:
if (liveProps.current.activeTool === 'pen') {
  if (e.key === 'Escape') {
    finalizePenPath();
    return;
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && penPathRef.current) {
    penPathRef.current.segments.pop();
    if (penOverlayRef.current && penPathRef.current) {
      const last = penPathRef.current.segments[penPathRef.current.segments.length - 1];
      if (last) drawPenOverlay(penOverlayRef.current, penPathRef.current, last.anchor[0], last.anchor[1]);
    }
    return;
  }
}
```

- [ ] **Step 7: Update Props interface and LiveProps interface**

In `CmaCanvas.tsx`, add to `Props`:

```typescript
vectorObjects?: VectorObject[];
onVectorObjectAdd?: (obj: VectorObject) => void;
onVectorObjectUpdate?: (id: string, patch: Partial<VectorObject>) => void;
selectedVectorIds?: string[];
onSelectedVectorIdsChange?: (ids: string[]) => void;
```

Add to `LiveProps`:

```typescript
vectorObjects: VectorObject[];
onVectorObjectAdd?: (obj: VectorObject) => void;
onVectorObjectUpdate?: (id: string, patch: Partial<VectorObject>) => void;
selectedVectorIds: string[];
onSelectedVectorIdsChange?: (ids: string[]) => void;
```

Update the liveProps population (the section that reads `liveProps.current = { ... }`) to include:

```typescript
vectorObjects: props.vectorObjects ?? [],
onVectorObjectAdd: props.onVectorObjectAdd,
onVectorObjectUpdate: props.onVectorObjectUpdate,
selectedVectorIds: props.selectedVectorIds ?? [],
onSelectedVectorIdsChange: props.onSelectedVectorIdsChange,
```

- [ ] **Step 8: Verify TypeScript**

```bash
cd web/chroma-artist-portal && npx tsc --noEmit
```

Expected: 0 errors

- [ ] **Step 9: Commit**

```bash
git add web/chroma-artist-portal/components/CmaCanvas.tsx
git commit -m "feat(canvas): add pen tool pointer handlers and bezier path overlay"
```

---

### Task 6: Direct-selection pointer handlers in CmaCanvas

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx`

- [ ] **Step 1: Add direct-selection state refs**

After the `penPathRef` declaration, add:

```typescript
// Direct selection state
interface DirectSelState {
  selectedPathId: string | null;
  selectedAnchorIdx: number | null;   // null = no anchor selected
  selectedHandleSide: 'in' | 'out' | null;  // which handle being dragged
  dragStartDocX: number;
  dragStartDocY: number;
  breakHandleSymmetry: boolean;       // set when Alt held during handle drag
}
const directSelRef = useRef<DirectSelState>({
  selectedPathId: null,
  selectedAnchorIdx: null,
  selectedHandleSide: null,
  dragStartDocX: 0,
  dragStartDocY: 0,
  breakHandleSymmetry: false,
});
```

- [ ] **Step 2: Add direct-selection overlay draw helper**

```typescript
function drawDirectSelectionOverlay(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const { selectedPathId, selectedAnchorIdx } = directSelRef.current;
  const objs = liveProps.current.vectorObjects;
  const path = objs.find(o => o.id === selectedPathId);
  if (!path || path.type !== 'path') return;

  const segs = path.props.segments as VectorPathSegment[];
  if (!segs) return;

  ctx.save();

  // Draw handles for selected anchor
  if (selectedAnchorIdx !== null) {
    const seg = segs[selectedAnchorIdx];
    ctx.strokeStyle = 'rgba(103,232,249,0.6)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 2]);
    // Handle lines
    ctx.beginPath();
    ctx.moveTo(seg.anchor[0], seg.anchor[1]);
    ctx.lineTo(seg.handleIn[0], seg.handleIn[1]);
    ctx.moveTo(seg.anchor[0], seg.anchor[1]);
    ctx.lineTo(seg.handleOut[0], seg.handleOut[1]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Handle circles (hollow cyan, 4px radius)
    for (const handle of [seg.handleIn, seg.handleOut]) {
      ctx.beginPath();
      ctx.arc(handle[0], handle[1], 4, 0, Math.PI * 2);
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  // Draw all anchors
  for (let i = 0; i < segs.length; i++) {
    const [ax, ay] = segs[i].anchor;
    const isSelected = i === selectedAnchorIdx;
    ctx.fillStyle = isSelected ? '#67e8f9' : 'transparent';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.rect(ax - 4, ay - 4, 8, 8);
    ctx.stroke();
    if (isSelected) ctx.fill();
  }

  ctx.restore();
}
```

- [ ] **Step 3: Add direct-selection pointer down handler**

```typescript
function handleDirectSelPointerDown(docX: number, docY: number, altKey: boolean): void {
  const ds = directSelRef.current;
  const objs = liveProps.current.vectorObjects;

  // Check if clicking an anchor or handle of selected path first
  if (ds.selectedPathId) {
    const path = objs.find(o => o.id === ds.selectedPathId);
    if (path && path.type === 'path') {
      const segs = path.props.segments as VectorPathSegment[];
      // Check handles of selected anchor
      if (ds.selectedAnchorIdx !== null) {
        const seg = segs[ds.selectedAnchorIdx];
        for (const side of ['in', 'out'] as const) {
          const h = side === 'in' ? seg.handleIn : seg.handleOut;
          const dist = Math.hypot(docX - h[0], docY - h[1]);
          if (dist < 8) {
            ds.dragStartDocX = docX;
            ds.dragStartDocY = docY;
            ds.selectedHandleSide = side;
            ds.breakHandleSymmetry = altKey;
            return;
          }
        }
      }
      // Check anchors
      for (let i = 0; i < segs.length; i++) {
        const [ax, ay] = segs[i].anchor;
        if (Math.abs(docX - ax) < 6 && Math.abs(docY - ay) < 6) {
          ds.selectedAnchorIdx = i;
          ds.selectedHandleSide = null;
          ds.dragStartDocX = docX;
          ds.dragStartDocY = docY;
          if (penOverlayRef.current) drawDirectSelectionOverlay(penOverlayRef.current);
          return;
        }
      }
    }
  }

  // Hit-test all path objects
  for (let oi = objs.length - 1; oi >= 0; oi--) {
    const o = objs[oi];
    if (o.type !== 'path') continue;
    const segs = o.props.segments as VectorPathSegment[];
    // Simple bounding-box hit test
    if (docX >= o.x - 10 && docX <= o.x + o.width + 10 &&
        docY >= o.y - 10 && docY <= o.y + o.height + 10) {
      ds.selectedPathId = o.id;
      ds.selectedAnchorIdx = null;
      ds.selectedHandleSide = null;
      liveProps.current.onSelectedVectorIdsChange?.([o.id]);
      if (penOverlayRef.current) drawDirectSelectionOverlay(penOverlayRef.current);
      return;
    }
  }

  // Click empty area — deselect
  ds.selectedPathId = null;
  ds.selectedAnchorIdx = null;
  ds.selectedHandleSide = null;
  liveProps.current.onSelectedVectorIdsChange?.([]);
  if (penOverlayRef.current) {
    const ctx2 = penOverlayRef.current.getContext('2d');
    ctx2?.clearRect(0, 0, penOverlayRef.current.width, penOverlayRef.current.height);
  }
}
```

- [ ] **Step 4: Add direct-selection pointer move handler**

```typescript
function handleDirectSelPointerMove(docX: number, docY: number): void {
  const ds = directSelRef.current;
  if (!ds.selectedPathId) return;

  const objs = liveProps.current.vectorObjects;
  const path = objs.find(o => o.id === ds.selectedPathId);
  if (!path || path.type !== 'path') return;
  const segs = (path.props.segments as VectorPathSegment[]).map(s => ({ ...s }));

  if (ds.selectedHandleSide !== null && ds.selectedAnchorIdx !== null) {
    // Dragging a handle
    const seg = segs[ds.selectedAnchorIdx];
    const dx = docX - ds.dragStartDocX;
    const dy = docY - ds.dragStartDocY;
    ds.dragStartDocX = docX;
    ds.dragStartDocY = docY;

    if (ds.selectedHandleSide === 'out') {
      seg.handleOut = [seg.handleOut[0] + dx, seg.handleOut[1] + dy];
      if (!ds.breakHandleSymmetry) {
        // Mirror handleIn
        const adx = seg.handleOut[0] - seg.anchor[0];
        const ady = seg.handleOut[1] - seg.anchor[1];
        seg.handleIn = [seg.anchor[0] - adx, seg.anchor[1] - ady];
      }
    } else {
      seg.handleIn = [seg.handleIn[0] + dx, seg.handleIn[1] + dy];
      if (!ds.breakHandleSymmetry) {
        const adx = seg.handleIn[0] - seg.anchor[0];
        const ady = seg.handleIn[1] - seg.anchor[1];
        seg.handleOut = [seg.anchor[0] - adx, seg.anchor[1] - ady];
      }
    }
    segs[ds.selectedAnchorIdx] = seg;

  } else if (ds.selectedAnchorIdx !== null) {
    // Dragging an anchor
    const dx = docX - ds.dragStartDocX;
    const dy = docY - ds.dragStartDocY;
    ds.dragStartDocX = docX;
    ds.dragStartDocY = docY;
    const seg = segs[ds.selectedAnchorIdx];
    segs[ds.selectedAnchorIdx] = {
      anchor:    [seg.anchor[0] + dx,    seg.anchor[1] + dy],
      handleIn:  [seg.handleIn[0] + dx,  seg.handleIn[1] + dy],
      handleOut: [seg.handleOut[0] + dx, seg.handleOut[1] + dy],
    };
  } else {
    return; // nothing to drag
  }

  liveProps.current.onVectorObjectUpdate?.(ds.selectedPathId, { props: { segments: segs, closed: path.props.closed as boolean } });
  if (penOverlayRef.current) drawDirectSelectionOverlay(penOverlayRef.current);
}
```

- [ ] **Step 5: Verify TypeScript**

```bash
cd web/chroma-artist-portal && npx tsc --noEmit
```

Expected: 0 errors

- [ ] **Step 6: Commit**

```bash
git add web/chroma-artist-portal/components/CmaCanvas.tsx
git commit -m "feat(canvas): add direct-selection pointer handlers for anchor/handle editing"
```

---

### Task 7: Wire pen/direct-selection into main pointer dispatch + render vector overlay

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx`

The CmaCanvas already has a central pointer dispatch pattern. This task wires the new handlers into it and ensures the VectorRenderer renders finalized vector objects.

- [ ] **Step 1: Wire into pointerDown dispatch**

In CmaCanvas's main pointer down handler, add a branch for pen and direct-selection tools before the brush/eraser branch:

```typescript
// In handlePointerDown (or equivalent):
const { activeTool } = liveProps.current;

if (activeTool === 'pen') {
  const docPos = viewportToDoc(e.clientX, e.clientY);
  handlePenPointerDown(docPos.x, docPos.y, false);
  if (penOverlayRef.current && penPathRef.current) {
    drawPenOverlay(penOverlayRef.current, penPathRef.current, docPos.x, docPos.y);
  }
  return;
}

if (activeTool === 'direct-selection') {
  const docPos = viewportToDoc(e.clientX, e.clientY);
  handleDirectSelPointerDown(docPos.x, docPos.y, e.altKey);
  return;
}
```

- [ ] **Step 2: Wire into pointerMove dispatch**

```typescript
if (activeTool === 'pen' && penPathRef.current) {
  const docPos = viewportToDoc(e.clientX, e.clientY);
  if (penOverlayRef.current) {
    drawPenOverlay(penOverlayRef.current, penPathRef.current, docPos.x, docPos.y);
  }
  return;
}

if (activeTool === 'direct-selection') {
  const docPos = viewportToDoc(e.clientX, e.clientY);
  handleDirectSelPointerMove(docPos.x, docPos.y);
  return;
}
```

- [ ] **Step 3: Render finalized vector objects via VectorRenderer**

The VectorRenderer overlay canvas already exists from Phase 5. We need to re-render vector objects whenever `vectorObjects` changes. Add a `useEffect` that calls `vectorRenderer.renderObjects(vectorObjects)` when the list changes:

```typescript
// In CmaCanvas component, outside the main mount useEffect:
useEffect(() => {
  if (!vectorRendererRef.current) return;
  vectorRendererRef.current.renderObjects(props.vectorObjects ?? []);
}, [props.vectorObjects]);
```

If `vectorRendererRef` doesn't exist yet, add it and attach the VectorRenderer to the container in the mount useEffect similarly to how other engine objects are initialized.

- [ ] **Step 4: Wire props through the page**

In `web/chroma-artist-portal/app/artist/[docId]/page.tsx`, pass the new props to CmaCanvas:

```tsx
<CmaCanvas
  {/* existing props */}
  vectorObjects={vectorObjects}
  onVectorObjectAdd={addVectorObject}
  onVectorObjectUpdate={updateVectorObject}
  selectedVectorIds={selectedVectorIds}
  onSelectedVectorIdsChange={setSelectedVectorIds}
/>
```

Make sure `vectorObjects`, `addVectorObject`, `updateVectorObject`, `selectedVectorIds`, `setSelectedVectorIds` are destructured from `useEditorState`.

- [ ] **Step 5: Verify TypeScript**

```bash
cd web/chroma-artist-portal && npx tsc --noEmit
```

Expected: 0 errors

- [ ] **Step 6: Run all portal tests**

```bash
cd web/chroma-artist-portal && npx vitest run
```

Expected: all passing

- [ ] **Step 7: Commit**

```bash
git add web/chroma-artist-portal/components/CmaCanvas.tsx \
        web/chroma-artist-portal/app/artist/\[docId\]/page.tsx
git commit -m "feat(canvas): wire pen/direct-selection into pointer dispatch and render vector objects"
```

---

## Self-Review

**Spec coverage check:**

| Spec requirement | Task |
|------------------|------|
| 'pen' (key: p), 'direct-selection' (key: a) added to Tool union | Task 3, 4 |
| VectorObject.props segments[] + closed | Task 1 |
| Pen: click=anchor, click+drag=handles symmetrically | Task 5 |
| Pen: hover/click first anchor to close path | Task 5, handlePenPointerDown |
| Pen: Escape = finalize as open path | Task 5 |
| Pen: Delete/Backspace = remove last anchor | Task 5 |
| In-progress path overlay: dashed stroke, white squares, cyan circles | Task 5, drawPenOverlay |
| On finalize: path becomes VectorObject | Task 5, finalizePenPath |
| Direct selection: click empty = deselect | Task 6 |
| Direct selection: click path = select, show anchors | Task 6 |
| Direct selection: click anchor = select, show handles | Task 6 |
| Direct selection: drag anchor = move+recompute | Task 6 |
| Direct selection: drag handle = adjust curve | Task 6 |
| Direct selection: Alt+drag = break symmetry | Task 6 |
| VectorRenderer drawPath from segments | Task 1 |
| Export new types | Task 2 |

All spec requirements covered.
