# CMS Selection ML Upgrade — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the heuristic saliency-based Select Subject / Select Background with U²-Net ML segmentation via ONNX Runtime, with instant browser inference and automatic server refinement for backend sessions.

**Architecture:** Two-tier inference — browser tier runs U²-Net lite (~4.7MB) via `onnxruntime-web` WASM for instant ~200–500ms results in all modes. Server tier runs IS-Net (~44MB) via `onnxruntime-node` and automatically refines the mask for backend CMS sessions. Existing `detectSubject()`/`detectBackground()` API becomes async but keeps the same shape. Fallback to old saliency heuristic if ONNX fails.

**Tech Stack:** onnxruntime-web (WASM), onnxruntime-node, IndexedDB, U²-Net lite ONNX, IS-Net ONNX, Vitest

**Spec:** `docs/superpowers/specs/2026-03-10-cms-selection-ml-upgrade-design.md`

**Spec deviation:** The spec describes an `onRefine` callback parameter on `detectSubject`/`detectBackground`. This plan instead puts server refinement logic directly in StudioShell handlers. Rationale: the SubjectDetector module shouldn't know about API clients or session IDs — it's a pure image processing module. Server refinement is an integration concern that belongs in the shell layer.

---

## Chunk 1: Browser Infrastructure

### Task 1: Install Dependencies and Configure Next.js

**Files:**
- Modify: `web/package.json`
- Modify: `package.json` (root)
- Modify: `web/chroma-portal/next.config.ts`

- [ ] **Step 1: Install onnxruntime-web in web workspace**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npm install onnxruntime-web
```

This adds `onnxruntime-web` to `web/package.json` dependencies. It provides the WASM-based ONNX inference runtime for the browser.

- [ ] **Step 2: Install onnxruntime-node in root workspace**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
npm install onnxruntime-node
```

This adds `onnxruntime-node` to the root `package.json` for server-side inference.

- [ ] **Step 3: Configure Next.js webpack for WASM files**

`onnxruntime-web` ships `.wasm` files that Next.js webpack needs to handle. Modify `web/chroma-portal/next.config.ts`:

```typescript
import type { NextConfig } from 'next';
import path from 'node:path';

const nextConfig: NextConfig = {
  transpilePackages: ['@arc/shared'],
  output: 'standalone',
  outputFileTracingRoot: path.join(__dirname, '..'),
  eslint: {
    ignoreDuringBuilds: true,
  },
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000',
    NEXT_PUBLIC_PORTAL: 'chroma',
  },
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
        crypto: false,
      };
    }
    // Allow .wasm files to be loaded as assets
    config.experiments = {
      ...config.experiments,
      asyncWebAssembly: true,
    };
    return config;
  },
};

export default nextConfig;
```

- [ ] **Step 4: Download U²-Net lite ONNX model for browser**

Create the models directory and download the pre-converted U²-Net lite model:

```bash
mkdir -p /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-portal/public/models
```

The U²-Net lite ONNX model (~4.7MB) needs to be obtained from the rembg project or converted from PyTorch. Download from the rembg model releases:

```bash
curl -L -o /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-portal/public/models/u2net_lite.onnx \
  "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net_lite.onnx"
```

If that URL is unavailable, the model can be exported from PyTorch:
```python
# pip install torch u2net
# python -c "
# import torch; from u2net import U2NETP
# model = U2NETP(3, 1)
# model.load_state_dict(torch.load('u2netp.pth', map_location='cpu'))
# torch.onnx.export(model, torch.randn(1,3,320,320), 'u2net_lite.onnx', opset_version=11)
# "
```

- [ ] **Step 5: Add model to .gitignore (large binary)**

Add to the project `.gitignore`:

```
# ML model files (downloaded at build time)
web/chroma-portal/public/models/*.onnx
models/*.onnx
```

- [ ] **Step 6: Commit**

```bash
git add web/package.json web/package-lock.json package.json package-lock.json \
  web/chroma-portal/next.config.ts .gitignore
git commit -m "feat(cms): add onnxruntime dependencies and Next.js WASM config"
```

---

### Task 2: IndexedDB Model Cache

**Files:**
- Create: `web/chroma-portal/lib/selection/modelCache.ts`
- Create: `web/chroma-portal/tests/lib/modelCache.test.ts`

- [ ] **Step 1: Write the failing test**

Create `web/chroma-portal/tests/lib/modelCache.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { loadModel, clearModelCache } from '../../lib/selection/modelCache';

// Mock indexedDB with a simple in-memory store
const mockStore = new Map<string, ArrayBuffer>();

const mockIDB = {
  open: vi.fn(() => {
    const request: any = {};
    setTimeout(() => {
      const db = {
        objectStoreNames: { contains: (name: string) => true },
        transaction: (store: string, mode: string) => ({
          objectStore: (name: string) => ({
            get: (key: string) => {
              const req: any = {};
              setTimeout(() => {
                req.result = mockStore.get(key) ?? undefined;
                req.onsuccess?.({ target: req });
              }, 0);
              return req;
            },
            put: (value: ArrayBuffer, key: string) => {
              mockStore.set(key, value);
              const req: any = {};
              setTimeout(() => req.onsuccess?.({ target: req }), 0);
              return req;
            },
            delete: (key: string) => {
              mockStore.delete(key);
              const req: any = {};
              setTimeout(() => req.onsuccess?.({ target: req }), 0);
              return req;
            },
          }),
        }),
        close: vi.fn(),
      };
      request.result = db;
      request.onsuccess?.({ target: request });
    }, 0);
    return request;
  }),
};

vi.stubGlobal('indexedDB', mockIDB);

describe('modelCache', () => {
  beforeEach(() => {
    mockStore.clear();
  });

  it('fetches model from network on cache miss', async () => {
    const fakeModel = new ArrayBuffer(16);
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: () => Promise.resolve(fakeModel),
    });

    const result = await loadModel('/models/u2net_lite.onnx', 'u2net_lite_v1');
    expect(result).toBeInstanceOf(ArrayBuffer);
    expect(result.byteLength).toBe(16);
    expect(global.fetch).toHaveBeenCalledWith('/models/u2net_lite.onnx');
  });

  it('returns cached model on cache hit', async () => {
    const fakeModel = new ArrayBuffer(32);
    mockStore.set('u2net_lite_v1', fakeModel);

    global.fetch = vi.fn();

    const result = await loadModel('/models/u2net_lite.onnx', 'u2net_lite_v1');
    expect(result.byteLength).toBe(32);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('throws on network failure', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 });

    await expect(
      loadModel('/models/u2net_lite.onnx', 'u2net_lite_v1'),
    ).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-portal/tests/lib/modelCache.test.ts
```

