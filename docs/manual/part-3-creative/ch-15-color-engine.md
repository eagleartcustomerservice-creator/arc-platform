---
chapter: 15
title: "Color Engine"
part: "3 — Creative"
cluster: "Chroma Capture"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 15 — Color Engine

**Part:** 3 — Creative | **Cluster:** Chroma Capture | **Last updated:** 2026-04-05

---

## 1. Overview

`@arc/chroma-engine` (`web/chroma-engine`) is a shared TypeScript/WebGL2 library that provides the core rendering primitives for all browser-based canvas tools in the ARC platform. It is consumed by both CMA Artist (Chapter 14) and the rendering components in CMS Studio (Chapter 13).

The engine is not an application — it has no UI of its own. It is a package (`package.json` name: `@arc/chroma-engine`, main entry: `src/index.ts`) that exports six classes and a set of GLSL shader modules:

| Export | Role |
|--------|------|
| `EngineCore` | WebGL2 bootstrap, program compilation, FBO management, render loop |
| `TextureManager` | GPU texture allocation, upload, and lifetime tracking |
| `ViewportController` | Pan, zoom, and rotation state with pointer/wheel/keyboard event handling |
| `BrushEngine` | Brush dab rendering into FBOs with per-dab uniforms |
| `LayerManager` | CPU pixel buffer + GPU texture per layer; stroke merging, serialization |
| `LayerCompositor` | Real-time WebGL compositing of all layers with 12 blend modes |
| `AutoSave` | Debounced dirty-layer tracking with automatic retry on failure |

This chapter describes the internals of each component so developers extending the Chroma canvas tools understand the rendering model, the CPU/GPU data pipeline, and the save/restore contract.

---

## 2. Who Uses It

| Consumer | How it uses the engine |
|----------|----------------------|
| `web/chroma-artist-portal` (CMA Artist) | Imports `EngineCore`, `BrushEngine`, `LayerManager`, `LayerCompositor`, `AutoSave` — full paint workflow |
| `web/chroma-portal` (CMS Studio) | Uses `WebGLEngine` (CMS-specific wrapper over `EngineCore`) and `LayerStack` — different abstraction layer for the edit-graph model |
| Unit tests | `LayerManager.addLayerCPU()` and `LayerManager.mergeStroke()` work without a GL context; `BrushEngine` is not testable without WebGL |

The engine has no backend dependency. It is entirely browser-side. `AutoSave` lazily imports `@arc/shared/lib/api-client` at runtime to push pixel data, but the rest of the engine is API-free.

---

## 3. Architecture

```
@arc/chroma-engine
├── EngineCore            — WebGL2 context, shader compilation, FBO factory, rAF loop
│     ├── TextureManager  — GPU texture pool (2D RGBA8)
│     └── ViewportController — pan/zoom/rotation, pointer/wheel events
│
├── BrushEngine           — DAB_VERT + DAB_FRAG shader, writes to a paintFBO
│     └── depends on EngineCore (borrows gl context and quad VAO)
│
├── LayerManager          — per-layer: cpuPixels (Uint8Array) + gpuTexture (WebGLTexture)
│     └── mergeStroke(): alpha-over for brush, destination-out for eraser
│
├── LayerCompositor       — iterates layer order bottom-to-top
│     └── BLEND_MODES_FRAG shader: 12 blend modes implemented in GLSL
│
└── AutoSave              — debounce timer per dirty layer → PutPixelsFn → retry once on error
```

**Data flow for a brush stroke:**

```
Pointer event → BrushEngine.dab(x, y, color, settings)
                  └── renders dab into paintFBO (GPU-only, premultiplied alpha)
                → BrushEngine.endStroke()
                  └── readPixels() from paintFBO → premultPixels (Uint8Array)
                → LayerManager.mergeStroke(layerId, premultPixels, eraser=false, gl)
                  └── alpha-over composite onto cpuPixels (straight alpha)
                  └── re-uploads gpuTexture from cpuPixels
                → AutoSave.markDirty(layerId)
                  └── debounce timer fires → flush() → PutPixelsFn per dirty layer
→ LayerCompositor.composite(layers, scratchFBO, gl)
    └── iterates layer order, runs BLEND_MODES_FRAG per layer
    └── output → EngineCore passthrough → display canvas
```

