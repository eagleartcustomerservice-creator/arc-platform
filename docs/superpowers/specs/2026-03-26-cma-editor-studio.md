# CMA Editor — Full Digital Painting Studio

> **For agentic workers:** Use `superpowers:subagent-driven-development` or `superpowers:executing-plans` to implement this plan task-by-task.

**Goal:** Transform the placeholder CMA editor into a complete digital painting studio: landscape-default New Artwork dialog, full editor chrome (contextual top bar, 10-tool left sidebar, HSB color panel, full layers panel), and a functional round brush that paints on a WebGL2 paint layer with undo/redo.

**Architecture:** Editor state lives in a single `useEditorState` hook (tool, brush settings, color, swatches, layers, undo stack). The WebGL2 `BrushEngine` class manages the paint-layer FBO and dab rendering. All UI components are dumb — they receive state + callbacks as props. The canvas receives `BrushEngine` via ref and handles pointer-to-doc-coordinate conversion itself.

**Tech Stack:** Next.js 14 (App Router), React, TypeScript, WebGL2, Tailwind CSS (`@arc/chroma-engine` workspace package)

---

## File Map

### New files
| File | Responsibility |
|---|---|
| `web/chroma-artist-portal/components/NewArtworkDialog.tsx` | Modal with preset sizes + custom inputs |
| `web/chroma-artist-portal/components/editor/LeftToolbar.tsx` | 10-tool icon bar with keyboard shortcuts |
| `web/chroma-artist-portal/components/editor/ToolOptionsBar.tsx` | Contextual slim bar — shows options for active tool |
| `web/chroma-artist-portal/components/editor/RightPanel.tsx` | Thin wrapper that stacks ColorPanel + LayersPanel |
| `web/chroma-artist-portal/components/editor/ColorPanel.tsx` | HSB wheel + H/S/B/A sliders + hex + swatches |
| `web/chroma-artist-portal/components/editor/LayersPanel.tsx` | Layer stack with blend modes, opacity, visibility, drag-to-reorder |
| `web/chroma-artist-portal/hooks/useEditorState.ts` | Single source of truth for all editor state |
| `web/chroma-engine/src/BrushEngine.ts` | Round-brush dab renderer on a paint-layer FBO |

### Modified files
| File | Change |
|---|---|
| `web/chroma-artist-portal/app/artist/page.tsx` | Trigger `NewArtworkDialog` instead of direct `createDocument` |
| `web/chroma-artist-portal/app/artist/[docId]/page.tsx` | Full studio layout; wire all editor components |
| `web/chroma-artist-portal/components/CmaCanvas.tsx` | Accept `BrushEngine` ref + `editorState`; handle pointer events; composite layers |
| `web/chroma-engine/src/index.ts` | Export `BrushEngine` |

---

## Task 1 — New Artwork Dialog

**Files:**
- Create: `web/chroma-artist-portal/components/NewArtworkDialog.tsx`
- Modify: `web/chroma-artist-portal/app/artist/page.tsx`

### Dialog behaviour
- Triggered by "New Artwork" button; replaces the current inline `createDocument()` call.
- Shows a title input (default "Untitled Artwork") and preset size grid.
- Presets (landscape-first order):

| Label | Width px | Height px | DPI |
|---|---|---|---|
| Landscape 16×12" 300dpi | 4800 | 3600 | 300 |
| Landscape 24×18" 300dpi | 7200 | 5400 | 300 |
| Portrait 12×16" 300dpi | 3600 | 4800 | 300 |
| Square 12×12" 300dpi | 3600 | 3600 | 300 |
| Custom | editable | editable | editable |