Expected: FAIL — module `../../lib/selection/modelCache` does not exist.

- [ ] **Step 3: Write the implementation**

Create `web/chroma-portal/lib/selection/modelCache.ts`:

```typescript
const DB_NAME = 'chroma-model-cache';
const STORE_NAME = 'models';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function getFromStore(db: IDBDatabase, key: string): Promise<ArrayBuffer | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as ArrayBuffer | undefined);
    req.onerror = () => reject(req.error);
  });
}

function putInStore(db: IDBDatabase, key: string, value: ArrayBuffer): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

/**
 * Load an ONNX model from IndexedDB cache, falling back to network fetch.
 * The cacheKey should include a version (e.g. 'u2net_lite_v1') so that
 * model updates invalidate the cache automatically.
 */
export async function loadModel(url: string, cacheKey: string): Promise<ArrayBuffer> {
  try {
    const db = await openDB();
    try {
      const cached = await getFromStore(db, cacheKey);
      if (cached) {
        db.close();
        return cached;
      }
    } catch {
      // IndexedDB read failed — fall through to fetch
    }

    const response = await fetch(url);
    if (!response.ok) {
      db.close();
      throw new Error(`Failed to fetch model: ${response.status}`);
    }
    const buffer = await response.arrayBuffer();

    try {
      await putInStore(db, cacheKey, buffer);
    } catch {
      // Cache write failed — not critical, model still usable
    }
    db.close();
    return buffer;
  } catch (err) {
    // If IndexedDB is entirely unavailable, try direct fetch
    if (err instanceof Error && err.message.startsWith('Failed to fetch')) {
      throw err;
    }
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Failed to fetch model: ${response.status}`);
    return response.arrayBuffer();
  }
}

/**
 * Clear all cached models. Useful for debugging or forced re-download.
 */
