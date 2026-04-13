# CMA Phase 4B — Selection Tools

## Goal

Implement rectangular marquee and freehand lasso selection tools with marching-ants visual feedback, brush stroke clipping, and a full set of pixel operations: delete, fill, copy, cut, paste, invert, and move contents.

## Context

Phase 3 wired the canvas painting pipeline. Phase 4A added grain textures. `marquee`, `lasso`, and `rect` are already declared as `Tool` type values in `useEditorState.ts` and appear in `LeftToolbar`, but none have any implementation in `CmaCanvas`. There is no selection state anywhere in the app.

## Architecture

Three files change. No new files.

| File | Change |
|---|---|
| `web/chroma-artist-portal/hooks/useEditorState.ts` | Add `SelectionShape`, `ClipboardData` types; `selection` + `clipboard` state |
| `web/chroma-artist-portal/components/CmaCanvas.tsx` | Selection pointer handlers, overlay canvas (marching ants), pixel ops, brush clipping |
| `web/chroma-artist-portal/app/artist/[docId]/page.tsx` | Keyboard shortcuts, ops ref wiring |

---

## Component Design

### 1. `useEditorState.ts` — New Types and State

```typescript
export type SelectionShape =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; inverted?: boolean }
  | { kind: 'polygon'; points: [number, number][]; inverted?: boolean }
  | null;

export interface ClipboardData {
  pixels: Uint8Array;
  w: number;
  h: number;
  originX: number; // doc-space X where pixels were copied from
  originY: number; // doc-space Y where pixels were copied from
}
```

New state added to `useEditorState` and included in its return value:

```typescript
const [selection, setSelection] = useState<SelectionShape>(null);
const [clipboard, setClipboard] = useState<ClipboardData | null>(null);
```

Returns: `selection`, `setSelection`, `clipboard`, `setClipboard`.

---

### 2. `CmaCanvas.tsx`

#### New Props

```typescript
selection?: SelectionShape;
onSelectionChange?: (s: SelectionShape) => void;
onSelectionOpsReady?: (ops: SelectionOps) => void;
clipboard?: ClipboardData | null;
onClipboardChange?: (c: ClipboardData) => void;
```

`onSelectionOpsReady` follows the same registration pattern as `onGradientApply`: called once after engine init, passes a `SelectionOps` object into a ref in `page.tsx`.

#### `SelectionOps` Interface

```typescript
interface SelectionOps {
  deleteContents: () => void;
  fillContents: () => void;
  copyContents: () => void;
  cutContents: () => void;
  pasteContents: () => void;
  invertSelection: () => void;
  moveContents: (startDocX: number, startDocY: number) => {
    onMove: (docX: number, docY: number) => void;
    onCommit: (docX: number, docY: number) => void;
    onCancel: () => void;
  };
}
```

#### Overlay Canvas

A second `<canvas>` rendered in CmaCanvas's JSX, absolutely positioned over the WebGL canvas:

```tsx
<canvas
  ref={overlayRef}
  className="absolute inset-0 w-full h-full pointer-events-none"
/>
```

Sized to match the WebGL canvas via a shared `ResizeObserver` entry (same observer already used for the WebGL canvas). When the WebGL canvas resizes, `overlayCanvas.width = entry.width; overlayCanvas.height = entry.height`.

#### Coordinate Conversion

Doc coordinates → overlay CSS pixels:

```typescript
function docToOverlay(docX: number, docY: number): { x: number; y: number } {
  const { zoom, panX, panY } = engine.viewport.getState();
  return { x: docX * zoom + panX, y: docY * zoom + panY };
}
```

#### Marching Ants Animation

A `setInterval` at 60ms (~16fps) running while `liveRef.current.selection` is non-null. On each tick, increment a `dashOffset` counter and redraw the overlay:

