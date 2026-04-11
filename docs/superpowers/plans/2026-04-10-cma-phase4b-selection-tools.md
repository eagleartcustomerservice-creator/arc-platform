# CMA Phase 4B — Selection Tools Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement rectangular marquee + freehand lasso selection tools with marching-ants overlay, brush stroke clipping, and full pixel ops (delete, fill, copy, cut, paste, invert, move contents).

**Architecture:** Three files change — `useEditorState.ts` gains `SelectionShape` + `ClipboardData` types and state; `CmaCanvas.tsx` gains an overlay canvas, pointer handlers for both tools, pure pixel helpers, `SelectionOps` registration, and brush clipping; `page.tsx` gains a `selectionOpsRef`, prop wiring, and keyboard shortcuts. No new files.

**Tech Stack:** React 19, TypeScript, Canvas2D (overlay), WebGL (paint pipeline), Vitest

---

### Task 1: Types + State in `useEditorState.ts`

**Files:**
- Modify: `web/chroma-artist-portal/hooks/useEditorState.ts`
- Test: `web/chroma-artist-portal/tests/useEditorState.selection.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `web/chroma-artist-portal/tests/useEditorState.selection.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useEditorState } from '../hooks/useEditorState';
import type { SelectionShape, ClipboardData } from '../hooks/useEditorState';

