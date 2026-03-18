# Merch Design Studio Phase 2 — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the basic image upload configurator with a full Fabric.js design canvas supporting image/text layers, drag/resize/rotate, manual positioning controls, and a 4-tab sidebar (Upload/Text/Layers/Properties).

**Architecture:** `fabric` npm package provides the canvas engine. A `useDesignCanvas` hook wraps the imperative Fabric.js API. `DesignCanvas` component renders the canvas with print area + safe zone overlays. `DesignSidebar` switches between 4 tab components. The existing product page is updated to use the design studio layout.

**Tech Stack:** Next.js 15, React 19, TypeScript, Fabric.js 6.x

**Spec:** `docs/superpowers/specs/2026-03-15-merch-design-studio-phase2-design.md`

---

### Task 1: Add Fabric.js dependency + fonts config

**Files:**
- Modify: `web/eagle-merch/package.json`
- Create: `web/eagle-merch/lib/fonts.ts`

- [ ] **Step 1: Install Fabric.js**

```bash
cd web/eagle-merch && npm install fabric@^6
```

- [ ] **Step 2: Create fonts config**

Create `web/eagle-merch/lib/fonts.ts`:

```typescript
export const DESIGN_FONTS = [
  { family: 'Inter', category: 'sans-serif' },
  { family: 'Roboto', category: 'sans-serif' },
  { family: 'Montserrat', category: 'sans-serif' },
  { family: 'Oswald', category: 'sans-serif' },
  { family: 'Raleway', category: 'sans-serif' },
  { family: 'Bebas Neue', category: 'sans-serif' },
  { family: 'Anton', category: 'sans-serif' },
  { family: 'Playfair Display', category: 'serif' },
  { family: 'Lora', category: 'serif' },
  { family: 'Merriweather', category: 'serif' },
  { family: 'Pacifico', category: 'script' },
  { family: 'Dancing Script', category: 'script' },
  { family: 'Lobster', category: 'script' },
  { family: 'Permanent Marker', category: 'display' },
  { family: 'Source Code Pro', category: 'mono' },
] as const;

export const FONT_FAMILIES = DESIGN_FONTS.map(f => f.family);

export const COLOR_SWATCHES = [
  { name: 'Black', hex: '#000000' },
  { name: 'White', hex: '#ffffff' },
  { name: 'Red', hex: '#ef4444' },
  { name: 'Blue', hex: '#3b82f6' },
  { name: 'Green', hex: '#22c55e' },
  { name: 'Orange', hex: '#f77f00' },
  { name: 'Gold', hex: '#d4a03c' },
  { name: 'Navy', hex: '#1e3a5f' },
  { name: 'Maroon', hex: '#7f1d1d' },
  { name: 'Gray', hex: '#6b7280' },
] as const;

/** Google Fonts URL for all design fonts */
export const GOOGLE_FONTS_URL = `https://fonts.googleapis.com/css2?${DESIGN_FONTS.map(f => `family=${f.family.replace(/ /g, '+')}:wght@400;700`).join('&')}&display=swap`;
```

- [ ] **Step 3: Commit**

```bash
git add web/eagle-merch/package.json web/eagle-merch/package-lock.json web/eagle-merch/lib/fonts.ts
git commit -m "feat(merch): add Fabric.js dependency + font/color config"
```

---

### Task 2: Create useDesignCanvas hook

**Files:**
- Create: `web/eagle-merch/lib/designCanvas.ts`

- [ ] **Step 1: Create the hook**

This is the core of the design studio — wraps Fabric.js in a React hook.

```typescript
'use client';

import { useRef, useEffect, useCallback, useState } from 'react';
import * as fabric from 'fabric';
```

**Hook signature:**
```typescript
interface DesignLayer {
  id: string;
  type: 'image' | 'text';
  name: string;
  visible: boolean;
}

interface DesignCanvasHandle {
  addImage(file: File): Promise<void>;
  addText(text?: string): void;
  getSelectedObject(): fabric.FabricObject | null;
  updateSelected(props: Record<string, any>): void;
  deleteSelected(): void;
  getLayers(): DesignLayer[];
  moveLayer(id: string, direction: 'up' | 'down'): void;
  setLayerVisibility(id: string, visible: boolean): void;
  exportDesign(): string;
  serializeDesign(): string;
  loadDesign(json: string): void;
  resetCanvas(): void;
}

