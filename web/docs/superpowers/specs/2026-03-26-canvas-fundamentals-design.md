# Canvas Fundamentals Design Spec

**Date:** 2026-03-26
**Project:** CMA Editor — chroma-artist-portal
**Status:** Approved

---

## Goal

Make the CMA editor a functional painting tool: replace the broken single-texture canvas with a real per-layer GPU compositing system, implement all 12 blend modes, and auto-save work to the server so nothing is lost on page refresh.

## Problem Statement

The current editor has three critical failures:

1. **Dark canvas background** — `gl.clearColor(0.1, 0.1, 0.1, 1)` is the only background; the white canvas illusion only works if the user paints over the whole surface.
2. **No layer compositing** — all strokes land in a single global FBO regardless of which layer is active. Toggling layer visibility, reordering, or setting blend modes has no effect on the rendered output.
3. **Zero persistence** — closing the tab loses all work. There is no save mechanism of any kind.

## Chosen Approach: Per-Layer GPU Textures with CPU Shadow Arrays

Each layer maintains two parallel representations:

- `cpuPixels: Uint8Array` — the authoritative RGBA pixel buffer (docWidth × docHeight × 4 bytes). This is what gets serialized to the server and used as the source of truth for undo/redo.
- `gpuTexture: WebGLTexture` — uploaded from `cpuPixels`, consumed by the compositor shader each frame.

A new `LayerCompositor` class replaces the current single-texture draw call. It runs a GLSL shader that loops over all visible layer textures (bottom to top) and composites them over an opaque white base using the specified blend mode and opacity per layer.

Auto-save fires 800ms after the last stroke ends, PUTting only the modified layer's `cpuPixels` as a raw binary blob.

---

## Architecture

### New Classes

#### `LayerManager`

Lives inside `CmaCanvas`, created alongside `EngineCore` and `BrushEngine`.

```ts
class LayerManager {
  // Initialize a layer slot — zeroed cpuPixels + blank GPU texture
  addLayer(layer: Layer, gl: WebGL2RenderingContext, width: number, height: number): void

  // Load pixels from server on document open
  loadLayer(layerId: string, pixels: Uint8Array, gl: WebGL2RenderingContext): void

  // Alpha-composite scratch pixels onto layer.cpuPixels, re-upload gpuTexture
  mergeStroke(layerId: string, scratchPixels: Uint8Array, eraser: boolean): void

  // Restore a layer's cpuPixels from an undo snapshot and re-upload gpuTexture
  restoreSnapshot(layerId: string, pixels: Uint8Array, gl: WebGL2RenderingContext): void

  // Update metadata — no pixel changes
  setOpacity(layerId: string, opacity: number): void
  setBlendMode(layerId: string, mode: BlendMode): void
  setVisible(layerId: string, visible: boolean): void
  reorderLayers(orderedIds: string[]): void

  // Remove layer and release GPU texture
  deleteLayer(layerId: string, gl: WebGL2RenderingContext): void

  // Returns cpuPixels for a layer (for save / undo snapshot)
  serialize(layerId: string): Uint8Array

  // Returns ordered array of LayerState objects for compositor
  getLayers(): LayerState[]
}
```

#### `LayerCompositor`

```ts
class LayerCompositor {
  constructor(gl: WebGL2RenderingContext, maxLayers: number)

  // Composite all layers into an internal FBO (document resolution, no viewport transform).
  // Returns the compositor's output WebGLTexture for CmaCanvas to pass to
  // engine.drawWithViewport(), which applies the pan/zoom transform.
  // scratchTex: the live BrushEngine scratch texture for active-layer preview
  // scratchLayerId: which layer the scratch preview belongs to
  draw(
    layers: LayerState[],
    scratchTex: WebGLTexture | null,
    scratchLayerId: string
  ): WebGLTexture

  destroy(): void
}
```

#### `AutoSave`

