# 3D Product Rendering Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add interactive 3D product visualization with real-time texture updates from Fabric.js to both the eagle-merch design studio and eagle-customer shop.

**Architecture:** Shared R3F-based `product3d` library in `web/shared/lib/product3d/` consumed by both portals via `@arc/shared`. The TextureCompositor composites per-zone Fabric.js exports into a single UV-mapped texture applied to GLB models. Two rendering modes: lightweight `studio` for design-time and photorealistic `showroom` for customer-facing.

**Tech Stack:** React Three Fiber, @react-three/drei, Three.js, Next.js 15 dynamic imports (SSR disabled), Fabric.js 6.9.1, Vitest + @react-three/test-renderer

---

## File Structure

### New Files (Create)

| File | Responsibility |
|------|---------------|
| `web/shared/lib/product3d/types.ts` | Type definitions: ProductType, ZoneMap, ViewerMode, PresetView, ProductModelConfig |
| `web/shared/lib/product3d/registry.ts` | MODEL_REGISTRY mapping product types → model URL, UV zones, camera presets |
| `web/shared/lib/product3d/TextureCompositor.ts` | Composites per-zone images into single UV atlas on offscreen canvas |
| `web/shared/lib/product3d/ProductModel.tsx` | R3F component: loads GLB, applies composited texture |
| `web/shared/lib/product3d/PresetCamera.tsx` | OrbitControls + animated preset view buttons |
| `web/shared/lib/product3d/StudioLighting.tsx` | 3-point directional lighting for design studio mode |
| `web/shared/lib/product3d/ShowroomLighting.tsx` | HDR environment + contact shadows for customer shop |
| `web/shared/lib/product3d/ProductViewer.tsx` | Main entry: R3F Canvas, mode switching, WebGL2 detection, fallback |
| `web/shared/lib/product3d/index.ts` | Barrel export |
| `web/shared/lib/product3d/__tests__/TextureCompositor.test.ts` | Unit tests for compositor |
| `web/shared/lib/product3d/__tests__/registry.test.ts` | Unit tests for model registry |
| `web/shared/lib/product3d/__tests__/ProductViewer.test.tsx` | Integration tests for viewer |

### Modified Files

| File | Change |
|------|--------|
| `web/shared/package.json` | Add `three`, `@react-three/fiber`, `@react-three/drei` as dependencies, `@types/three` as devDep |
| `web/eagle-merch/lib/designCanvas.ts` | Add `onCanvasModified` callback param, wire Fabric.js change events + cleanup |
| `web/eagle-merch/lib/multiZoneCanvas.ts` | Accept and forward `onCanvasModified` to inner `useDesignCanvas` call |
| `web/eagle-merch/app/product/[id]/page.tsx` | Add 3D preview companion panel to layout |
| `web/eagle-customer/app/page.tsx` | Add ProductViewer to product display (read page first to determine exact placement) |

### Static Assets (Create)

| File | Purpose |
|------|---------|
| `web/shared/public/models/` | Directory for GLB product models |
| `web/shared/public/environments/` | Directory for self-hosted HDRI files |

---

## Chunk 1: Foundation — Types, Registry, and Dependencies

### Task 1: Install 3D dependencies

**Files:**
- Modify: `web/shared/package.json` (primary — shared library imports these)

The R3F packages must be installed in `web/shared/package.json` because the `product3d` library lives in `@arc/shared` and directly imports `three`, `@react-three/fiber`, and `@react-three/drei`. npm workspace hoisting makes them available to consuming portals transitively.

- [ ] **Step 1: Install R3F packages in the shared workspace**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/shared
npm install three @react-three/fiber @react-three/drei
npm install -D @types/three
```

- [ ] **Step 2: Verify installation resolves from shared**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npm ls three @react-three/fiber @react-three/drei`
Expected: All packages listed under `@arc/shared` without errors

- [ ] **Step 3: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/shared/package.json web/package-lock.json
git commit -m "chore: install R3F dependencies in @arc/shared for 3D product rendering"
```

---

### Task 2: Define product3d types

**Files:**
- Create: `web/shared/lib/product3d/types.ts`

- [ ] **Step 1: Write the type definitions**

```typescript
// web/shared/lib/product3d/types.ts
import type { Vector3Tuple } from 'three'

/** Supported product types for 3D rendering */
export type ProductType = 'tshirt' | 'hoodie'

/** Viewer rendering mode */
export type ViewerMode = 'studio' | 'showroom'

/** Named camera preset positions */
export type PresetView = 'front' | 'back' | 'left' | 'right'

/** UV region as [x0, y0, x1, y1] in normalized 0-1 coordinates */
export type UVRect = [number, number, number, number]

/** Camera position + look-at target */
export interface CameraPreset {
  position: Vector3Tuple
  target: Vector3Tuple
}

/** Single print zone UV mapping */
export interface ZoneUV {
  uv: UVRect
}

/** Full configuration for a product type's 3D model */
export interface ProductModelConfig {
  modelUrl: string
  textureSize: number
  zones: Record<string, ZoneUV>
  cameraPresets: Record<PresetView, CameraPreset>
}

/** Zone images keyed by zone ID (data URLs or image URLs) */
export type ZoneImages = Record<string, string>

/** Props for the main ProductViewer component */
export interface ProductViewerProps {
  mode: ViewerMode
  productType: ProductType
  zones: ZoneImages
  fallbackImage?: string
  className?: string
}

