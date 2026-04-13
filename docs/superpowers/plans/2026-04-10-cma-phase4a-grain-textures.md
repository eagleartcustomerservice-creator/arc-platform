# CMA Phase 4A — Grain Texture Loading Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire `BrushSettings.grainAssetId` to actual WebGL textures so the GPU dab shader's grain compositing path activates during painting.

**Architecture:** A one-time generator script creates 6 placeholder PNG files in the Next.js `public/` folder. `CmaCanvas` gains a `TextureManager`-backed lazy loader: a `useEffect` triggers on `grainAssetId` changes, fetches asset metadata once from the API, loads the image, and uploads it to the GPU. `paintDab` reads the cached texture synchronously on every dab.

**Tech Stack:** `pngjs` (PNG generation — already in root node_modules), `TextureManager` from `@arc/chroma-engine`, React `useEffect`, Vitest (tests run from `web/` via `npm test`)

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `scripts/gen-grain-textures.mjs` | Create | Generates 6 procedural 256×256 grayscale PNGs |
| `web/chroma-artist-portal/public/builtin/textures/*.png` | Create (6 files) | Static grain texture images served by Next.js |
| `web/chroma-artist-portal/components/CmaCanvas.tsx` | Modify | Grain loading pipeline, `resolveGrainUrl` export, `paintDab` fixes |
| `web/chroma-artist-portal/tests/GrainTextureLoader.test.ts` | Create | Unit tests for `resolveGrainUrl` |

---

## Task 1: Generate Placeholder Grain Texture PNGs

**Files:**
- Create: `scripts/gen-grain-textures.mjs`
- Create (output): `web/chroma-artist-portal/public/builtin/textures/grain_rough_paper.png`
- Create (output): `web/chroma-artist-portal/public/builtin/textures/grain_canvas_coarse.png`
- Create (output): `web/chroma-artist-portal/public/builtin/textures/grain_linen.png`
- Create (output): `web/chroma-artist-portal/public/builtin/textures/grain_aged_parchment.png`
- Create (output): `web/chroma-artist-portal/public/builtin/textures/grain_stone_cold.png`
- Create (output): `web/chroma-artist-portal/public/builtin/textures/grain_noise.png`

- [ ] **Step 1: Create the generator script**

Write `scripts/gen-grain-textures.mjs` with the following complete content:

```javascript
// scripts/gen-grain-textures.mjs
// Run from repo root: node scripts/gen-grain-textures.mjs
// Generates 6 procedural 256x256 RGBA grayscale PNGs for grain textures.
// pngjs is a root devDependency — no install needed.
import { createRequire } from 'module';
import { writeFileSync, mkdirSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const require = createRequire(import.meta.url);
const { PNG } = require('pngjs');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT = path.join(
  __dirname, '..', 'web', 'chroma-artist-portal', 'public', 'builtin', 'textures',
);
const S = 256;

mkdirSync(OUTPUT, { recursive: true });

// Deterministic noise — returns 0..1
function noise(nx, ny, seed) {
  const v = Math.sin(nx * 127.1 + ny * 311.7 + seed * 74.3) * 43758.5453;
  return v - Math.floor(v);
}

// Fractal Brownian Motion: sum of octaves of noise
function fbm(nx, ny, seed, octaves) {
  let val = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += noise(nx * freq, ny * freq, seed + i * 100) * amp;
    amp *= 0.5;
    freq *= 2;
  }
  return val; // ~0..1
}

function clamp(v) { return Math.max(0, Math.min(255, Math.round(v))); }

function writePng(name, fillFn) {
  const png = new PNG({ width: S, height: S, filterType: -1 });
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const v = fillFn(x / S, y / S, x, y);
      png.data[i]     = clamp(v);
      png.data[i + 1] = clamp(v);
      png.data[i + 2] = clamp(v);
      png.data[i + 3] = 255;
    }
  }
  const buf = PNG.sync.write(png);
  writeFileSync(path.join(OUTPUT, name), buf);
  console.log(`  wrote ${name}`);
}

console.log('Generating grain textures →', OUTPUT);

// 1. Rough paper: 4-octave mid-frequency noise, mid-range brightness (paper feel)
writePng('grain_rough_paper.png', (nx, ny) =>
  140 + fbm(nx * 6, ny * 6, 1, 4) * 80,
);

// 2. Coarse canvas: 3-octave low-frequency, full contrast
writePng('grain_canvas_coarse.png', (nx, ny) =>
  fbm(nx * 2.5, ny * 2.5, 2, 3) * 255,
);

// 3. Linen: sine-wave horizontal + vertical fibers with micro noise overlay
writePng('grain_linen.png', (nx, ny) => {
  const h = (Math.sin(ny * S * 0.245) + 1) * 0.5; // ~10 horizontal fibers
  const v = (Math.sin(nx * S * 0.175) + 1) * 0.5; // ~7 vertical fibers
  const micro = noise(nx * 128, ny * 128, 3) * 0.2;
  return (h * 0.6 + v * 0.4) * 0.8 * 255 + micro * 255;
});

// 4. Aged parchment: smooth noise + center-bright vignette
writePng('grain_aged_parchment.png', (nx, ny) => {
  const dx = nx - 0.5, dy = ny - 0.5;
  const vignette = 1 - Math.min(1, Math.sqrt(dx * dx + dy * dy) * 1.2);
  return 160 + fbm(nx * 3, ny * 3, 4, 3) * 60 + vignette * 20;
});

// 5. Cold stone: high-frequency 5-octave fine noise
writePng('grain_stone_cold.png', (nx, ny) =>
  fbm(nx * 20, ny * 20, 5, 5) * 255,
);

// 6. Fine noise: pure per-pixel random values
writePng('grain_noise.png', (nx, ny) =>
  noise(nx * 256, ny * 256, 6) * 255,
);

console.log('Done.');
```

