# 3D Product Rendering — Design Spec

**Date:** 2026-03-16
**Status:** Approved
**Scope:** Unified 3D product preview for eagle-merch (design studio) and eagle-customer (shop)
**Launch target:** Apparel first (t-shirt, hoodie)

---

## 1. Overview

Add interactive 3D product visualization to the ARC merch platform. Designers see a live 3D preview while working in Fabric.js. Customers see a photorealistic 3D product viewer on the shop. Both share a single component library.

### Goals

- Replace CSS-based flat mockups with interactive 3D product previews
- Real-time texture updates from Fabric.js design canvas → 3D model
- Photorealistic showroom mode for customer-facing product pages
- Lightweight studio mode for snappy design-time feedback
- Graceful fallback to static images when WebGL2 is unavailable

### Non-goals

- Physics simulation, cloth dynamics, or animation
- In-3D design editing (Fabric.js remains the 2D design tool)
- Backend 3D rendering or server-side mockup generation
- AR/VR viewer

---

## 2. Technology Stack

- **React Three Fiber (R3F)** — declarative Three.js in React
- **@react-three/drei** — OrbitControls, Environment, useGLTF, ContactShadows
- **Three.js** — underlying 3D engine (comes with R3F)
- **GLB/GLTF** — model format for artist-created product meshes
- **Parametric geometry** (phase 2) — Three.js primitives for simple products (mugs, canvases)

### Why R3F

- React-idiomatic — fits Next.js 15 / React 19 stack
- drei provides orbit controls, GLTF loading, PBR environments, camera presets out of the box
- Texture updates flow through React refs, bypassing render cycle for performance
- ~200–230KB gzipped bundle (three ~160KB + r3f ~30KB + drei ~20–40KB)

---

## 3. Architecture

### 3.1 File Structure

```
web/shared/lib/product3d/
├── ProductViewer.tsx        — R3F Canvas + scene setup, accepts mode prop
├── ProductModel.tsx         — loads GLB, applies composited texture, handles zones
├── TextureCompositor.ts     — composites Fabric.js zone exports → single UV texture
├── PresetCamera.tsx         — orbit controls + preset view buttons (Front/Back/Left/Right)
├── environments/
│   ├── studio.ts            — 3-point directional lighting (no env map)
│   └── showroom.ts          — HDR environment + contact shadows
├── models/
│   └── registry.ts          — maps product type → model URL + UV zone config + presets
└── types.ts                 — ProductType, ZoneMap, ViewerMode, PresetView
```

### 3.2 Component API

```tsx
// Import from @arc/shared (the shared workspace package)
import { ProductViewer } from '@arc/shared/lib/product3d/ProductViewer'

// Shared component used by both portals
<ProductViewer
  mode="studio" | "showroom"
  productType="tshirt" | "hoodie" | ...
  zones={{ front: dataUrl, back: dataUrl, ... }}
  fallbackImage?: string
/>
```

- `mode="studio"` — lightweight lighting, no shadows, auto-rotate off
- `mode="showroom"` — HDR environment, contact shadows, fabric sheen, auto-rotate on

### 3.3 Zone ID Mapping

The existing `multiZoneCanvas.ts` uses hyphenated zone IDs (`'front'`, `'back'`, `'left-sleeve'`, `'right-sleeve'`). The model registry uses camelCase (`leftSleeve`, `rightSleeve`). The `TextureCompositor` includes a `ZONE_ID_MAP` to normalize between the two:

```ts
const ZONE_ID_MAP: Record<string, string> = {
  'front': 'front',
  'back': 'back',
  'left-sleeve': 'leftSleeve',
  'right-sleeve': 'rightSleeve',
}
```

### 3.4 Integration