```typescript
const ctx = overlayCanvas.getContext('2d')!;
ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);

const sel = liveRef.current.selection;
if (!sel) return;

// Draw twice: black then white, offset 1px, for visibility on any background
for (const [color, offset] of [['black', 0], ['white', 6]] as const) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 4]);
  ctx.lineDashOffset = -(dashOffset + offset);

  if (sel.kind === 'rect') {
    const tl = docToOverlay(sel.x, sel.y);
    const br = docToOverlay(sel.x + sel.w, sel.y + sel.h);
    ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
  } else {
    ctx.beginPath();
    sel.points.forEach(([px, py], i) => {
      const { x, y } = docToOverlay(px, py);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
  }
}
dashOffset = (dashOffset + 1) % 10;
```

`setInterval` is started after engine init, cleared in mount effect cleanup.

#### Pointer Handlers — Marquee Tool

```typescript
// pointerDown
if (activeTool === 'marquee') {
  const doc = engine.screenToDoc(e.clientX, e.clientY);
  if (!doc) return;
  selectionDragStart = { x: doc.x, y: doc.y };
  canvas.setPointerCapture(e.pointerId);
  return;
}

// pointerMove (while selectionDragStart is set)
if (selectionDragStart && activeTool === 'marquee') {
  const doc = engine.screenToDoc(e.clientX, e.clientY);
  if (!doc) return;
  const x = Math.min(selectionDragStart.x, doc.x);
  const y = Math.min(selectionDragStart.y, doc.y);
  const w = Math.abs(doc.x - selectionDragStart.x);
  const h = Math.abs(doc.y - selectionDragStart.y);
  liveRef.current.onSelectionChange?.({ kind: 'rect', x, y, w, h });
  return;
}

// pointerUp
if (selectionDragStart && activeTool === 'marquee') {
  const doc = engine.screenToDoc(e.clientX, e.clientY);
  const moved = doc && (Math.abs(doc.x - selectionDragStart.x) > 2 || Math.abs(doc.y - selectionDragStart.y) > 2);
  if (!moved) liveRef.current.onSelectionChange?.(null); // click without drag → clear
  selectionDragStart = null;
  return;
}
```

#### Pointer Handlers — Lasso Tool

```typescript
let lassoPoints: [number, number][] = [];
let lassoLastDoc: { x: number; y: number } | null = null;
const LASSO_MIN_DIST = 4; // doc pixels between recorded points

// pointerDown
if (activeTool === 'lasso') {
  const doc = engine.screenToDoc(e.clientX, e.clientY);
  if (!doc) return;
  lassoPoints = [[doc.x, doc.y]];
  lassoLastDoc = { x: doc.x, y: doc.y };
  canvas.setPointerCapture(e.pointerId);
  return;
}

// pointerMove
if (lassoPoints.length > 0 && activeTool === 'lasso') {
  const doc = engine.screenToDoc(e.clientX, e.clientY);
  if (!doc) return;
  const dx = doc.x - lassoLastDoc!.x, dy = doc.y - lassoLastDoc!.y;
  if (Math.sqrt(dx * dx + dy * dy) >= LASSO_MIN_DIST) {
    lassoPoints.push([doc.x, doc.y]);
    lassoLastDoc = { x: doc.x, y: doc.y };
    liveRef.current.onSelectionChange?.({ kind: 'polygon', points: lassoPoints });
  }
  return;
}

// pointerUp
if (lassoPoints.length > 0 && activeTool === 'lasso') {
  if (lassoPoints.length < 3) {
    liveRef.current.onSelectionChange?.(null); // too few points → clear
  }
  // polygon is already committed via onSelectionChange during drag
  lassoPoints = [];
  lassoLastDoc = null;
  return;
}
```

#### Pure Helper Functions (module-level exports for testing)

```typescript
/** Zero alpha of all pixels outside the selection. Mutates pixels in place. */
export function applySelectionMask(
  pixels: Uint8Array, selection: SelectionShape,
  w: number, h: number,
): void

/** Fill pixels inside the selection with (r, g, b, a). Mutates in place. */
export function fillSelectionPixels(
  pixels: Uint8Array, selection: SelectionShape,
  r: number, g: number, b: number, a: number,
  w: number, h: number,
): void

/** Extract pixels inside the selection bounding box into a new Uint8Array.
 *  For polygon selections, pixels outside the polygon (but in the bounding box)
 *  have alpha set to 0. */
export function extractRegionPixels(
  pixels: Uint8Array, selection: SelectionShape,
  w: number, h: number,
): ClipboardData

/** Alpha-composite clip.pixels into dst at (clip.originX, clip.originY). */
export function blendRegionInto(
  dst: Uint8Array, clip: ClipboardData,
  dstW: number, dstH: number,
): void
```