describe('useEditorState — selection + clipboard', () => {
  it('initialises selection as null', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    expect(result.current.selection).toBeNull();
  });

  it('setSelection updates selection state', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    act(() => {
      result.current.setSelection({ kind: 'rect', x: 10, y: 20, w: 100, h: 80 });
    });
    expect(result.current.selection).toEqual({ kind: 'rect', x: 10, y: 20, w: 100, h: 80 });
  });

  it('setSelection(null) clears selection', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    act(() => {
      result.current.setSelection({ kind: 'rect', x: 0, y: 0, w: 50, h: 50 });
    });
    act(() => { result.current.setSelection(null); });
    expect(result.current.selection).toBeNull();
  });

  it('initialises clipboard as null', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    expect(result.current.clipboard).toBeNull();
  });

  it('setClipboard stores clipboard data', () => {
    const { result } = renderHook(() => useEditorState(800, 600));
    const clip: ClipboardData = {
      pixels: new Uint8Array(16),
      w: 2, h: 2, originX: 5, originY: 10,
    };
    act(() => { result.current.setClipboard(clip); });
    expect(result.current.clipboard).toBe(clip);
  });

  it('SelectionShape polygon variant accepted by type', () => {
    const shape: SelectionShape = {
      kind: 'polygon',
      points: [[0, 0], [10, 0], [5, 10]],
    };
    expect(shape).not.toBeNull();
  });

  it('SelectionShape inverted flag accepted', () => {
    const shape: SelectionShape = { kind: 'rect', x: 0, y: 0, w: 10, h: 10, inverted: true };
    expect((shape as any).inverted).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd web/chroma-artist-portal && npx vitest run tests/useEditorState.selection.test.ts
```

Expected: FAIL — `selection`, `setSelection`, `clipboard`, `setClipboard` do not exist on the hook return.

- [ ] **Step 3: Add types and state to `useEditorState.ts`**

After the `UndoEntry` interface (after line 48 in the current file), add:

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

Inside `useEditorState`, after `const [softProof, setSoftProof] = useState(false);` (the last state declaration), add:

```typescript
const [selection, setSelection] = useState<SelectionShape>(null);
const [clipboard, setClipboard] = useState<ClipboardData | null>(null);
```

In the `return` object, after `softProof, setSoftProof,` add:

```typescript
selection, setSelection,
clipboard, setClipboard,
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd web/chroma-artist-portal && npx vitest run tests/useEditorState.selection.test.ts
```

Expected: 7 tests PASS.

- [ ] **Step 5: TypeScript check**

```bash
cd web/chroma-artist-portal && npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 6: Commit**

```bash
git add web/chroma-artist-portal/hooks/useEditorState.ts web/chroma-artist-portal/tests/useEditorState.selection.test.ts
git commit -m "feat(cma): add SelectionShape, ClipboardData types and selection/clipboard state"
```

---

### Task 2: Pure Pixel Helpers in `CmaCanvas.tsx`

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx`
- Test: `web/chroma-artist-portal/tests/SelectionPixelOps.test.ts`

These helpers are pure functions exported from `CmaCanvas.tsx` — they take/return typed arrays and have no side effects, making them straightforward to unit test.

- [ ] **Step 1: Write the failing tests**

Create `web/chroma-artist-portal/tests/SelectionPixelOps.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import {
  applySelectionMask,
  fillSelectionPixels,
  extractRegionPixels,
  blendRegionInto,
} from '../components/CmaCanvas';
import type { ClipboardData } from '../hooks/useEditorState';

// 4×4 canvas, all pixels white fully opaque
function makeWhite4x4(): Uint8Array {
  const px = new Uint8Array(4 * 4 * 4);
  for (let i = 0; i < px.length; i += 4) {
    px[i] = 255; px[i + 1] = 255; px[i + 2] = 255; px[i + 3] = 255;
  }
  return px;
}

describe('applySelectionMask', () => {
  it('rect: pixels inside unchanged, outside alpha=0', () => {
    const px = makeWhite4x4();
    // rect covers top-left 2×2
    applySelectionMask(px, { kind: 'rect', x: 0, y: 0, w: 2, h: 2 }, 4, 4);
    // (0,0) inside → alpha 255
    expect(px[3]).toBe(255);
    // (2,0) outside → alpha 0
    expect(px[(0 * 4 + 2) * 4 + 3]).toBe(0);
    // (0,2) outside → alpha 0
    expect(px[(2 * 4 + 0) * 4 + 3]).toBe(0);
  });

  it('polygon: pixels inside unchanged, outside alpha=0', () => {
    const px = makeWhite4x4();
    // triangle covering the top-left corner
    applySelectionMask(px, {
      kind: 'polygon',
      points: [[0, 0], [3, 0], [0, 3]],
    }, 4, 4);
    // (0,0) is on the edge/inside
    expect(px[3]).toBe(255);
    // (3,3) is outside the triangle
    expect(px[(3 * 4 + 3) * 4 + 3]).toBe(0);
  });

  it('inverted rect: inside alpha=0, outside unchanged', () => {
    const px = makeWhite4x4();
    applySelectionMask(px, { kind: 'rect', x: 0, y: 0, w: 2, h: 2, inverted: true }, 4, 4);
    // (0,0) is inside the rect — inverted → alpha 0
    expect(px[3]).toBe(0);
    // (3,3) is outside the rect — inverted → unchanged alpha 255
    expect(px[(3 * 4 + 3) * 4 + 3]).toBe(255);
  });

  it('null selection: no change', () => {
    const px = makeWhite4x4();
    applySelectionMask(px, null, 4, 4);
    expect(px[3]).toBe(255);
  });
});

describe('fillSelectionPixels', () => {
  it('fills inside rect with (r,g,b,a), outside unchanged', () => {
    const px = makeWhite4x4();
    fillSelectionPixels(px, { kind: 'rect', x: 0, y: 0, w: 2, h: 2 }, 255, 0, 0, 200, 4, 4);
    // (0,0) inside → red
    expect(px[0]).toBe(255);
    expect(px[1]).toBe(0);
    expect(px[2]).toBe(0);
    expect(px[3]).toBe(200);
    // (3,3) outside → still white
    const i = (3 * 4 + 3) * 4;
    expect(px[i]).toBe(255);
    expect(px[i + 1]).toBe(255);
    expect(px[i + 3]).toBe(255);
  });
});

describe('extractRegionPixels', () => {
  it('returns bounding box dimensions and origin', () => {
    const px = makeWhite4x4();
    const clip = extractRegionPixels(px, { kind: 'rect', x: 1, y: 1, w: 2, h: 2 }, 4, 4);
    expect(clip.w).toBe(2);
    expect(clip.h).toBe(2);
    expect(clip.originX).toBe(1);
    expect(clip.originY).toBe(1);
  });

  it('extracts correct pixel values from inside rect', () => {
    const px = new Uint8Array(4 * 4 * 4);
    // Set (1,1) to red
    const i = (1 * 4 + 1) * 4;
    px[i] = 200; px[i + 1] = 50; px[i + 2] = 10; px[i + 3] = 255;
    const clip = extractRegionPixels(px, { kind: 'rect', x: 1, y: 1, w: 2, h: 2 }, 4, 4);
    // (1,1) maps to clip (0,0)
    expect(clip.pixels[0]).toBe(200);
    expect(clip.pixels[1]).toBe(50);
    expect(clip.pixels[2]).toBe(10);
    expect(clip.pixels[3]).toBe(255);
  });

  it('polygon: pixels outside polygon in bounding box have alpha=0', () => {
    const px = makeWhite4x4();
    // Right-angle triangle from (0,0)→(2,0)→(0,2)
    const clip = extractRegionPixels(px, {
      kind: 'polygon',
      points: [[0, 0], [2, 0], [0, 2]],
    }, 4, 4);
    // clip is 3×3 bounding box (0..2, 0..2)
    // (2,2) in clip coords maps to doc (2,2) which is outside the triangle → alpha 0
    const idx = (2 * clip.w + 2) * 4 + 3;
    expect(clip.pixels[idx]).toBe(0);
  });
});

describe('blendRegionInto', () => {
  it('composites opaque clip onto transparent dst', () => {
    const dst = new Uint8Array(4 * 4 * 4); // all transparent
    const clip: ClipboardData = {
      pixels: new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255]), // 2 pixels: red, green
      w: 2, h: 1, originX: 1, originY: 1,
    };
    blendRegionInto(dst, clip, 4, 4);
    const i1 = (1 * 4 + 1) * 4;
    expect(dst[i1]).toBe(255);     // red
    expect(dst[i1 + 3]).toBe(255); // fully opaque
    const i2 = (1 * 4 + 2) * 4;
    expect(dst[i2 + 1]).toBe(255); // green channel
  });

  it('clips at canvas bounds (no out-of-bounds write)', () => {
    const dst = new Uint8Array(2 * 2 * 4); // 2×2 canvas
    const clip: ClipboardData = {
      pixels: new Uint8Array(4 * 4 * 4).fill(255),
      w: 4, h: 4, originX: -1, originY: -1, // extends outside bounds
    };
    // Should not throw
    expect(() => blendRegionInto(dst, clip, 2, 2)).not.toThrow();
  });

  it('transparent clip pixel does not overwrite dst', () => {
    const dst = makeWhite4x4();
    const clip: ClipboardData = {
      pixels: new Uint8Array([255, 0, 0, 0]), // red but alpha=0
      w: 1, h: 1, originX: 0, originY: 0,
    };
    blendRegionInto(dst, clip, 4, 4);
    expect(dst[0]).toBe(255); // still white
    expect(dst[3]).toBe(255);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd web/chroma-artist-portal && npx vitest run tests/SelectionPixelOps.test.ts
```

Expected: FAIL — `applySelectionMask` etc. not exported from `CmaCanvas`.

- [ ] **Step 3: Add pixel helpers to `CmaCanvas.tsx`**

Add the following after the `resolveGrainUrl` export (after line 19, before the `interface Props` declaration). These are module-level exports.

First, add the import for the new types at the top — modify line 6 to include `SelectionShape` and `ClipboardData`:

```typescript
import type { Tool, BrushSettings, HsbColor, Layer, UndoEntry, SelectionShape, ClipboardData } from '@/hooks/useEditorState';
```

Then add the helpers after `resolveGrainUrl`:

```typescript
// ─── Internal helpers ─────────────────────────────────────────────────────────

/** Even-odd ray casting — returns true if (px, py) is inside the polygon. */
function pointInPolygon(px: number, py: number, points: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

function isInsideSel(px: number, py: number, sel: NonNullable<SelectionShape>): boolean {
  let inside: boolean;
  if (sel.kind === 'rect') {
    inside = px >= sel.x && px < sel.x + sel.w && py >= sel.y && py < sel.y + sel.h;
  } else {
    inside = pointInPolygon(px, py, sel.points);
  }
  return sel.inverted ? !inside : inside;
}

// ─── Pure pixel helpers (exported for unit testing) ───────────────────────────

/** Zero alpha of pixels outside the selection. Mutates in place. No-op when selection is null. */
export function applySelectionMask(
  pixels: Uint8Array,
  selection: SelectionShape,
  w: number,
  h: number,
): void {
  if (!selection) return;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!isInsideSel(x, y, selection)) {
        pixels[(y * w + x) * 4 + 3] = 0;
      }
    }
  }
}

/** Fill pixels inside the selection with (r, g, b, a). Mutates in place. */
export function fillSelectionPixels(
  pixels: Uint8Array,
  selection: SelectionShape,
  r: number, g: number, b: number, a: number,
  w: number,
  h: number,
): void {
  if (!selection) return;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (isInsideSel(x, y, selection)) {
        const i = (y * w + x) * 4;
        pixels[i] = r; pixels[i + 1] = g; pixels[i + 2] = b; pixels[i + 3] = a;
      }
    }
  }
}