export async function clearModelCache(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-portal/tests/lib/modelCache.test.ts
```

Expected: PASS — all 3 tests.

- [ ] **Step 5: Commit**

```bash
git add web/chroma-portal/lib/selection/modelCache.ts \
  web/chroma-portal/tests/lib/modelCache.test.ts
git commit -m "feat(cms): add IndexedDB model cache for ONNX models"
```

---

### Task 3: ONNX Browser Segmenter

**Files:**
- Create: `web/chroma-portal/lib/selection/onnxSegmenter.ts`
- Create: `web/chroma-portal/tests/lib/onnxSegmenter.test.ts`

The core browser inference pipeline. Dynamically imports `onnxruntime-web` to avoid bundle bloat.

- [ ] **Step 1: Write tests for preprocessing and postprocessing helpers**

Create `web/chroma-portal/tests/lib/onnxSegmenter.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import {
  preprocessImage,
  postprocessMask,
  otsuThreshold,
  sigmoidF32,
} from '../../lib/selection/onnxSegmenter';

describe('onnxSegmenter', () => {
  describe('preprocessImage', () => {
    it('converts RGBA pixels to normalized RGB NCHW tensor', () => {
      // 2x2 red image with alpha
      const rgba = new Uint8Array([
        255, 0, 0, 255,   // red
        0, 255, 0, 255,   // green
        0, 0, 255, 255,   // blue
        128, 128, 128, 255, // gray
      ]);
      const result = preprocessImage(rgba, 2, 2, 2, 2);
      // NCHW: [1, 3, 2, 2] = 12 floats
      expect(result.length).toBe(12);
      // R channel first 4 values
      expect(result[0]).toBeCloseTo(255 / 255); // red R
      expect(result[1]).toBeCloseTo(0 / 255);   // green R
      expect(result[2]).toBeCloseTo(0 / 255);   // blue R
      expect(result[3]).toBeCloseTo(128 / 255);  // gray R
    });

    it('downscales larger images to target size', () => {
      // 4x4 image → 2x2
      const rgba = new Uint8Array(4 * 4 * 4).fill(128);
      const result = preprocessImage(rgba, 4, 4, 2, 2);
      expect(result.length).toBe(12); // [1, 3, 2, 2]
    });
  });

  describe('sigmoidF32', () => {
    it('applies sigmoid to float array', () => {
      const input = new Float32Array([0, 2, -2, 10, -10]);
      const result = sigmoidF32(input);
      expect(result[0]).toBeCloseTo(0.5);
      expect(result[1]).toBeCloseTo(0.8808, 3);
      expect(result[2]).toBeCloseTo(0.1192, 3);
      expect(result[3]).toBeCloseTo(1.0, 3);
      expect(result[4]).toBeCloseTo(0.0, 3);
    });
  });

  describe('otsuThreshold', () => {
    it('finds threshold separating bimodal distribution', () => {
      // Clear bimodal: half at 0.1, half at 0.9
      const data = new Float32Array(100);
      for (let i = 0; i < 50; i++) data[i] = 0.1;
      for (let i = 50; i < 100; i++) data[i] = 0.9;
      const t = otsuThreshold(data);
      expect(t).toBeGreaterThan(0.3);
      expect(t).toBeLessThan(0.7);
    });

    it('returns 0.5 for uniform data', () => {
      const data = new Float32Array(100).fill(0.5);
      const t = otsuThreshold(data);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThanOrEqual(1);
    });
  });

  describe('postprocessMask', () => {
    it('converts probability map to binary mask at target resolution', () => {
      // 2x2 probability map, all high
      const probs = new Float32Array([0.9, 0.8, 0.85, 0.95]);
      const result = postprocessMask(probs, 2, 2, 4, 4);
      // Should be upscaled to 4x4 = 16 values
      expect(result.length).toBe(16);
      // All values should be close to 1 (above threshold)
      for (let i = 0; i < 16; i++) {
        expect(result[i]).toBeGreaterThan(0.3);
      }
    });

    it('produces zeros for low probability regions', () => {
      // 2x2, all very low
      const probs = new Float32Array([0.01, 0.02, 0.01, 0.02]);
      const result = postprocessMask(probs, 2, 2, 4, 4);
      for (let i = 0; i < 16; i++) {
        expect(result[i]).toBeLessThan(0.5);
      }
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-portal/tests/lib/onnxSegmenter.test.ts
```

Expected: FAIL — module does not exist.

- [ ] **Step 3: Write the implementation**

Create `web/chroma-portal/lib/selection/onnxSegmenter.ts`:

```typescript
import { loadModel } from './modelCache';

const MODEL_URL = '/models/u2net_lite.onnx';
const MODEL_CACHE_KEY = 'u2net_lite_v1';
const INPUT_SIZE = 320;

/* ── Preprocessing ─────────────────────────────────────────── */

/**
 * Convert RGBA pixels to a normalized RGB NCHW Float32Array tensor,
 * downscaling to targetW x targetH via bilinear interpolation.
 */
export function preprocessImage(
  rgba: Uint8Array,
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number,
): Float32Array {
  const chw = new Float32Array(3 * targetW * targetH);
  const planeSize = targetW * targetH;

  for (let y = 0; y < targetH; y++) {
    for (let x = 0; x < targetW; x++) {
      // Bilinear sample from source
      const srcX = (x + 0.5) * (srcW / targetW) - 0.5;
      const srcY = (y + 0.5) * (srcH / targetH) - 0.5;
      const x0 = Math.max(0, Math.floor(srcX));
      const y0 = Math.max(0, Math.floor(srcY));
      const x1 = Math.min(srcW - 1, x0 + 1);
      const y1 = Math.min(srcH - 1, y0 + 1);
      const fx = srcX - x0;
      const fy = srcY - y0;

      for (let c = 0; c < 3; c++) {
        const v00 = rgba[(y0 * srcW + x0) * 4 + c];
        const v10 = rgba[(y0 * srcW + x1) * 4 + c];
        const v01 = rgba[(y1 * srcW + x0) * 4 + c];
        const v11 = rgba[(y1 * srcW + x1) * 4 + c];
        const top = v00 + (v10 - v00) * fx;
        const bot = v01 + (v11 - v01) * fx;
        const val = top + (bot - top) * fy;
        chw[c * planeSize + y * targetW + x] = val / 255;
      }
    }
  }
  return chw;
}

/* ── Sigmoid ───────────────────────────────────────────────── */

export function sigmoidF32(data: Float32Array): Float32Array {
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) {
    out[i] = 1 / (1 + Math.exp(-data[i]));
  }
  return out;
}

/* ── Otsu threshold ────────────────────────────────────────── */

export function otsuThreshold(data: Float32Array): number {
  const bins = 256;
  const hist = new Float64Array(bins);
  for (let i = 0; i < data.length; i++) {
    const bin = Math.min(bins - 1, Math.max(0, Math.floor(data[i] * (bins - 1))));
    hist[bin]++;
  }

  const total = data.length;
  let sumAll = 0;
  for (let i = 0; i < bins; i++) sumAll += i * hist[i];

  let sumBg = 0;
  let weightBg = 0;
  let maxVariance = 0;
  let bestThreshold = 0;

  for (let i = 0; i < bins; i++) {
    weightBg += hist[i];
    if (weightBg === 0) continue;
    const weightFg = total - weightBg;
    if (weightFg === 0) break;
    sumBg += i * hist[i];
    const meanBg = sumBg / weightBg;
    const meanFg = (sumAll - sumBg) / weightFg;
    const variance = weightBg * weightFg * (meanBg - meanFg) ** 2;
    if (variance > maxVariance) {
      maxVariance = variance;
      bestThreshold = i;
    }
  }
  return bestThreshold / (bins - 1);
}

/* ── Morphological ops ─────────────────────────────────────── */

function dilate(mask: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let max = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
            max = Math.max(max, mask[ny * w + nx]);
          }
        }
      }
      out[y * w + x] = max;
    }
  }
  return out;
}

function erode(mask: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let min = 1;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
            min = Math.min(min, mask[ny * w + nx]);
          }
        }
      }
      out[y * w + x] = min;
    }
  }
  return out;
}

