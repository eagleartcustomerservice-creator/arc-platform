# CMS Selection ML Upgrade — Design Spec

## Goal

Replace the heuristic saliency-based Select Subject / Select Background tools in Chroma Master Studio with ML-powered segmentation using U²-Net via ONNX Runtime, providing dramatically more accurate selections for flat artwork capture sessions.

## Architecture

Two-tier inference pipeline replacing the current saliency heuristic in `SubjectDetector.ts`:

1. **Browser tier** — `onnxruntime-web` (WASM backend) runs **U²-Net lite** (~4.7MB ONNX model). Downscales to 320×320, runs inference in ~200–500ms, produces a probability mask, upscales to full resolution. Works in all modes (demo, local, backend).

2. **Server tier** — `onnxruntime-node` runs **IS-Net** (~44MB ONNX) on the Fastify backend. New endpoint `POST /v1/cms/sessions/:id/segment`. For backend CMS sessions, automatically fires after the browser mask renders — the server result silently replaces the browser mask when it arrives. No Python sidecar; stays in the Node/TypeScript stack.

**Model delivery:** The browser ONNX model is served as a Next.js static asset from `public/models/u2net_lite.onnx`. On first use, the browser fetches and caches it in IndexedDB so subsequent loads are instant. The server model is stored at `models/isnet_general.onnx` at the project root, lazy-loaded on first segmentation request (not at server startup).

**API change: sync → async.** The current `detectSubject()` / `detectBackground()` are synchronous. ONNX inference is inherently async. These functions become `async`, returning `Promise<SelectionMask>`. The callers in `StudioShell.tsx` already run inside async handlers — they gain `await` and show a brief loading state (`isSelectingSubject` flag) during the ~200–500ms inference.

**Graceful degradation** — If ONNX inference fails (model load error, OOM), falls back to the existing saliency heuristic (synchronous). Console warning logged, no user-facing error.

**Graceful degradation** — If ONNX inference fails (model load error, OOM), falls back to the existing saliency heuristic. Console warning logged, no user-facing error.

---

## New Files

### `web/chroma-portal/lib/selection/onnxSegmenter.ts`

Core ONNX inference wrapper for browser-side segmentation.

**Responsibilities:**
- Create and manage ONNX Runtime Web `InferenceSession`
- Preprocess image: downscale to 320×320 bilinear, RGBA→RGB, normalize to [0,1] float, reshape to NCHW tensor `[1, 3, 320, 320]`
- Run inference, output `[1, 1, 320, 320]` probability map
- Postprocess: sigmoid activation, Otsu threshold → binary mask, morphological close (3 iters) + open (2 iters), bilinear upscale to original resolution, feather edges (2px radius)
- Export `segmentBrowser(pixels: Uint8Array, width: number, height: number, options?: SegmenterOptions): Promise<Float32Array>`

### `web/chroma-portal/lib/selection/modelCache.ts`

IndexedDB model cache for lazy-loading the ONNX model file.

**Schema:**
- Database: `chroma-model-cache`
- Store: `models`
- Key: `u2net_lite_v1` (versioned — bump key when model updates)
- Value: raw `ArrayBuffer`

**Flow:**
1. Check IndexedDB for cached model
2. If miss: fetch from `/models/u2net_lite.onnx`, store in cache, return
3. If hit: return cached `ArrayBuffer` directly

### `src/routes/segmentation.ts`

Backend route for server-side segmentation refinement.

- `POST /v1/cms/sessions/:id/segment`
- Reads the session's source image from storage
- Runs inference via `segmentationService`
- Returns mask as `application/octet-stream` (Float32Array buffer)
- Requires `CMS_SESSIONS_READ` capability (`cap:cms.sessions.read`)
- Scoped to CMS sessions only

### `src/services/segmentationService.ts`

Server-side ONNX inference service. Singleton pattern matching existing service conventions.

- **Lazy-loads** IS-Net model on first request via `onnxruntime-node` (not at server startup). If model file is missing, logs a warning and returns an error response — server continues running without segmentation.
- Preprocesses to 1024×1024 (IS-Net native resolution)
- Exports `segmentImage(imageBuffer: Buffer, width: number, height: number): Promise<Float32Array>`
- Expected memory overhead: ~200MB when model is loaded

---

## Modified Files

### `web/chroma-portal/lib/selection/SubjectDetector.ts`

Gut the saliency heuristic. `detectSubject()` and `detectBackground()` now:

1. Call `segmentBrowser()` for the browser mask (primary result)
2. Accept an optional `onRefine?: (mask: Float32Array) => void` callback
3. If backend session: fire async `api.cms.segmentSession(sessionId)` — when response arrives, call `onRefine` with the server mask
4. For `detectBackground()`: invert the result mask
5. Retain the old saliency code as a private fallback (`_detectSubjectFallback`) for graceful degradation

### `web/chroma-portal/components/studio/StudioShell.tsx`

The `handleSelectSubject` / `handleSelectBackground` handlers become `async` with:

- `setIsSelectingSubject(true)` before inference, `false` after (loading state during ~200–500ms)
- `await detectSubject(...)` for browser mask, render immediately via `engine.setSelectionMaskWithPipeline()`
- Pass `onRefine` callback that calls `engine.setSelectionMaskWithPipeline()` again with the server mask
- Only pass `onRefine` when `!isLocalSession` (backend sessions)
- **Stale guard:** Track a `segmentRequestId` (incrementing counter or random ID). If the user switches tabs or triggers a new selection before server refinement returns, the stale `onRefine` callback checks the ID and no-ops if it doesn't match. Prevents overwriting manual edits or applying masks to wrong sessions.
- **Selection-modified guard:** If the user modifies the selection (Magic Wand, Quick Select, etc.) after triggering Select Subject, suppress the `onRefine` callback to avoid overwriting their manual adjustments.

