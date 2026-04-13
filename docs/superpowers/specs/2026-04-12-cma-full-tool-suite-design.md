# CMA Full Tool Suite — Design Spec

**Date:** 2026-04-12  
**Goal:** Bring Chroma Master Artist to Adobe Illustrator + Procreate parity with a complete brush studio, rich preset library, pen/bezier tool, preset geometry, pathfinder ops, smudge, symmetry, free transform, and clipping masks.

---

## Phase Overview

Five phases, two parallel tracks:

| Phase | Track | Deliverable |
|-------|-------|-------------|
| 6A | Brush | Brush Studio tab + full preset library (7 categories, ~50 presets) |
| 6B | Brush | Smudge tool + symmetry/mirror |
| 6C | Vector | Pen/bezier tool + direct-selection anchor editing |
| 6D | Vector | Geometry preset picker + Pathfinder boolean ops |
| 7  | Both  | Free transform + clipping masks + 12 additional textures |

6A and 6C are independent — agents can execute them in parallel. 6B depends on 6A (uses brush engine). 6D depends on 6C (uses vector objects).

---

## Architecture

### New Files

```
web/chroma-engine/src/presets/brushes.ts
web/chroma-engine/src/presets/geometry.ts
web/chroma-artist-portal/components/editor/BrushStudioPanel.tsx
web/chroma-artist-portal/components/editor/BrushLibraryPanel.tsx
web/chroma-artist-portal/components/editor/GeometryPickerPanel.tsx
web/chroma-artist-portal/components/editor/SymmetryOverlay.tsx
```

### Modified Files

```
web/chroma-engine/src/BrushEngine.ts            — wetMix sampling, bristle sub-dabs
web/chroma-engine/src/VectorRenderer.ts         — bezier path rendering from segment data
web/chroma-engine/src/index.ts                  — export new preset types
web/chroma-artist-portal/hooks/useEditorState.ts
web/chroma-artist-portal/components/editor/RightPanel.tsx
web/chroma-artist-portal/components/editor/LeftToolbar.tsx
web/chroma-artist-portal/components/CmaCanvas.tsx
```

---

## Phase 6A: Brush Studio + Library

### Right Panel — "Brush" Tab

`RightPanel` gains a third tab: **Layers | Brush | Adjust**

When `activeTool === 'brush' || activeTool === 'eraser'`, the Brush tab auto-activates (same pattern as the Adjust tab auto-activating when an adjustment layer is selected).

### BrushStudioPanel

Controls wired to `BrushSettings` in `useEditorState`:

| Control | Type | Range | Maps to |
|---------|------|-------|---------|
| Tip Shape | selector | circle / ellipse / flat / bristle / scatter | `tipShape` |
| Size | slider | 1–500 px | `size` |
| Opacity | slider | 0–100 | `opacity` |
| Hardness | slider | 0–100 | `hardness` |
| Flow | slider | 0–100 | `flow` |
| Scatter | slider | 0–50 | `scatter` |
| Spacing | slider | 5–100 | `spacing` |
| Angle | slider | 0–360 | `tipAngle` |
| Aspect | slider | 10–100 | `tipAspect` |
| Angle Jitter | slider | 0–180 | `angleJitter` |
| Size Jitter | slider | 0–100 | `sizeJitter` |
| Opacity Jitter | slider | 0–100 | `opacityJitter` |
| Wet Mix | slider | 0–100 | `wetMix` |
| Streamline | slider | 0–100 | `streamline` |
| Bristle Count | slider | 0–20 | `bristleCount` |
| Grain | asset picker | null or grain asset | `grainAssetId` |
| Grain Scale | slider | 10–500 | `grainScale` |
| Grain Depth | slider | 0–100 | `grainDepth` |

### BrushLibraryPanel

- Category list on the left, preset list on the right
- Search input filters across all categories
- Clicking a preset applies all its `params` to `BrushSettings` and sets `presetId`
- Active preset highlighted; editing any slider clears `presetId` (marks as customized)