/**
 * Maps Fabric.js hyphenated zone IDs to registry camelCase zone IDs.
 * e.g. 'left-sleeve' → 'leftSleeve'
 */
export const ZONE_ID_MAP: Record<string, string> = {
  'front': 'front',
  'back': 'back',
  'left-sleeve': 'leftSleeve',
  'right-sleeve': 'rightSleeve',
}
```

- [ ] **Step 2: Verify TypeScript compilation**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx tsc --noEmit --project eagle-merch/tsconfig.json 2>&1 | head -20`
Expected: No errors related to product3d/types.ts

- [ ] **Step 3: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/shared/lib/product3d/types.ts
git commit -m "feat(product3d): add type definitions for 3D product rendering"
```

---

### Task 3: Create model registry with tests

**Files:**
- Create: `web/shared/lib/product3d/registry.ts`
- Create: `web/shared/lib/product3d/__tests__/registry.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// web/shared/lib/product3d/__tests__/registry.test.ts
import { describe, it, expect } from 'vitest'
import { MODEL_REGISTRY } from '../registry'
import type { ProductType, PresetView } from '../types'

describe('MODEL_REGISTRY', () => {
  const productTypes: ProductType[] = ['tshirt', 'hoodie']

  it('has an entry for every ProductType', () => {
    for (const type of productTypes) {
      expect(MODEL_REGISTRY[type]).toBeDefined()
    }
  })

  it('every entry has a modelUrl string', () => {
    for (const type of productTypes) {
      const config = MODEL_REGISTRY[type]
      expect(typeof config.modelUrl).toBe('string')
      expect(config.modelUrl.endsWith('.glb')).toBe(true)
    }
  })

  it('every entry has a textureSize that is a power of 2', () => {
    for (const type of productTypes) {
      const size = MODEL_REGISTRY[type].textureSize
      expect(size).toBeGreaterThanOrEqual(512)
      expect(Math.log2(size) % 1).toBe(0)
    }
  })

  it('every entry has at least one zone', () => {
    for (const type of productTypes) {
      const zones = Object.keys(MODEL_REGISTRY[type].zones)
      expect(zones.length).toBeGreaterThan(0)
    }
  })

  it('zone UV rects are within 0-1 range and non-overlapping', () => {
    for (const type of productTypes) {
      const { zones } = MODEL_REGISTRY[type]
      const rects: Array<[string, number, number, number, number]> = []

      for (const [name, zone] of Object.entries(zones)) {
        const [x0, y0, x1, y1] = zone.uv
        expect(x0).toBeGreaterThanOrEqual(0)
        expect(y0).toBeGreaterThanOrEqual(0)
        expect(x1).toBeLessThanOrEqual(1)
        expect(y1).toBeLessThanOrEqual(1)
        expect(x1).toBeGreaterThan(x0)
        expect(y1).toBeGreaterThan(y0)
        rects.push([name, x0, y0, x1, y1])
      }

      // Check no overlaps
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const [nameA, ax0, ay0, ax1, ay1] = rects[i]
          const [nameB, bx0, by0, bx1, by1] = rects[j]
          const overlaps =
            ax0 < bx1 && ax1 > bx0 && ay0 < by1 && ay1 > by0
          expect(overlaps, `${nameA} and ${nameB} overlap`).toBe(false)
        }
      }
    }
  })

  it('every entry has camera presets for standard views', () => {
    const requiredViews: PresetView[] = ['front', 'back', 'left', 'right']
    for (const type of productTypes) {
      const { cameraPresets } = MODEL_REGISTRY[type]
      for (const view of requiredViews) {
        expect(cameraPresets[view]).toBeDefined()
        expect(cameraPresets[view].position).toHaveLength(3)
        expect(cameraPresets[view].target).toHaveLength(3)
      }
    }
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx vitest run shared/lib/product3d/__tests__/registry.test.ts`
Expected: FAIL — cannot find module '../registry'

- [ ] **Step 3: Write the registry implementation**

```typescript
// web/shared/lib/product3d/registry.ts
import type { ProductModelConfig, ProductType } from './types'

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
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx vitest run shared/lib/product3d/__tests__/registry.test.ts`
Expected: All 6 tests PASS

- [ ] **Step 5: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/shared/lib/product3d/registry.ts web/shared/lib/product3d/__tests__/registry.test.ts
git commit -m "feat(product3d): add model registry with UV zone config and camera presets"
```

---

## Chunk 2: TextureCompositor

### Task 4: Build TextureCompositor with tests

**Files:**
- Create: `web/shared/lib/product3d/TextureCompositor.ts`
- Create: `web/shared/lib/product3d/__tests__/TextureCompositor.test.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
// web/shared/lib/product3d/__tests__/TextureCompositor.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { TextureCompositor } from '../TextureCompositor'
import type { ZoneUV } from '../types'

// jsdom provides HTMLCanvasElement but getContext('2d') returns null by default.
// We mock it to return a minimal CanvasRenderingContext2D.
function mockCanvas2D() {
  const drawImageCalls: Array<{ sx: number; sy: number; sw: number; sh: number }> = []
  const clearRectCalls: Array<{ x: number; y: number; w: number; h: number }> = []

  const ctx = {
    drawImage: (_img: unknown, sx: number, sy: number, sw: number, sh: number) => {
      drawImageCalls.push({ sx, sy, sw, sh })
    },
    clearRect: (x: number, y: number, w: number, h: number) => {
      clearRectCalls.push({ x, y, w, h })
    },
    canvas: { width: 0, height: 0 },
  }

  const origGetContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (type: string) {
    if (type === '2d') {
      ctx.canvas = this
      return ctx as unknown as CanvasRenderingContext2D
    }
    return origGetContext.call(this, type)
  } as typeof HTMLCanvasElement.prototype.getContext

  return {
    drawImageCalls,
    clearRectCalls,
    restore: () => {
      HTMLCanvasElement.prototype.getContext = origGetContext
    },
  }
}

// Minimal Image stub for loading data URLs
function createImageStub(width = 100, height = 100): HTMLImageElement {
  const img = new Image()
  Object.defineProperty(img, 'width', { value: width })
  Object.defineProperty(img, 'height', { value: height })
  Object.defineProperty(img, 'complete', { value: true })
  Object.defineProperty(img, 'naturalWidth', { value: width })
  return img
}

describe('TextureCompositor', () => {
  let mock: ReturnType<typeof mockCanvas2D>

  beforeEach(() => {
    mock = mockCanvas2D()
  })

  afterEach(() => {
    mock.restore()
  })

  it('creates an offscreen canvas at the specified size', () => {
    const compositor = new TextureCompositor(1024)
    const canvas = compositor.getCanvas()
    expect(canvas.width).toBe(1024)
    expect(canvas.height).toBe(1024)
  })

  it('composites a zone image into the correct UV region', () => {
    const compositor = new TextureCompositor(2048)
    const zones: Record<string, ZoneUV> = {
      front: { uv: [0, 0, 0.5, 0.5] },
    }
    const img = createImageStub()

    compositor.drawZone('front', img, zones)

    expect(mock.drawImageCalls.length).toBe(1)
    const call = mock.drawImageCalls[0]
    // UV [0, 0, 0.5, 0.5] on 2048 canvas → pixel rect (0, 0, 1024, 1024)
    expect(call.sx).toBe(0)
    expect(call.sy).toBe(0)
    expect(call.sw).toBe(1024)
    expect(call.sh).toBe(1024)
  })

  it('clears only the target zone region before redrawing', () => {
    const compositor = new TextureCompositor(2048)
    const zones: Record<string, ZoneUV> = {
      back: { uv: [0.5, 0, 1.0, 0.5] },
    }
    const img = createImageStub()

    compositor.drawZone('back', img, zones)

    expect(mock.clearRectCalls.length).toBe(1)
    const clear = mock.clearRectCalls[0]
    // UV [0.5, 0, 1.0, 0.5] on 2048 canvas → pixel rect (1024, 0, 1024, 1024)
    expect(clear.x).toBe(1024)
    expect(clear.y).toBe(0)
    expect(clear.w).toBe(1024)
    expect(clear.h).toBe(1024)
  })

  it('normalizes hyphenated zone IDs via ZONE_ID_MAP', () => {
    const compositor = new TextureCompositor(2048)
    const zones: Record<string, ZoneUV> = {
      leftSleeve: { uv: [0, 0.5, 0.25, 1.0] },
    }
    const img = createImageStub()

    // Pass hyphenated ID — should map to 'leftSleeve'
    compositor.drawZone('left-sleeve', img, zones)

    expect(mock.drawImageCalls.length).toBe(1)
    const call = mock.drawImageCalls[0]
    // UV [0, 0.5, 0.25, 1.0] on 2048 → pixel rect (0, 1024, 512, 1024)
    expect(call.sx).toBe(0)
    expect(call.sy).toBe(1024)
    expect(call.sw).toBe(512)
    expect(call.sh).toBe(1024)
  })

  it('ignores unknown zone IDs without throwing', () => {
    const compositor = new TextureCompositor(2048)
    const zones: Record<string, ZoneUV> = {
      front: { uv: [0, 0, 0.5, 0.5] },
    }
    const img = createImageStub()

    expect(() => compositor.drawZone('nonexistent', img, zones)).not.toThrow()
    expect(mock.drawImageCalls.length).toBe(0)
  })

  it('dispose nulls out the canvas context', () => {
    const compositor = new TextureCompositor(1024)
    compositor.dispose()
    // After dispose, getCanvas should still return the canvas element
    // but internal ctx reference is nulled
    expect(compositor.getCanvas()).toBeDefined()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx vitest run shared/lib/product3d/__tests__/TextureCompositor.test.ts`
Expected: FAIL — cannot find module '../TextureCompositor'

- [ ] **Step 3: Write the TextureCompositor implementation**

```typescript
// web/shared/lib/product3d/TextureCompositor.ts
import { ZONE_ID_MAP, type ZoneUV } from './types'

/**
 * Composites per-zone design images into a single UV-mapped texture atlas.
 * Uses a persistent offscreen canvas — only redraws the changed zone on each update.
 */
export class TextureCompositor {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D | null

  constructor(size: number) {
    this.canvas = document.createElement('canvas')
    this.canvas.width = size
    this.canvas.height = size
    this.ctx = this.canvas.getContext('2d')
  }

  /** Get the underlying canvas element (used as Three.js CanvasTexture source) */
  getCanvas(): HTMLCanvasElement {
    return this.canvas
  }

  /**
   * Draw a single zone's image into the correct UV region of the atlas.
   * Clears the target region first, then draws the image scaled to fit.
   *
   * @param zoneId - Zone identifier (supports both hyphenated and camelCase)
   * @param image - The zone's design image (HTMLImageElement or HTMLCanvasElement)
   * @param zones - Zone UV config from the model registry
   */
  drawZone(
    zoneId: string,
    image: HTMLImageElement | HTMLCanvasElement,
    zones: Record<string, ZoneUV>,
  ): void {
    if (!this.ctx) return

    // Normalize zone ID (e.g. 'left-sleeve' → 'leftSleeve')
    const normalizedId = ZONE_ID_MAP[zoneId] ?? zoneId
    const zone = zones[normalizedId]
    if (!zone) return

    const [x0, y0, x1, y1] = zone.uv
    const w = this.canvas.width
    const h = this.canvas.height
    const px = Math.round(x0 * w)
    const py = Math.round(y0 * h)
    const pw = Math.round((x1 - x0) * w)
    const ph = Math.round((y1 - y0) * h)

    // Clear only this zone's region
    this.ctx.clearRect(px, py, pw, ph)

    // Draw the zone image scaled to fill the UV region
    this.ctx.drawImage(image, px, py, pw, ph)
  }

  /**
   * Composite all zone images at once.
   * Used for initial load (customer shop) or full refresh.
   */
  async drawAllZones(
    zoneImages: Record<string, string>,
    zones: Record<string, ZoneUV>,
  ): Promise<void> {
    for (const [zoneId, src] of Object.entries(zoneImages)) {
      const img = await this.loadImage(src)
      this.drawZone(zoneId, img, zones)
    }
  }

  /** Load an image from a data URL or regular URL */
  private loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = reject
      img.crossOrigin = 'anonymous'
      img.src = src
    })
  }

  /** Clean up resources */
  dispose(): void {
    this.ctx = null
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx vitest run shared/lib/product3d/__tests__/TextureCompositor.test.ts`
Expected: All 6 tests PASS

- [ ] **Step 5: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/shared/lib/product3d/TextureCompositor.ts web/shared/lib/product3d/__tests__/TextureCompositor.test.ts
git commit -m "feat(product3d): add TextureCompositor for UV atlas compositing"
```

---

## Chunk 3: R3F Scene Components

### Task 5: Create StudioLighting component

**Files:**
- Create: `web/shared/lib/product3d/StudioLighting.tsx`

- [ ] **Step 1: Write the StudioLighting component**

```tsx
// web/shared/lib/product3d/StudioLighting.tsx
export function StudioLighting() {
  return (
    <>
      <ambientLight intensity={0.6} />
      <directionalLight position={[5, 5, 5]} intensity={0.8} />
      <directionalLight position={[-3, 3, -3]} intensity={0.4} />
    </>
  )
}
```

- [ ] **Step 2: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/shared/lib/product3d/StudioLighting.tsx
git commit -m "feat(product3d): add StudioLighting component (3-point directional)"
```

---

### Task 6: Create ShowroomLighting component

**Files:**
- Create: `web/shared/lib/product3d/ShowroomLighting.tsx`

- [ ] **Step 1: Write the ShowroomLighting component**

```tsx
// web/shared/lib/product3d/ShowroomLighting.tsx
import { Environment, ContactShadows } from '@react-three/drei'

export function ShowroomLighting() {
  return (
    <>
      <Environment files="/environments/studio.hdr" />
      <ContactShadows
        position={[0, -1.2, 0]}
        opacity={0.4}
        blur={2.5}
        far={4}
      />
    </>
  )
}
```

- [ ] **Step 2: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/shared/lib/product3d/ShowroomLighting.tsx
git commit -m "feat(product3d): add ShowroomLighting component (HDR + contact shadows)"
```

---

### Task 7: Create PresetCamera component

**Files:**
- Create: `web/shared/lib/product3d/PresetCamera.tsx`

- [ ] **Step 1: Write the PresetCamera component**

```tsx
// web/shared/lib/product3d/PresetCamera.tsx
import { useRef, useCallback, useEffect } from 'react'
import { useThree, useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { Vector3 } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { CameraPreset, PresetView, ViewerMode } from './types'

interface PresetCameraProps {
  mode: ViewerMode
  presets: Record<PresetView, CameraPreset>
  activePreset: PresetView | null
  onPresetReached?: () => void
}

export function PresetCamera({
  mode,
  presets,
  activePreset,
  onPresetReached,
}: PresetCameraProps) {
  const controlsRef = useRef<OrbitControlsImpl>(null)
  const targetPosition = useRef<Vector3 | null>(null)
  const targetLookAt = useRef<Vector3 | null>(null)
  const { camera, invalidate } = useThree()

  // When activePreset changes, set animation targets
  useEffect(() => {
    if (!activePreset || !presets[activePreset]) return
    const preset = presets[activePreset]
    targetPosition.current = new Vector3(...preset.position)
    targetLookAt.current = new Vector3(...preset.target)
    invalidate() // Kick-start animation in demand mode
  }, [activePreset, presets, invalidate])

  // Animate camera toward target each frame
  useFrame(() => {
    if (!targetPosition.current || !targetLookAt.current || !controlsRef.current) return

    const lerpFactor = 0.08 // ~400ms to settle
    camera.position.lerp(targetPosition.current, lerpFactor)
    controlsRef.current.target.lerp(targetLookAt.current, lerpFactor)
    controlsRef.current.update()

    // Check if arrived (within threshold)
    if (camera.position.distanceTo(targetPosition.current) < 0.01) {
      targetPosition.current = null
      targetLookAt.current = null
      onPresetReached?.()
    } else {
      invalidate() // Request next frame while still animating (needed for demand mode)
    }
  })

  return (
    <OrbitControls
      ref={controlsRef}
      enablePan={false}
      enableZoom={true}
      minDistance={1.5}
      maxDistance={5.0}
      minPolarAngle={Math.PI / 6}
      maxPolarAngle={Math.PI / 1.2}
      autoRotate={mode === 'showroom'}
      autoRotateSpeed={1.5}
      enableDamping={true}
    />
  )
}

/** Preset view button bar — rendered outside R3F Canvas as regular HTML */
interface PresetButtonsProps {
  presets: PresetView[]
  activePreset: PresetView | null
  onSelect: (view: PresetView) => void
}

export function PresetButtons({ presets, activePreset, onSelect }: PresetButtonsProps) {
  return (
    <div className="flex items-center justify-center gap-2 py-2">
      {presets.map((view) => (
        <button
          key={view}
          onClick={() => onSelect(view)}
          aria-label={`View ${view}`}
          className={`
            px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors
            ${activePreset === view
              ? 'bg-white/20 text-white'
              : 'bg-white/5 text-white/60 hover:bg-white/10 hover:text-white/80'
            }
          `}
        >
          {view}
        </button>
      ))}
    </div>
  )
}
```

- [ ] **Step 2: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/shared/lib/product3d/PresetCamera.tsx
git commit -m "feat(product3d): add PresetCamera with orbit controls and animated view buttons"
```

---

### Task 8: Create ProductModel component

**Files:**
- Create: `web/shared/lib/product3d/ProductModel.tsx`

- [ ] **Step 1: Write the ProductModel component**

```tsx
// web/shared/lib/product3d/ProductModel.tsx
import { useRef, useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import {
  CanvasTexture,
  SRGBColorSpace,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
} from 'three'
import type { Mesh } from 'three'
import { TextureCompositor } from './TextureCompositor'
import { MODEL_REGISTRY } from './registry'
import type { ProductType, ViewerMode, ZoneImages } from './types'

interface ProductModelProps {
  productType: ProductType
  zones: ZoneImages
  mode: ViewerMode
  /** Incremented by parent when zones change — avoids JSON.stringify per frame */
  zonesRevision: number
}

export function ProductModel({ productType, zones, mode, zonesRevision }: ProductModelProps) {
  const config = MODEL_REGISTRY[productType]
  const { scene } = useGLTF(config.modelUrl)
  const meshRef = useRef<Mesh>(null)
  const textureRef = useRef<CanvasTexture | null>(null)
  const compositorRef = useRef<TextureCompositor | null>(null)
  const pendingZonesRef = useRef<ZoneImages>(zones)
  const compositingRef = useRef(false)

  // Track latest zones without triggering re-renders
  pendingZonesRef.current = zones

  const textureSize = mode === 'studio' ? 1024 : config.textureSize

  // Initialize compositor and texture once
  useEffect(() => {
    const compositor = new TextureCompositor(textureSize)
    compositorRef.current = compositor

    const texture = new CanvasTexture(compositor.getCanvas())
    texture.colorSpace = SRGBColorSpace
    if (mode === 'studio') {
      texture.generateMipmaps = false
    }
    textureRef.current = texture

    // Initial composite of all zones
    compositor.drawAllZones(pendingZonesRef.current, config.zones).then(() => {
      texture.needsUpdate = true
    })

    return () => {
      compositor.dispose()
      texture.dispose()
      compositorRef.current = null
      textureRef.current = null
    }
  }, [productType, mode, textureSize, config.zones])

  // Apply material to all meshes in the loaded scene
  const material = useMemo(() => {
    if (mode === 'showroom') {
      return new MeshPhysicalMaterial({
        roughness: 0.85,
        metalness: 0,
        sheen: 1.0,
        sheenRoughness: 0.75,
        sheenColor: 0xffffff,
        clearcoat: 0,
      })
    }
    return new MeshStandardMaterial({
      roughness: 0.8,
      metalness: 0,
    })
  }, [mode])

  // Attach texture to material when both are ready
  useEffect(() => {
    if (textureRef.current && material) {
      material.map = textureRef.current
      material.needsUpdate = true
    }
  }, [material])

  // Apply material to all meshes in the scene
  useEffect(() => {
    scene.traverse((child) => {
      if ((child as Mesh).isMesh) {
        ;(child as Mesh).material = material
      }
    })
  }, [scene, material])

  // Watch for zone changes via revision counter (cheap — no serialization)
  // Gate on compositingRef to prevent overlapping async composites
  const lastRevisionRef = useRef(-1)
  useFrame(() => {
    if (zonesRevision === lastRevisionRef.current) return
    if (compositingRef.current) return // skip if previous composite still running
    lastRevisionRef.current = zonesRevision

    const compositor = compositorRef.current
    const texture = textureRef.current
    if (!compositor || !texture) return

    compositingRef.current = true
    compositor.drawAllZones(pendingZonesRef.current, config.zones).then(() => {
      texture.needsUpdate = true
      compositingRef.current = false
    })
  })

  return <primitive ref={meshRef} object={scene} />
}
```

- [ ] **Step 2: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/shared/lib/product3d/ProductModel.tsx
git commit -m "feat(product3d): add ProductModel component with GLB loading and texture mapping"
```

---

### Task 9: Create ProductViewer main component with tests

**Files:**
- Create: `web/shared/lib/product3d/ProductViewer.tsx`
- Create: `web/shared/lib/product3d/index.ts`
- Create: `web/shared/lib/product3d/__tests__/ProductViewer.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// web/shared/lib/product3d/__tests__/ProductViewer.test.tsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'

// Mock R3F Canvas — it cannot render in jsdom
vi.mock('@react-three/fiber', () => ({
  Canvas: ({ children, ...props }: any) => <div data-testid="r3f-canvas" {...props}>{children}</div>,
  useFrame: () => {},
  useThree: () => ({ camera: {}, invalidate: () => {} }),
}))

vi.mock('@react-three/drei', () => ({
  OrbitControls: () => null,
  Environment: () => null,
  ContactShadows: () => null,
  useGLTF: () => ({ scene: { traverse: () => {} } }),
}))

describe('ProductViewer', () => {
  let origGetContext: typeof HTMLCanvasElement.prototype.getContext

  beforeEach(() => {
    origGetContext = HTMLCanvasElement.prototype.getContext
  })

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext
  })

  it('renders fallback image when WebGL2 is not supported', async () => {
    // Mock getContext to return null for webgl2
    HTMLCanvasElement.prototype.getContext = function (type: string) {
      if (type === 'webgl2') return null
      return origGetContext.call(this, type)
    } as typeof HTMLCanvasElement.prototype.getContext

    const { ProductViewer } = await import('../ProductViewer')

    render(
      <ProductViewer
        mode="showroom"
        productType="tshirt"
        zones={{}}
        fallbackImage="/test-fallback.jpg"
      />
    )

    const img = screen.getByAltText('Product preview')
    expect(img).toBeInTheDocument()
    expect(img).toHaveAttribute('src', '/test-fallback.jpg')
  })

  it('renders nothing when WebGL2 unsupported and no fallback image', async () => {
    HTMLCanvasElement.prototype.getContext = function (type: string) {
      if (type === 'webgl2') return null
      return origGetContext.call(this, type)
    } as typeof HTMLCanvasElement.prototype.getContext

    const { ProductViewer } = await import('../ProductViewer')

    const { container } = render(
      <ProductViewer
        mode="showroom"
        productType="tshirt"
        zones={{}}
      />
    )

    expect(container.innerHTML).toBe('')
  })

  it('exports ProductViewer and PresetButtons from index', async () => {
    const mod = await import('../index')
    expect(mod.ProductViewer).toBeDefined()
    expect(mod.PresetButtons).toBeDefined()
  })
})
```

- [ ] **Step 2: Write the ProductViewer component**

```tsx
// web/shared/lib/product3d/ProductViewer.tsx
'use client'

import { useState, useRef, Suspense, useCallback, useEffect } from 'react'
import { Canvas } from '@react-three/fiber'
import { ProductModel } from './ProductModel'
import { PresetCamera, PresetButtons } from './PresetCamera'
import { StudioLighting } from './StudioLighting'
import { ShowroomLighting } from './ShowroomLighting'
import { MODEL_REGISTRY } from './registry'
import type { ProductViewerProps, PresetView } from './types'

export function hasWebGL2(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return !!canvas.getContext('webgl2')
  } catch {
    return false
  }
}