export function useDesignCanvas(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  printArea: { widthIn: number; heightIn: number },
  onSelectionChange?: (obj: fabric.FabricObject | null) => void,
): DesignCanvasHandle
```

**Implementation details:**

1. **Canvas initialization** in `useEffect`:
   - Create `new fabric.Canvas(canvasRef.current)`
   - Set canvas dimensions to fit container while maintaining print area aspect ratio
   - Store DPI scale factor: `pixelsPerInch = canvasWidth / printArea.widthIn`
   - Listen to `selection:created`, `selection:updated`, `selection:cleared` events → call `onSelectionChange`
   - Listen to `object:modified` → trigger re-render for properties panel

2. **addImage(file)**: `FileReader.readAsDataURL()` → `fabric.FabricImage.fromURL(dataUrl)` → set initial position to center, scale to fit 50% of canvas → `canvas.add(img)` → select it

3. **addText(text)**: create `new fabric.IText(text || 'Your text here', { left: center, top: center, fontSize: 36, fontFamily: 'Inter' })` → `canvas.add(text)` → select it

4. **updateSelected(props)**: get `canvas.getActiveObject()`, call `.set(props)`, `canvas.renderAll()`

5. **deleteSelected()**: `canvas.remove(canvas.getActiveObject())`, `canvas.discardActiveObject()`

6. **getLayers()**: map `canvas.getObjects()` to `DesignLayer[]` with unique IDs (store on each object as `data.layerId`)

7. **moveLayer()**: find object by layerId, `canvas.moveTo(obj, newIndex)`, `canvas.renderAll()`

8. **exportDesign()**: `canvas.toDataURL({ format: 'png', multiplier: productionScale })` where `productionScale = (printArea.widthIn * 360) / canvasWidth` (export at 360 DPI)

9. **serializeDesign()**: `JSON.stringify(canvas.toJSON(['data']))` — includes custom `data` property for layer IDs

10. **resetCanvas()**: `canvas.clear()`, re-add print area background

Each object added gets a unique `data.layerId = crypto.randomUUID()` and `data.layerName` (filename for images, first 20 chars for text).

- [ ] **Step 2: Commit**

```bash
git add web/eagle-merch/lib/designCanvas.ts
git commit -m "feat(merch): useDesignCanvas hook — Fabric.js wrapper with layers, export, serialize"
```

---

### Task 3: Create DesignCanvas component

**Files:**
- Create: `web/eagle-merch/components/design/DesignCanvas.tsx`

- [ ] **Step 1: Create the component**

`'use client'` component that renders the Fabric.js canvas with overlays.

Props:
```typescript
interface DesignCanvasProps {
  printArea: { widthIn: number; heightIn: number; safeZoneIn: number };
  geometryType: string;
  canvasHandle: DesignCanvasHandle;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}