### Brush Preset Categories and Counts

| Category | Count | Representative presets |
|----------|-------|----------------------|
| Inking | 6 | Studio Pen, Technical Pen, Syrup, Fineliner, Brush Pen, Gel Pen |
| Painting | 7 | Round Brush, Flat Brush, Fan Brush, Filbert, Bristle Round, Bristle Flat, Palette Knife |
| Watercolor | 6 | Wet Wash, Dry Brush, Blooming, Granulating, Wet Edge, Lifting |
| Charcoal & Chalk | 6 | Soft Charcoal, Hard Charcoal, White Chalk, Pastel, Conte Crayon, Smudge Stick |
| Gouache & Oils | 5 | Gouache Thick, Gouache Wash, Oil Loaded, Oil Dry, Impasto |
| Texture & Special | 7 | Spatter, Sponge, Stipple, Spray, Star Scatter, Noise, Crackle |
| Calligraphy | 5 | Flat Calligraphy, Monoline, Script Brush, Marker Broad, Marker Fine |

All presets stored as `BrushPreset[]` exported from `chroma-engine/src/presets/brushes.ts`.

### Engine Changes — Wet Mix

`BrushDabParams` gains `wetMix?: number` (0–1).

When `wetMix > 0`, before rendering each dab `BrushEngine` reads a small region from the composite FBO at the dab center using `gl.readPixels`, averages to a single color, then blends with foreground:

```
finalColor = mix(foregroundColor, sampledColor, wetMix)
```

`wetMix === 0` takes the existing code path unchanged (no `readPixels` overhead).

### Engine Changes — Streamline

Input stabilization applied in `CmaCanvas` before dabs reach `BrushEngine`. Uses exponential moving average on pointer positions:

```
smoothedX = smoothedX + (1 - streamline) * (rawX - smoothedX)
smoothedY = smoothedY + (1 - streamline) * (rawY - smoothedY)
```

`streamline === 0` → raw pointer (current behavior). `streamline === 1` → fully frozen (clamp to 0.95 max).

### Engine Changes — Bristle

When `tipShape === 'bristle'`, `BrushEngine` renders `bristleCount` sub-dabs per stroke point, each offset radially from center by a small random amount, with individual opacity variation. Implemented in a loop within the existing dab rendering path.

### Type Changes

`BrushSettings` adds:
```ts
streamline: number;      // 0–1
wetMix: number;          // 0–1
bristleCount: number;    // 0–20 (0 = single dab)
sizeJitter: number;      // 0–100
opacityJitter: number;   // 0–100
```

---

## Phase 6B: Smudge Tool + Symmetry

### Smudge Tool

Added to `Tool` union as `'smudge'` (keyboard: `u`).

**Behavior:**
1. On pointer down: sample a `radiusPx`-sized patch from the composite FBO at cursor center into a persistent `smudgeBuffer: ImageData`
2. On pointer move: draw the smudge buffer shifted by the movement delta (direction vector normalized × smudge strength) onto the paint layer using alpha compositing; re-sample the new cursor region to update `smudgeBuffer`
3. Strength controlled by the `opacity` slider (0–100, repurposed label: "Strength")
4. `radiusPx` controlled by the `size` slider

Implemented as a new code path in `CmaCanvas` pointer handlers; does not go through `BrushEngine` (pixel-level CPU op via Canvas2D on an offscreen canvas, composited back to the paint FBO).

### Symmetry

`useEditorState` gains:
```ts
symmetryMode: 'none' | 'horizontal' | 'vertical' | 'both' | 'radial-4' | 'radial-8';
```

**`SymmetryOverlay`:** Canvas2D overlay (pointer-events: none, same size as main canvas) renders dashed axis lines at the center of the document. Color: `rgba(103, 232, 249, 0.4)`.

**Mirror logic in `CmaCanvas`:** For each pointer event, compute mirror coordinates for the active mode and dispatch additional dabs:

| Mode | Mirrors |
|------|---------|
| horizontal | reflect Y across horizontal center |
| vertical | reflect X across vertical center |
| both | reflect across both axes (3 additional dabs) |
| radial-4 | 4-way rotational symmetry (3 additional dabs) |
| radial-8 | 8-way rotational symmetry (7 additional dabs) |

Symmetry UI: small popover button in `ToolOptionsBar` when brush/smudge/eraser is active.

---

## Phase 6C: Pen Tool + Anchor Editing

### New Tools

`Tool` union gains: `'pen'` (key: `p`), `'direct-selection'` (key: `a`)

Both added to `LeftToolbar`.

### Bezier Path Data

`VectorObject.props` for `type === 'path'` gains:
```ts
segments: Array<{
  anchor: [number, number];
  handleIn: [number, number];   // control point arriving at anchor
  handleOut: [number, number];  // control point leaving anchor
}>;
closed: boolean;
```

Handles stored in absolute document coordinates. For sharp corners, `handleIn === handleOut === anchor`.

### Pen Tool Interactions

| Gesture | Result |
|---------|--------|
| Click | Place anchor (sharp corner) |
| Click + drag | Place anchor, pull handles symmetrically |
| Hover first anchor of open path | Show close-path cursor |
| Click first anchor | Close path, finalize `VectorObject` |
| `Escape` | Finalize as open path, return to previous tool |
| `Delete` / `Backspace` | Remove last placed anchor |

In-progress path renders in `CmaCanvas` as a Canvas2D overlay: dashed stroke, white squares at anchors (6px), cyan circles at handle endpoints (4px), dotted lines from anchor to handles.

On finalize: path becomes a `VectorObject` added to vector layer via existing vector object state in `useEditorState`.

### Direct Selection Tool

| Gesture | Result |
|---------|--------|
| Click empty area | Deselect all |
| Click path stroke | Select path, show all anchors |
| Click anchor square | Select that anchor, show its two handles |
| Drag anchor | Move anchor, recompute path |
| Drag handle circle | Adjust curve on that side only |
| `Alt` + drag handle | Break handle symmetry (sharp corner one side) |

Selected anchor: filled cyan square. Unselected anchors: hollow white squares. Handles: hollow cyan circles connected by dotted lines.

### VectorRenderer Changes

`renderObject` for `type === 'path'` currently uses `props.d` (raw SVG path string). Extended to also accept `props.segments` + `props.closed` and build the path via `ctx.bezierCurveTo` from segment data.

---

## Phase 6D: Geometry Presets + Pathfinder

### Geometry Preset Library

**Trigger:** `shapes` button added to `LeftToolbar` below the `rect` tool (keyboard: `shift+S`). Opens `GeometryPickerPanel` as a floating panel anchored to the toolbar.

**`GeometryPickerPanel`:**
- Category tabs across top: Basic | Stars | Arrows | Speech | Organic | Frames | UI
- Grid of shape thumbnails (SVG rendered at 48×48px)
- Click preset → closes panel, enters one-shot placement mode
- In placement mode: shape ghost follows cursor, click to drop at that point

**Placement:** Dropped shape becomes a `VectorObject` at click position, centered, at `defaultWidth × defaultHeight`. Immediately selectable with the move tool.

**Geometry preset shape:**
```ts
interface GeometryPreset {
  id: string;
  name: string;
  category: 'basic' | 'stars' | 'arrows' | 'speech' | 'organic' | 'frames' | 'ui';
  svgPath: string;     // normalized 0–100 viewBox
  defaultWidth: number;
  defaultHeight: number;
}
```

All presets exported from `chroma-engine/src/presets/geometry.ts`.

### Geometry Categories and Representative Shapes