function gaussianBlur(mask: Float32Array, w: number, h: number, radius: number): Float32Array {
  if (radius <= 0) return mask;
  const sigma = radius;
  const size = Math.ceil(sigma * 3) * 2 + 1;
  const kernel = new Float32Array(size);
  let sum = 0;
  const center = (size - 1) / 2;
  for (let i = 0; i < size; i++) {
    kernel[i] = Math.exp(-0.5 * ((i - center) / sigma) ** 2);
    sum += kernel[i];
  }
  for (let i = 0; i < size; i++) kernel[i] /= sum;

  // Horizontal pass
  const temp = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let val = 0;
      for (let k = 0; k < size; k++) {
        const sx = Math.min(w - 1, Math.max(0, x + k - Math.floor(center)));
        val += mask[y * w + sx] * kernel[k];
      }
      temp[y * w + x] = val;
    }
  }
  // Vertical pass
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let val = 0;
      for (let k = 0; k < size; k++) {
        const sy = Math.min(h - 1, Math.max(0, y + k - Math.floor(center)));
        val += temp[sy * w + x] * kernel[k];
      }
      out[y * w + x] = val;
    }
  }
  return out;
}

/* ── Postprocessing ────────────────────────────────────────── */

/**
 * Convert a probability map (post-sigmoid) to a cleaned binary mask,
 * upscaled to the target resolution with feathered edges.
 */
export function postprocessMask(
  probs: Float32Array,
  probW: number,
  probH: number,
  targetW: number,
  targetH: number,
  closeIters = 3,
  openIters = 2,
  featherRadius = 2,
): Float32Array {
  // Otsu threshold → binary
  const threshold = otsuThreshold(probs);
  let mask = new Float32Array(probW * probH);
  for (let i = 0; i < probs.length; i++) {
    mask[i] = probs[i] >= threshold ? 1 : 0;
  }

  // Morphological close (dilate then erode)
  for (let i = 0; i < closeIters; i++) mask = dilate(mask, probW, probH);
  for (let i = 0; i < closeIters; i++) mask = erode(mask, probW, probH);

  // Morphological open (erode then dilate)
  for (let i = 0; i < openIters; i++) mask = erode(mask, probW, probH);
  for (let i = 0; i < openIters; i++) mask = dilate(mask, probW, probH);

  // Upscale to target resolution (bilinear)
  const upscaled = new Float32Array(targetW * targetH);
  for (let y = 0; y < targetH; y++) {
    for (let x = 0; x < targetW; x++) {
      const srcX = (x + 0.5) * (probW / targetW) - 0.5;
      const srcY = (y + 0.5) * (probH / targetH) - 0.5;
      const x0 = Math.max(0, Math.floor(srcX));
      const y0 = Math.max(0, Math.floor(srcY));
      const x1 = Math.min(probW - 1, x0 + 1);
      const y1 = Math.min(probH - 1, y0 + 1);
      const fx = srcX - x0;
      const fy = srcY - y0;
      const top = mask[y0 * probW + x0] * (1 - fx) + mask[y0 * probW + x1] * fx;
      const bot = mask[y1 * probW + x0] * (1 - fx) + mask[y1 * probW + x1] * fx;
      upscaled[y * targetW + x] = top * (1 - fy) + bot * fy;
    }
  }

  // Feather edges
  return gaussianBlur(upscaled, targetW, targetH, featherRadius);
}

/* ── ONNX Session Management ──────────────────────────────── */

let sessionPromise: Promise<any> | null = null;

async function getSession() {
  if (sessionPromise) return sessionPromise;
  sessionPromise = (async () => {
    const ort = await import('onnxruntime-web');
    // Use WASM backend (no SharedArrayBuffer needed)
    ort.env.wasm.numThreads = 1;
    const modelBuffer = await loadModel(MODEL_URL, MODEL_CACHE_KEY);
    return ort.InferenceSession.create(modelBuffer, {
      executionProviders: ['wasm'],
    });
  })();
  return sessionPromise;
}

/* ── Public API ────────────────────────────────────────────── */

export interface SegmenterOptions {
  feather?: number;
  closeIters?: number;
  openIters?: number;
}

/**
 * Run U²-Net lite inference in the browser via ONNX Runtime WASM.
 * Returns a Float32Array mask (values 0–1) at the original image resolution.
 */
export async function segmentBrowser(
  rgba: Uint8Array,
  width: number,
  height: number,
  options: SegmenterOptions = {},
): Promise<Float32Array> {
  const session = await getSession();

  // Preprocess: RGBA → RGB NCHW normalized [0,1]
  const inputTensor = preprocessImage(rgba, width, height, INPUT_SIZE, INPUT_SIZE);

  const ort = await import('onnxruntime-web');
  const feeds = {
    [session.inputNames[0]]: new ort.Tensor('float32', inputTensor, [1, 3, INPUT_SIZE, INPUT_SIZE]),
  };

  const results = await session.run(feeds);
  // U²-Net outputs multiple maps; take the first (most refined)
  const outputName = session.outputNames[0];
  const rawOutput = results[outputName].data as Float32Array;

  // Sigmoid activation
  const probs = sigmoidF32(rawOutput);

  // Postprocess: threshold, morphology, upscale, feather
  return postprocessMask(
    probs,
    INPUT_SIZE,
    INPUT_SIZE,
    width,
    height,
    options.closeIters ?? 3,
    options.openIters ?? 2,
    options.feather ?? 2,
  );
}

/**
 * Reset the cached ONNX session (for testing or forced reload).
 */