export function ProductViewer({
  mode,
  productType,
  zones,
  fallbackImage,
  className,
}: ProductViewerProps) {
  const [webglSupported, setWebglSupported] = useState(true)
  const [activePreset, setActivePreset] = useState<PresetView | null>(null)
  const zonesRevisionRef = useRef(0)
  const prevZonesRef = useRef(zones)
  const config = MODEL_REGISTRY[productType]

  useEffect(() => {
    setWebglSupported(hasWebGL2())
  }, [])

  // Increment revision when zones object reference changes
  if (zones !== prevZonesRef.current) {
    prevZonesRef.current = zones
    zonesRevisionRef.current += 1
  }

  const handlePresetSelect = useCallback((view: PresetView) => {
    setActivePreset(view)
  }, [])

  const handlePresetReached = useCallback(() => {
    // Keep the active state for button highlighting
  }, [])

  // Respect reduced motion preference
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setPrefersReducedMotion(mq.matches)
    const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  const effectiveMode = prefersReducedMotion && mode === 'showroom' ? 'studio' : mode

  if (!webglSupported) {
    return fallbackImage ? (
      <div className={className}>
        <img src={fallbackImage} alt="Product preview" className="w-full h-full object-contain" />
      </div>
    ) : null
  }

  const presetViews = Object.keys(config.cameraPresets) as PresetView[]

  return (
    <div className={className}>
      <div className="w-full aspect-square relative">
        <Canvas
          frameloop={effectiveMode === 'showroom' ? 'always' : 'demand'}
          gl={{ antialias: true, alpha: true }}
          camera={{ position: [0, 0, 3], fov: 45 }}
          aria-label="Interactive 3D product preview"
          role="img"
        >
          <Suspense fallback={null}>
            <ProductModel
              productType={productType}
              zones={zones}
              mode={effectiveMode}
              zonesRevision={zonesRevisionRef.current}
            />
          </Suspense>
          <PresetCamera
            mode={effectiveMode}
            presets={config.cameraPresets}
            activePreset={activePreset}
            onPresetReached={handlePresetReached}
          />
          {effectiveMode === 'showroom' ? <ShowroomLighting /> : <StudioLighting />}
        </Canvas>
      </div>

      <PresetButtons
        presets={presetViews}
        activePreset={activePreset}
        onSelect={handlePresetSelect}
      />
    </div>
  )
}
```

- [ ] **Step 3: Write the barrel export**

```typescript
// web/shared/lib/product3d/index.ts
export { ProductViewer } from './ProductViewer'
export { PresetButtons } from './PresetCamera'
export { TextureCompositor } from './TextureCompositor'
export { MODEL_REGISTRY } from './registry'
export { ZONE_ID_MAP } from './types'
export type {
  ProductType,
  ViewerMode,
  PresetView,
  ZoneImages,
  ProductViewerProps,
  ProductModelConfig,
} from './types'
```

- [ ] **Step 4: Run tests**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx vitest run shared/lib/product3d/__tests__/ProductViewer.test.tsx`
Expected: PASS (tests verify fallback rendering and exports only, not full R3F scene)