/**
 * Extract pixels inside the selection bounding box.
 * For polygon selections, pixels outside the polygon (but inside the bounding box) have alpha=0.
 */
export function extractRegionPixels(
  pixels: Uint8Array,
  selection: SelectionShape,
  w: number,
  h: number,
): ClipboardData {
  if (!selection) {
    return { pixels: new Uint8Array(pixels), w, h, originX: 0, originY: 0 };
  }
  let minX: number, minY: number, maxX: number, maxY: number;
  if (selection.kind === 'rect') {
    minX = Math.max(0, Math.floor(selection.x));
    minY = Math.max(0, Math.floor(selection.y));
    maxX = Math.min(w - 1, Math.floor(selection.x + selection.w - 1));
    maxY = Math.min(h - 1, Math.floor(selection.y + selection.h - 1));
  } else {
    const xs = selection.points.map(p => p[0]);
    const ys = selection.points.map(p => p[1]);
    minX = Math.max(0, Math.floor(Math.min(...xs)));
    minY = Math.max(0, Math.floor(Math.min(...ys)));
    maxX = Math.min(w - 1, Math.floor(Math.max(...xs)));
    maxY = Math.min(h - 1, Math.floor(Math.max(...ys)));
  }
  const clipW = Math.max(0, maxX - minX + 1);
  const clipH = Math.max(0, maxY - minY + 1);
  const out = new Uint8Array(clipW * clipH * 4);
  for (let cy = 0; cy < clipH; cy++) {
    for (let cx = 0; cx < clipW; cx++) {
      const docX = minX + cx;
      const docY = minY + cy;
      if (!isInsideSel(docX, docY, selection)) continue;
      const srcI = (docY * w + docX) * 4;
      const dstI = (cy * clipW + cx) * 4;
      out[dstI] = pixels[srcI]; out[dstI + 1] = pixels[srcI + 1];
      out[dstI + 2] = pixels[srcI + 2]; out[dstI + 3] = pixels[srcI + 3];
    }
  }
  return { pixels: out, w: clipW, h: clipH, originX: minX, originY: minY };
}