**eagle-merch (design studio):**
- The 3D preview is a **companion panel** alongside the existing `DesignCanvas`. The design studio layout changes from `[DesignCanvas (flex-1) | Sidebar (380px)]` to `[DesignCanvas (flex-1) | 3D Preview (400px) | Sidebar (380px)]`. On narrower screens, the 3D preview collapses below the design canvas.
- `zoneImages` sourced from `multiZoneCanvas.ts` state via `canvas.toDataURL()`
- **Fabric.js change notification:** `useDesignCanvas` must be extended with an `onCanvasModified` callback that listens to Fabric's `object:modified`, `object:added`, `object:removed`, `object:moving`, and `object:scaling` events. This callback, debounced at 100ms, triggers zone image re-export → TextureCompositor → texture swap.
- 2D Fabric.js canvas is unchanged — the 3D preview is additive
- Falls back to current CSS mockup if WebGL2 is unavailable

**eagle-customer (shop):**
- `ProductViewer` placed on product detail pages where static image currently sits
- `zones` populated from design image URLs returned by API
- Fallback image shown during GLB load, crossfade to 3D when ready

---

## 4. Model Pipeline & UV Convention

### 4.1 UV Atlas Layout

Each product type defines a texture atlas where Fabric.js zones map to known UV regions. Example for t-shirt (2048x2048):

| Zone | UV Region (x0, y0, x1, y1) |
|------|---------------------------|
| Front | 0, 0, 0.5, 0.5 |
| Back | 0.5, 0, 1.0, 0.5 |
| Left Sleeve | 0, 0.5, 0.25, 1.0 |
| Right Sleeve | 0.75, 0.5, 1.0, 1.0 |

### 4.2 Model Registry

```ts
// web/shared/lib/product3d/models/registry.ts
export const MODEL_REGISTRY: Record<ProductType, ProductModelConfig> = {
  tshirt: {
    modelUrl: '/models/tshirt.glb',
    textureSize: 2048,
    zones: {
      front:      { uv: [0, 0, 0.5, 0.5] },
      back:       { uv: [0.5, 0, 1.0, 0.5] },
      leftSleeve: { uv: [0, 0.5, 0.25, 1.0] },
      rightSleeve:{ uv: [0.75, 0.5, 1.0, 1.0] },
    },
    cameraPresets: {
      front:  { position: [0, 0, 3],  target: [0, 0, 0] },
      back:   { position: [0, 0, -3], target: [0, 0, 0] },
      left:   { position: [-3, 0, 0], target: [0, 0, 0] },
      right:  { position: [3, 0, 0],  target: [0, 0, 0] },
    },
  },
  hoodie: {
    modelUrl: '/models/hoodie.glb',
    textureSize: 2048,
    zones: {
      front: { uv: [0, 0, 0.5, 0.5] },
      back:  { uv: [0.5, 0, 1.0, 0.5] },
      leftSleeve:  { uv: [0, 0.5, 0.25, 1.0] },
      rightSleeve: { uv: [0.75, 0.5, 1.0, 1.0] },
    },
    cameraPresets: {
      front:  { position: [0, 0, 3],  target: [0, 0, 0] },
      back:   { position: [0, 0, -3], target: [0, 0, 0] },
      left:   { position: [-3, 0, 0], target: [0, 0, 0] },
      right:  { position: [3, 0, 0],  target: [0, 0, 0] },
    },
  },
}
```

### 4.3 Artist Workflow

1. Model artist UV-unwraps in Blender following the zone template
2. UV regions must match what the registry declares — that's the contract
3. Export as GLB, place in `web/shared/public/models/`
4. Both eagle-merch and eagle-customer reference models via `@arc/shared` — served from a single location, no duplication
5. In production, models are served behind CDN with `Cache-Control: public, max-age=31536000, immutable`
6. Filename versioned by content hash for cache busting (`tshirt-a3f2b1.glb`)

### 4.4 Parametric Fallback (Phase 2)

Simple products (mugs, canvases, phone cases) generated with Three.js geometry primitives + cylindrical/planar UV mapping. No GLB needed.

---

## 5. Texture Compositor

### 5.1 Design Studio Flow

```
Fabric.js Canvas (per zone)
    │  onChange (debounced 100ms)
    ▼
zone.toDataURL('png')  →  { front.png, back.png, ... }
    │
    ▼
TextureCompositor.composite(zoneImages, uvConfig)
    │  offscreen <canvas> 2048x2048
    │  draws each zone image into its UV rect
    │  only redraws changed zone (partial update)
    ▼
Three.js CanvasTexture
    │  texture.needsUpdate = true (via ref, no React re-render)
    ▼
R3F renders next frame with updated texture
```