```

Renders:
1. A container `<div>` that sizes to fit the available space maintaining print area aspect ratio
2. `<canvas ref={canvasRef}>` — Fabric.js takes control of this
3. **Overlays rendered as absolutely positioned divs ON TOP of the canvas:**
   - Print area border: solid `border-2 border-gray-300` around the canvas
   - Safe zone: dashed inner border offset by `safeZoneIn` percentage
   - For cylindrical products: dotted vertical center line + "Wraps here" label
   - For round products: circular border overlay
4. These overlays are `pointer-events: none` so they don't interfere with canvas interaction

The canvas container should be responsive — fit the left ~65% of the page while maintaining aspect ratio. Use `ResizeObserver` or a simple `useEffect` on window resize to update canvas dimensions.

- [ ] **Step 2: Commit**

```bash
git add web/eagle-merch/components/design/DesignCanvas.tsx
git commit -m "feat(merch): DesignCanvas component with print area + safe zone overlays"
```

---

### Task 4: Create 4 sidebar tab components

**Files:**
- Create: `web/eagle-merch/components/design/UploadTab.tsx`
- Create: `web/eagle-merch/components/design/TextTab.tsx`
- Create: `web/eagle-merch/components/design/LayersTab.tsx`
- Create: `web/eagle-merch/components/design/PropertiesTab.tsx`

- [ ] **Step 1: Create UploadTab**

Props: `{ canvasHandle: DesignCanvasHandle }`

Renders:
- Drag-and-drop zone: dashed border, "Drop images here or click to browse", accepts JPEG/PNG/SVG/WebP (max 25MB)
- "Add Image" button below drop zone
- Thumbnail library: state `uploadedFiles: Array<{ name, dataUrl }>`. Grid of small thumbnails. Click → `canvasHandle.addImage()`. Delete X per thumbnail.
- On file drop/select: read via FileReader, add to library + immediately add to canvas

- [ ] **Step 2: Create TextTab**

Props: `{ canvasHandle: DesignCanvasHandle, selectedObject: fabric.Object | null }`

Renders:
- "Add Text" button → `canvasHandle.addText()`
- Font family dropdown (from `FONT_FAMILIES`)
- Font size number input (8-200, default 36)
- Color picker: swatch grid (from `COLOR_SWATCHES`) + hex input
- Bold / Italic toggle buttons
- Alignment: Left / Center / Right buttons
- When a text object is selected, these controls reflect and update the selected text's properties via `canvasHandle.updateSelected()`

- [ ] **Step 3: Create LayersTab**

Props: `{ canvasHandle: DesignCanvasHandle }`

Renders:
- Call `canvasHandle.getLayers()` to get layer list
- Each row: type icon (📷/🔤) + name + eye toggle (visibility) + delete button
- Up/down arrow buttons to reorder: `canvasHandle.moveLayer(id, 'up'|'down')`
- Click row → select that object on canvas
- Empty state: "Add images or text to start designing"

- [ ] **Step 4: Create PropertiesTab**

Props: `{ canvasHandle: DesignCanvasHandle, selectedObject: fabric.Object | null, pixelsPerInch: number }`

Shows when an object is selected. All values in inches (convert from canvas pixels using `pixelsPerInch`).

Renders:
- **Position:** X and Y number inputs (inches). On change: `canvasHandle.updateSelected({ left: x * ppi, top: y * ppi })`
- **Size:** Width and Height number inputs (inches) + lock aspect ratio toggle. On change: compute new scale from desired size.
- **Scale presets:** 50% / 75% / 100% / 125% / 150% buttons. Relative to object's original dimensions.
- **Rotation:** degree input + ↻ +90° / ↺ -90° buttons
- **Opacity:** range slider 0-100%
- **Delete:** red button

For text objects: additionally show font/size/color/alignment controls (same as TextTab).

No selection: show "Select an object on the canvas to edit its properties"

- [ ] **Step 5: Commit**

```bash
git add web/eagle-merch/components/design/UploadTab.tsx web/eagle-merch/components/design/TextTab.tsx web/eagle-merch/components/design/LayersTab.tsx web/eagle-merch/components/design/PropertiesTab.tsx
git commit -m "feat(merch): 4 design sidebar tabs — Upload, Text, Layers, Properties"
```

---

### Task 5: Create DesignSidebar container

**Files:**
- Create: `web/eagle-merch/components/design/DesignSidebar.tsx`

- [ ] **Step 1: Create the sidebar**

Props: `{ canvasHandle: DesignCanvasHandle, selectedObject: fabric.Object | null, pixelsPerInch: number }`

Renders:
- 4 tab buttons at top: Upload / Text / Layers / Properties
  - Active tab: `bg-[#f77f00]/10 text-[#f77f00] border-b-2 border-[#f77f00]`
  - Inactive: `text-gray-500 hover:text-gray-700`
- Active tab content below
- Auto-switch to Properties tab when `selectedObject` changes from null to non-null
- Collapsible: toggle button to collapse sidebar to just the tab icon strip (~48px wide)
- Full width when open: 100% of its container (parent controls the width split)

- [ ] **Step 2: Commit**

```bash
git add web/eagle-merch/components/design/DesignSidebar.tsx
git commit -m "feat(merch): DesignSidebar — 4-tab collapsible container"
```

---

### Task 6: Update product page with design studio

**Files:**
- Modify: `web/eagle-merch/app/product/[id]/page.tsx`

- [ ] **Step 1: Replace basic configurator with design studio**

Read the current page. Replace the `ProductPreview` + `ProductConfigurator` two-column layout with the design studio layout:

1. **Add Google Fonts link** in the page head (or in layout.tsx): import `GOOGLE_FONTS_URL` from fonts.ts, add `<link>` tag

2. **Add state:**
```typescript
const canvasRef = useRef<HTMLCanvasElement>(null);
const [selectedObject, setSelectedObject] = useState<any>(null);
const canvasHandle = useDesignCanvas(canvasRef, printArea, setSelectedObject);
```

Where `printArea` is derived from the product template (garments: front panel dimensions, novelties: `print_area_width_in / print_area_height_in`).

3. **Layout:**
```
Top bar: product name + size buttons + quantity +/- + price
Main:    DesignCanvas (65%) + DesignSidebar (35%)
Bottom:  price summary + Reset button + Add to Cart button
```

4. **Add to Cart handler:**
```typescript
const design = canvasHandle.exportDesign();
addToCart({
  templateId: product.template_id,
  productName: product.garment_label,
  size: selectedSize,
  quantity,
  unitPriceCents: product.display_price_cents,
  imageDataUrl: design,
  placementMode: 'custom',
  addedAt: new Date().toISOString(),
});
```

5. **Reset button:** calls `canvasHandle.resetCanvas()` with confirm dialog

6. Keep `MerchHeader` + `MerchFooter` wrapping the page

- [ ] **Step 2: Verify build**

```bash
cd web/eagle-merch && npx next build 2>&1 | tail -20
```

- [ ] **Step 3: Commit**

```bash
git add web/eagle-merch/app/product/[id]/page.tsx
git commit -m "feat(merch): replace basic configurator with Fabric.js design studio"
```

---

### Task 7: Final verification

- [ ] **Step 1: Visual smoke test**

Open `http://localhost:3850`, click a product:
1. Design canvas renders with print area boundary
2. Safe zone dashed border visible
3. Upload tab: drag an image → appears on canvas, draggable/resizable/rotatable
4. Manual handles: corner resize + top rotate work
5. Text tab: click "Add Text" → editable text appears, change font/size/color
6. Layers tab: shows uploaded image + text, reorder works, visibility toggle works
7. Properties tab: appears when object selected, X/Y/width/height in inches, rotation input, scale presets
8. Add multiple objects → layer ordering correct
9. Click "Add to Cart" → design exported, appears in cart with preview thumbnail
10. Cart page shows the designed product correctly