/** Alpha-composite clip.pixels into dst at (clip.originX, clip.originY). Clips at canvas bounds. */
export function blendRegionInto(
  dst: Uint8Array,
  clip: ClipboardData,
  dstW: number,
  dstH: number,
): void {
  for (let cy = 0; cy < clip.h; cy++) {
    for (let cx = 0; cx < clip.w; cx++) {
      const docX = clip.originX + cx;
      const docY = clip.originY + cy;
      if (docX < 0 || docX >= dstW || docY < 0 || docY >= dstH) continue;
      const srcI = (cy * clip.w + cx) * 4;
      const dstI = (docY * dstW + docX) * 4;
      const sA = clip.pixels[srcI + 3] / 255;
      if (sA === 0) continue;
      const dA = dst[dstI + 3] / 255;
      const outA = sA + dA * (1 - sA);
      if (outA === 0) { dst[dstI + 3] = 0; continue; }
      dst[dstI]     = Math.round((clip.pixels[srcI]     * sA + dst[dstI]     * dA * (1 - sA)) / outA);
      dst[dstI + 1] = Math.round((clip.pixels[srcI + 1] * sA + dst[dstI + 1] * dA * (1 - sA)) / outA);
      dst[dstI + 2] = Math.round((clip.pixels[srcI + 2] * sA + dst[dstI + 2] * dA * (1 - sA)) / outA);
      dst[dstI + 3] = Math.round(outA * 255);
    }
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd web/chroma-artist-portal && npx vitest run tests/SelectionPixelOps.test.ts
```

Expected: 10 tests PASS.

- [ ] **Step 5: TypeScript check**

```bash
cd web/chroma-artist-portal && npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 6: Commit**

```bash
git add web/chroma-artist-portal/components/CmaCanvas.tsx web/chroma-artist-portal/tests/SelectionPixelOps.test.ts
git commit -m "feat(cma): add pure pixel helpers (applySelectionMask, fill, extract, blend) with tests"
```

---

### Task 3: Overlay Canvas + Marching Ants Animation

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx`

No isolated unit test — this is Canvas2D DOM rendering. Verified visually and by TypeScript.

- [ ] **Step 1: Add `overlayRef`, update `LiveProps`, and export `SelectionOps` interface**

**a)** After the `canvasRef` declaration at line 135, add:

```typescript
const overlayRef = useRef<HTMLCanvasElement>(null);
```

**b)** In the `LiveProps` interface, add after `loadGrainTexture?`:

```typescript
selection: SelectionShape;
clipboard: ClipboardData | null;
onSelectionChange?: (s: SelectionShape) => void;
onClipboardChange?: (c: ClipboardData) => void;
```

**c)** In the `Props` interface, add after `onGradientApply?`:

```typescript
selection?: SelectionShape;
onSelectionChange?: (s: SelectionShape) => void;
onSelectionOpsReady?: (ops: SelectionOps) => void;
clipboard?: ClipboardData | null;
onClipboardChange?: (c: ClipboardData) => void;
```

**d)** Export the `SelectionOps` interface — add it after the `ClipboardData` helpers section, before the `interface Props` declaration:

```typescript
export interface SelectionOps {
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

- [ ] **Step 2: Update function signature, liveRef init, and liveRef sync effect**

**a)** In the `CmaCanvas` function signature, add new props (destructured alongside the existing ones):

```typescript
export function CmaCanvas({
  docId,
  docWidth, docHeight,
  activeTool = 'brush',
  brushSettings = DEFAULT_BRUSH,
  foregroundColor = DEFAULT_COLOR,
  isPanningRef = DEFAULT_PANNING_REF,
  layers = [],
  activeLayerId = '',
  selection = null,
  clipboard = null,
  onReady, onStrokeEnd, onColorPicked, onLayersLoaded, onSaveStatusChange,
  onGradientApply, onSelectionChange, onSelectionOpsReady, onClipboardChange,
}: Props) {
```

**b)** In the `liveRef` initialization (where `liveRef.current` is set), add the new fields:

```typescript
const liveRef = useRef<LiveProps>({
  activeTool, brushSettings, foregroundColor,
  isPanningRef, activeLayerId, layers, onStrokeEnd, onColorPicked, onSaveStatusChange,
  selection, clipboard, onSelectionChange, onClipboardChange,
});
```

**c)** Add `onSelectionOpsReady` ref alongside `onGradientApplyRef`:

