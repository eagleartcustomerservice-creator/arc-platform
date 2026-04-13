# CMA Phase 3 — Canvas Integration Design

## Goal

Wire all Phase 2 creative-engine features into the live paint path so they actually work end-to-end. Fix the `BrushDabParams` API mismatch in `CmaCanvas`, implement the eyedropper tool, and connect the gradient editor to the canvas.

## Context

Phase 1 built the engine primitives (ColorManager, VectorRenderer, AdjustmentRenderer, TextureLayerRenderer, LayerCompositor with 12 GPU blend modes).  
Phase 2 built the UI and services (brush presets, CMYK color panel, harmony generator, palette groups, GradientEditor, TexturePicker, expanded BrushSettings).  
Phase 3 closes the gap: the canvas paint path still calls the old positional `BrushEngine.addDab` API and never passes any Phase 2 brush settings to the GPU.

## What Is Broken Today

| Issue | Location | Symptom |
|---|---|---|
| `paintDab` uses positional API | `CmaCanvas.tsx:360` | Phase 2 brush settings (tipAspect, grain, scatter) never reach GPU |
| `DEFAULT_BRUSH` has only 4 fields | `CmaCanvas.tsx:39` | TypeScript error; fallback brush loses all Phase 2 defaults |
| Eyedropper is a no-op | `CmaCanvas.tsx:320` | `pointerDown` returns early; color never sampled |
| Gradient tool not wired | `ToolOptionsBar.tsx`, `page.tsx` | `activeTool === 'gradient'` renders `— no options —` |

GPU blend modes are already fully implemented in `LayerCompositor` (all 12 modes) — no engine changes needed.

## Architecture

Three files change. No new files are created.

### File Map

| File | Change |
|---|---|
| `web/chroma-artist-portal/components/CmaCanvas.tsx` | Fix DEFAULT_BRUSH, fix paintDab, add eyedropper, add gradient merge |
| `web/chroma-artist-portal/components/editor/ToolOptionsBar.tsx` | Add GradientEditor section + new props |
| `web/chroma-artist-portal/app/artist/[docId]/page.tsx` | Wire gradient callback ref |

---

## Component Design

### 1. `CmaCanvas.tsx`

**Fix `DEFAULT_BRUSH`**

Replace the 4-field constant with all 14 `BrushSettings` fields:

```typescript
const DEFAULT_BRUSH: BrushSettings = {
  size: 30, opacity: 100, hardness: 80, flow: 100,
  tipShape: 'circle', tipAspect: 1.0, tipAngle: 0,
  scatter: 0, spacing: 0.25, angleJitter: 0,
  grainAssetId: null, grainScale: 1.0, grainDepth: 0,
  presetId: null,
};
```

**Fix `paintDab`**

Rewrite from positional args to `BrushDabParams` object:

```typescript
function paintDab(e: PointerEvent) {
  const { brushSettings, foregroundColor, activeTool } = liveRef.current;
  const doc = engine.screenToDoc(e.clientX, e.clientY);
  if (!doc) return;
  const [r, g, b] = hsbToRgb(foregroundColor.h, foregroundColor.s, foregroundColor.b);
  const alpha = Math.round(foregroundColor.a / 100 * 255);
  brush.addDab({
    docX: doc.x,
    docY: doc.y,
    radiusPx: brushSettings.size / 2,
    hardness: brushSettings.hardness,
    color: [r, g, b, alpha],
    flow: (brushSettings.flow / 100) * (brushSettings.opacity / 100) * 100,
    isEraser: activeTool === 'eraser',
    tipAspect: brushSettings.tipAspect,
    tipAngle: brushSettings.tipAngle,
    scatter: brushSettings.scatter,
    grainScale: brushSettings.grainScale,
    grainDepth: brushSettings.grainDepth,
  });
}
```