For polygon selection, pixel-in-polygon test uses even-odd ray casting. For rect selection, it is a simple bounds check.

Invert: rect → `{ kind: 'rect', x: 0, y: 0, w: docWidth, h: docHeight }` with a mask that excludes the original rect (implemented as `applySelectionMask` with the selection inverted). Polygon invert falls back to the canvas-minus-bounding-box rect.

#### `SelectionOps` Registration (in mount effect, after engine init)

```typescript
const selectionOps: SelectionOps = {
  deleteContents() {
    const { selection, activeLayerId, onStrokeEnd, onSaveStatusChange } = liveRef.current;
    if (!selection || !activeLayerId) return;
    const before = layerMgr.serialize(activeLayerId);
    const pixels = new Uint8Array(before);
    applySelectionMask(pixels, selection, docWidth, docHeight);
    layerMgr.loadLayer(activeLayerId, pixels, engine.gl);
    onStrokeEnd?.({ layerId: activeLayerId, pixels: before });
    autoSave.markDirty(activeLayerId);
    onSaveStatusChange?.(autoSave.getStatus());
  },

  fillContents() {
    const { selection, activeLayerId, foregroundColor, onStrokeEnd, onSaveStatusChange } = liveRef.current;
    if (!selection || !activeLayerId) return;
    const [r, g, b] = hsbToRgb(foregroundColor.h, foregroundColor.s, foregroundColor.b);
    const a = Math.round(foregroundColor.a / 100 * 255);
    const before = layerMgr.serialize(activeLayerId);
    const pixels = new Uint8Array(before);
    fillSelectionPixels(pixels, selection, r, g, b, a, docWidth, docHeight);
    layerMgr.loadLayer(activeLayerId, pixels, engine.gl);
    onStrokeEnd?.({ layerId: activeLayerId, pixels: before });
    autoSave.markDirty(activeLayerId);
    onSaveStatusChange?.(autoSave.getStatus());
  },

  copyContents() {
    const { selection, activeLayerId } = liveRef.current;
    if (!selection || !activeLayerId) return;
    const pixels = layerMgr.serialize(activeLayerId);
    const clip = extractRegionPixels(pixels, selection, docWidth, docHeight);
    liveRef.current.onClipboardChange?.(clip);
  },

  cutContents() {
    selectionOps.copyContents();
    selectionOps.deleteContents();
  },

  pasteContents() {
    const { clipboard, activeLayerId, onStrokeEnd, onSaveStatusChange } = liveRef.current;
    if (!clipboard || !activeLayerId) return;
    const before = layerMgr.serialize(activeLayerId);
    const pixels = new Uint8Array(before);
    blendRegionInto(pixels, clipboard, docWidth, docHeight);
    layerMgr.loadLayer(activeLayerId, pixels, engine.gl);
    onStrokeEnd?.({ layerId: activeLayerId, pixels: before });
    autoSave.markDirty(activeLayerId);
    onSaveStatusChange?.(autoSave.getStatus());
  },

  invertSelection() {
    const { selection, onSelectionChange } = liveRef.current;
    if (!selection) {
      onSelectionChange?.({ kind: 'rect', x: 0, y: 0, w: docWidth, h: docHeight });
      return;
    }
    if (selection.kind === 'rect') {
      // Invert stored as the whole-canvas minus the rect — represented as a polygon
      // with the canvas border as outer ring and the rect as inner ring (hole).
      // For simplicity: store the inverted shape as-is; applySelectionMask handles
      // it via an "inverted" flag on the shape.
      // Implementation: add `inverted?: boolean` to SelectionShape variants.
      onSelectionChange?.({ ...selection, inverted: true } as any);
    } else {
      // Polygon invert: use bounding box of canvas minus bounding box of polygon
      const xs = selection.points.map(p => p[0]);
      const ys = selection.points.map(p => p[1]);
      const minX = Math.min(...xs), maxX = Math.max(...xs);
      const minY = Math.min(...ys), maxY = Math.max(...ys);
      // Select everything outside the bounding box as a simplified inversion
      onSelectionChange?.({ kind: 'rect', x: 0, y: 0, w: docWidth, h: docHeight, inverted: false } as any);
    }
  },

  moveContents(startDocX, startDocY) {
    const { selection, activeLayerId, onStrokeEnd, onSaveStatusChange } = liveRef.current;
    if (!selection || !activeLayerId) return { onMove: () => {}, onCommit: () => {}, onCancel: () => {} };
    const before = layerMgr.serialize(activeLayerId);
    const moveBuffer = extractRegionPixels(before, selection, docWidth, docHeight);
    // Cut from layer immediately so WebGL shows the gap during drag
    const cutPixels = new Uint8Array(before);
    applySelectionMask(cutPixels, selection, docWidth, docHeight);
    layerMgr.loadLayer(activeLayerId, cutPixels, engine.gl);

    return {
      onMove(docX, docY) {
        // Draw move preview on overlay canvas
        drawMovePreview(moveBuffer, docX - startDocX, docY - startDocY);
      },
      onCommit(docX, docY) {
        const dx = Math.round(docX - startDocX);
        const dy = Math.round(docY - startDocY);
        const movedClip = { ...moveBuffer, originX: moveBuffer.originX + dx, originY: moveBuffer.originY + dy };
        const result = new Uint8Array(cutPixels);
        blendRegionInto(result, movedClip, docWidth, docHeight);
        layerMgr.loadLayer(activeLayerId, result, engine.gl);
        onStrokeEnd?.({ layerId: activeLayerId, pixels: before });
        autoSave.markDirty(activeLayerId);
        onSaveStatusChange?.(autoSave.getStatus());
        clearMovePreview();
        // Update selection position
        liveRef.current.onSelectionChange?.(shiftSelection(selection, dx, dy));
      },
      onCancel() {
        // Restore original pixels
        layerMgr.loadLayer(activeLayerId, before, engine.gl);
        clearMovePreview();
      },
    };
  },
};

liveRef.current.onSelectionOpsReady?.(selectionOps);
```