- [ ] **Step 2: Run the generator**

```bash
node scripts/gen-grain-textures.mjs
```

Expected output:
```
Generating grain textures → .../web/chroma-artist-portal/public/builtin/textures
  wrote grain_rough_paper.png
  wrote grain_canvas_coarse.png
  wrote grain_linen.png
  wrote grain_aged_parchment.png
  wrote grain_stone_cold.png
  wrote grain_noise.png
Done.
```

- [ ] **Step 3: Verify the 6 files exist**

```bash
ls -lh web/chroma-artist-portal/public/builtin/textures/
```

Expected: 6 `.png` files, each 1–15 KB.

- [ ] **Step 4: Commit**

```bash
git add scripts/gen-grain-textures.mjs web/chroma-artist-portal/public/builtin/textures/
git commit -m "feat(cma): add grain texture generator script and 6 placeholder PNGs"
```

---

## Task 2: Add `resolveGrainUrl` Helper + Unit Tests

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx` (add export before `CmaCanvas` function)
- Create: `web/chroma-artist-portal/tests/GrainTextureLoader.test.ts`

- [ ] **Step 1: Write the failing test**

Create `web/chroma-artist-portal/tests/GrainTextureLoader.test.ts`:

```typescript
// web/chroma-artist-portal/tests/GrainTextureLoader.test.ts
import { describe, it, expect } from 'vitest';
import { resolveGrainUrl } from '../components/CmaCanvas';

const ASSETS = [
  { asset_id: 'ta_grain_rough_paper',   file_path: 'builtin/textures/grain_rough_paper.png' },
  { asset_id: 'ta_grain_canvas_coarse', file_path: 'builtin/textures/grain_canvas_coarse.png' },
  { asset_id: 'ta_grain_noise',         file_path: 'builtin/textures/grain_noise.png' },
];