- [ ] **Step 5: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/shared/lib/product3d/ProductViewer.tsx web/shared/lib/product3d/index.ts web/shared/lib/product3d/__tests__/ProductViewer.test.tsx
git commit -m "feat(product3d): add ProductViewer main component with WebGL2 fallback"
```

---

## Chunk 4: Fabric.js Integration & Eagle-Merch

### Task 10: Extend useDesignCanvas and useMultiZoneCanvas with onCanvasModified callback

**Files:**
- Modify: `web/eagle-merch/lib/designCanvas.ts`
- Modify: `web/eagle-merch/lib/multiZoneCanvas.ts`

The product page calls `useMultiZoneCanvas`, which internally calls `useDesignCanvas`. Both must be updated: `designCanvas.ts` to accept and wire the callback, `multiZoneCanvas.ts` to accept and forward it.

- [ ] **Step 1: Read current designCanvas.ts**

Run: Read `web/eagle-merch/lib/designCanvas.ts`
Identify: The `useDesignCanvas` function signature, the Fabric canvas initialization where event listeners are attached (around lines 60-100), and the cleanup function (around lines 230-240).

- [ ] **Step 2: Add onCanvasModified to useDesignCanvas**

Add a new optional parameter to the hook's options/params. After the existing `onSelectionChange` event wiring (lines ~75-98), add listeners for canvas modification events. Also add cleanup in the dispose function:

```typescript
// Add to UseDesignCanvasOptions interface:
onCanvasModified?: () => void,