- First preset is selected by default (Landscape 16×12").
- Custom preset shows three number inputs (width px, height px, DPI).
- "Create" calls `api.cma.createDocument` then navigates to `/artist/${doc.doc_id}`.
- "Cancel" closes without navigating.
- Loading spinner on Create button while request is in-flight.

### Test
```typescript
// Verify default preset is landscape
const { getByText } = render(<NewArtworkDialog open onClose={() => {}} onCreated={() => {}} />);
expect(getByText('4800 × 3600')).toBeInTheDocument();
```

---

## Task 2 — `useEditorState` Hook

**Files:**
- Create: `web/chroma-artist-portal/hooks/useEditorState.ts`

### Types
```typescript
export type Tool =
  | 'brush' | 'eraser' | 'move' | 'eyedropper'
  | 'fill'  | 'marquee' | 'lasso' | 'rect' | 'text' | 'crop';

export interface BrushSettings {
  size: number;       // 1–500 px
  opacity: number;    // 0–100
  hardness: number;   // 0–100
  flow: number;       // 0–100
}

export interface HsbColor {
  h: number;  // 0–360
  s: number;  // 0–100
  b: number;  // 0–100
  a: number;  // 0–100
}

export type BlendMode =
  | 'normal' | 'multiply' | 'screen' | 'overlay'
  | 'soft-light' | 'hard-light' | 'color-dodge' | 'color-burn'
  | 'darken' | 'lighten' | 'difference' | 'exclusion';

export interface Layer {
  id: string;
  name: string;
  opacity: number;    // 0–100
  blendMode: BlendMode;
  visible: boolean;
}

export interface UndoEntry {
  layerId: string;
  pixels: Uint8Array;   // full RGBA snapshot of that layer's paint FBO
}
```

### State shape
```typescript
interface EditorState {
  activeTool: Tool;
  brushSettings: BrushSettings;
  foregroundColor: HsbColor;
  swatches: string[];       // hex strings, max 32, persisted to localStorage
  layers: Layer[];          // index 0 = bottom
  activeLayerId: string;
  undoStack: UndoEntry[];   // max 50; note: each entry is docW×docH×4 bytes. At the default landscape preset (4800×3600) each snapshot is ~66 MB — 50 entries ≈ 3.3 GB. The undo stack should be capped at 20 entries when docWidth × docHeight > 4_000_000 pixels (i.e. anything above ~2000×2000).
  redoStack: UndoEntry[];
}
```

### Actions exposed by the hook
`setActiveTool`, `setBrushSettings`, `setForegroundColor`, `addSwatch`, `removeSwatch`,
`addLayer`, `deleteLayer`, `setActiveLayerId`, `reorderLayer(id, newIndex)`, `setLayerOpacity`, `setLayerBlendMode`,
`toggleLayerVisibility`, `renameLayer`, `pushUndo(entry)`, `undo(): UndoEntry | null`, `redo(): UndoEntry | null`

### Initial state
- `activeTool`: `'brush'`
- `brushSettings`: `{ size: 30, opacity: 100, hardness: 80, flow: 100 }`
- `foregroundColor`: `{ h: 0, s: 0, b: 0, a: 100 }` (black)
- `swatches`: 8 defaults — black, white, and 6 hues
- `layers`: one layer `{ id: 'layer-1', name: 'Layer 1', opacity: 100, blendMode: 'normal', visible: true }`
- `activeLayerId`: `'layer-1'`

### Tests (pure logic — no rendering)
```typescript
it('undo returns null when stack empty', () => {
  const { result } = renderHook(() => useEditorState());
  expect(result.current.undo()).toBeNull();
});

it('pushUndo then undo restores entry', () => {
  const { result } = renderHook(() => useEditorState());
  const entry: UndoEntry = { layerId: 'layer-1', pixels: new Uint8Array(4) };
  act(() => result.current.pushUndo(entry));
  const restored = act(() => result.current.undo());
  expect(restored).toEqual(entry);
});

it('undo stack capped at 50 for small docs, 20 for docs > 4M pixels', () => {
  // push 51 entries on a small doc, verify stack.length === 50
  // push 21 entries on a 4800×3600 doc, verify stack.length === 20
});
```

---

## Task 3 — Left Toolbar

**Files:**
- Create: `web/chroma-artist-portal/components/editor/LeftToolbar.tsx`

### Layout
- Vertical strip, 48px wide, full editor height, `bg-arc-bg-1 border-r border-arc-border-1`.
- 10 icon buttons (32×32), centered, 4px gap.
- Active tool: `bg-[#67e8f9]/15 border border-[#67e8f9]/50` ring, icon in `#67e8f9`.
- Inactive: `text-arc-text-3 hover:bg-arc-bg-2 hover:text-arc-text-1`.
- Each button has `title="Tool Name (Key)"` for native tooltip.

### Tools and SVG icons
| Tool | Key | Icon description |
|---|---|---|
| Brush | B | Angled paintbrush |
| Eraser | E | Rectangle eraser shape |
| Move | V | Four-directional arrow |
| Eyedropper | I | Dropper with drop |
| Fill | G | Paint bucket tipping |
| Marquee | M | Dashed rectangle |
| Lasso | L | Freehand lasso loop |
| Rectangle | R | Hollow rectangle |
| Text | T | Letter T |
| Crop | C | Overlapping L-shapes |

All icons are inline SVG (`24×24` viewBox, `stroke="currentColor"`, `strokeWidth={1.5}`).

### Keyboard shortcuts
- `useEffect` on `keydown` (when no input is focused): map B/E/V/I/G/M/L/R/T/C → `setActiveTool`.
- Space: set a module-level `isPanningRef` (a `React.MutableRefObject<boolean>`) to `true` on keydown, `false` on keyup. This ref is created in the editor page (`const isPanningRef = useRef(false)`) and passed to both `LeftToolbar` (to set it) and `CmaCanvas` (to read it during pointer events). It does **not** go through `useEditorState` — it's a performance-sensitive hot path that bypasses React renders.
- `[` / `]`: decrease / increase `brushSettings.size` by 5px (clamped to 1–500). Implemented in `LeftToolbar`'s `keydown` handler by calling `onBrushSizeChange` prop.

### Props
```typescript
interface LeftToolbarProps {
  activeTool: Tool;
  onToolChange: (tool: Tool) => void;
  onBrushSizeChange: (delta: number) => void;   // called with ±5
  isPanningRef: React.MutableRefObject<boolean>; // set true/false on Space
}
```

---

## Task 4 — Tool Options Bar

**Files:**
- Create: `web/chroma-artist-portal/components/editor/ToolOptionsBar.tsx`

### Layout
- Slim bar, 36px tall, full width, below the menubar.
- `bg-arc-bg-1 border-b border-arc-border-1 px-4 flex items-center gap-6`.
- Renders different content per `activeTool`.

### Brush / Eraser options
Four inline controls:
1. **Size** — label + horizontal slider (1–500, step 1) + numeric readout `"30px"`
2. **Opacity** — slider 0–100 + readout `"100%"`
3. **Hardness** — slider 0–100 + readout `"80%"`
4. **Flow** — slider 0–100 + readout `"100%"`

Slider track: `bg-arc-bg-2`, thumb: `accent-[#67e8f9]`. Label: `text-[0.65rem] text-arc-text-3 uppercase tracking-wide`.

### Other tools
- Move: "Snap to grid" checkbox (unimplemented, greyed-out for now).
- Marquee/Lasso: "Feather" slider 0–100px (renders but unimplemented).
- All others: Empty bar with `<span className="text-[0.65rem] text-arc-text-3">— no options —</span>`.

### Props
```typescript
interface ToolOptionsBarProps {
  activeTool: Tool;
  brushSettings: BrushSettings;
  onBrushChange: (patch: Partial<BrushSettings>) => void;
}
```

---

## Task 5 — Color Panel

**Files:**
- Create: `web/chroma-artist-portal/components/editor/ColorPanel.tsx`

### Sections (top to bottom)
1. **HSB Wheel** — `<canvas>` element, 160×160px.
   - Outer ring: hue (conic gradient drawn via 2D canvas API).
   - Inner square: saturation (x) × brightness (y) for current hue.
   - Dragging the ring changes H; dragging the inner square changes S+B.
   - White dot cursor on the active position.

2. **H / S / B / A Sliders** — four rows.
   - Label left (7px uppercase), gradient `<input type="range">` center, numeric readout right.
   - H track: `linear-gradient` full hue spectrum.
   - S track: grey → current hue at full sat.
   - B track: black → current hue at full brightness.
   - A track: transparent → current color opaque.

3. **Hex input** — `<input type="text">` showing `#RRGGBB`. Updates color on blur or Enter. Shows current color chip left of input.

4. **Swatches** — 8-per-row grid of 20×20px squares.
   - Click: set foreground color to that swatch.
   - `+` button: save current foreground color as new swatch.
   - Right-click on swatch: delete it.
   - Max 32 swatches. Persisted to `localStorage` key `arc-cma-swatches`.

### Helper: HSB ↔ RGB conversion
Pure functions in the same file (not exported):
```typescript
function hsbToRgb(h: number, s: number, b: number): [number, number, number]
function rgbToHsb(r: number, g: number, b: number): [number, number, number]
function hsbToHex(h: number, s: number, b: number): string
function hexToHsb(hex: string): [number, number, number]
```

### Props
```typescript
interface ColorPanelProps {
  color: HsbColor;
  swatches: string[];
  onChange: (color: HsbColor) => void;
  onAddSwatch: () => void;
  onRemoveSwatch: (index: number) => void;
}
```

---

## Task 6 — Layers Panel

**Files:**
- Create: `web/chroma-artist-portal/components/editor/LayersPanel.tsx`

### Layout
- Header row: "LAYERS" label + "+" add button (right-aligned).
- List of layer rows, top = topmost in the paint stack.
- Selected layer row: `bg-[#67e8f9]/10 border border-[#67e8f9]/20`.

### Layer row (each)
```
[ 👁 ] [ thumbnail 32×32 ] [ Name (dbl-click to edit) ]  [ opacity% ]
                            [ blend mode dropdown           ▼          ]
```
- **Eye icon**: toggle `layer.visible`. Greyed when hidden.
- **Thumbnail**: 32×32 `<canvas>` showing layer content. In this implementation there is one shared paint FBO, so all layer thumbnails draw from the single `brushEngine.getTexture()` — `getLayerTexture(id)` always returns the same texture regardless of `id`. All thumbnails will look identical. This is expected and intentional; per-layer textures are a follow-on task. Checkerboard for transparency.
- **Name**: `<span>` normally; becomes `<input>` on double-click, saves on blur/Enter.
- **Opacity**: compact number input (3 chars wide) `0`–`100`.
- **Blend mode**: `<select>` with all 12 blend modes. Labels are human-readable ("Multiply", "Screen", etc.).
- **Delete**: trash icon button shown on hover for selected row only. Disabled if only one layer.
- **Drag to reorder**: `draggable` row with `onDragOver` + `onDrop` logic (no library).

### Props
```typescript
interface LayersPanelProps {
  layers: Layer[];
  activeLayerId: string;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onDelete: (id: string) => void;
  onReorder: (id: string, newIndex: number) => void;
  onOpacityChange: (id: string, opacity: number) => void;
  onBlendModeChange: (id: string, mode: BlendMode) => void;
  onVisibilityToggle: (id: string) => void;
  onRename: (id: string, name: string) => void;
  getLayerTexture: (id: string) => WebGLTexture | null; // for thumbnails
}
```

---

## Task 7 — BrushEngine (WebGL2)

**Files:**
- Create: `web/chroma-engine/src/BrushEngine.ts`
- Modify: `web/chroma-engine/src/index.ts`

`BrushEngine` is built on top of the existing `EngineCore` class (`web/chroma-engine/src/EngineCore.ts`). Key `EngineCore` API used: `engine.gl` (WebGL2 context), `engine.createProgram(vert, frag)`, `engine.createFBO(w, h)`, `engine.destroyFBO(fbo)`. The quad VAO used by `drawWithViewport` is internal to `EngineCore` — `BrushEngine` creates its own fullscreen quad for dab rendering.

### Class API
```typescript
export class BrushEngine {
  constructor(engine: EngineCore, docWidth: number, docHeight: number)

  // Painting
  beginStroke(): void
  addDab(docX: number, docY: number, radius: number, hardness: number, color: [r:number, g:number, b:number, a:number], flow: number, isEraser?: boolean): void
  endStroke(): Uint8Array   // returns full RGBA snapshot of paint layer (docW × docH × 4)

  // Compositing
  getTexture(): WebGLTexture  // the paint layer texture (for render loop to draw)

  // Undo
  restoreSnapshot(pixels: Uint8Array): void

  // Cleanup
  destroy(): void
}
```

### Dab vertex shader
Full-screen quad (reuses EngineCore's quad VAO). Passes NDC position and screen-to-dab UV.

### Dab fragment shader
```glsl
#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;

uniform vec2  u_dabCenter;   // dab center in 0..1 texture UV space
uniform float u_radius;      // dab radius in texture UV space
uniform float u_hardness;    // 0=soft, 1=hard
uniform vec4  u_color;       // RGBA premultiplied
uniform float u_flow;        // 0..1

void main() {
  float d = distance(v_texCoord, u_dabCenter);
  float edge = u_radius;
  float soft = edge * (1.0 - u_hardness);
  float alpha = 1.0 - smoothstep(edge - soft, edge, d);
  alpha *= u_flow;
  fragColor = vec4(u_color.rgb * alpha, alpha);
}
```

Render target for dabs: `paintFBO`. Two blend modes depending on the active tool:

- **Brush**: `gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)` — premultiplied alpha over (adds paint).
- **Eraser**: `gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA)` — destination-out (cuts alpha from paint layer, revealing background through).

`BrushEngine.addDab` accepts an `isEraser: boolean` parameter to switch blend modes. The dab shader is the same for both; only the blend equation differs.

### Dab interpolation (inside `addDab`)
Interpolate dabs along the stroke at spacing = `radius * 0.25` to prevent gaps at fast strokes. Track `lastDabPos` internally.

### Snapshot
`endStroke()` reads back the FBO with `gl.readPixels` and returns a `Uint8Array`. This is passed to `useEditorState.pushUndo`.

### `restoreSnapshot`
Uploads the pixels back to `paintFBO`'s texture via `gl.texImage2D`.

---

## Task 8 — Canvas Integration

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx`

### New props
```typescript
interface CmaCanvasProps {
  docWidth: number;
  docHeight: number;
  activeTool: Tool;
  brushSettings: BrushSettings;
  foregroundColor: HsbColor;
  isPanningRef: React.MutableRefObject<boolean>;
  onReady?: (engine: EngineCore, brush: BrushEngine) => void;
  onStrokeEnd?: (entry: UndoEntry) => void;   // called with snapshot after each stroke
  onColorPicked?: (color: HsbColor) => void;  // called when eyedropper samples a pixel
  layers: Layer[];
  activeLayerId: string;
}
```

### Pointer event handling
```typescript
canvas.addEventListener('pointerdown', onDown);
canvas.addEventListener('pointermove', onMove);
canvas.addEventListener('pointerup', onUp);
canvas.setPointerCapture(e.pointerId);  // in onDown
```

- `activeTool === 'brush'` or `'eraser'`: call `brushEngine.beginStroke()` on down, `addDab` on move (with `screenToDoc`), `endStroke()` on up → `onStrokeEnd`.
- `activeTool === 'move'` or Space held: delegate to `ViewportController` (already handles pan).
- `activeTool === 'eyedropper'`: `readPixel` from paint FBO at doc coords on click → call `onColorPicked` (add to props).

### Render loop
```typescript
gl.clear(COLOR_BUFFER_BIT);
engine.drawCheckerboard();
// Two-layer composite: white background + single paint layer.
// TODO(follow-on): multi-layer GPU compositing with blend modes.
engine.drawWithViewport(whiteTex.texture, docWidth, docHeight);
engine.drawWithViewport(brushEngine.getTexture(), docWidth, docHeight);
```

Note: Full multi-layer blend mode compositing in WebGL2 is complex. **For this implementation**, only the active paint layer is rendered with Normal blend on top of the white background. Other blend modes update the layer metadata but full GPU compositing is a follow-on task. Blend modes are implemented via CSS `mix-blend-mode` for layer thumbnails only.

### Cursor overlay
A `<div>` overlay (position absolute, pointer-events-none) renders the brush cursor as a circle using CSS `border-radius`. Size = `brushSettings.size * viewport.zoom` CSS px. Follows mouse position. Hidden when tool is not brush/eraser.

---

## Task 9 — Editor Page Assembly

**Files:**
- Modify: `web/chroma-artist-portal/app/artist/[docId]/page.tsx`

### Layout structure
```
<div className="flex flex-col h-screen overflow-hidden">
  {/* Menubar — unchanged */}
  <MenuBar doc={doc} onBack={() => router.push('/artist')} />

  {/* Tool options bar */}
  <ToolOptionsBar activeTool={state.activeTool} brushSettings={state.brushSettings} onBrushChange={...} />

  {/* Studio body */}
  <div className="flex flex-1 overflow-hidden">
    <LeftToolbar
      activeTool={state.activeTool}
      onToolChange={state.setActiveTool}
      onBrushSizeChange={(delta) => state.setBrushSettings({ ...state.brushSettings, size: Math.max(1, Math.min(500, state.brushSettings.size + delta)) })}
      isPanningRef={isPanningRef}
    />

    {/* Canvas */}
    <div className="flex-1 bg-[#1a1a1a] overflow-hidden relative">
      <CmaCanvas
        docWidth={doc.canvas_width_px}
        docHeight={doc.canvas_height_px}
        activeTool={state.activeTool}
        brushSettings={state.brushSettings}
        foregroundColor={state.foregroundColor}
        isPanningRef={isPanningRef}
        layers={state.layers}
        activeLayerId={state.activeLayerId}
        onStrokeEnd={(entry) => state.pushUndo(entry)}
        onColorPicked={(color) => state.setForegroundColor(color)}
        onReady={(engine, brush) => { engineRef.current = engine; brushRef.current = brush; }}
      />
    </div>

    {/* Right panel */}
    <RightPanel
      color={state.foregroundColor}
      swatches={state.swatches}
      onColorChange={state.setForegroundColor}
      onAddSwatch={state.addSwatch}
      onRemoveSwatch={state.removeSwatch}
      layers={state.layers}
      activeLayerId={state.activeLayerId}
      onLayerSelect={state.setActiveLayerId}
      onLayerAdd={state.addLayer}
      onLayerDelete={state.deleteLayer}
      onLayerReorder={state.reorderLayer}
      onLayerOpacity={state.setLayerOpacity}
      onLayerBlendMode={state.setLayerBlendMode}
      onLayerVisibility={state.toggleLayerVisibility}
      onLayerRename={state.renameLayer}
      getLayerTexture={(id) => brushRef.current?.getTexture() ?? null}
    />
  </div>
</div>
```

### Undo/redo keyboard shortcuts
`useEffect` on `keydown`:
- `Ctrl+Z` / `Cmd+Z`: `state.undo()` → `brushRef.current?.restoreSnapshot(entry.pixels)`
- `Ctrl+Shift+Z` / `Cmd+Shift+Z`: `state.redo()` → same

---

## Task 10 — Right Panel Wrapper

**Files:**
- Create: `web/chroma-artist-portal/components/editor/RightPanel.tsx`

### Props
`RightPanel` accepts the union of all `ColorPanelProps` and `LayersPanelProps` fields — it is a pure pass-through wrapper that renders both sub-panels and forwards props down. No logic lives in RightPanel itself.

### Layout
- `w-64 bg-arc-bg-1 border-l border-arc-border-1 flex flex-col overflow-hidden`
- Top half (`flex-1 overflow-y-auto border-b border-arc-border-1`): `<ColorPanel />`
- Bottom half (`h-64 overflow-y-auto`): `<LayersPanel />`
- Both sections have a sticky header label (`px-3 py-2 text-[0.65rem] font-semibold text-arc-text-2 uppercase tracking-wide`).

---

## Keyboard Shortcut Reference

| Key | Action |
|---|---|
| B | Brush tool |
| E | Eraser tool |
| V | Move tool |
| I | Eyedropper |
| G | Fill |
| M | Marquee select |
| L | Lasso |
| R | Rectangle |
| T | Text |
| C | Crop |
| Space (hold) | Temporary pan |
| `[` | Decrease brush size by 5px |
| `]` | Increase brush size by 5px |
| Ctrl/Cmd+Z | Undo |
| Ctrl/Cmd+Shift+Z | Redo |

---

## Out of Scope (follow-on)

- GPU blend mode compositing for multi-layer (Multiply, Screen, etc.)
- Functional Fill, Lasso, Text, Crop, Rectangle, Marquee tools (present in UI, no-op on click)
- Brush presets / library
- Layer masks
- Export / save to server