---

## 4. Interface Walkthrough

### EngineCore

`new EngineCore(canvas: HTMLCanvasElement, docWidth: number, docHeight: number)`

Initializes a WebGL2 rendering context with `premultipliedAlpha: false`. Compiles three built-in programs:

| Program | Purpose |
|---------|---------|
| `passthroughProgram` | Copies a texture to the screen applying the viewport transform (pan/zoom/rotation) |
| `checkerProgram` | Renders a grey checkerboard background for transparent-pixel areas |

**Key methods:**

| Method | Description |
|--------|-------------|
| `createFBO(width, height)` | Allocates an off-screen RGBA8 framebuffer + attached texture; returns `{ framebuffer, texture, width, height }` |
| `createProgram(vert, frag)` | Compiles and links a GLSL program; throws on compile error |
| `render(compositeFBO)` | Runs one frame: binds display canvas, draws checkerboard, then composited FBO via passthrough |
| `startLoop(callback)` | Starts a `requestAnimationFrame` loop calling `callback()` before each frame |
| `stopLoop()` | Cancels the rAF loop |
| `canvasToImage(x, y)` | Maps CSS pixel coordinates to image-space coordinates accounting for current viewport transform |
| `imageToCanvas(x, y)` | Inverse of `canvasToImage` |

**Viewport transform** (`u_transform` in GLSL) is a 4×4 matrix encoding pan, zoom, and rotation. Updated by `ViewportController`.

### TextureManager

Manages the lifetime of `WebGLTexture` objects. Provides `upload(texture, pixels, width, height)` for RGBA8 uploads using `texImage2D`. Used internally by `EngineCore` and `LayerManager`.

### ViewportController

Manages the pan/zoom/rotation state of the canvas viewport.

**State:** `{ panX, panY, zoom, rotation, imageWidth, imageHeight, canvasWidth, canvasHeight }`

**Event handling** (attached via `attach(canvas, onChange)`):

| Input | Effect |
|-------|--------|
| Mouse wheel / trackpad scroll | Zoom centered on cursor position |
| Middle-button drag | Pan |
| Space + left-button drag | Pan (temporary pan mode) |
| Left-button drag (when `allowPrimaryPan = true`) | Pan |
| Ctrl/Cmd + scroll | Zoom |

`onChange` callback fires on every state change; consumers use this to update the `u_transform` uniform in `EngineCore`.

### BrushEngine

`new BrushEngine(engine: EngineCore, docWidth: number, docHeight: number)`

Renders brush dabs using a dedicated `DAB_FRAG` shader:

```glsl
// DAB_FRAG uniforms:
u_dabCenter  // 0..1 UV in document space
u_radius     // radius in UV space (brush size / docWidth)
u_hardness   // 0 = fully soft falloff, 1 = hard edge
u_color      // RGBA premultiplied
u_flow       // 0..1 opacity accumulation per dab
```

**Dab rendering:** `smoothstep(edge - soft, edge, distance)` creates the softness falloff. `soft = radius * (1 - hardness)`.

**Key methods:**

| Method | Description |
|--------|-------------|
| `beginStroke()` | Binds `paintFBO`, clears it |
| `dab(x, y, pressure, color, settings)` | Renders one dab at the given document UV coordinate. Applies spacing — minimum distance between dabs is `settings.size * 0.25`. |
| `endStroke()` | Reads pixels from `paintFBO` (CPU readback via `readPixels()`); returns `Uint8Array` of premultiplied RGBA. Clears `paintFBO`. |
| `restoreSnapshot(pixels)` | Writes pixel data back to the engine for undo restore |