// Add after the existing onSelectionChange event listeners (the Fabric canvas
// instance is the local variable `canvas` — NOT `fc`):
const modEvents = [
  'object:modified',
  'object:added',
  'object:removed',
  'object:moving',
  'object:scaling',
] as const
if (onCanvasModified) {
  for (const evt of modEvents) {
    canvas.on(evt, onCanvasModified)
  }
}

// Add to the cleanup/dispose function alongside existing event removal:
if (onCanvasModified) {
  for (const evt of modEvents) {
    canvas.off(evt, onCanvasModified)
  }
}
```

- [ ] **Step 3: Read current multiZoneCanvas.ts**

Run: Read `web/eagle-merch/lib/multiZoneCanvas.ts`
Identify: The `useMultiZoneCanvas` function signature and where it calls `useDesignCanvas` (around line 60).

- [ ] **Step 4: Forward onCanvasModified through multiZoneCanvas**

Add `onCanvasModified` to the `useMultiZoneCanvas` options interface and forward it to the inner `useDesignCanvas` call:

```typescript
// Add to UseMultiZoneCanvasOptions interface:
onCanvasModified?: () => void,

// Forward to the useDesignCanvas options object (around line 60):
// The existing call looks like:
//   const innerHandleRef = useDesignCanvas({
//     canvasRef, canvasWidth, canvasHeight, printArea, onSelectionChange,
//   })
// Add onCanvasModified to the options:
//   const innerHandleRef = useDesignCanvas({
//     canvasRef, canvasWidth, canvasHeight, printArea, onSelectionChange, onCanvasModified,
//   })
```

- [ ] **Step 5: Verify TypeScript compiles**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx tsc --noEmit --project eagle-merch/tsconfig.json 2>&1 | head -20`
Expected: No errors

