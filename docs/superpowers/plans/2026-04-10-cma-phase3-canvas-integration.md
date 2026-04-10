# CMA Phase 3 — Canvas Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the BrushDabParams API mismatch in CmaCanvas, add eyedropper color sampling, and wire GradientEditor to the canvas so all Phase 2 brush and color features work end-to-end.

**Architecture:** Three files change (CmaCanvas.tsx, ToolOptionsBar.tsx, artist/[docId]/page.tsx). No new files. GPU blend modes are already fully implemented in LayerCompositor — untouched. `rgbaToHsb` is added to ColorPanel.tsx alongside the existing color utilities.

**Tech Stack:** React 19, Next.js 15, TypeScript, WebGL2 (via chroma-engine), Vitest + @testing-library/react

---

## File Map

| File | What changes |
|---|---|
| `web/chroma-artist-portal/components/CmaCanvas.tsx` | Fix DEFAULT_BRUSH (4→14 fields), fix paintDab positional→object API, add eyedropper handler, add gradient merge prop |
| `web/chroma-artist-portal/components/editor/ColorPanel.tsx` | Add exported `rgbaToHsb` helper |
| `web/chroma-artist-portal/components/editor/ToolOptionsBar.tsx` | Add GradientEditor section + 3 new props |
| `web/chroma-artist-portal/app/artist/[docId]/page.tsx` | Wire gradient callback ref to CmaCanvas and ToolOptionsBar |
| `web/chroma-artist-portal/tests/ColorPanel.test.tsx` | Add `rgbaToHsb` tests |
| `web/chroma-artist-portal/tests/ToolOptionsBar.test.tsx` | Add gradient section tests |

---

## Task 1: Fix DEFAULT_BRUSH and paintDab API in CmaCanvas

**Context:** `CmaCanvas.tsx` has two bugs introduced when Phase 2 extended `BrushSettings` to 14 fields and changed `BrushEngine.addDab` from positional args to a `BrushDabParams` object.

Bug 1 — `DEFAULT_BRUSH` at line 39 only has 4 fields; `BrushSettings` requires 14.  
Bug 2 — `paintDab` at lines ~353–367 calls `brush.addDab(doc.x, doc.y, radius, ...)` with positional args; the Phase 2 signature is `addDab(params: BrushDabParams)`.

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx`

- [ ] **Step 1: Replace DEFAULT_BRUSH**

Open `web/chroma-artist-portal/components/CmaCanvas.tsx`. Find line 39:
```typescript
const DEFAULT_BRUSH: BrushSettings = { size: 30, opacity: 100, hardness: 80, flow: 100 };
```
Replace it with:
```typescript
const DEFAULT_BRUSH: BrushSettings = {
  size: 30, opacity: 100, hardness: 80, flow: 100,
  tipShape: 'circle', tipAspect: 1.0, tipAngle: 0,
  scatter: 0, spacing: 0.25, angleJitter: 0,
  grainAssetId: null, grainScale: 1.0, grainDepth: 0,
  presetId: null,
};
```

- [ ] **Step 2: Replace paintDab with BrushDabParams object call**

Find the `paintDab` function (around line 353). It currently looks like:
```typescript
function paintDab(e: PointerEvent) {
  const { brushSettings, foregroundColor, activeTool } = liveRef.current;
  const doc = engine.screenToDoc(e.clientX, e.clientY);
  if (!doc) return;
  const [r, g, b] = hsbToRgb(foregroundColor.h, foregroundColor.s, foregroundColor.b);
  const alpha = Math.round(foregroundColor.a / 100 * 255);
  brush.addDab(
    doc.x, doc.y,
    brushSettings.size / 2,
    brushSettings.hardness,
    [r, g, b, alpha],
    (brushSettings.flow / 100) * (brushSettings.opacity / 100) * 100,
    activeTool === 'eraser',
  );
}
```
Replace it with:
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

- [ ] **Step 3: TypeScript check**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx tsc --noEmit
```
Expected: 0 errors. If errors remain about `BrushDabParams`, verify that `@arc/chroma-engine` exports `BrushDabParams` from `web/chroma-engine/src/index.ts` (it was added in Phase 2).