```typescript
const onSelectionOpsReadyRef = useRef(onSelectionOpsReady);
```

**d)** Keep its ref fresh every render (add alongside the other ref-sync effects):

```typescript
useEffect(() => { onSelectionOpsReadyRef.current = onSelectionOpsReady; });
```

**e)** In the `liveRef` sync effect (the one that runs every render), add the new fields:

```typescript
useEffect(() => {
  liveRef.current = {
    activeTool, brushSettings, foregroundColor,
    isPanningRef, activeLayerId, layers, onStrokeEnd, onColorPicked, onSaveStatusChange,
    selection, clipboard, onSelectionChange, onClipboardChange,
  };
});
```

- [ ] **Step 3: Add marching ants interval inside the mount effect**

Inside the mount effect (the `useEffect(..., [docId, docWidth, docHeight])` block), after the `loadGrainTexture` section (just before `onReadyRef.current?.(engine, brush);`), add:

```typescript
// ─── Overlay canvas + marching ants ───────────────────────────────────────────
function docToOverlay(docX: number, docY: number): { x: number; y: number } {
  const { zoom, panX, panY } = engine.viewport.getState();
  return { x: docX * zoom + panX, y: docY * zoom + panY };
}

let currentMovePreview: { clip: ClipboardData; dx: number; dy: number } | null = null;

function drawMovePreview(clip: ClipboardData, dx: number, dy: number): void {
  currentMovePreview = { clip, dx, dy };
}

function clearMovePreview(): void {
  currentMovePreview = null;
  const overlay = overlayRef.current;
  if (!overlay) return;
  overlay.getContext('2d')?.clearRect(0, 0, overlay.width, overlay.height);
}

let dashOffset = 0;
const antsInterval = setInterval(() => {
  const overlay = overlayRef.current;
  if (!overlay) return;
  const ctx = overlay.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, overlay.width, overlay.height);

  const sel = liveRef.current.selection;
  if (sel) {
    for (const [color, offset] of [['black', 0], ['white', 6]] as [string, number][]) {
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
  }

  if (currentMovePreview) {
    const { clip, dx, dy } = currentMovePreview;
    const { zoom, panX, panY } = engine.viewport.getState();
    const sx = (clip.originX + dx) * zoom + panX;
    const sy = (clip.originY + dy) * zoom + panY;
    const imgData = new ImageData(
      new Uint8ClampedArray(clip.pixels.buffer, clip.pixels.byteOffset, clip.pixels.byteLength),
      clip.w, clip.h,
    );
    const tmpCanvas = new OffscreenCanvas(clip.w, clip.h);
    const tmpCtx = tmpCanvas.getContext('2d')!;
    tmpCtx.putImageData(imgData, 0, 0);
    ctx.drawImage(tmpCanvas, sx, sy, clip.w * zoom, clip.h * zoom);
  }
}, 60);
// ───────────────────────────────────────────────────────────────────────────────
```

- [ ] **Step 4: Extend ResizeObserver to sync overlay size**

Find the existing ResizeObserver callback:

```typescript
const ro = new ResizeObserver(entries => {
  const { width, height } = entries[0]?.contentRect ?? {};
  if (!width || !height) return;
  engine.resize(width, height);
  if (!fitted) { engine.viewport.fit(); fitted = true; }
});
```

Replace it with:

```typescript
const ro = new ResizeObserver(entries => {
  const { width, height } = entries[0]?.contentRect ?? {};
  if (!width || !height) return;
  engine.resize(width, height);
  const overlay = overlayRef.current;
  if (overlay) {
    overlay.width = Math.round(width);
    overlay.height = Math.round(height);
  }
  if (!fitted) { engine.viewport.fit(); fitted = true; }
});
```

- [ ] **Step 5: Add `clearInterval` to cleanup**

In the cleanup `return () => { ... }` block, add `clearInterval(antsInterval);` before `engine.viewport.detach(canvas);`.

- [ ] **Step 6: Add overlay canvas to JSX**

The current JSX return is:

```tsx
return (
  <>
    <canvas ref={canvasRef} ... />
    {textAnchor && <TextOverlay ... />}
  </>
);
```

Change it to:

```tsx
return (
  <>
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full"
      style={{
        display: 'block',
        cursor: activeTool === 'text' ? 'text'
          : activeTool === 'brush' || activeTool === 'eraser' ? 'crosshair'
          : activeTool === 'marquee' || activeTool === 'lasso' ? 'crosshair'
          : 'default',
      }}
    />
    <canvas
      ref={overlayRef}
      className="absolute inset-0 w-full h-full pointer-events-none"
    />
    {textAnchor && (
      <TextOverlay
        anchor={textAnchor}
        fontSize={brushSettings.size}
        onCommit={commitText}
        onCancel={() => setTextAnchor(null)}
      />
    )}
  </>
);
```

- [ ] **Step 7: TypeScript check**