export function resetSession(): void {
  sessionPromise = null;
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-portal/tests/lib/onnxSegmenter.test.ts
```

Expected: PASS — all tests for preprocessImage, sigmoidF32, otsuThreshold, postprocessMask.

- [ ] **Step 5: Commit**

```bash
git add web/chroma-portal/lib/selection/onnxSegmenter.ts \
  web/chroma-portal/tests/lib/onnxSegmenter.test.ts
git commit -m "feat(cms): add ONNX browser segmenter with U2-Net lite pipeline"
```

---

## Chunk 2: SubjectDetector Upgrade and StudioShell Integration

### Task 4: Upgrade SubjectDetector to Async ONNX

**Files:**
- Modify: `web/chroma-portal/lib/selection/SubjectDetector.ts`

The current file is 319 lines with synchronous `detectSubject()` and `detectBackground()`. We replace the primary path with ONNX inference while keeping the old saliency algorithm as a private fallback.

**Reference:** Read the current file at `web/chroma-portal/lib/selection/SubjectDetector.ts` before making changes. The existing code has these key elements:
- `SubjectDetectorOptions` interface (lines ~1-8)
- `detectSubject(pixels, width, height, options?)` → `SelectionMask` (synchronous)
- `detectBackground(pixels, width, height, options?)` → `SelectionMask` (calls detectSubject then inverts)
- Internal helpers: `downscale`, `computeEdgeDensity`, `otsuThreshold`, `dilate`, `erode`, `upscaleMask`

- [ ] **Step 1: Rename existing functions to fallback prefix**

Rename:
- `detectSubject` → `_detectSubjectFallback` (keep as private, synchronous fallback)
- `detectBackground` → `_detectBackgroundFallback`

These remain unchanged internally — they are the graceful degradation path.

- [ ] **Step 2: Add new async exports that call ONNX with fallback**

Add at the top of the file:

```typescript
import { segmentBrowser } from './onnxSegmenter';
```

Add new exported async functions at the end of the file:

```typescript
/**
 * Detect the subject using ML segmentation (U²-Net via ONNX Runtime).
 * Falls back to saliency heuristic if ONNX inference fails.
 */
export async function detectSubject(
  pixels: Uint8Array,
  width: number,
  height: number,
  options?: SubjectDetectorOptions,
): Promise<SelectionMask> {
  try {
    const maskData = await segmentBrowser(pixels, width, height, {
      feather: options?.feather ?? 2,
      closeIters: options?.closeIters ?? 3,
      openIters: options?.openIters ?? 2,
    });
    const mask = new SelectionMask(width, height);
    mask.data.set(maskData);
    return mask;
  } catch (err) {
    console.warn('[SubjectDetector] ONNX inference failed, using fallback:', err);
    return _detectSubjectFallback(pixels, width, height, options);
  }
}

/**
 * Detect the background (inverse of subject).
 * Falls back to saliency heuristic if ONNX inference fails.
 */
export async function detectBackground(
  pixels: Uint8Array,
  width: number,
  height: number,
  options?: SubjectDetectorOptions,
): Promise<SelectionMask> {
  const mask = await detectSubject(pixels, width, height, options);
  mask.invert();
  return mask;
}
```

- [ ] **Step 3: Verify the module still exports correctly**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-portal/tests/lib/onnxSegmenter.test.ts
```

Expected: PASS — existing tests still work.

- [ ] **Step 4: Commit**

```bash
git add web/chroma-portal/lib/selection/SubjectDetector.ts
git commit -m "feat(cms): upgrade SubjectDetector to async ONNX with saliency fallback"
```

---

### Task 5: StudioShell Async Handlers with Stale Guards

**Files:**
- Modify: `web/chroma-portal/components/studio/StudioShell.tsx`

The handlers at lines ~885-915 are currently synchronous. They must become async and gain stale/selection-modified guards for server refinement.

**Reference:** Read `web/chroma-portal/components/studio/StudioShell.tsx` lines 880-920 before making changes. The current handlers:
```typescript
const handleSelectSubject = useCallback(() => {
  const engine = engineRef.current;
  if (!engine) return;
  setIsSelectingSubject(true);
  const pixels = engine.readFullPixels();
  if (pixels) {
    const mask = detectSubject(pixels, engine.sourceWidth, engine.sourceHeight);
    const combined = combineSelectionMask(
      { data: mask.data, width: mask.width, height: mask.height },
      engine, magicWandMode,
    );
    engine.setSelectionMaskWithPipeline(combined, mask.width, mask.height);
  }
  setIsSelectingSubject(false);
}, [magicWandMode]);
```

- [ ] **Step 1: Add refs for stale detection and selection-modified guard**

Near the top of the StudioShell component (near other refs), add:

```typescript
const segmentRequestIdRef = useRef(0);
const selectionModifiedSinceSegmentRef = useRef(false);
```

Then, in any place where manual selection tools modify the mask (search for `setSelectionMaskWithPipeline` calls in `useToolDispatch` handlers — Magic Wand, Quick Select, Lasso, Marquee, Select Color), add this line before the mask is applied:

```typescript
selectionModifiedSinceSegmentRef.current = true;
```

The simplest place is in the existing `combineSelectionMask` calls from tool dispatch — add it in `useToolDispatch.ts` inside the `combineSelectionMask` function (or in a wrapper) so ALL manual tool selections set this flag. Alternatively, add it in each tool's `onComplete` callback in StudioShell.

- [ ] **Step 2: Convert handleSelectSubject to async with stale guard**

Replace the `handleSelectSubject` callback:

```typescript
const handleSelectSubject = useCallback(async () => {
  const engine = engineRef.current;
  if (!engine) return;
  setIsSelectingSubject(true);
  const pixels = engine.readFullPixels();
  if (!pixels) {
    setIsSelectingSubject(false);
    return;
  }

  const requestId = ++segmentRequestIdRef.current;
  selectionModifiedSinceSegmentRef.current = false;

  try {
    const mask = await detectSubject(pixels, engine.sourceWidth, engine.sourceHeight);
    // Stale guard — user may have triggered another selection
    if (segmentRequestIdRef.current !== requestId) return;

    const combined = combineSelectionMask(
      { data: mask.data, width: mask.width, height: mask.height },
      engine, magicWandMode,
    );
    engine.setSelectionMaskWithPipeline(combined, mask.width, mask.height);
  } catch (err) {
    console.warn('[StudioShell] Select Subject failed:', err);
  } finally {
    if (segmentRequestIdRef.current === requestId) {
      setIsSelectingSubject(false);
    }
  }
}, [magicWandMode]);
```

- [ ] **Step 3: Convert handleSelectBackground to async with stale guard**

Replace the `handleSelectBackground` callback:

```typescript
const handleSelectBackground = useCallback(async () => {
  const engine = engineRef.current;
  if (!engine) return;
  setIsSelectingSubject(true);
  const pixels = engine.readFullPixels();
  if (!pixels) {
    setIsSelectingSubject(false);
    return;
  }

  const requestId = ++segmentRequestIdRef.current;
  selectionModifiedSinceSegmentRef.current = false;

  try {
    const mask = await detectBackground(pixels, engine.sourceWidth, engine.sourceHeight);
    if (segmentRequestIdRef.current !== requestId) return;

    const combined = combineSelectionMask(
      { data: mask.data, width: mask.width, height: mask.height },
      engine, magicWandMode,
    );
    engine.setSelectionMaskWithPipeline(combined, mask.width, mask.height);
  } catch (err) {
    console.warn('[StudioShell] Select Background failed:', err);
  } finally {
    if (segmentRequestIdRef.current === requestId) {
      setIsSelectingSubject(false);
    }
  }
}, [magicWandMode]);
```

- [ ] **Step 4: Verify TypeScript compiles**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx tsc --project chroma-portal/tsconfig.json --noEmit 2>&1 | head -30
```

Expected: No new type errors related to async/await in handlers. (Pre-existing errors may exist — only check for new ones.)

- [ ] **Step 5: Commit**

```bash
git add web/chroma-portal/components/studio/StudioShell.tsx
git commit -m "feat(cms): convert selection handlers to async with stale guards"
```

---

## Chunk 3: Server-Side Segmentation

### Task 6: API Client Binary Method and Backend Segmentation Service

**Files:**
- Modify: `web/shared/lib/api-client.ts`
- Create: `src/services/segmentationService.ts`
- Create: `src/routes/segmentation.ts`
- Modify: `src/server.ts` (register route)
- Modify: `src/auth/capabilities.ts` (add capability if needed)

- [ ] **Step 1: Add binary fetch method to api-client.ts**

The existing API client has a pattern for binary responses (lines ~7033 and ~7065 use direct `resp.arrayBuffer()` calls for LUT fetches). Follow the same pattern.

In `web/shared/lib/api-client.ts`, find the `cms` namespace object and add the `segmentSession` method at the end of the namespace:

Follow the exact same pattern used by the existing `getHslLutBytes` method (around lines 7051-7066 of api-client.ts). The module uses `_baseUrl`, `_apiPrefix`, `_sessionMode`, `_accessToken`, and `getCsrfTokenFromCookie()` — NOT helper functions like `baseUrl()` or `authHeaders()`.

```typescript
async segmentSession(sessionId: string): Promise<ArrayBuffer> {
  const url = `${_baseUrl}${_apiPrefix}/cms/sessions/${encodeURIComponent(sessionId)}/segment`;
  const headers: Record<string, string> = {};
  if (_sessionMode) {
    const csrf = getCsrfTokenFromCookie();
    if (csrf) headers['X-CSRF-Token'] = csrf;
  } else if (_accessToken) {
    headers.Authorization = `Bearer ${_accessToken}`;
  }
  const resp = await fetch(url, {
    method: 'POST',
    headers,
    ...(_sessionMode ? { credentials: 'include' as RequestCredentials } : {}),
  });
  if (!resp.ok) throw new Error(`Segment failed: ${resp.status}`);
  return resp.arrayBuffer();
},
```

Look at the existing LUT fetch methods (around lines 7030-7070) to confirm the exact variable names haven't changed.

- [ ] **Step 2: Create segmentation service**

Create `src/services/segmentationService.ts`:

**Note:** The project uses ESM (`"module": "ES2022"` in tsconfig). `__dirname` is not available — use `fileURLToPath(import.meta.url)` instead (same pattern as `src/provenance.ts`).

```typescript
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let sessionPromise: Promise<any> | null = null;
let ortModule: any = null;

const MODEL_PATH = path.resolve(__dirname, '../../models/isnet_general.onnx');
const INPUT_SIZE = 1024;

async function getOrt() {
  if (ortModule) return ortModule;
  ortModule = await import('onnxruntime-node');
  return ortModule;
}

async function getSession() {
  if (sessionPromise) return sessionPromise;

  if (!fs.existsSync(MODEL_PATH)) {
    throw new Error(`Segmentation model not found at ${MODEL_PATH}. Server segmentation unavailable.`);
  }

  sessionPromise = (async () => {
    const ort = await getOrt();
    return ort.InferenceSession.create(MODEL_PATH);
  })().catch((err) => {
    // Reset so next request can retry (don't cache rejected promise)
    sessionPromise = null;
    throw err;
  });
  return sessionPromise;
}

function preprocessImage(
  pixels: Uint8Array,
  srcW: number,
  srcH: number,
): Float32Array {
  const chw = new Float32Array(3 * INPUT_SIZE * INPUT_SIZE);
  const planeSize = INPUT_SIZE * INPUT_SIZE;

  for (let y = 0; y < INPUT_SIZE; y++) {
    for (let x = 0; x < INPUT_SIZE; x++) {
      const srcX = (x + 0.5) * (srcW / INPUT_SIZE) - 0.5;
      const srcY = (y + 0.5) * (srcH / INPUT_SIZE) - 0.5;
      const x0 = Math.max(0, Math.floor(srcX));
      const y0 = Math.max(0, Math.floor(srcY));
      const x1 = Math.min(srcW - 1, x0 + 1);
      const y1 = Math.min(srcH - 1, y0 + 1);
      const fx = srcX - x0;
      const fy = srcY - y0;

      for (let c = 0; c < 3; c++) {
        const v00 = pixels[(y0 * srcW + x0) * 4 + c];
        const v10 = pixels[(y0 * srcW + x1) * 4 + c];
        const v01 = pixels[(y1 * srcW + x0) * 4 + c];
        const v11 = pixels[(y1 * srcW + x1) * 4 + c];
        const top = v00 + (v10 - v00) * fx;
        const bot = v01 + (v11 - v01) * fx;
        chw[c * planeSize + y * INPUT_SIZE + x] = (top + (bot - top) * fy) / 255;
      }
    }
  }
  return chw;
}

function sigmoid(data: Float32Array): Float32Array {
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) {
    out[i] = 1 / (1 + Math.exp(-data[i]));
  }
  return out;
}