**Stroke interpolation:** Between pointer events, dabs are interpolated at `spacing = max(1, size * 0.25)` pixels to avoid gaps at fast movements.

### LayerManager

`new LayerManager(engine: EngineCore, docWidth: number, docHeight: number)`

Maintains the canonical pixel data for every layer in two representations:

| Representation | Location | Format |
|----------------|----------|--------|
| `cpuPixels` | `Uint8Array` in JS heap | Straight-alpha RGBA, docWidth × docHeight × 4 bytes |
| `gpuTexture` | `WebGLTexture` on GPU | RGBA8, same dimensions |

**CPU/GPU parity:** After every mutation (`mergeStroke`, `loadLayer`), the GPU texture is re-uploaded from `cpuPixels` to keep both in sync. This allows safe CPU-side serialization while the GPU shows the current state.

**Stroke merging** (`mergeStroke`):

- **Brush (eraser=false):** alpha-over compositing — `dst = src + dst * (1 - srcA)`, converting premultiplied input to straight-alpha output
- **Eraser (eraser=true):** destination-out — `dstA = dstA * (1 - srcA)` (transparency proportional to brush opacity)

**Layer order:** `order: string[]` stores layer IDs bottom-to-top. The compositor iterates this array.

**Key methods:**

| Method | Description |
|--------|-------------|
| `addLayer(meta, gl)` | Adds a layer with zeroed pixels and blank GPU texture |
| `addLayerCPU(meta)` | CPU-only layer (no GL context required; used in tests) |
| `loadLayer(layerId, pixels, gl)` | Sets cpuPixels from server-loaded data and uploads GPU texture |
| `mergeStroke(layerId, premultPixels, eraser, gl)` | Composites stroke into cpuPixels and re-uploads GPU texture |
| `serialize(layerId)` | Returns a copy of `cpuPixels` for save/export |
| `reorder(fromIndex, toIndex)` | Moves a layer ID in the `order` array |
| `getLayerIds()` | Returns the order array |
| `getLayer(id)` | Returns `LayerState` including cpuPixels and gpuTexture |

### LayerCompositor

`new LayerCompositor(engine: EngineCore)`

Composites all visible layers bottom-to-top into a single FBO each frame.

**Blend modes** (12 modes implemented as GLSL `if` dispatch in `applyBlend(mode, base, src)`):

| Mode | Integer |
|------|---------|
| normal | 0 |
| multiply | 1 |
| screen | 2 |
| overlay | 3 |
| soft-light | 4 |
| hard-light | 5 |
| color-dodge | 6 |
| color-burn | 7 |
| darken | 8 |
| lighten | 9 |
| difference | 10 |
| exclusion | 11 |

**Compositing algorithm:** Porter-Duff **over** operator per layer. For each layer:
1. If `u_hasScratch = true` (live stroke in progress), composite the scratch texture (paintFBO) onto the layer first.
2. Apply the layer's blend function to `(base, layer)`.
3. Apply `u_opacity` and run Porter-Duff over onto the accumulator.

This allows live stroke preview without committing the stroke to layer data until `endStroke()` is called.

**Key method:** `composite(layerStates, activeLayerId, scratchFBO, isEraser, gl)` → FBO

### AutoSave

`new AutoSave(docId, layerManager, debounceMs, putPixels?)`

Debounced save system for dirty layers.

| Method | Description |
|--------|-------------|
| `markDirty(layerId)` | Adds layer to dirty set, resets debounce timer |
| `flush()` | Serializes all dirty layers, calls `putPixels` for each; retries failed layers once after 2 seconds |
| `getStatus()` | Returns current `SaveStatus`: `saved` / `saving` / `unsaved` / `error` |
| `destroy()` | Clears the debounce timer (call on component unmount) |

**Default `putPixels`** lazily imports `@arc/shared/lib/api-client` at runtime and calls `api.cma.putLayerPixels(docId, layerId, pixels)` — a PATCH request to `/v1/chroma-artist/documents/:docId/layers/:layerId`.

Custom `putPixels` can be injected for testing or for non-CMA contexts.