```bash
cd web/chroma-artist-portal && npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 8: Commit**

```bash
git add web/chroma-artist-portal/components/CmaCanvas.tsx
git commit -m "feat(cma): add overlay canvas with marching ants animation, SelectionOps interface"
```

---

### Task 4: Pointer Handlers — Marquee + Lasso Tools

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx`

- [ ] **Step 1: Add drag-state variables inside the mount effect**

Inside the mount effect, alongside `let painting = false; let movePanning = false; ...`, add:

```typescript
let selectionDragStart: { x: number; y: number } | null = null;
let lassoPoints: [number, number][] = [];
let lassoLastDoc: { x: number; y: number } | null = null;
const LASSO_MIN_DIST = 4;
```

- [ ] **Step 2: Add marquee + lasso handlers to `pointerDown`**

In the `pointerDown` function, after the `eyedropper` block and before `if (activeTool !== 'brush' && activeTool !== 'eraser') return;`, insert:

```typescript
if (activeTool === 'marquee') {
  const doc = engine.screenToDoc(e.clientX, e.clientY);
  if (!doc) return;
  selectionDragStart = { x: doc.x, y: doc.y };
  canvas.setPointerCapture(e.pointerId);
  return;
}

if (activeTool === 'lasso') {
  const doc = engine.screenToDoc(e.clientX, e.clientY);
  if (!doc) return;
  lassoPoints = [[doc.x, doc.y]];
  lassoLastDoc = { x: doc.x, y: doc.y };
  canvas.setPointerCapture(e.pointerId);
  return;
}
```

- [ ] **Step 3: Add marquee + lasso handlers to `pointerMove`**

In the `pointerMove` function, before `if (movePanning) { ... }`, insert:

```typescript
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

if (lassoPoints.length > 0 && activeTool === 'lasso') {
  const doc = engine.screenToDoc(e.clientX, e.clientY);
  if (!doc) return;
  const dx = doc.x - lassoLastDoc!.x;
  const dy = doc.y - lassoLastDoc!.y;
  if (Math.sqrt(dx * dx + dy * dy) >= LASSO_MIN_DIST) {
    lassoPoints.push([doc.x, doc.y]);
    lassoLastDoc = { x: doc.x, y: doc.y };
    liveRef.current.onSelectionChange?.({ kind: 'polygon', points: [...lassoPoints] });
  }
  return;
}
```

- [ ] **Step 4: Add marquee + lasso handlers to `pointerUp`**

In the `pointerUp` function, before `if (movePanning) { movePanning = false; return; }`, insert:

```typescript
if (selectionDragStart && activeTool === 'marquee') {
  const doc = engine.screenToDoc(e.clientX, e.clientY);
  const moved = doc &&
    (Math.abs(doc.x - selectionDragStart.x) > 2 || Math.abs(doc.y - selectionDragStart.y) > 2);
  if (!moved) liveRef.current.onSelectionChange?.(null); // click without drag → clear
  selectionDragStart = null;
  return;
}

if (lassoPoints.length > 0 && activeTool === 'lasso') {
  if (lassoPoints.length < 3) liveRef.current.onSelectionChange?.(null);
  lassoPoints = [];
  lassoLastDoc = null;
  return;
}
```

- [ ] **Step 5: TypeScript check**

```bash
cd web/chroma-artist-portal && npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 6: Commit**

```bash
git add web/chroma-artist-portal/components/CmaCanvas.tsx
git commit -m "feat(cma): add marquee and lasso selection pointer handlers"
```

---

### Task 5: SelectionOps, Brush Clipping, and Move Tool

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx`

- [ ] **Step 1: Add `shiftSelection` helper (module-level)**

After the `blendRegionInto` export, add:

```typescript
function shiftSelection(sel: SelectionShape, dx: number, dy: number): SelectionShape {
  if (!sel) return null;
  if (sel.kind === 'rect') return { ...sel, x: sel.x + dx, y: sel.y + dy };
  return { ...sel, points: sel.points.map(([px, py]) => [px + dx, py + dy] as [number, number]) };
}
```

- [ ] **Step 2: Implement `SelectionOps` in the mount effect**

Inside the mount effect, after the marching ants section (after `clearMovePreview` is defined), add the full `selectionOps` object and its registration:

```typescript
// ─── SelectionOps ─────────────────────────────────────────────────────────────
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
    onSelectionChange?.({ ...selection, inverted: !selection.inverted });
  },

  moveContents(startDocX, startDocY) {
    const { selection, activeLayerId, onStrokeEnd, onSaveStatusChange } = liveRef.current;
    if (!selection || !activeLayerId) {
      return { onMove: () => {}, onCommit: () => {}, onCancel: () => {} };
    }
    const before = layerMgr.serialize(activeLayerId);
    const moveBuffer = extractRegionPixels(before, selection, docWidth, docHeight);
    const cutPixels = new Uint8Array(before);
    applySelectionMask(cutPixels, selection, docWidth, docHeight);
    layerMgr.loadLayer(activeLayerId, cutPixels, engine.gl);

    return {
      onMove(docX, docY) {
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
        liveRef.current.onSelectionChange?.(shiftSelection(selection, dx, dy));
      },
      onCancel() {
        layerMgr.loadLayer(activeLayerId, before, engine.gl);
        clearMovePreview();
      },
    };
  },
};

onSelectionOpsReadyRef.current?.(selectionOps);
// ───────────────────────────────────────────────────────────────────────────────
```