Note: `grainTexture` (the actual `WebGLTexture`) is not wired in Phase 3 — grain asset loading from the server is deferred to Phase 4. The `grainDepth` and `grainScale` values are passed but `grainTexture` is `null` (the shader's `u_hasGrain` uniform stays false).

**Eyedropper**

In `pointerDown`, before the `activeTool !== 'brush' && activeTool !== 'eraser'` early-return, add:

```typescript
if (activeTool === 'eyedropper') {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const glX = Math.floor((e.clientX - rect.left) * dpr);
  const glY = Math.floor((rect.height - (e.clientY - rect.top)) * dpr); // Y-flip
  const px = new Uint8Array(4);
  gl.readPixels(glX, glY, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const [h, s, bv] = rgbaToHsb(px[0], px[1], px[2]);
  liveRef.current.onColorPicked?.({ h, s, b: bv, a: Math.round(px[3] / 255 * 100) });
  return;
}
```

Add a module-level helper (not exported):

```typescript
function rgbaToHsb(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const delta = max - min;
  let h = 0;
  if (delta > 0) {
    if (max === rn) h = ((gn - bn) / delta) % 6;
    else if (max === gn) h = (bn - rn) / delta + 2;
    else h = (rn - gn) / delta + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : Math.round((delta / max) * 100);
  const bv = Math.round(max * 100);
  return [h, s, bv];
}
```

**Gradient merge**

Add new prop to `Props`:

```typescript
onGradientApply?: (registerMerge: (pixels: Uint8Array) => void) => void;
```

In the mount effect, after engine initialisation, register the merge function:

```typescript
function mergeGradient(pixels: Uint8Array) {
  const { activeLayerId, onStrokeEnd, onSaveStatusChange } = liveRef.current;
  if (!activeLayerId) return;
  const before = layerMgr.serialize(activeLayerId);
  layerMgr.loadLayer(activeLayerId, pixels, engine.gl);
  onStrokeEnd?.({ layerId: activeLayerId, pixels: before });
  autoSave.markDirty(activeLayerId);
  onSaveStatusChange?.(autoSave.getStatus());
}
onGradientApplyRef.current?.(mergeGradient);
```

Add `const onGradientApplyRef = useRef(onGradientApply)` (kept fresh via effect like `onReadyRef`).

---

### 2. `ToolOptionsBar.tsx`

Add props:

```typescript
interface Props {
  activeTool: Tool;
  brushSettings: BrushSettings;
  onBrushChange: (patch: Partial<BrushSettings>) => void;
  presets?: PresetItem[];
  onGradientApply?: (pixels: Uint8Array) => void;  // new
  docWidth?: number;                                 // new
  docHeight?: number;                                // new
}
```

Add import: `import { GradientEditor } from './GradientEditor';`

In the render, replace the catch-all `— no options —` fallback with a gradient section:

```typescript
} : activeTool === 'gradient' ? (
  <GradientEditor
    width={docWidth ?? 3000}
    height={docHeight ?? 3000}
    onRasterize={onGradientApply ?? (() => {})}
  />
) : (
  <span className="text-[0.6rem] text-arc-text-3">— no options —</span>
)}
```

---

### 3. `app/artist/[docId]/page.tsx`

Add ref:

```typescript
const mergeGradientRef = useRef<((p: Uint8Array) => void) | null>(null);
```

Wire to `CmaCanvas`:

```typescript
<CmaCanvas
  ...
  onGradientApply={(fn) => { mergeGradientRef.current = fn; }}
/>
```

Wire to `ToolOptionsBar`:

```typescript
<ToolOptionsBar
  ...
  onGradientApply={(px) => mergeGradientRef.current?.(px)}
  docWidth={doc.canvas_width_px}
  docHeight={doc.canvas_height_px}
/>
```

---

## Data Flow

```
User clicks "Apply Gradient" in ToolOptionsBar
  → GradientEditor.rasterizeGradient() → Uint8Array
  → onGradientApply(pixels) prop
  → mergeGradientRef.current(pixels)         [page.tsx]
  → mergeGradient(pixels)                    [CmaCanvas mount effect]
  → layerMgr.loadLayer(activeLayerId, ...)   [replaces layer pixels]
  → onStrokeEnd({ layerId, pixels: before }) [undo snapshot]
  → autoSave.markDirty(activeLayerId)        [triggers autosave]

User clicks canvas with eyedropper
  → pointerDown detects activeTool === 'eyedropper'
  → gl.readPixels(glX, glY, 1, 1, ...)      [default framebuffer]
  → rgbaToHsb(r, g, b)
  → onColorPicked({ h, s, b, a })            [updates foregroundColor in state]

User paints with brush
  → paintDab → brush.addDab({ BrushDabParams })
  → GPU dab shader uses tipAspect, tipAngle, scatter, grainScale, grainDepth
```

---

## Testing

**Unit tests (Vitest, `tests/` in chroma-artist-portal):**

1. `CmaCanvas` — not directly testable (WebGL); coverage via TypeScript compile
2. `ToolOptionsBar.test.tsx` — add: renders `GradientEditor` when `activeTool === 'gradient'`; does not render it for other tools
3. New `RgbaToHsb.test.ts` — unit test the `rgbaToHsb` helper via a named export from a shared util, or inline tests via a re-export

**TypeScript check:**

`npx tsc --noEmit` in `web/chroma-artist-portal` confirms `BrushDabParams` call is correct.

---

## Out of Scope

- Grain texture loading from server (Phase 4)
- Selection tools (marquee, lasso, crop) — deferred
- Export pipeline — deferred
- `angleJitter` and `spacing` wiring to `BrushEngine` — not yet surfaced in `BrushDabParams`