---

## 5. Key Workflows

### Workflow 1 — Initializing the Engine in a React Component

```typescript
const engineRef = useRef<EngineCore | null>(null);
const compositorRef = useRef<LayerCompositor | null>(null);
const layerManagerRef = useRef<LayerManager | null>(null);

useEffect(() => {
  const canvas = canvasRef.current!;
  const engine = new EngineCore(canvas, docWidth, docHeight);
  const layerMgr = new LayerManager(engine, docWidth, docHeight);
  const compositor = new LayerCompositor(engine);
  layerMgr.addLayer({ id: 'layer-1', name: 'Background', opacity: 100, blendMode: 'normal', visible: true }, engine.gl);
  
  engine.startLoop(() => {
    const fbo = compositor.composite(layerMgr.getLayers(), activeLayerId, paintFBO, false, engine.gl);
    engine.render(fbo);
  });

  engineRef.current = engine;
  layerManagerRef.current = layerMgr;
  compositorRef.current = compositor;

  return () => { engine.stopLoop(); };
}, [docWidth, docHeight]);
```

### Workflow 2 — Processing a Brush Stroke

```typescript
// On pointerdown:
brushEngine.beginStroke();

// On pointermove:
brushEngine.dab(imageX, imageY, pressure, { h, s, b, a }, brushSettings);

// On pointerup:
const pixels = brushEngine.endStroke();          // CPU readback
layerManager.mergeStroke(activeLayerId, pixels, false, engine.gl);
autoSave.markDirty(activeLayerId);
undoStack.push({ layerId: activeLayerId, pixels: layerManager.serialize(activeLayerId) });
```

### Workflow 3 — Restoring a Layer from Undo

```typescript
const entry = undoStack.pop();
if (entry) {
  layerManager.loadLayer(entry.layerId, entry.pixels, engine.gl);
  // No need to call autoSave — undo is in-memory only
}
```

### Workflow 4 — Adding a Layer Programmatically

```typescript
const newId = crypto.randomUUID();
layerManager.addLayer({
  id: newId,
  name: 'Layer 2',
  opacity: 100,
  blendMode: 'normal',
  visible: true,
}, engine.gl);
// Reorder: place above current active layer
const ids = layerManager.getLayerIds();
const fromIdx = ids.indexOf(newId);
const toIdx = ids.indexOf(activeLayerId) + 1;
layerManager.reorder(fromIdx, toIdx);
```

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `debounceMs` (AutoSave) | `new AutoSave(docId, layerMgr, debounceMs)` | Consumer-defined | Milliseconds after last `markDirty()` before flush fires |
| `allowPrimaryPan` (ViewportController) | `viewport.allowPrimaryPan = false` | `true` | When false, left-button drag does not pan (use for paint tools) |
| WebGL context attributes | `EngineCore` constructor | `premultipliedAlpha: false, antialias: false` | Canvas context creation attributes |
| Checkerboard tile size | `CHECKER_FRAG` shader | `0.025` (UV units) | Size of transparency checkerboard tiles |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| `"WebGL2 not supported"` (EngineCore) | Browser does not support WebGL2 | Upgrade browser; Chrome 56+, Firefox 51+, Safari 15+ required |
| `"Failed to compile shader: …"` | GLSL syntax error in shader source | Check for errors in `shaders/*.glsl.ts` — usually a typo or missing uniform |
| `"Failed to link program"` | Vertex/fragment shader incompatibility | Ensure vertex output varyings match fragment input declarations |
| `"createFBO failed"` | GPU out of memory or texture size exceeds `MAX_TEXTURE_SIZE` | Reduce canvas dimensions; query `gl.getParameter(gl.MAX_TEXTURE_SIZE)` |
| AutoSave stuck in `"saving"` | Network error during `putPixels` | Retry is automatic after 2s; check API connectivity |
| AutoSave shows `"error"` | Both initial save and retry failed | Check `NEXT_PUBLIC_API_URL`; verify `/v1/chroma-artist/documents/:docId/layers/:layerId` endpoint is reachable |
| Canvas renders black after `mergeStroke` | `gpuTexture` not re-uploaded | Ensure `mergeStroke` is called with a valid `gl` context (not `null`) |
| Brush dabs appear at wrong position | Pointer coordinates not converted to image space | Use `engine.canvasToImage(cssX, cssY)` before passing to `BrushEngine.dab()` |
| Layer not visible in compositor | `visible: false` in `LayerMeta`, or layer not in `order` array | Check `LayerManager.getLayer(id).visible` and confirm layer is in `getLayerIds()` |