- [ ] **Step 3: Update `commitStroke` for brush clipping**

Replace the current `commitStroke` function:

```typescript
function commitStroke() {
  const { activeLayerId, activeTool, onStrokeEnd, onSaveStatusChange } = liveRef.current;
  const scratchPixels = brush.endStroke();
  layerMgr.mergeStroke(activeLayerId, scratchPixels, activeTool === 'eraser', engine.gl);
  // Undo snapshot: copy of the merged cpuPixels
  const snapshot = layerMgr.serialize(activeLayerId);
  onStrokeEnd?.({ layerId: activeLayerId, pixels: snapshot });
  autoSave.markDirty(activeLayerId);
  onSaveStatusChange?.(autoSave.getStatus());
}
```

With:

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

- [ ] **Step 4: Update move tool pointer handlers to support selection move**

Add `let moveHandle: ReturnType<SelectionOps['moveContents']> | null = null;` alongside the other drag-state variables.

Replace the existing move tool section in `pointerDown`:

```typescript
// Move tool: manually drive viewport pan for left-button drag
if (activeTool === 'move') {
  movePanning = true;
  moveLastX = e.clientX;
  moveLastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
  return;
}
```

With:

```typescript
if (activeTool === 'move') {
  const { selection } = liveRef.current;
  const doc = engine.screenToDoc(e.clientX, e.clientY);
  if (selection && doc) {
    moveHandle = selectionOps.moveContents(doc.x, doc.y);
    canvas.setPointerCapture(e.pointerId);
    return;
  }
  movePanning = true;
  moveLastX = e.clientX;
  moveLastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
  return;
}
```

In `pointerMove`, before `if (movePanning) { ... }`, insert:

```typescript
if (moveHandle) {
  const doc = engine.screenToDoc(e.clientX, e.clientY);
  if (doc) moveHandle.onMove(doc.x, doc.y);
  return;
}
```

In `pointerUp`, before `if (movePanning) { movePanning = false; return; }`, insert:

```typescript
if (moveHandle) {
  const doc = engine.screenToDoc(e.clientX, e.clientY);
  if (doc) moveHandle.onCommit(doc.x, doc.y);
  else moveHandle.onCancel();
  moveHandle = null;
  return;
}
```

In `pointerCancel`, before `movePanning = false;`, insert:

```typescript
if (moveHandle) { moveHandle.onCancel(); moveHandle = null; }
```

- [ ] **Step 5: TypeScript check**

```bash
cd web/chroma-artist-portal && npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 6: Commit**

```bash
git add web/chroma-artist-portal/components/CmaCanvas.tsx
git commit -m "feat(cma): add SelectionOps (delete/fill/copy/cut/paste/invert/move), brush clipping"
```

---

### Task 6: `page.tsx` — Wiring and Keyboard Shortcuts

**Files:**
- Modify: `web/chroma-artist-portal/app/artist/[docId]/page.tsx`

- [ ] **Step 1: Add imports**

In `page.tsx`, the existing import from `@/hooks/useEditorState`:

```typescript
import { useEditorState } from '@/hooks/useEditorState';
```

Extend to include new types:

```typescript
import { useEditorState } from '@/hooks/useEditorState';
import type { SelectionOps } from '@/components/CmaCanvas';
```

- [ ] **Step 2: Add `selectionOpsRef` and destructure selection/clipboard state**

After `const mergeGradientRef = useRef<...>(null);`, add:

```typescript
const selectionOpsRef = useRef<SelectionOps | null>(null);
```

The `state` object from `useEditorState` already contains `selection`, `setSelection`, `clipboard`, `setClipboard` after Task 1 — destructure them for clarity where needed in the JSX (they're accessed as `state.selection` etc.).

- [ ] **Step 3: Add keyboard shortcuts for selection ops**

After the existing undo/redo `useEffect`, add a new effect. Note the `doc` variable is available in scope since this is inside `EditorPage` after the early-return for loading/error:

```typescript
useEffect(() => {
  function onKeyDown(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement).isContentEditable) return;

    if (e.key === 'Escape') {
      state.setSelection(null);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'a') {
      e.preventDefault();
      state.setSelection({ kind: 'rect', x: 0, y: 0, w: doc.canvas_width_px, h: doc.canvas_height_px });
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (state.selection) { selectionOpsRef.current?.deleteContents(); }
      return;
    }
    const meta = e.ctrlKey || e.metaKey;
    if (meta && !e.shiftKey && e.key === 'c') { selectionOpsRef.current?.copyContents(); return; }
    if (meta && !e.shiftKey && e.key === 'x') { selectionOpsRef.current?.cutContents(); return; }
    if (meta && !e.shiftKey && e.key === 'v') { selectionOpsRef.current?.pasteContents(); return; }
    if (meta && e.shiftKey && (e.key === 'I' || e.key === 'i')) {
      e.preventDefault();
      selectionOpsRef.current?.invertSelection();
      return;
    }
  }
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}, [doc, state]);
```

- [ ] **Step 4: Wire new CmaCanvas props**

In the `<CmaCanvas ... />` JSX block, add the five new props alongside the existing ones:

```tsx
<CmaCanvas
  docId={docId}
  docWidth={doc.canvas_width_px}
  docHeight={doc.canvas_height_px}
  activeTool={state.activeTool}
  brushSettings={state.brushSettings}
  foregroundColor={state.foregroundColor}
  isPanningRef={isPanningRef}
  layers={state.layers}
  activeLayerId={state.activeLayerId}
  selection={state.selection}
  onSelectionChange={state.setSelection}
  onSelectionOpsReady={(ops) => { selectionOpsRef.current = ops; }}
  clipboard={state.clipboard}
  onClipboardChange={state.setClipboard}
  onReady={(engine, brush) => {
    engineRef.current = engine;
    brushRef.current  = brush;
  }}
  onStrokeEnd={(entry) => state.pushUndo(entry)}
  onColorPicked={(color) => state.setForegroundColor(color)}
  onLayersLoaded={(serverLayers) => state.setLayers(serverLayers)}
  onSaveStatusChange={setSaveStatus}
  onGradientApply={(fn) => { mergeGradientRef.current = fn; }}