- [ ] **Step 6: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/eagle-merch/lib/designCanvas.ts web/eagle-merch/lib/multiZoneCanvas.ts
git commit -m "feat(eagle-merch): add onCanvasModified callback to design canvas hooks"
```

---

### Task 11: Add 3D preview panel to design studio layout

**Files:**
- Modify: `web/eagle-merch/app/product/[id]/page.tsx`

- [ ] **Step 1: Read the current layout**

Run: `cat -n web/eagle-merch/app/product/[id]/page.tsx | sed -n '1,50p'` then `sed -n '460,560p'`
Identify: The flex layout container (around line 460-557), the `flex-1` canvas area, and the `w-[380px]` sidebar.

- [ ] **Step 2: Add dynamic import for ProductViewer**

At the top of the file, add:

```tsx
import dynamic from 'next/dynamic'

const ProductViewer = dynamic(
  () => import('@arc/shared/lib/product3d/ProductViewer').then(m => ({ default: m.ProductViewer })),
  { ssr: false, loading: () => <div className="w-full aspect-square bg-white/5 rounded-xl animate-pulse" /> }
)
```

- [ ] **Step 3: Add zone image state and canvas modification handler**

In the component body, add state for zone images and a debounced handler:

```tsx
const [zoneImages, setZoneImages] = useState<Record<string, string>>({})
const [zonesRevision, setZonesRevision] = useState(0)
const debounceRef = useRef<ReturnType<typeof setTimeout>>(null)