`drawMovePreview` and `clearMovePreview` draw/clear the clipboard pixels on the overlay canvas at the dragged offset. `shiftSelection` translates the selection rect/polygon points by (dx, dy).

#### Move Tool with Active Selection

When `activeTool === 'move'` AND `liveRef.current.selection` is non-null, the `pointerDown` handler calls `selectionOps.moveContents(doc.x, doc.y)` instead of starting viewport pan. The returned `{ onMove, onCommit, onCancel }` object is stored in a mount-effect-local `moveHandle` variable. `pointerMove` calls `moveHandle.onMove(doc.x, doc.y)`, `pointerUp` calls `moveHandle.onCommit(doc.x, doc.y)`, and `pointerCancel` calls `moveHandle.onCancel()`. When `selection` is null, the move tool falls through to the existing viewport pan logic unchanged.

`drawMovePreview(clip, dx, dy)`: draws `clip.pixels` as an ImageData onto the overlay canvas at `docToOverlay(clip.originX + dx, clip.originY + dy)`, scaled by `zoom`. Clears the overlay before drawing. `clearMovePreview()`: calls `ctx.clearRect`.

#### Brush Clipping (in `commitStroke`)

```typescript
function commitStroke() {
  const { activeLayerId, activeTool, selection, onStrokeEnd, onSaveStatusChange } = liveRef.current;
  const scratchPixels = brush.endStroke();
  if (selection) {
    applySelectionMask(scratchPixels, selection, docWidth, docHeight);
  }
  layerMgr.mergeStroke(activeLayerId, scratchPixels, activeTool === 'eraser', engine.gl);
  const snapshot = layerMgr.serialize(activeLayerId);
  onStrokeEnd?.({ layerId: activeLayerId, pixels: snapshot });
  autoSave.markDirty(activeLayerId);
  onSaveStatusChange?.(autoSave.getStatus());
}
```

#### `LiveProps` additions