### 5.2 Key Decisions

- **CanvasTexture** — update in-place without creating new GPU textures each frame
- **Persistent offscreen canvas** — one 2048x2048 canvas stays alive, only the changed zone is redrawn
- **Ref-based updates** — texture swaps bypass React render cycle via `useRef` + `useFrame`
- **Debounce at 100ms** — smooth updates without thrashing during drag operations
- **Color space** — set `texture.colorSpace = THREE.SRGBColorSpace` on the CanvasTexture so Fabric.js sRGB exports render correctly in Three.js linear-space PBR pipeline
- **Mipmaps disabled** — `texture.generateMipmaps = false` in studio mode to save ~33% GPU memory; enabled in showroom mode for quality
- **Texture resolution** — studio mode uses 1024x1024 (8MB GPU), showroom uses 2048x2048 (16MB GPU). Total GPU memory budget: <32MB per viewer instance

### 5.3 Customer Shop Flow

Design image URLs from API → TextureCompositor composites once on load → applied to model → done (no live updates).

---

## 6. Viewer Controls

### 6.1 OrbitControls Configuration

```ts
{
  enablePan: false,
  enableZoom: true,
  minDistance: 1.5,
  maxDistance: 5.0,
  minPolarAngle: Math.PI / 6,
  maxPolarAngle: Math.PI / 1.2,
  autoRotate: mode === 'showroom',
  autoRotateSpeed: 1.5,
  enableDamping: true,
}
```

### 6.2 Preset Views

Floating button bar below the canvas: `[ Front ] [ Back ] [ Left ] [ Right ]`

Each preset smoothly animates the camera (lerp over ~400ms) to a predefined position. Positions are per-product-type (defined in model registry).

```ts
tshirt: {
  front:  { position: [0, 0, 3],  target: [0, 0, 0] },
  back:   { position: [0, 0, -3], target: [0, 0, 0] },
  left:   { position: [-3, 0, 0], target: [0, 0, 0] },
  right:  { position: [3, 0, 0],  target: [0, 0, 0] },
}
```

### 6.3 Mode-specific Behavior

- **Studio:** auto-rotate off, tighter zoom constraints
- **Showroom:** auto-rotate on, pauses on user interaction, resumes after 3s idle

---

## 7. Lighting & Materials

### 7.1 Studio Mode

3-point directional lighting, no environment map, no shadows:

```tsx
<ambientLight intensity={0.6} />
<directionalLight position={[5, 5, 5]} intensity={0.8} />
<directionalLight position={[-3, 3, -3]} intensity={0.4} />
```

Material: `MeshStandardMaterial` with `roughness: 0.8`, `metalness: 0`.

### 7.2 Showroom Mode

HDR environment map + contact shadows. drei's `<Environment preset="studio" />` loads a built-in HDRI from the drei CDN (polyhaven). For production, self-host the HDRI file in `web/shared/public/environments/` to avoid external CDN dependency:

```tsx
<Environment files="/environments/studio.hdr" />
<ContactShadows position={[0, -1.2, 0]} opacity={0.4} blur={2.5} />
```

Material: `MeshPhysicalMaterial` with fabric properties:
- `roughness: 0.85`
- `sheen: 1.0`, `sheenRoughness: 0.75`, `sheenColor: '#ffffff'`
- `clearcoat: 0`

### 7.3 Material Registry (Phase 2)

| Product | Material | Key Properties |
|---------|----------|---------------|
| T-shirt/hoodie | Fabric | High roughness, sheen, no clearcoat |
| Mug | Ceramic | Medium roughness, slight clearcoat |
| Phone case | Plastic | Low roughness, clearcoat |
| Canvas print | Matte paper | High roughness, no sheen |

Launch only requires the fabric material.

---

## 8. Performance & Loading

### 8.1 Bundle Splitting