const handleCanvasModified = useCallback(() => {
  if (debounceRef.current) clearTimeout(debounceRef.current)
  debounceRef.current = setTimeout(async () => {
    if (multiZoneHandle.current?.canvas) {
      const exports = await multiZoneHandle.current.exportAllZones()
      setZoneImages(exports)
      setZonesRevision(r => r + 1)
    }
  }, 100)
}, [])
```

Pass `handleCanvasModified` as the `onCanvasModified` option to the `useMultiZoneCanvas` call.

- [ ] **Step 4: Add the 3D preview panel between canvas and sidebar**

Insert between the `flex-1` canvas area and the `w-[380px]` sidebar:

```tsx
{/* 3D Preview Panel */}
<div className="hidden xl:block w-[400px] flex-shrink-0 border-l border-white/10 bg-[#0E0F14]">
  <div className="p-4">
    <h3 className="text-sm font-medium text-white/60 mb-2">3D Preview</h3>
    <ProductViewer
      mode="studio"
      productType="tshirt" // TODO: map product.product_type → ProductType when more types added
      zones={zoneImages}
      fallbackImage={undefined}
      className="rounded-xl overflow-hidden bg-black/20"
    />
  </div>
</div>
```

- [ ] **Step 5: Verify the page compiles**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/eagle-merch && npx next build 2>&1 | tail -20`
Expected: Build succeeds (3D components are dynamically imported, SSR disabled)