- [ ] **Step 4: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/chroma-artist-portal/components/CmaCanvas.tsx
git commit -m "fix(cma-canvas): fix DEFAULT_BRUSH fields and paintDab BrushDabParams API"
```

---

## Task 2: Add rgbaToHsb to ColorPanel + unit tests

**Context:** The eyedropper (Task 3) needs to convert a WebGL `readPixels` result (RGBA 0–255) to HSB. This utility belongs alongside the other color math exports in `ColorPanel.tsx`. Adding it there lets us test it in isolation before wiring it to the canvas.

**Files:**
- Modify: `web/chroma-artist-portal/components/editor/ColorPanel.tsx`
- Test: `web/chroma-artist-portal/tests/ColorPanel.test.tsx`

- [ ] **Step 1: Write the failing test**

Append to the end of `web/chroma-artist-portal/tests/ColorPanel.test.tsx`:

```typescript
import { rgbaToHsb } from '../components/editor/ColorPanel';

describe('rgbaToHsb', () => {
  it('[0,0,0] → [0,0,0] (black)', () =>
    expect(rgbaToHsb(0, 0, 0)).toEqual([0, 0, 0]));
  it('[255,255,255] → [0,0,100] (white)', () =>
    expect(rgbaToHsb(255, 255, 255)).toEqual([0, 0, 100]));
  it('[255,0,0] → [0,100,100] (red)', () =>
    expect(rgbaToHsb(255, 0, 0)).toEqual([0, 100, 100]));
  it('[0,255,0] → [120,100,100] (green)', () =>
    expect(rgbaToHsb(0, 255, 0)).toEqual([120, 100, 100]));
  it('[0,0,255] → [240,100,100] (blue)', () =>
    expect(rgbaToHsb(0, 0, 255)).toEqual([240, 100, 100]));
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx vitest run tests/ColorPanel.test.tsx
```
Expected: FAIL — `rgbaToHsb` is not exported from ColorPanel.

- [ ] **Step 3: Add rgbaToHsb to ColorPanel.tsx**

Open `web/chroma-artist-portal/components/editor/ColorPanel.tsx`. After the `hexToHsb` function (ends at line ~33) and before `const _colorManager = new ColorManager();`, insert:

```typescript
export function rgbaToHsb(r: number, g: number, b: number): [number, number, number] {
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

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx vitest run tests/ColorPanel.test.tsx
```
Expected: All tests pass (existing + 5 new rgbaToHsb tests).

- [ ] **Step 5: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/chroma-artist-portal/components/editor/ColorPanel.tsx \
        web/chroma-artist-portal/tests/ColorPanel.test.tsx
git commit -m "feat(cma): add rgbaToHsb color utility to ColorPanel"
```

---

## Task 3: Wire eyedropper tool in CmaCanvas

**Context:** `CmaCanvas.tsx` has a `pointerDown` handler that handles `move`, `text`, then exits early if the tool is not `brush` or `eraser`. The eyedropper needs to sample the rendered WebGL canvas using `gl.readPixels` on the default framebuffer (the composited image is already rendered there each animation frame).

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx`

- [ ] **Step 1: Update ColorPanel import in CmaCanvas**

In `web/chroma-artist-portal/components/CmaCanvas.tsx`, find line 7:
```typescript
import { hsbToRgb } from './editor/ColorPanel';
```
Change to:
```typescript
import { hsbToRgb, rgbaToHsb } from './editor/ColorPanel';
```

- [ ] **Step 2: Add eyedropper handler in pointerDown**

In `pointerDown`, find the section that looks like this (around lines 318–321):
```typescript
      return;
    }

    if (activeTool !== 'brush' && activeTool !== 'eraser') return;
```
(The `return;` above that guard is the end of the `if (activeTool === 'text')` block.)

Insert the eyedropper block between those two lines:
```typescript
      return;
    }

    if (activeTool === 'eyedropper') {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const glX = Math.floor((e.clientX - rect.left) * dpr);
      const glY = Math.floor((rect.height - (e.clientY - rect.top)) * dpr);
      const px = new Uint8Array(4);
      gl.readPixels(glX, glY, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const [h, s, bv] = rgbaToHsb(px[0], px[1], px[2]);
      liveRef.current.onColorPicked?.({ h, s, b: bv, a: Math.round(px[3] / 255 * 100) });
      return;
    }

    if (activeTool !== 'brush' && activeTool !== 'eraser') return;
```

**Why `rect.height - cssY` for glY:** WebGL's Y=0 is at the bottom of the canvas; CSS/DOM Y=0 is at the top. The conversion is: `glY = (canvasHeightCss - cssY) * dpr`.

- [ ] **Step 3: TypeScript check**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx tsc --noEmit
```
Expected: 0 errors.

- [ ] **Step 4: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/chroma-artist-portal/components/CmaCanvas.tsx
git commit -m "feat(cma-canvas): implement eyedropper tool via gl.readPixels"
```

---

## Task 4: Add gradient merge to CmaCanvas

**Context:** When the user clicks "Apply Gradient" in ToolOptionsBar, rasterized pixels need to be merged onto the active layer in the canvas. CmaCanvas exposes this capability by accepting an `onGradientApply` prop — when the canvas mounts, it calls this prop with a `mergeGradient` function. The parent (EditorPage) stores that function in a ref and calls it when ToolOptionsBar fires.

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx`

- [ ] **Step 1: Add onGradientApply to Props interface**

In `CmaCanvas.tsx`, find the `Props` interface (around lines 10–25). Add one line at the end:
```typescript
interface Props {
  docId: string;
  docWidth: number;
  docHeight: number;
  activeTool?: Tool;
  brushSettings?: BrushSettings;
  foregroundColor?: HsbColor;
  isPanningRef?: React.MutableRefObject<boolean>;
  layers?: Layer[];
  activeLayerId?: string;
  onReady?: (engine: EngineCore, brush: BrushEngine) => void;
  onStrokeEnd?: (entry: UndoEntry) => void;
  onColorPicked?: (color: HsbColor) => void;
  onLayersLoaded?: (layers: Layer[]) => void;
  onSaveStatusChange?: (status: SaveStatus) => void;
  onGradientApply?: (registerMerge: (pixels: Uint8Array) => void) => void;
}
```

- [ ] **Step 2: Add onGradientApply to CmaCanvas destructuring and add ref**

Find the CmaCanvas function signature (around line 104):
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
  onReady, onStrokeEnd, onColorPicked, onLayersLoaded, onSaveStatusChange,
}: Props) {
```
Change to:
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
  onReady, onStrokeEnd, onColorPicked, onLayersLoaded, onSaveStatusChange,
  onGradientApply,
}: Props) {
```

Then find the existing `const onReadyRef = useRef(onReady);` line (around line 125). After the two existing `useRef` lines, add:
```typescript
  const onGradientApplyRef = useRef(onGradientApply);
```

Then find the existing ref-refresh effects (the two `useEffect(() => { onReadyRef... })` style effects around lines 132–133). Add a matching one:
```typescript
  useEffect(() => { onGradientApplyRef.current = onGradientApply; });
```

- [ ] **Step 3: Register mergeGradient in the mount effect**

In the mount effect, find the line `onReadyRef.current?.(engine, brush);` (around line 404). Immediately after it, add:

```typescript
    function mergeGradient(pixels: Uint8Array) {
      const { activeLayerId: aId, onStrokeEnd: ose, onSaveStatusChange: osc } = liveRef.current;
      if (!aId) return;
      const before = layerMgr.serialize(aId);
      layerMgr.loadLayer(aId, pixels, engine.gl);
      ose?.({ layerId: aId, pixels: before });
      autoSave.markDirty(aId);
      osc?.(autoSave.getStatus());
    }
    onGradientApplyRef.current?.(mergeGradient);
```

- [ ] **Step 4: TypeScript check**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx tsc --noEmit
```
Expected: 0 errors.

- [ ] **Step 5: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/chroma-artist-portal/components/CmaCanvas.tsx
git commit -m "feat(cma-canvas): add gradient merge via onGradientApply registration"
```

---

## Task 5: ToolOptionsBar gradient section + tests

**Context:** When `activeTool === 'gradient'`, the toolbar currently shows `— no options —`. It should render `GradientEditor` inline so the user can set gradient colors, angle, and click "Apply Gradient". ToolOptionsBar receives `docWidth`/`docHeight` (for rasterization dimensions) and `onGradientApply` (called with the pixel buffer when the user clicks Apply).

**Files:**
- Modify: `web/chroma-artist-portal/components/editor/ToolOptionsBar.tsx`
- Test: `web/chroma-artist-portal/tests/ToolOptionsBar.test.tsx`

- [ ] **Step 1: Write the failing tests**

Append to `web/chroma-artist-portal/tests/ToolOptionsBar.test.tsx`:

```typescript
describe('ToolOptionsBar gradient tool', () => {
  const bs = {
    size: 30, opacity: 100, hardness: 80, flow: 100,
    tipShape: 'circle' as const, tipAspect: 1.0, tipAngle: 0,
    scatter: 0, spacing: 0.25, angleJitter: 0,
    grainAssetId: null, grainScale: 1.0, grainDepth: 0,
    presetId: null,
  };

  it('renders Apply Gradient button when gradient tool is active', () => {
    render(
      <ToolOptionsBar
        activeTool="gradient"
        brushSettings={bs}
        onBrushChange={vi.fn()}
        docWidth={1000}
        docHeight={1000}
        onGradientApply={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: /apply gradient/i })).toBeInTheDocument();
  });

  it('does not render Apply Gradient button for brush tool', () => {
    render(
      <ToolOptionsBar
        activeTool="brush"
        brushSettings={bs}
        onBrushChange={vi.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: /apply gradient/i })).not.toBeInTheDocument();
  });

  it('does not render Apply Gradient button for fill tool', () => {
    render(
      <ToolOptionsBar
        activeTool="fill"
        brushSettings={bs}
        onBrushChange={vi.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: /apply gradient/i })).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx vitest run tests/ToolOptionsBar.test.tsx
```
Expected: 3 new tests fail (GradientEditor not rendered for gradient tool yet).

- [ ] **Step 3: Add GradientEditor import and new props to ToolOptionsBar**

Open `web/chroma-artist-portal/components/editor/ToolOptionsBar.tsx`.

After the existing import line (`import { BrushPresetPicker, ... }`), add:
```typescript
import { GradientEditor } from './GradientEditor';
```

Update the `Props` interface:
```typescript
interface Props {
  activeTool: Tool;
  brushSettings: BrushSettings;
  onBrushChange: (patch: Partial<BrushSettings>) => void;
  presets?: PresetItem[];
  onGradientApply?: (pixels: Uint8Array) => void;
  docWidth?: number;
  docHeight?: number;
}
```

Update the function destructuring to include the new props:
```typescript
export function ToolOptionsBar({ activeTool, brushSettings, onBrushChange, presets = [], onGradientApply, docWidth, docHeight }: Props) {
```

- [ ] **Step 4: Add gradient section to render**

In the JSX, find the catch-all fallback:
```typescript
      ) : (
        <span className="text-[0.6rem] text-arc-text-3">— no options —</span>
      )}
```
Replace it with:
```typescript
      ) : activeTool === 'gradient' ? (
        <GradientEditor
          width={docWidth ?? 3000}
          height={docHeight ?? 3000}
          onRasterize={onGradientApply ?? (() => {})}
        />
      ) : (
        <span className="text-[0.6rem] text-arc-text-3">— no options —</span>
      )}
```

- [ ] **Step 5: Run all portal tests**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx vitest run
```
Expected: All tests pass (66 existing + 3 new = 69 total).

- [ ] **Step 6: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/chroma-artist-portal/components/editor/ToolOptionsBar.tsx \
        web/chroma-artist-portal/tests/ToolOptionsBar.test.tsx
git commit -m "feat(cma-portal): wire GradientEditor into ToolOptionsBar for gradient tool"
```

---

## Task 6: Wire gradient callback in EditorPage

**Context:** The EditorPage (`app/artist/[docId]/page.tsx`) is where `CmaCanvas` and `ToolOptionsBar` meet. A `mergeGradientRef` ref holds the canvas's `mergeGradient` function (registered via `onGradientApply`). ToolOptionsBar's `onGradientApply` calls through the ref to merge pixels on the active layer.

**Files:**
- Modify: `web/chroma-artist-portal/app/artist/[docId]/page.tsx`

- [ ] **Step 1: Add mergeGradientRef**

In `web/chroma-artist-portal/app/artist/[docId]/page.tsx`, find the existing refs section (around lines 27–30 where `engineRef`, `brushRef`, `isPanningRef` are defined). Add:
```typescript
  const mergeGradientRef = useRef<((p: Uint8Array) => void) | null>(null);
```

- [ ] **Step 2: Wire onGradientApply to CmaCanvas**

Find the `<CmaCanvas ... />` JSX (around line 140). Add the new prop:
```typescript
            onGradientApply={(fn) => { mergeGradientRef.current = fn; }}
```
The full CmaCanvas block should look like:
```typescript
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

- [ ] **Step 3: Wire gradient props to ToolOptionsBar**

Find the `<ToolOptionsBar ... />` JSX (around line 120). Add the three new props:
```typescript
      <ToolOptionsBar
        activeTool={state.activeTool}
        brushSettings={state.brushSettings}
        onBrushChange={state.setBrushSettings}
        onGradientApply={(px) => mergeGradientRef.current?.(px)}
        docWidth={doc.canvas_width_px}
        docHeight={doc.canvas_height_px}
      />
```

- [ ] **Step 4: TypeScript check**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx tsc --noEmit
```
Expected: 0 errors.

- [ ] **Step 5: Run all portal tests**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx vitest run
```
Expected: All 69 tests pass.

- [ ] **Step 6: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/chroma-artist-portal/app/artist/\[docId\]/page.tsx
git commit -m "feat(cma-portal): wire gradient merge ref between CmaCanvas and ToolOptionsBar"
```

---

## Self-Review

**Spec coverage:**

| Spec requirement | Task |
|---|---|
| Fix DEFAULT_BRUSH (4→14 fields) | Task 1 |
| Fix paintDab → BrushDabParams object | Task 1 |
| All Phase 2 brush settings reach GPU (tipAspect, tipAngle, scatter, grainScale, grainDepth) | Task 1 |
| rgbaToHsb utility | Task 2 |
| Eyedropper: gl.readPixels → HSB → onColorPicked | Task 3 |
| Gradient merge: onGradientApply prop + mergeGradient | Task 4 |
| ToolOptionsBar: GradientEditor section for gradient tool | Task 5 |
| EditorPage: wire gradient callback ref | Task 6 |

**Placeholder scan:** No TBDs. Every code block is complete.

**Type consistency:**
- `onGradientApply?: (registerMerge: (pixels: Uint8Array) => void) => void` — same signature in Props (Task 4) and consumed in EditorPage (Task 6) as `(fn) => { mergeGradientRef.current = fn; }`
- `mergeGradientRef.current` typed as `((p: Uint8Array) => void) | null` matches ToolOptionsBar's `onGradientApply?: (pixels: Uint8Array) => void` at the call site
- `rgbaToHsb` returns `[number, number, number]` (h, s, b) — destructured as `[h, s, bv]` in Task 3 eyedropper handler, then passed as `{ h, s, b: bv, a }` to match `HsbColor` shape
- `layerMgr.loadLayer(aId, pixels, engine.gl)` — same call pattern used at line ~166 of CmaCanvas.tsx for text tool: `layerMgr.loadLayer(activeLayerId, newPixels, engine.gl)`