### `web/chroma-portal/next.config.ts`

Add webpack configuration to handle ONNX Runtime WASM files if needed. Ensure `.onnx` files in `public/` are served correctly as static assets. Do NOT set COEP/COOP headers (accept single-threaded WASM) — enabling these headers would require all cross-origin resources to opt in via CORS, which is too disruptive.

### `web/shared/lib/api-client.ts`

Add `api.cms.segmentSession(sessionId: string): Promise<ArrayBuffer>` method for the new endpoint. This requires a `requestBinary()` helper (or inline `fetch` with `response.arrayBuffer()`) since the existing `request<T>()` helper assumes JSON responses. The response is raw `application/octet-stream` containing a Float32Array buffer.

---

## Inference Pipeline Detail

### Browser Inference (all modes)

```
readFullPixels() → RGBA Uint8Array
    ↓
Load ONNX model (IndexedDB cache → fetch fallback)
    ↓
Preprocess:
  - Downscale to 320×320 (bilinear)
  - RGBA → RGB (drop alpha)
  - Normalize to [0, 1] float
  - Reshape to NCHW [1, 3, 320, 320]
    ↓
onnxruntime-web inference (WASM)
  → output: [1, 1, 320, 320] probability map
    ↓
Postprocess:
  - Sigmoid activation
  - Otsu auto-threshold → binary mask
  - Morphological close (dilate 3×, erode 3×)
  - Morphological open (erode 2×, dilate 2×)
  - Bilinear upscale to original resolution
  - Feather edges (Gaussian blur, radius 2px)
    ↓
SelectionMask (Float32Array, values 0–1)
```

### Server Refinement (backend sessions only)

```
Browser mask renders immediately
    ↓
Async: api.cms.segmentSession(sessionId)
    ↓
Backend reads session source image from storage
    ↓
Preprocess to 1024×1024 (IS-Net native resolution)
    ↓
onnxruntime-node inference (IS-Net model, lazy-loaded)
    ↓
Return Float32Array mask as application/octet-stream
(server always returns subject mask — inversion for
 "background" mode happens client-side)
    ↓
Browser receives refined mask
  - Check segmentRequestId (stale guard — no-op if mismatched)
  - Check selection-modified flag (no-op if user edited since)
  - If detectBackground: invert the refined mask
  - Same morphological cleanup + feather
  - engine.setSelectionMaskWithPipeline() swaps in refined result
  - Marching ants update automatically
```

### Timing Expectations

| Stage | Duration |
|---|---|
| Browser inference (first run) | ~500ms (WASM compilation overhead) |
| Browser inference (subsequent) | ~200–300ms |
| Server refinement | ~1–3s |
| Model fetch (first use) | ~1–2s |
| Model fetch (cached) | <10ms |

### Error Handling

- ONNX model load failure → fall back to saliency heuristic, console warning
- Server refinement failure → keep browser mask, no user-facing error
- Network error on model fetch → fall back to saliency heuristic
- OOM on very large images → fall back to saliency heuristic
- Stale server response (tab switched / new selection triggered) → discard via segmentRequestId guard
- Server model file missing at runtime → segmentation endpoint returns 503, browser-only mode continues

---

## Dependencies

### NPM Packages

| Package | Location | Purpose | Size |
|---|---|---|---|
| `onnxruntime-web` | `web/package.json` | Browser WASM inference | ~2MB runtime |
| `onnxruntime-node` | root `package.json` | Server-side inference | ~20MB native |

### Model Files

| Model | Location | Size | Purpose |
|---|---|---|---|
| U²-Net lite | `web/chroma-portal/public/models/u2net_lite.onnx` | ~4.7MB | Browser inference |
| IS-Net | `models/isnet_general.onnx` | ~44MB | Server inference |

### WASM Threading

`onnxruntime-web` uses WASM SIMD by default, single-threaded. Multi-threading via `SharedArrayBuffer` is NOT enabled — it requires `Cross-Origin-Embedder-Policy: require-corp` and `Cross-Origin-Opener-Policy: same-origin` headers which would break cross-origin resource loading across the portal. Single-threaded WASM is sufficient for U²-Net lite at 320×320.

### Bundle Size

`onnxruntime-web` (~2MB) should be **dynamically imported** (`import('onnxruntime-web')`) inside `onnxSegmenter.ts`, not statically imported at module level. This ensures the WASM runtime is only loaded when a user actually triggers Select Subject / Select Background, avoiding impact on initial page load.

### IndexedDB Cache

- Database: `chroma-model-cache`
- Store: `models`
- Key: `u2net_lite_v1` (versioned)
- Value: raw `ArrayBuffer` of ONNX file

---

## Interaction with Existing Features

- **SelectionMask:** Unchanged. ONNX output produces the same `Float32Array` mask format.
- **MarchingAnts:** Unchanged. Consumes masks as before.
- **Composition modes (add/subtract/intersect):** Unchanged. `combineSelectionMask()` works on any mask.
- **Other selection tools (Magic Wand, Quick Select, Lasso, Marquee, Select Color):** Unchanged. Only SubjectDetector is upgraded.
- **Keyboard shortcuts (Alt+S):** Unchanged. Same handler, better output.
- **SelectMenu:** Unchanged. Same callbacks.
- **Feathering:** Applied identically as today, just on a much better initial mask.

---

## API Endpoints

| Endpoint | Method | Purpose |
|---|---|---|
| `/v1/cms/sessions/:id/segment` | POST | Server-side ML segmentation (new) |
| `/models/u2net_lite.onnx` | GET | Static model file (Next.js public) |
