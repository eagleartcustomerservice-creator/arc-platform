# CMA Phase 5A — Adjustment Layers Design Spec

## Overview

Add non-destructive adjustment layers to the Chroma Master Artist canvas. Adjustment layers sit in the layer stack and transform all composited pixels below them in real time via GPU shaders, matching Photoshop-quality output.

**Supported types:** Levels, Hue/Saturation, Brightness/Contrast, Color Balance, Vibrance, Curves

---

## Architecture

Adjustment layers have **no pixel texture of their own**. During compositing, when `LayerCompositor` encounters a layer with `layerType === 'adjustment'`, it routes the current accumulated FBO through `AdjustmentRenderer.applyGpu()` instead of performing a normal blend pass. Compositing then continues above the adjusted result.

All adjustment math runs on the GPU via GLSL fragment shaders. CPU fallbacks in `AdjustmentRenderer` remain for testing and fallback scenarios.

**Curves** are stored as sparse `CurvePoint[]` control points (max ~10 per channel). Before each GPU pass, these are interpolated to a 256-entry `Float32Array` LUT and uploaded to the shader as a 1D texture uniform.

---

## UI

### Adding an Adjustment Layer

The existing "+" button in the LayersPanel header expands into a two-item submenu:
- **Raster layer** — current behavior
- **Adjustment layer →** — opens a type picker (Levels, Hue/Sat, Brightness/Contrast, Color Balance, Vibrance, Curves)

New adjustment layer is inserted directly above the currently selected layer with default params (identity — no visual change on creation).

### Editing Controls

The right panel gains an **Adjust** tab alongside the existing Layers tab. When the selected layer has `layerType === 'adjustment'`, the panel auto-switches to the Adjust tab.

**AdjustmentPanel** renders the correct controls for the selected type:
- **Levels** — black point, white point, gamma sliders (input + output)
- **Hue/Saturation** — hue (−180→+180), saturation (−100→+100), lightness (−100→+100)
- **Brightness/Contrast** — brightness (−150→+150), contrast (−150→+150)
- **Color Balance** — shadows/midtones/highlights RGB triplets
- **Vibrance** — vibrance (−100→+100), saturation (−100→+100)
- **Curves** — `CurvesEditor` component (see below)

### Curves Editor

Canvas2D interactive spline editor displayed in the Adjust tab when a Curves adjustment is selected.

- Square graph fills panel width (~168px) with luminosity histogram drawn behind the curve grid
- Grid: 4×4 subdivisions; dashed diagonal identity reference line
- Interaction: drag control points to reshape; click empty curve to add point; select point + Delete to remove
- Channel tabs: **RGB** (composite), **R**, **G**, **B** — each channel has independent control points; composite tab affects all channels equally
- Input/Output readout below graph shows values for the hovered/active point
- Reset curve button restores current channel to identity

---

## Component Breakdown

### `web/chroma-engine/src/`

| File | Change |
|------|--------|
| `AdjustmentRenderer.ts` | Implement `applyGpu(gl, inputFbo, outputFbo, type, params)` — compiles and runs the matching shader program |
| `shaders/adjustment/levels.glsl` | **New** — levels shader |
| `shaders/adjustment/hue_sat.glsl` | **New** — hue/saturation shader |
| `shaders/adjustment/brightness_contrast.glsl` | **New** |
| `shaders/adjustment/color_balance.glsl` | **New** |
| `shaders/adjustment/vibrance.glsl` | **New** |
| `shaders/adjustment/curves.glsl` | **New** — samples 1D LUT texture per channel |
| `LayerCompositor.ts` | Detect `layerType === 'adjustment'`; call `AdjustmentRenderer.applyGpu()` on accumulated FBO instead of blend pass |

### `web/chroma-artist-portal/`

| File | Change |
|------|--------|
| `hooks/useEditorState.ts` | Add `adjustmentType?: AdjustmentType` + `adjustmentParams?: Record<string, unknown>` to `Layer` interface; add `addAdjustmentLayer(type, params)` and `updateAdjustmentParams(layerId, params)` actions |
| `components/LayersPanel.tsx` | Expand "+" to submenu with "Raster layer" + "Adjustment layer →" |
| `components/RightPanel.tsx` | Add Adjust tab; auto-switch when selected layer is adjustment type |
| `components/AdjustmentPanel.tsx` | **New** — renders correct controls per adjustment type; delegates to `CurvesEditor` for curves |
| `components/CurvesEditor.tsx` | **New** — Canvas2D spline editor with histogram, channel tabs, LUT output |

---

## Data Flow

1. User picks adjustment type from "+" submenu → `addAdjustmentLayer(type, defaultParams)` → layer inserted above current selection
2. Selecting the layer → RightPanel auto-switches to Adjust tab → AdjustmentPanel renders
3. User adjusts a control → `updateAdjustmentParams(layerId, newParams)` → layer state updated
4. State change triggers `CanvasEngine` → `compositor.draw(layers, ...)` on next frame
5. Compositor walks layers bottom-to-top; hits adjustment layer → `AdjustmentRenderer.applyGpu(gl, currentFbo, scratchFbo, type, params)`
   - For curves: interpolate `CurvePoint[]` → `Float32Array[256]` LUT → upload as 1D texture before shader dispatch
6. Compositing continues above the adjusted result with normal raster layers
7. Final FBO blitted to canvas

---

## Testing

- **GLSL shader unit tests** — render known solid color through each shader with known params; assert expected output pixels (e.g. hue_sat saturation=0 → grayscale; levels with swapped black/white points → inverted)
- **LUT interpolation** — given sparse control points, verify 256-point output at sampled positions; identity curve → `[0, 1, 2, ..., 255]`
- **LayerCompositor integration** — stack `[raster A, adjustment, raster B]`; assert adjustment transforms A's pixels; raster B composites on top of adjusted result unchanged
- **AdjustmentPanel smoke tests** — render with each `adjustmentType`; verify correct controls are present
- **CurvesEditor interaction** — click empty curve adds point; drag moves it; Delete removes it; switching channels preserves each channel's curve independently
- **CPU fallback regression** — existing `AdjustmentRenderer` CPU tests stay green; extend to cover curves identity pass

---

## Out of Scope (Phase 5A)

- Per-layer adjustment masks (clip to specific layer below)
- Blend mode on adjustment layers
- Saving/loading adjustment params in the project file (Phase 5C export work)
- Per-channel histogram in curves (full RGB histogram breakdown)