| Category | Shapes |
|----------|--------|
| Basic | Rectangle, Rounded Rect, Ellipse, Triangle, Diamond, Pentagon, Hexagon, Octagon |
| Stars & Badges | 3–6pt Star, 8pt Star, Burst, Shield, Badge, Seal |
| Arrows | Right Arrow, Left Arrow, Double Arrow, Chevron, Curved Arrow, Arrow Block |
| Speech Bubbles | Rounded Speech, Angular Speech, Thought Cloud, Shout Burst, Caption Box |
| Organic & Botanical | Leaf, Petal, Teardrop, Cloud, Wave, Flame, Splat |
| Frames & Grids | Photo Frame, Ornate Border, Grid 3×3, Rule of Thirds, Crosshatch, Divider |
| UI / Symbols | Play, Check, X, Plus, Heart, Lock, Home, Search, Star (filled) |

### Pathfinder Operations

**Trigger:** Pathfinder panel section added to `RightPanel` when 2+ vector objects are selected (appears at bottom of Layers tab). Buttons: Unite, Subtract, Intersect, Exclude.

**Implementation:** Uses `paper.js` `PathItem` boolean methods. Selected objects' SVG path data is fed to paper.js, result path replaces the selected objects with a single new `VectorObject` of type `'path'`. The operation is pushed onto the undo stack before execution.

**Dependency:** `paper` npm package added to `web/chroma-engine/package.json`.

---

## Phase 7: Free Transform + Clipping Masks + Additional Textures

### Free Transform

Activated via `Cmd+T` / `Ctrl+T` on the active layer or an active selection. Shows an 8-handle bounding box overlay in `CmaCanvas`:
- Corner handles: scale proportionally (`Shift` = free scale)
- Edge handles: scale on one axis
- Outside corner drag: rotate
- `Enter` / double-click: commit; `Escape`: cancel

Transform applied by reading the layer's raster pixels, applying a 2D affine transform via Canvas2D `setTransform`, and writing back. Warp (grid distortion) deferred to a follow-up phase.

### Clipping Masks

`Layer` gains `clipToBelow?: boolean`.

`LayerCompositor.draw()`: when a layer has `clipToBelow === true`, applies the `destination-in` composite operation using the layer below's FBO as the mask source before blending into the output FBO.

UI: right-click layer in `LayersPanel` → "Create Clipping Mask" / "Release Clipping Mask". Clipping layers shown indented with a downward arrow indicator in the layers list.

### Additional Textures (12 new)

Added to `web/chroma-artist-portal/public/builtin/textures/`:

```
texture_watercolor_cold.png      texture_watercolor_hot.png
texture_newsprint.png            texture_kraft_paper.png
texture_concrete.png             texture_wood_grain.png
texture_fabric_cotton.png        texture_fabric_linen_fine.png
texture_stone_marble.png         texture_metal_brushed.png
texture_leather.png              texture_burlap.png
```

All 256×256px, 8-bit RGBA, same format as existing grain textures. Referenced in `TexturePicker` alongside existing grains.

---

## Testing

Each phase follows the project's TDD pattern (Vitest for frontend, `node:test` for backend):

- **6A:** `BrushStudioPanel.test.tsx`, `BrushLibraryPanel.test.tsx`, updated `BrushEngine.test.ts` (wetMix, bristle), `useEditorState.brush.test.ts`
- **6B:** `SymmetryOverlay.test.tsx`, `useEditorState.symmetry.test.ts`, smudge test via headless canvas mock
- **6C:** `VectorRenderer.bezier.test.ts`, `useEditorState.pen.test.ts` (anchor add/close/escape)
- **6D:** `GeometryPickerPanel.test.tsx`, `geometry.presets.test.ts` (all presets have valid svgPath), pathfinder tested via paper.js path equality assertions
- **7:** `LayerCompositor.clipping.test.ts`, transform matrix tests

---

## Dependencies Added

| Package | Phase | Purpose |
|---------|-------|---------|
| `paper` | 6D | Bezier boolean path operations (Pathfinder) |

No other new dependencies. `paper` is imported only in the pathfinder operation code (tree-shakeable).