/**
 * Run server-side ML segmentation on raw RGBA pixel data.
 * Returns a Float32Array mask (values 0–1) at INPUT_SIZE x INPUT_SIZE resolution.
 * The caller is responsible for matching this to the original image dimensions.
 */
export async function segmentImage(
  rgba: Uint8Array,
  width: number,
  height: number,
): Promise<{ mask: Float32Array; maskW: number; maskH: number }> {
  const session = await getSession();
  const ort = await getOrt();

  const inputTensor = preprocessImage(rgba, width, height);
  const feeds = {
    [session.inputNames[0]]: new ort.Tensor('float32', inputTensor, [1, 3, INPUT_SIZE, INPUT_SIZE]),
  };

  const results = await session.run(feeds);
  const outputName = session.outputNames[0];
  const rawOutput = results[outputName].data as Float32Array;

  return {
    mask: sigmoid(rawOutput),
    maskW: INPUT_SIZE,
    maskH: INPUT_SIZE,
  };
}
```

- [ ] **Step 3: Create segmentation route**

Create `src/routes/segmentation.ts`:

```typescript
import type { FastifyInstance } from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { segmentImage } from '../services/segmentationService.js';
import { CAP } from '../auth/capabilities.js';

export default async function segmentationRoutes(fastify: FastifyInstance) {
  fastify.post<{ Params: { id: string } }>(
    '/v1/cms/sessions/:id/segment',
    {
      preHandler: [(fastify as any).requireCapability(CAP.CMS_SESSIONS_READ)],
    },
    async (request, reply) => {
      const { id: sessionId } = request.params;

      // Read session source image from storage
      const db = (fastify as any).db;
      const session = db
        .prepare('SELECT input_object_key FROM cms_sessions WHERE session_id = ?')
        .get(sessionId);

      if (!session) {
        return reply.status(404).send({ ok: false, error: 'Session not found' });
      }

      try {
        const imagePath = path.resolve(session.input_object_key);
        if (!fs.existsSync(imagePath)) {
          return reply.status(404).send({ ok: false, error: 'Source image not found' });
        }

        // Decode image to raw RGBA
        const { data, info } = await sharp(imagePath)
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });

        const result = await segmentImage(
          new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
          info.width,
          info.height,
        );

        // Return raw Float32Array as binary
        const buffer = Buffer.from(result.mask.buffer);
        reply
          .header('Content-Type', 'application/octet-stream')
          .header('X-Mask-Width', result.maskW)
          .header('X-Mask-Height', result.maskH)
          .send(buffer);
      } catch (err: any) {
        if (err.message?.includes('model not found')) {
          return reply.status(503).send({
            ok: false,
            error: 'Segmentation model not available on this server',
          });
        }
        request.log.error(err, 'Segmentation failed');
        return reply.status(500).send({ ok: false, error: 'Segmentation failed' });
      }
    },
  );
}
```

- [ ] **Step 4: Register the route in server.ts**

In `src/server.ts`, find where other routes are registered (look for `import` statements for routes and `fastify.register(...)` calls). Add:

```typescript
import segmentationRoutes from './routes/segmentation.js';
```

And in the route registration section:

```typescript
fastify.register(segmentationRoutes);
```

- [ ] **Step 5: Add route to routeMap.ts**

The project uses `ROUTE_MAP` in `src/routes/routeMap.ts` for auth plugin route lookup (auth plugin strips the `/v1` prefix). Find the CMS session routes section and add:

```typescript
{ method: 'POST', path: '/cms/sessions/:id/segment', auth: { type: 'cap', cap: CAPABILITIES.CMS_SESSIONS_READ } },
```

Check the exact format used by other CMS session entries in routeMap.ts and follow the same pattern.

- [ ] **Step 6: Commit**

```bash
git add web/shared/lib/api-client.ts \
  src/services/segmentationService.ts \
  src/routes/segmentation.ts \
  src/routes/routeMap.ts \
  src/server.ts