```ts
class AutoSave {
  // layerManager reference used in flush() to call layerManager.serialize(layerId)
  constructor(docId: string, layerManager: LayerManager, debounceMs: number)

  // Mark a layer dirty; starts/resets the debounce timer
  markDirty(layerId: string): void

  // Called by the timer: for each dirty layerId calls layerManager.serialize(layerId)
  // then PUTs the pixels; clears dirty set on success
  flush(): Promise<void>

  // Returns save status for UI indicator
  getStatus(): 'saved' | 'saving' | 'unsaved' | 'error'

  destroy(): void
}
```

### Data Structures

```ts
interface LayerState {
  id: string
  name: string
  opacity: number      // 0–100
  blendMode: BlendMode
  visible: boolean
  cpuPixels: Uint8Array  // RGBA, docWidth * docHeight * 4 bytes
  gpuTexture: WebGLTexture
}

// Matches the existing BlendMode type in useEditorState.ts — kebab-case throughout.
// LayerManager and LayerCompositor use this same type; no translation layer needed.
type BlendMode =
  | 'normal' | 'multiply' | 'screen' | 'overlay'
  | 'soft-light' | 'hard-light' | 'color-dodge' | 'color-burn'
  | 'darken' | 'lighten' | 'difference' | 'exclusion'
```

---

## Layer Compositor Shader

### Vertex Shader

Standard fullscreen quad, identical to the existing viewport shader.

### Fragment Shader

```glsl
#version 300 es
precision highp float;

#define MAX_LAYERS 16

uniform sampler2D u_layers[MAX_LAYERS];
uniform float     u_opacity[MAX_LAYERS];
uniform int       u_blendMode[MAX_LAYERS];
uniform bool      u_visible[MAX_LAYERS];
uniform int       u_layerCount;

// Scratch texture for live brush preview
uniform sampler2D u_scratch;
uniform bool      u_hasScratch;
uniform int       u_scratchLayerIndex;  // which layer slot gets the scratch preview
uniform float     u_scratchOpacity;

in vec2 v_uv;
out vec4 fragColor;

// --- Blend mode functions (operate on straight alpha RGB, range 0..1) ---

vec3 blendNormal(vec3 src, vec3 dst)     { return src; }
vec3 blendMultiply(vec3 src, vec3 dst)   { return src * dst; }
vec3 blendScreen(vec3 src, vec3 dst)     { return 1.0 - (1.0 - src) * (1.0 - dst); }
vec3 blendOverlay(vec3 src, vec3 dst) {
  return mix(2.0 * src * dst, 1.0 - 2.0 * (1.0 - src) * (1.0 - dst), step(0.5, dst));
}
vec3 blendSoftLight(vec3 src, vec3 dst) {
  vec3 d = mix(sqrt(dst), dst * (1.0 - dst), step(0.5, src));
  return dst + (2.0 * src - 1.0) * (d - dst);
}
vec3 blendHardLight(vec3 src, vec3 dst) {
  return mix(2.0 * src * dst, 1.0 - 2.0 * (1.0 - src) * (1.0 - dst), step(0.5, src));
}
vec3 blendColorDodge(vec3 src, vec3 dst) { return min(dst / max(1.0 - src, 0.0001), 1.0); }
vec3 blendColorBurn(vec3 src, vec3 dst)  { return 1.0 - min((1.0 - dst) / max(src, 0.0001), 1.0); }
vec3 blendDarken(vec3 src, vec3 dst)     { return min(src, dst); }
vec3 blendLighten(vec3 src, vec3 dst)    { return max(src, dst); }
vec3 blendDifference(vec3 src, vec3 dst) { return abs(src - dst); }
vec3 blendExclusion(vec3 src, vec3 dst)  { return src + dst - 2.0 * src * dst; }

vec3 applyBlendMode(int mode, vec3 src, vec3 dst) {
  if (mode == 0)  return blendNormal(src, dst);
  if (mode == 1)  return blendMultiply(src, dst);
  if (mode == 2)  return blendScreen(src, dst);
  if (mode == 3)  return blendOverlay(src, dst);
  if (mode == 4)  return blendSoftLight(src, dst);
  if (mode == 5)  return blendHardLight(src, dst);
  if (mode == 6)  return blendColorDodge(src, dst);
  if (mode == 7)  return blendColorBurn(src, dst);
  if (mode == 8)  return blendDarken(src, dst);
  if (mode == 9)  return blendLighten(src, dst);
  if (mode == 10) return blendDifference(src, dst);
  if (mode == 11) return blendExclusion(src, dst);
  return src; // fallback: normal
}

// Porter-Duff "over" compositing
vec4 compositeOver(vec4 src, vec4 dst) {
  float outA = src.a + dst.a * (1.0 - src.a);
  if (outA < 0.0001) return vec4(0.0);
  vec3 outRGB = (src.rgb * src.a + dst.rgb * dst.a * (1.0 - src.a)) / outA;
  return vec4(outRGB, outA);
}

void main() {
  // Start with opaque white background
  vec4 result = vec4(1.0);

  for (int i = 0; i < MAX_LAYERS; i++) {
    if (i >= u_layerCount) break;
    if (!u_visible[i]) continue;

    vec4 layerColor = texture(u_layers[i], v_uv);

    // Composite scratch preview on top of this layer's texture
    if (u_hasScratch && i == u_scratchLayerIndex) {
      vec4 scratch = texture(u_scratch, v_uv);
      scratch.a *= u_scratchOpacity;
      layerColor = compositeOver(scratch, layerColor);
    }

    // Apply layer opacity
    layerColor.a *= u_opacity[i] / 100.0;

    // Apply blend mode to RGB (over white base = result.rgb)
    vec3 blended = applyBlendMode(u_blendMode[i], layerColor.rgb, result.rgb);

    // Composite blended layer over accumulated result
    vec4 blendedLayer = vec4(blended, layerColor.a);
    result = compositeOver(blendedLayer, result);
  }

  fragColor = result;
}
```