Add to `LiveProps` interface:
```typescript
selection: SelectionShape;
clipboard: ClipboardData | null;
onSelectionChange?: (s: SelectionShape) => void;
onClipboardChange?: (c: ClipboardData) => void;
onSelectionOpsReady?: (ops: SelectionOps) => void;
```

---

### 3. `app/artist/[docId]/page.tsx`

```typescript
const selectionOpsRef = useRef<SelectionOps | null>(null);
```

Wire to `CmaCanvas`:
```typescript
<CmaCanvas
  ...
  selection={selection}
  onSelectionChange={setSelection}
  onSelectionOpsReady={(ops) => { selectionOpsRef.current = ops; }}
  clipboard={clipboard}
  onClipboardChange={setClipboard}
/>
```

Keyboard shortcuts `useEffect` (separate from `LeftToolbar`'s key handler, scoped to selection ops):

```typescript
useEffect(() => {
  function onKeyDown(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement).isContentEditable) return;

    if (e.key === 'Escape') { setSelection(null); return; }
    if (e.ctrlKey && e.key === 'a') { e.preventDefault(); setSelection({ kind: 'rect', x: 0, y: 0, w: doc.canvas_width_px, h: doc.canvas_height_px }); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { selectionOpsRef.current?.deleteContents(); return; }
    if (e.ctrlKey && !e.shiftKey && e.key === 'c') { selectionOpsRef.current?.copyContents(); return; }
    if (e.ctrlKey && !e.shiftKey && e.key === 'x') { selectionOpsRef.current?.cutContents(); return; }
    if (e.ctrlKey && !e.shiftKey && e.key === 'v') { selectionOpsRef.current?.pasteContents(); return; }
    if (e.ctrlKey && e.shiftKey && e.key === 'I') { selectionOpsRef.current?.invertSelection(); return; }
  }
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}, [doc, selection, setSelection]);
```

---

## Data Flow

```
User drags with marquee tool
  → pointerMove → onSelectionChange({ kind: 'rect', x, y, w, h })
  → setSelection in page.tsx → selection prop flows into CmaCanvas via liveRef
  → marching ants interval redraws overlay each tick

User presses Ctrl+C
  → page.tsx keydown handler → selectionOpsRef.current.copyContents()
  → extractRegionPixels(layerPixels, selection, w, h) → ClipboardData
  → onClipboardChange(clip) → setClipboard in page.tsx
  → clipboard prop flows into CmaCanvas via liveRef

User presses Ctrl+V
  → pasteContents() → blendRegionInto(layerPixels, clipboard, w, h)
  → layerMgr.loadLayer → GPU texture updated → WebGL renders updated layer

User paints with selection active
  → each dab fires as normal
  → on pointerUp → commitStroke → brush.endStroke() → applySelectionMask(scratch)
  → layerMgr.mergeStroke(masked scratch) → GPU composite
```

---

## Selection Invert Implementation

`SelectionShape` variants gain an optional `inverted?: boolean` field. `applySelectionMask` checks this flag and inverts the inside/outside test. `invertSelection` op toggles `inverted` on the current shape (or creates a whole-canvas rect when no selection exists).

---

## Testing

**Unit tests (Vitest) — new file `web/chroma-artist-portal/tests/SelectionPixelOps.test.ts`:**

1. `applySelectionMask` with rect: pixels inside are unchanged, pixels outside have alpha=0
2. `applySelectionMask` with polygon: pixels inside polygon are unchanged, outside alpha=0
3. `fillSelectionPixels` with rect: pixels inside become (r,g,b,a), outside unchanged
4. `extractRegionPixels`: returns correct dimensions, correct origin, non-region pixels have alpha=0
5. `blendRegionInto`: composites correctly at origin position, clips at canvas bounds
6. `applySelectionMask` with `inverted: true`: inverts inside/outside behavior

---

## Out of Scope

- System clipboard (cross-app paste) — deferred
- Polygon selection invert (full pixel-accurate) — simplified to bounding-box fallback
- Feathered selection edges
- Selection transform (scale/rotate selection boundary)
- `angleJitter` and `spacing` wiring to BrushEngine