/>
```

- [ ] **Step 5: TypeScript check**

```bash
cd web/chroma-artist-portal && npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 6: Run full frontend test suite**

```bash
cd web && npm test
```

Expected: all tests pass (no regressions).

- [ ] **Step 7: Commit**

```bash
git add web/chroma-artist-portal/app/artist/\[docId\]/page.tsx
git commit -m "feat(cma): wire selection/clipboard props and keyboard shortcuts in editor page"
```

---

## Self-Review Checklist

### Spec Coverage

| Spec Requirement | Task |
|---|---|
| `SelectionShape` type with `inverted?` | Task 1 |
| `ClipboardData` interface | Task 1 |
| `selection` + `clipboard` state in `useEditorState` | Task 1 |
| `applySelectionMask` (rect + polygon + inverted) | Task 2 |
| `fillSelectionPixels` | Task 2 |
| `extractRegionPixels` (rect + polygon bounding box) | Task 2 |
| `blendRegionInto` (alpha composite, bounds clip) | Task 2 |
| Overlay canvas sized to WebGL canvas | Task 3 |
| Marching ants: black+white double stroke, animated dashOffset | Task 3 |
| `docToOverlay` coordinate conversion | Task 3 |
| Move preview drawn on overlay | Task 3 |
| `SelectionOps` interface exported | Task 3 |
| Marquee pointer handlers (down/move/up) | Task 4 |
| Lasso pointer handlers (down/move/up, LASSO_MIN_DIST=4) | Task 4 |
| Click-without-drag clears selection (marquee) | Task 4 |
| `deleteContents` | Task 5 |
| `fillContents` (uses foregroundColor) | Task 5 |
| `copyContents` / `cutContents` | Task 5 |
| `pasteContents` | Task 5 |
| `invertSelection` (toggles inverted flag) | Task 5 |
| `moveContents` (cut → show gap → drag overlay → paste) | Task 5 |
| Move tool uses `moveContents` when selection active | Task 5 |
| Move tool falls through to viewport pan when no selection | Task 5 |
| Brush clipping in `commitStroke` | Task 5 |
| `onSelectionOpsReady` registration | Task 5 |
| `selectionOpsRef` in page.tsx | Task 6 |
| Escape → clear selection | Task 6 |
| Ctrl+A → select all | Task 6 |
| Delete/Backspace → deleteContents | Task 6 |
| Ctrl+C/X/V/Shift+I shortcuts | Task 6 |
| CmaCanvas new props wired | Task 6 |

### Type Consistency

- `SelectionShape` defined in `useEditorState.ts` → imported in `CmaCanvas.tsx` via `@/hooks/useEditorState`
- `ClipboardData` defined in `useEditorState.ts` → imported in `CmaCanvas.tsx` via `@/hooks/useEditorState`
- `SelectionOps` exported from `CmaCanvas.tsx` → imported in `page.tsx` via `@/components/CmaCanvas`
- `applySelectionMask` / `fillSelectionPixels` / `extractRegionPixels` / `blendRegionInto` all use `SelectionShape` from same import
- `liveRef.current.selection: SelectionShape` set in both init and sync effect
- `selectionOps.moveContents` return type matches `moveHandle` variable type (`ReturnType<SelectionOps['moveContents']>`)
