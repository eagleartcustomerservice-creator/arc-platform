# CMA Phase 4A — Grain Texture Loading

## Goal

Wire `BrushSettings.grainAssetId` to an actual `WebGLTexture` so the GPU dab shader's grain path activates. Phase 3 passes `grainTexture: undefined` to every dab; Phase 4A makes it non-null when a grain asset is selected.

## Context

Phase 3 wired `grainDepth` and `grainScale` into `brush.addDab` but left `grainTexture: undefined`. The DAB_FRAG shader in `BrushEngine.ts` is fully implemented (`u_grain`, `u_hasGrain`, `u_grainDepth`, `u_grainScale`) — it just never activates. The 6 grain texture assets are seeded in migration `452_seed_grain_textures.sql`; the PNG files do not exist yet.

## Architecture

Three changes. No new React components or API routes.

| Change | File |
|---|---|
| Grain loader + TextureManager wiring | `web/chroma-artist-portal/components/CmaCanvas.tsx` |
| Placeholder PNG generator (devtool) | `scripts/gen-grain-textures.mjs` |
| 6 placeholder PNGs (committed) | `web/chroma-artist-portal/public/builtin/textures/*.png` |

The existing `GET /v1/chroma-artist/assets/textures` route returns `file_path` for each asset. The browser constructs the texture URL as `/${file_path}` (e.g. `/builtin/textures/grain_rough_paper.png`), served by Next.js from `public/`.

---

## Component Design

### Placeholder PNG Generator — `scripts/gen-grain-textures.mjs`

A one-time Node.js script using `pngjs` that generates 6 distinct 256×256 grayscale noise PNGs and writes them to `web/chroma-artist-portal/public/builtin/textures/`. Each texture uses a different algorithm:

| Asset ID | File | Pattern |
|---|---|---|
| `ta_grain_rough_paper` | `grain_rough_paper.png` | Mid-frequency random noise |
| `ta_grain_canvas_coarse` | `grain_canvas_coarse.png` | Coarse low-frequency noise (larger blobs) |
| `ta_grain_linen` | `grain_linen.png` | Diagonal fiber lines + fine noise |
| `ta_grain_aged_parchment` | `grain_aged_parchment.png` | Smooth gradient noise with vignette |
| `ta_grain_stone_cold` | `grain_stone_cold.png` | Fine high-frequency noise |
| `ta_grain_noise` | `grain_noise.png` | Pure random per-pixel noise |

All PNG files are RGBA (alpha = 255). The generator is committed alongside the output files and can be re-run to regenerate. Output PNGs are committed to the repo.

---

### `CmaCanvas.tsx` — Grain Texture Loading

#### New module-level helper (exported for testability)

```typescript
export function resolveGrainUrl(
  assetList: { asset_id: string; file_path: string }[],
  assetId: string,
): string | null {
  const asset = assetList.find(a => a.asset_id === assetId);
  return asset ? `/${asset.file_path}` : null;
}
```

This is the pure, testable core of the lookup — keeps fetch logic separate from URL construction.

#### In the mount effect (after engine init)

```typescript
const textureMgr = new TextureManager(engine.gl);
const grainLoading = new Map<string, Promise<void>>(); // inflight dedup
let assetMetaCache: { asset_id: string; file_path: string }[] | null = null;

async function loadGrainTexture(assetId: string): Promise<void> {
  if (textureMgr.get(assetId)) return;          // already loaded
  if (grainLoading.has(assetId)) return;          // in-flight

  const p = (async () => {
    if (!assetMetaCache) {
      const res = await fetch('/v1/chroma-artist/assets/textures');
      const json = await res.json();
      assetMetaCache = json.data ?? [];
    }
    const url = resolveGrainUrl(assetMetaCache, assetId);
    if (!url) return;
    await new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.onload = () => { textureMgr.loadImage(assetId, img); resolve(); };
      img.onerror = () => reject(new Error(`Failed to load grain texture: ${url}`));
      img.src = url;
    });
  })();

  grainLoading.set(assetId, p);
  try { await p; } catch { /* silent — grain degrades gracefully */ }
}

liveRef.current.loadGrainTexture = loadGrainTexture;
```