describe('resolveGrainUrl', () => {
  it('returns prefixed URL for a known asset ID', () => {
    expect(resolveGrainUrl(ASSETS, 'ta_grain_rough_paper'))
      .toBe('/builtin/textures/grain_rough_paper.png');
  });

  it('returns null for an unknown asset ID', () => {
    expect(resolveGrainUrl(ASSETS, 'ta_unknown')).toBeNull();
  });

  it('returns null for an empty asset list', () => {
    expect(resolveGrainUrl([], 'ta_grain_rough_paper')).toBeNull();
  });

  it('constructs URL with leading slash from file_path', () => {
    expect(resolveGrainUrl(ASSETS, 'ta_grain_canvas_coarse'))
      .toBe('/builtin/textures/grain_canvas_coarse.png');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd web && npx vitest run GrainTextureLoader --reporter=verbose
```

Expected: FAIL — `resolveGrainUrl` is not exported from `CmaCanvas`.

- [ ] **Step 3: Add `resolveGrainUrl` export to `CmaCanvas.tsx`**

In `web/chroma-artist-portal/components/CmaCanvas.tsx`, add the following immediately before the `DEFAULT_BRUSH` constant (currently at line 40). Insert after the import block (around line 9):

```typescript
/** Maps a grain asset ID to its browser URL. Exported for unit testing. */
export function resolveGrainUrl(
  assetList: { asset_id: string; file_path: string }[],
  assetId: string,
): string | null {
  const asset = assetList.find(a => a.asset_id === assetId);
  return asset ? `/${asset.file_path}` : null;
}
```

Place it after the last `import` statement and before the `interface Props` block (before line 10 in the current file). Exact insertion — add it between line 8 (`import { api } from '@arc/shared/lib/api-client';`) and line 10 (`interface Props {`):

```typescript
import { api } from '@arc/shared/lib/api-client';

/** Maps a grain asset ID to its browser URL. Exported for unit testing. */
export function resolveGrainUrl(
  assetList: { asset_id: string; file_path: string }[],
  assetId: string,
): string | null {
  const asset = assetList.find(a => a.asset_id === assetId);
  return asset ? `/${asset.file_path}` : null;
}

interface Props {
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd web && npx vitest run GrainTextureLoader --reporter=verbose
```

Expected: 4 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add web/chroma-artist-portal/components/CmaCanvas.tsx \
        web/chroma-artist-portal/tests/GrainTextureLoader.test.ts
git commit -m "feat(cma): add resolveGrainUrl helper + unit tests"
```

---

## Task 3: Wire Grain Texture Loading into `CmaCanvas`

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx`

This task makes three changes to `CmaCanvas.tsx`:
1. Add `TextureManager` to imports + `loadGrainTexture` to `LiveProps`
2. Add grain loader in the mount effect (lazy fetch → image load → GPU upload)
3. Add `useEffect` to trigger loading when `grainAssetId` changes
4. Update `paintDab` to pass `grainTexture` and fix `grainDepth` scale
5. Add `textureMgr.destroy()` to cleanup

- [ ] **Step 1: Add `TextureManager` to the chroma-engine import**

Current line 4:
```typescript
import { EngineCore, BrushEngine, LayerManager, LayerCompositor, AutoSave } from '@arc/chroma-engine';
```

Replace with:
```typescript
import { EngineCore, BrushEngine, LayerManager, LayerCompositor, AutoSave, TextureManager } from '@arc/chroma-engine';
```

- [ ] **Step 2: Add `loadGrainTexture` to the `LiveProps` interface**

Current `LiveProps` interface (lines 28–38):
```typescript
interface LiveProps {
  activeTool: Tool;
  brushSettings: BrushSettings;
  foregroundColor: HsbColor;
  isPanningRef: React.MutableRefObject<boolean>;
  activeLayerId: string;
  layers: Layer[];
  onStrokeEnd?: (entry: UndoEntry) => void;
  onColorPicked?: (color: HsbColor) => void;
  onSaveStatusChange?: (status: SaveStatus) => void;
}
```

Replace with:
```typescript
interface LiveProps {
  activeTool: Tool;
  brushSettings: BrushSettings;
  foregroundColor: HsbColor;
  isPanningRef: React.MutableRefObject<boolean>;
  activeLayerId: string;
  layers: Layer[];
  onStrokeEnd?: (entry: UndoEntry) => void;
  onColorPicked?: (color: HsbColor) => void;
  onSaveStatusChange?: (status: SaveStatus) => void;
  loadGrainTexture?: (assetId: string) => Promise<void>;
}
```

- [ ] **Step 3: Add the grain texture loader inside the mount effect**

In the mount effect (starting at line 196), find the block that begins with `onReadyRef.current?.(engine, brush);` (currently around line 432). Insert the grain texture loading setup immediately **before** that line:

```typescript
    // ─── Grain texture loading ─────────────────────────────────────────────────
    const textureMgr = new TextureManager(engine.gl);
    const grainLoading = new Map<string, Promise<void>>();
    let assetMetaCache: { asset_id: string; file_path: string }[] | null = null;

    async function loadGrainTexture(assetId: string): Promise<void> {
      if (textureMgr.get(assetId)) return;           // already cached
      if (grainLoading.has(assetId)) return;          // in-flight

      const p = (async () => {
        if (!assetMetaCache) {
          const res = await fetch('/v1/chroma-artist/assets/textures');
          const json = await res.json();
          assetMetaCache = (json.data ?? []) as { asset_id: string; file_path: string }[];
        }
        const url = resolveGrainUrl(assetMetaCache, assetId);
        if (!url) return;
        await new Promise<void>((resolve, reject) => {
          const img = new Image();
          img.onload = () => { textureMgr.loadImage(assetId, img); resolve(); };
          img.onerror = () => reject(new Error(`grain texture load failed: ${url}`));
          img.src = url;
        });
      })();

      grainLoading.set(assetId, p);
      try { await p; } catch (err) {
        console.warn('[CmaCanvas] grain texture error:', err);
      }
    }

    liveRef.current.loadGrainTexture = loadGrainTexture;
    // ───────────────────────────────────────────────────────────────────────────

    onReadyRef.current?.(engine, brush);
```

The complete block goes between the gradient merge setup and `onReadyRef.current?.(engine, brush)`. Concretely, the mount effect ending currently looks like:

```typescript
    onReadyRef.current?.(engine, brush);

    function mergeGradient(pixels: Uint8Array) {
```

Change it to:

```typescript
    // ─── Grain texture loading ─────────────────────────────────────────────────
    const textureMgr = new TextureManager(engine.gl);
    const grainLoading = new Map<string, Promise<void>>();
    let assetMetaCache: { asset_id: string; file_path: string }[] | null = null;

    async function loadGrainTexture(assetId: string): Promise<void> {
      if (textureMgr.get(assetId)) return;
      if (grainLoading.has(assetId)) return;

      const p = (async () => {
        if (!assetMetaCache) {
          const res = await fetch('/v1/chroma-artist/assets/textures');
          const json = await res.json();
          assetMetaCache = (json.data ?? []) as { asset_id: string; file_path: string }[];
        }
        const url = resolveGrainUrl(assetMetaCache, assetId);
        if (!url) return;
        await new Promise<void>((resolve, reject) => {
          const img = new Image();
          img.onload = () => { textureMgr.loadImage(assetId, img); resolve(); };
          img.onerror = () => reject(new Error(`grain texture load failed: ${url}`));
          img.src = url;
        });
      })();

      grainLoading.set(assetId, p);
      try { await p; } catch (err) {
        console.warn('[CmaCanvas] grain texture error:', err);
      }
    }

    liveRef.current.loadGrainTexture = loadGrainTexture;
    // ───────────────────────────────────────────────────────────────────────────

    onReadyRef.current?.(engine, brush);

    function mergeGradient(pixels: Uint8Array) {
```

- [ ] **Step 4: Add `textureMgr.destroy()` to the mount effect cleanup**

In the mount effect return function (currently lines 445–458):

```typescript
    return () => {
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerup', pointerUp);
      canvas.removeEventListener('pointercancel', pointerCancel);
      ro.disconnect();
      engine.viewport.detach(canvas);
      autoSave.destroy();
      compositor.destroy();
      layerMgr.destroy(engine.gl);
      brush.destroy();
      engine.destroy();
      engineRef.current = layerMgrRef.current = compositorRef.current = autoSaveRef.current = brushRef.current = null;
    };
```

Replace with:

```typescript
    return () => {
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerup', pointerUp);
      canvas.removeEventListener('pointercancel', pointerCancel);
      ro.disconnect();
      engine.viewport.detach(canvas);
      autoSave.destroy();
      compositor.destroy();
      textureMgr.destroy();
      layerMgr.destroy(engine.gl);
      brush.destroy();
      engine.destroy();
      engineRef.current = layerMgrRef.current = compositorRef.current = autoSaveRef.current = brushRef.current = null;
    };
```

- [ ] **Step 5: Add the `useEffect` for grain loading**

In the component body, after the existing liveRef sync effect (currently lines 141–149):

```typescript
  // Keep live refs fresh every render
  useEffect(() => { onReadyRef.current = onReady; });
  useEffect(() => { onLayersLoadedRef.current = onLayersLoaded; });
  useEffect(() => { onGradientApplyRef.current = onGradientApply; });
  useEffect(() => {
    liveRef.current = {
      activeTool, brushSettings, foregroundColor,
      isPanningRef, activeLayerId, layers, onStrokeEnd, onColorPicked, onSaveStatusChange,
    };
  });
```

Add the new effect immediately after the block above:

```typescript
  // Keep live refs fresh every render
  useEffect(() => { onReadyRef.current = onReady; });
  useEffect(() => { onLayersLoadedRef.current = onLayersLoaded; });
  useEffect(() => { onGradientApplyRef.current = onGradientApply; });
  useEffect(() => {
    liveRef.current = {
      activeTool, brushSettings, foregroundColor,
      isPanningRef, activeLayerId, layers, onStrokeEnd, onColorPicked, onSaveStatusChange,
    };
  });

  // Trigger lazy grain texture load when the selected grain asset changes
  useEffect(() => {
    if (brushSettings.grainAssetId) {
      liveRef.current.loadGrainTexture?.(brushSettings.grainAssetId);
    }
  }, [brushSettings.grainAssetId]);
```

- [ ] **Step 6: Update `paintDab` to wire `grainTexture` and fix `grainDepth` scale**

Current `paintDab` function (lines 375–395):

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

Replace with:

```typescript
    function paintDab(e: PointerEvent) {
      const { brushSettings, foregroundColor, activeTool } = liveRef.current;
      const doc = engine.screenToDoc(e.clientX, e.clientY);
      if (!doc) return;
      const [r, g, b] = hsbToRgb(foregroundColor.h, foregroundColor.s, foregroundColor.b);
      const alpha = Math.round(foregroundColor.a / 100 * 255);
      const grainAssetId = brushSettings.grainAssetId;
      const grainTex = grainAssetId
        ? (textureMgr.get(grainAssetId)?.texture ?? null)
        : null;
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
        grainTexture: grainTex,
        grainScale: brushSettings.grainScale,
        grainDepth: brushSettings.grainDepth / 100,
      });
    }
```

Two changes from the current code:
- Added `grainTexture: grainTex` (was absent — grain never activated)
- Changed `grainDepth: brushSettings.grainDepth` → `grainDepth: brushSettings.grainDepth / 100` (fixes 0–100 → 0–1 scale mismatch)

- [ ] **Step 7: TypeScript check**

```bash
cd web/chroma-artist-portal && npx tsc --noEmit
```

Expected: 0 errors. The `grainTexture: WebGLTexture | null` must satisfy `BrushDabParams.grainTexture?: WebGLTexture | null`.

If you see a TypeScript error on `grainTexture`, check `BrushDabParams` in `web/chroma-engine/src/BrushEngine.ts` — the field should be `grainTexture?: WebGLTexture | null`.

- [ ] **Step 8: Run all portal tests**

```bash
cd web && npm test -- --reporter=verbose
```

Expected: all existing tests pass + 4 new `GrainTextureLoader` tests pass. No regressions.

- [ ] **Step 9: Commit**

```bash
git add web/chroma-artist-portal/components/CmaCanvas.tsx
git commit -m "feat(cma): wire grain texture loading — TextureManager, lazy fetch, paintDab fix"
```

---

## Verification Checklist

After all tasks complete:

- [ ] `ls web/chroma-artist-portal/public/builtin/textures/` shows 6 PNG files
- [ ] `cd web && npm test` — all tests pass including 4 new `GrainTextureLoader` tests
- [ ] `cd web/chroma-artist-portal && npx tsc --noEmit` — 0 errors
- [ ] Manual smoke: open editor with a brush preset that has `grainAssetId` set → paint a stroke → grain texture visible (shader `u_hasGrain` activates on first dab after texture load)