- [ ] **Step 6: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/eagle-merch/app/product/[id]/page.tsx
git commit -m "feat(eagle-merch): add 3D preview panel to design studio layout"
```

---

## Chunk 5: Eagle-Customer Integration & Final Wiring

### Task 12: Add ProductViewer to eagle-customer product display

**Files:**
- Modify: target page TBD — must read first

**Important:** `web/eagle-customer/app/upload/page.tsx` is a file upload page, NOT a product detail page. The implementing agent must first explore `web/eagle-customer/app/` to find where products are displayed to customers.

- [ ] **Step 1: Explore eagle-customer pages to find product display**

Run: `find web/eagle-customer/app -name 'page.tsx' | sort` to list all pages.
Then read each candidate page to find where product images are shown. If no product detail page exists yet, the 3D viewer integration should go on the main shop page (`web/eagle-customer/app/page.tsx`) or this task becomes creating a new product detail route.

- [ ] **Step 2: Add dynamic import for ProductViewer**

In the identified product display page:

```tsx
import dynamic from 'next/dynamic'

const ProductViewer = dynamic(
  () => import('@arc/shared/lib/product3d/ProductViewer').then(m => ({ default: m.ProductViewer })),
  { ssr: false, loading: () => <div className="w-full aspect-square bg-white/5 rounded-xl animate-pulse" /> }
)
```

- [ ] **Step 3: Place the ProductViewer where the product image is displayed**

```tsx
<ProductViewer
  mode="showroom"
  productType="tshirt" // TODO: map from product data when more types added
  zones={/* zone image URLs from API — shape: Record<string, string> */}
  fallbackImage={/* existing product thumbnail URL */}
  className="w-full max-w-lg mx-auto rounded-xl overflow-hidden"
/>
```

Note: The data source for zone image URLs depends on the eagle-customer API response shape. The implementing agent must check what fields the product API returns and map them to the `zones` prop.

- [ ] **Step 4: Verify compilation**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/eagle-customer && npx next build 2>&1 | tail -20`
Expected: Build succeeds

- [ ] **Step 5: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/eagle-customer/
git commit -m "feat(eagle-customer): add 3D product viewer to product display"
```

---

### Task 13: Create static asset directories and placeholder model

**Files:**
- Create: `web/shared/public/models/.gitkeep`
- Create: `web/shared/public/environments/.gitkeep`

- [ ] **Step 1: Create asset directories**

```bash
mkdir -p /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/shared/public/models
mkdir -p /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/shared/public/environments
touch /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/shared/public/models/.gitkeep
touch /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/shared/public/environments/.gitkeep
```

- [ ] **Step 2: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/shared/public/
git commit -m "chore: create directories for 3D models and HDRI environments"
```

---

### Task 14: Run full test suite

**Files:** None (verification only)

- [ ] **Step 1: Run all product3d tests**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx vitest run shared/lib/product3d/`
Expected: All tests pass (registry: 6, TextureCompositor: 6, ProductViewer: 3)

- [ ] **Step 2: Run full frontend test suite to check for regressions**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx vitest run`
Expected: All 452+ existing tests still pass, plus new product3d tests

- [ ] **Step 3: Type-check both portals**

Run in parallel:
```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx tsc --noEmit --project eagle-merch/tsconfig.json
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx tsc --noEmit --project eagle-customer/tsconfig.json
```
Expected: No type errors

---

### Task 15: Add .superpowers to .gitignore (if not present)

**Files:**
- Modify: `.gitignore` (if needed)

- [ ] **Step 1: Check if .superpowers is already in .gitignore**

Run: `grep -n superpowers /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/.gitignore`

- [ ] **Step 2: If not present, add it**

```bash
echo '\n# Superpowers brainstorming sessions\n.superpowers/' >> /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/.gitignore
```

- [ ] **Step 3: Commit if changed**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add .gitignore
git commit -m "chore: add .superpowers to .gitignore"
```