**Blend mode integer mapping** (matches `BlendMode` string → int):

| String       | Int |
|-------------|-----|
| normal       | 0   |
| multiply     | 1   |
| screen       | 2   |
| overlay      | 3   |
| soft-light   | 4   |
| hard-light   | 5   |
| color-dodge  | 6   |
| color-burn   | 7   |
| darken       | 8   |
| lighten      | 9   |
| difference   | 10  |
| exclusion    | 11  |

---

## Stroke Integration Flow

```
pointerdown
  → brush.beginStroke()
  → scratch FBO is cleared by beginStroke() (BrushEngine modification: gl.clear on the
    scratch FBO at the top of beginStroke so each stroke starts from a blank slate)

pointermove / pointerdown
  → brush.addDab(x, y, radius, hardness, color, opacity, eraser)
  → dabs accumulate in scratch FBO
  → compositor next frame: shows live scratch preview over active layer

pointerup
  → scratch = brush.endStroke()         // Uint8Array, docWidth×docHeight×4
  → layerManager.mergeStroke(activeLayerId, scratch, isEraser)
      CPU: alpha-composite (or destination-out for eraser) scratch → layer.cpuPixels
      GPU: gl.texSubImage2D → layer.gpuTexture
  → state.pushUndo({ layerId: activeLayerId, pixels: layer.cpuPixels.slice() })
  → autoSave.markDirty(activeLayerId)
  → compositor next frame: shows merged permanent result, scratch texture cleared

pointercancel
  → brush.endStroke()                   // discard scratch, no merge, no undo, no save
```

**Undo/redo:** `UndoEntry` gains a `layerId: string` field (already present, previously unused). On undo, `layerManager.restoreSnapshot(layerId, entry.pixels, gl)` replaces `cpuPixels` and re-uploads `gpuTexture`. No server round-trip on undo — the server is updated on the next new stroke.

---

## Persistence API

### New Database Table

```sql
CREATE TABLE cma_layer_pixels (
  layer_id    TEXT    PRIMARY KEY
                      REFERENCES cma_layers(id) ON DELETE CASCADE,
  pixels      BLOB    NOT NULL,
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
```

### New REST Endpoints