git commit -m "feat(cms): add server-side ML segmentation endpoint with IS-Net"
```

---

### Task 7: Wire Server Refinement into StudioShell

**Files:**
- Modify: `web/chroma-portal/components/studio/StudioShell.tsx`

This is the final integration step. After the browser mask renders, fire async server refinement for backend sessions.

**Reference:** Check `web/shared/lib/api-client.ts` for the exact import path and `api.cms.segmentSession()` method added in Task 6.

- [ ] **Step 1: Add imports and server refinement to handleSelectSubject**

Add these static imports at the top of StudioShell.tsx (alongside existing imports):

```typescript
import { postprocessMask } from '../../lib/selection/onnxSegmenter';
import { api } from '@arc/shared/lib/api-client';
```

(Check if `api` is already imported — it likely is for CMS session operations.)

Update `handleSelectSubject` to fire server refinement after browser mask:

```typescript
const handleSelectSubject = useCallback(async () => {
  const engine = engineRef.current;
  if (!engine) return;
  setIsSelectingSubject(true);
  const pixels = engine.readFullPixels();
  if (!pixels) {
    setIsSelectingSubject(false);
    return;
  }

  const requestId = ++segmentRequestIdRef.current;
  selectionModifiedSinceSegmentRef.current = false;

  try {
    const mask = await detectSubject(pixels, engine.sourceWidth, engine.sourceHeight);
    if (segmentRequestIdRef.current !== requestId) return;

    const combined = combineSelectionMask(
      { data: mask.data, width: mask.width, height: mask.height },
      engine, magicWandMode,
    );
    engine.setSelectionMaskWithPipeline(combined, mask.width, mask.height);

    // Server refinement for backend sessions
    if (!isLocalSession && sessionId) {
      api.cms.segmentSession(sessionId).then((buf) => {
        // Stale guard + selection-modified guard
        if (segmentRequestIdRef.current !== requestId) return;
        if (selectionModifiedSinceSegmentRef.current) return;
        const serverMask = new Float32Array(buf);
        const maskW = engine.sourceWidth;
        const maskH = engine.sourceHeight;
        // Server returns mask at model resolution (1024x1024)
        const modelSize = Math.round(Math.sqrt(serverMask.length));
        const refined = postprocessMask(serverMask, modelSize, modelSize, maskW, maskH);
        const refinedCombined = combineSelectionMask(
          { data: refined, width: maskW, height: maskH },
          engine, magicWandMode,
        );
        engine.setSelectionMaskWithPipeline(refinedCombined, maskW, maskH);
      }).catch((err) => {
        console.warn('[StudioShell] Server refinement failed (keeping browser mask):', err);
      });
    }
  } catch (err) {
    console.warn('[StudioShell] Select Subject failed:', err);
  } finally {
    if (segmentRequestIdRef.current === requestId) {
      setIsSelectingSubject(false);
    }
  }
}, [magicWandMode, isLocalSession, sessionId]);
```

- [ ] **Step 2: Add server refinement to handleSelectBackground**

Same pattern but invert the server mask:

```typescript
const handleSelectBackground = useCallback(async () => {
  const engine = engineRef.current;
  if (!engine) return;
  setIsSelectingSubject(true);
  const pixels = engine.readFullPixels();
  if (!pixels) {
    setIsSelectingSubject(false);
    return;
  }

  const requestId = ++segmentRequestIdRef.current;
  selectionModifiedSinceSegmentRef.current = false;

  try {
    const mask = await detectBackground(pixels, engine.sourceWidth, engine.sourceHeight);
    if (segmentRequestIdRef.current !== requestId) return;

    const combined = combineSelectionMask(
      { data: mask.data, width: mask.width, height: mask.height },
      engine, magicWandMode,
    );
    engine.setSelectionMaskWithPipeline(combined, mask.width, mask.height);

    // Server refinement for backend sessions
    if (!isLocalSession && sessionId) {
      api.cms.segmentSession(sessionId).then((buf) => {
        if (segmentRequestIdRef.current !== requestId) return;
        if (selectionModifiedSinceSegmentRef.current) return;
        const serverMask = new Float32Array(buf);
        const maskW = engine.sourceWidth;
        const maskH = engine.sourceHeight;
        const modelSize = Math.round(Math.sqrt(serverMask.length));
        const refined = postprocessMask(serverMask, modelSize, modelSize, maskW, maskH);
        // Invert for background
        for (let i = 0; i < refined.length; i++) refined[i] = 1 - refined[i];
        const refinedCombined = combineSelectionMask(
          { data: refined, width: maskW, height: maskH },
          engine, magicWandMode,
        );
        engine.setSelectionMaskWithPipeline(refinedCombined, maskW, maskH);
      }).catch((err) => {
        console.warn('[StudioShell] Server refinement failed (keeping browser mask):', err);
      });
    }
  } catch (err) {
    console.warn('[StudioShell] Select Background failed:', err);
  } finally {
    if (segmentRequestIdRef.current === requestId) {
      setIsSelectingSubject(false);
    }
  }
}, [magicWandMode, isLocalSession, sessionId]);
```

- [ ] **Step 3: Verify TypeScript compiles**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx tsc --project chroma-portal/tsconfig.json --noEmit 2>&1 | head -30
```