Both portals use `next/dynamic` with `ssr: false`:

```tsx
const ProductViewer = dynamic(
  () => import('@arc/shared/lib/product3d/ProductViewer'),
  { ssr: false, loading: () => <ProductFallbackImage /> }
)
```

3D code never hits the server, never blocks initial page load.

### 8.2 Asset Loading

| Asset | Size (est.) | Strategy |
|-------|-------------|----------|
| T-shirt GLB | ~500KB–1MB | Preload on route prefetch, `Cache-Control: immutable` |
| Hoodie GLB | ~800KB–1.2MB | Same |
| Studio lighting | 0 (code only) | Bundled |
| Showroom HDRI | ~1–2MB | Lazy load, customer shop only |

Models preloaded via `useGLTF.preload()` on route prefetch. Versioned by filename hash for cache busting.

### 8.3 Frame Budget

- **Studio:** 30fps minimum on integrated GPU
- **Showroom:** 60fps on discrete GPU, graceful degradation to 30fps
- **Idle optimization:** `frameloop="demand"` when not auto-rotating — stops rendering entirely

### 8.4 WebGL2 Fallback

```ts
function hasWebGL2(): boolean {
  const canvas = document.createElement('canvas')
  return !!canvas.getContext('webgl2')
}
```

No WebGL2 → static image fallback. No broken UI, no error.

---

## 9. Testing Strategy

- **TextureCompositor** — unit tests with Vitest + `OffscreenCanvas` polyfill (jsdom). Verify zone images are composited to correct UV regions, partial updates only redraw changed zones, and ZONE_ID_MAP normalizes hyphenated IDs.
- **Model registry** — unit tests verifying all product types have required fields (modelUrl, textureSize, zones, cameraPresets), UV regions don't overlap, and zone keys are valid.
- **Types** — TypeScript compilation is the test — `ProductModelConfig`, `ViewerMode`, `ZoneMap` enforce correctness at build time.
- **R3F components** — integration tests with `@react-three/test-renderer` for scene graph validation (correct mesh count, material type, texture assignment). Not visual regression — just structural.
- **WebGL2 fallback** — test that `ProductViewer` renders `<ProductFallbackImage>` when `hasWebGL2()` returns false (mock canvas context).
- **Fabric.js change hook** — test that `onCanvasModified` fires on `object:modified` / `object:added` / `object:removed` events and debounces correctly.

---

## 10. Accessibility

- `<Canvas>` element gets `aria-label="Interactive 3D product preview"` and `role="img"`
- Preset view buttons are standard `<button>` elements with descriptive labels ("View front", "View back", etc.)
- `prefers-reduced-motion` media query disables auto-rotate in showroom mode
- Static fallback image includes `alt` text describing the product
- OrbitControls keyboard support enabled by default (arrow keys for rotation)

---

## 11. Launch Scope

### Phase 1 (this build)

- Shared `product3d` library in `web/shared/lib/product3d/`
- `ProductViewer` component with `studio` and `showroom` modes
- `TextureCompositor` for Fabric.js zone → UV atlas compositing
- `PresetCamera` with orbit controls + Front/Back/Left/Right buttons
- Fabric material (MeshPhysicalMaterial with sheen)
- T-shirt + hoodie GLB models with zone-aware UV layouts
- eagle-merch integration (replace CSS mockups)
- eagle-customer integration (product detail page)
- WebGL2 detection with static image fallback
- Dynamic import with SSR disabled

### Phase 2 (future)

- Parametric geometry for simple products (mugs, canvases, phone cases)
- Material registry (ceramic, plastic, matte paper)
- Additional product type GLBs
- Thumbnail generator (render 3D → static image for listings/social)
- Color variant switching (base garment color)

---

## 12. Dependencies

New npm packages (installed in `web/`):

- `three` — 3D engine
- `@react-three/fiber` — React renderer for Three.js
- `@react-three/drei` — helpers (OrbitControls, Environment, useGLTF, ContactShadows)
- `@types/three` — TypeScript types

No backend changes required. GLB models served as static assets from `web/shared/public/models/`.