All under `/api/cma`:

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/documents/:docId/layers/:layerId/pixels` | Returns raw RGBA binary (`application/octet-stream`) |
| `PUT` | `/documents/:docId/layers/:layerId/pixels` | Body: raw RGBA binary. Upserts into `cma_layer_pixels`. |

Auth: same JWT middleware as all other CMA endpoints.

### Auto-Save Client Behavior

- **Debounce:** 800ms after `markDirty()` call, `AutoSave.flush()` fires.
- **Dirty set:** multiple strokes on the same layer before flush only result in one PUT.
- **Multiple layers:** if layers A and B are both dirty, flush sends two concurrent PUT requests.
- **Retry:** on failure, retry once after 2s. If second attempt fails, set status to `'error'` and surface the save-failed indicator in the header.
- **Status indicator:** the topbar shows one of: `Saved`, `Saving…`, `Unsaved`, `Save failed` next to the connection dot.

### Document Load Sequence

On `CmaCanvas` mount (after engine init, before first render):

```
1. GET /documents/:docId/layers
   → array of layer metadata (id, name, opacity, blendMode, visible, order)
   → initialize LayerManager with layer slots in order

2. For each layer (in parallel):
   GET /documents/:docId/layers/:layerId/pixels
   → if 200: layerManager.loadLayer(layerId, pixels, gl)
   → if 404: layer is new/empty — leave cpuPixels zeroed (transparent)

3. Compositor is now ready; first render shows the fully loaded document.
```

---

## Canvas Background Fix

**One-line change:** In `LayerCompositor`'s fragment shader, the initial `result` is `vec4(1.0)` (opaque white) instead of the WebGL clear color. The dark surround (`gl.clearColor(0.1, 0.1, 0.1, 1)`) is still correct for the area outside the document bounds (the gray canvas surround).

No changes required to `CmaCanvas` render loop setup.

---

## Constraints & Known Limits

- **Max 16 layers** — enforced by texture unit budget and shader `MAX_LAYERS`. The UI layer panel will show a "max layers reached" message when this limit is hit.
- **Canvas size** — raw RGBA storage is `width × height × 4` bytes per layer. Default new documents should be capped at 1500×1500 (9MB/layer) for now. Larger sizes and compression (delta encoding, PNG blobs) are a follow-up.
- **No background layer** — the white background is always the compositor's implicit base. Artists cannot set the canvas background color in this spec; that is a follow-up.
- **No export** — saving to server is auto-save only. PNG/PSD export is out of scope for this spec.
- **Premultiplied alpha** — BrushEngine writes dabs with `gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)` (premultiplied), and `endStroke()` reads back the raw FBO bytes via `gl.readPixels` — so the returned `Uint8Array` contains premultiplied RGBA. `LayerManager.mergeStroke` **must** un-premultiply before compositing: for each pixel where `a > 0`, set `r = r/a * 255`, `g = g/a * 255`, `b = b/a * 255` (integer arithmetic). This un-premultiplication happens in `mergeStroke`, not in the shader.

---

## Files Affected

### New files
- `web/chroma-engine/src/LayerCompositor.ts` — compositor class + GLSL shader
- `web/chroma-engine/src/LayerManager.ts` — layer state manager
- `web/chroma-engine/src/AutoSave.ts` — debounced save client
- `web/chroma-artist-portal/components/CmaCanvas.tsx` — rewrite to use LayerManager + LayerCompositor
- `web/chroma-artist-portal/hooks/useEditorState.ts` — update UndoEntry, layer ops delegate to LayerManager

### Modified files
- `web/chroma-engine/src/index.ts` — export LayerCompositor, LayerManager, AutoSave
- `arc-core/src/routes/cma.ts` (or equivalent) — add pixels GET/PUT endpoints
- `arc-core/src/db/schema.ts` (or equivalent) — add `cma_layer_pixels` table + migration

### Minimally modified
- `web/chroma-engine/src/BrushEngine.ts` — one change only: `beginStroke()` must call `gl.clear(gl.COLOR_BUFFER_BIT)` on the scratch FBO to zero it out at the start of each stroke. No API changes, no other internals touched.

### Unchanged
- `web/chroma-engine/src/EngineCore.ts` — unchanged
- `web/chroma-artist-portal/app/artist/[docId]/page.tsx` — unchanged (CmaCanvas props stay the same)
- All other editor components (LeftToolbar, RightPanel, ToolOptionsBar) — unchanged