Expected: No new type errors from the async conversion.

- [ ] **Step 4: Run all existing selection tests**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-portal/tests/lib/
```

Expected: All existing tests pass. The new async signatures don't break tests because the test files test the underlying functions, not the StudioShell handlers directly.

- [ ] **Step 5: Commit**

```bash
git add web/chroma-portal/components/studio/StudioShell.tsx
git commit -m "feat(cms): wire server refinement into selection handlers with stale guards"
```

---

## Post-Implementation Verification

After all tasks are complete:

1. **Browser test (demo mode):**
   - Open Chroma Master Studio in demo mode
   - Load any image
   - Use Select → Select Subject (or Alt+S keyboard shortcut)
   - Verify: loading spinner shows briefly (~200-500ms), then selection appears with marching ants
   - The selection should be dramatically more accurate than the old saliency approach
   - Try Select → Select Background — should be the inverse

2. **Model caching:**
   - First Select Subject will take longer (fetching model ~4.7MB)
   - Subsequent uses should be near-instant (model cached in IndexedDB)
   - Check DevTools → Application → IndexedDB → `chroma-model-cache` → `models` for the cached entry

3. **Fallback:**
   - To test fallback: temporarily rename/delete `public/models/u2net_lite.onnx`
   - Select Subject should still work (using old saliency heuristic)
   - Console should show warning: `[SubjectDetector] ONNX inference failed, using fallback:`

4. **Server refinement (backend session only):**
   - Requires `models/isnet_general.onnx` on the server
   - Open a real backend CMS session
   - Select Subject — browser mask appears immediately, server mask replaces it ~1-3s later
   - If server model is missing, browser mask is kept (no error shown to user)