Register `loadGrainTexture` on `liveRef` so the React `useEffect` below can call it without capturing a stale closure.

#### Cleanup in mount effect return

```typescript
return () => {
  // ... existing cleanup ...
  textureMgr.destroy();
};
```

#### New `useEffect` (outside the mount effect, in the component body)

```typescript
useEffect(() => {
  if (brushSettings.grainAssetId) {
    liveRef.current.loadGrainTexture?.(brushSettings.grainAssetId);
  }
}, [brushSettings.grainAssetId]);
```

#### Updated `paintDab`

Replace the two grain lines:

```typescript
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
  grainDepth: brushSettings.grainDepth / 100,  // fix: BrushSettings 0–100 → shader 0–1
});
```

#### `liveRef` type extension

Add `loadGrainTexture?: (assetId: string) => Promise<void>` to the `liveRef` object type.

---

## Data Flow

```
brushSettings.grainAssetId changes (user selects preset with grain)
  → useEffect([grainAssetId])
  → liveRef.current.loadGrainTexture(assetId)
  → if cached → done (synchronous)
  → if in-flight → done (dedup)
  → fetch /v1/chroma-artist/assets/textures (once, result in assetMetaCache)
  → resolveGrainUrl(assetMetaCache, assetId) → '/builtin/textures/grain_rough_paper.png'
  → new Image() → img.onload → textureMgr.loadImage(assetId, img) → WebGLTexture

User paints a dab (paintDab, 60×/s)
  → grainTex = textureMgr.get(grainAssetId)?.texture ?? null   [synchronous]
  → brush.addDab({ grainTexture: grainTex, grainDepth: depth/100, ... })
  → GPU dab shader: u_hasGrain=true → grain blended into dab

Texture not yet loaded (first dab before fetch completes)
  → grainTex = null → u_hasGrain=false → dab renders without grain (graceful degradation)
  → next dab after load completes will have grain

Component unmount
  → textureMgr.destroy() → all WebGLTextures deleted from GPU
```

---

## Testing

### Unit tests (Vitest, `tests/` in chroma-artist-portal)

**New `GrainTextureLoader.test.ts`:**

```typescript
import { resolveGrainUrl } from '../components/CmaCanvas'; // named export for test

const ASSETS = [
  { asset_id: 'ta_grain_rough_paper', file_path: 'builtin/textures/grain_rough_paper.png' },
  { asset_id: 'ta_grain_noise',       file_path: 'builtin/textures/grain_noise.png' },
];

it('resolves known asset to URL', () => {
  expect(resolveGrainUrl(ASSETS, 'ta_grain_rough_paper'))
    .toBe('/builtin/textures/grain_rough_paper.png');
});

it('returns null for unknown asset', () => {
  expect(resolveGrainUrl(ASSETS, 'ta_unknown')).toBeNull();
});

it('returns null for empty list', () => {
  expect(resolveGrainUrl([], 'ta_grain_rough_paper')).toBeNull();
});
```

`resolveGrainUrl` is exported as a named export from `CmaCanvas.tsx` for testability.

### TypeScript check

`npx tsc --noEmit` in `web/chroma-artist-portal` confirms `grainTexture: WebGLTexture | null` satisfies `BrushDabParams.grainTexture?: WebGLTexture | null`.

---

## Out of Scope

- User-uploaded custom grain textures (upload UI + server storage)
- Mipmap generation for grain textures
- `TEXTURE_WRAP` mode (currently `CLAMP_TO_EDGE`; repeat mode would improve grain tiling — deferred)
- Selection tools (Phase 4B)
- `angleJitter` and `spacing` wiring to `BrushEngine` — not yet surfaced in `BrushDabParams`