---

## 8. Troubleshooting

**Problem:** Canvas goes blank after a browser tab is backgrounded for a long time.
**Check:** WebGL context loss. Browsers can revoke GL contexts on backgrounded tabs.
**Fix:** Add a `webglcontextlost` / `webglcontextrestored` listener on the canvas. On restore, re-initialize `EngineCore`, re-upload all layer textures from `cpuPixels`, and restart the rAF loop.

---

**Problem:** AutoSave is still saving on component unmount, causing "Cannot update a component after unmount" errors.
**Check:** `autoSave.destroy()` must be called in the `useEffect` cleanup function.
**Fix:** Always call `autoSave.destroy()` and `engine.stopLoop()` in the cleanup return of the `useEffect` that initializes the engine.

---

**Problem:** Brush strokes have large gaps at high movement speed.
**Check:** Dab spacing setting. The BrushEngine places a dab every `max(1, size * 0.25)` pixels along the stroke path.
**Fix:** This is by design for performance. For dense strokes with small brushes, reduce brush size or ensure pointer events are firing at sufficient frequency (use `pointermove` not `mousemove`).

---

**Problem:** Blend mode picker in the UI shows a blend mode that looks incorrect on the composited canvas.
**Check:** Integer dispatch in `applyBlend()` — verify the blend mode name matches the `BLEND_MODE_INT` map in `LayerCompositor.ts`.
**Fix:** Confirm `blendMode: 'soft-light'` (hyphenated) maps to integer 4. The `LayerState.blendMode` string must match the `BlendMode` union type exactly.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **EngineCore** | WebGL2 bootstrap class; owns the GL context, shader compilation, FBO factory, and render loop |
| **FBO (Framebuffer Object)** | Off-screen GPU render target used for intermediate compositing passes |
| **Dab** | A single circular brush mark rendered by the `DAB_FRAG` shader; strokes are composed of overlapping dabs |
| **paintFBO** | The BrushEngine's live stroke framebuffer; holds in-progress stroke pixels before `endStroke()` |
| **cpuPixels** | Straight-alpha RGBA `Uint8Array` maintained in JS heap; authoritative copy for serialization and undo |
| **gpuTexture** | `WebGLTexture` on the GPU; uploaded from `cpuPixels` after each merge; used for compositing |
| **Premultiplied alpha** | Pixel format where RGB is pre-multiplied by alpha (A); used in GPU paint pass for correct blending |
| **Straight alpha** | Pixel format where RGB is independent of alpha; used in `cpuPixels` for correct serialization |
| **Porter-Duff over** | The compositing operator used to stack layers: `C = srcC*srcA + dstC*dstA*(1-srcA)`, `A = srcA + dstA*(1-srcA)` |
| **ViewportController** | Manages pan (x,y translation), zoom (scale), and rotation of the canvas view |
| **`u_transform`** | The 4×4 matrix uniform passed to the passthrough shader; maps image coordinates to NDC (normalized device coordinates) |
| **AutoSave debounce** | Time delay after the last `markDirty()` before the save flush fires; prevents saving on every single pointer event |
| **`SaveStatus`** | Enum: `saved` / `saving` / `unsaved` / `error` — tracks the current persistence state of the canvas |
| **LayerCompositor** | Iterates layers bottom-to-top, runs blend mode GLSL, accumulates to a composite FBO each frame |
