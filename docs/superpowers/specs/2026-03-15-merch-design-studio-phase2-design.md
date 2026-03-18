# Eagle Merch Design Studio Phase 2 — Design Spec

**Date:** 2026-03-15
**Scope:** In-browser design tool with Fabric.js canvas, image/text layers, manual positioning controls, and 4-tab sidebar
**Status:** Draft
**Series:** Merch Studio (Phase 2 of 4)

---

## Overview

Upgrade the basic "upload and fit" product configurator into a real design studio using Fabric.js (HTML5 Canvas). Customers can add multiple images and text layers, drag/resize/rotate them on the canvas, and see their design within the product's print area with safe zone guides. A collapsible sidebar provides 4 tabs: Upload, Text, Layers, and Properties.

**Builds on:** Phase 1 (portal scaffold, product catalog, basic configurator, cart).

**New dependency:** `fabric` (Fabric.js 6.x, MIT license, ~300KB)

---

## Design Canvas Engine

### Fabric.js Integration

Wrapped in a `useDesignCanvas` React hook that manages the imperative Fabric.js API behind a clean interface. The canvas element is a React ref passed to the hook.

### Canvas Setup

- Fixed canvas dimensions matching the product's print area aspect ratio, scaled to fit the viewport (~65% of screen width)
- Print area boundary: solid border — content outside is clipped on export
- Safe zone: dashed inner border offset by `safe_zone_inset_in` from template
- Background: white (simulating substrate surface)
- For cylindrical products: dotted vertical center seam line with "Wraps here" label
- For round products: circular clip mask

### Object Types

**Image objects:**
- Uploaded by customer (JPEG/PNG/SVG/WebP, max 25MB)
- Draggable, resizable (corner handles), rotatable (top rotation handle)
- Aspect ratio locked by default (hold Shift to unlock)
- Selection: blue border + corner handles + rotation handle

**Text objects:**
- Double-click to edit inline on canvas
- Draggable, resizable, rotatable
- Customizable: font family, font size, color, alignment, bold/italic

### Manual Controls

In addition to canvas drag/resize/rotate gestures:

- **Position:** X and Y inputs in inches (from top-left of print area)
- **Size:** Width and Height inputs in inches + lock aspect ratio toggle
- **Scale presets:** 50% / 75% / 100% / 125% / 150% buttons
- **Rotation:** degree input field + 90° snap buttons (↻ +90° / ↺ -90°)
- **Opacity:** slider 0-100%
- **Delete:** button to remove selected object

### Hook Interface

```typescript
interface DesignLayer {
  id: string;
  type: 'image' | 'text';
  name: string;
  visible: boolean;
  locked: boolean;
}

interface DesignCanvasHandle {
  addImage(file: File): Promise<void>;
  addText(text: string): void;
  getSelectedObject(): fabric.Object | null;
  updateSelected(props: {
    left?: number;
    top?: number;
    width?: number;
    height?: number;
    angle?: number;
    scaleX?: number;
    scaleY?: number;
    opacity?: number;
  }): void;
  deleteSelected(): void;
  getLayers(): DesignLayer[];
  moveLayer(id: string, direction: 'up' | 'down'): void;
  setLayerVisibility(id: string, visible: boolean): void;
  exportDesign(): string;        // PNG data URL at production DPI
  serializeDesign(): string;     // JSON for save/load (Phase 4)
  loadDesign(json: string): void;
  resetCanvas(): void;
}
```

### Export

- `canvas.toDataURL('image/png', 1.0)` at full resolution
- Canvas internally renders at production scale (e.g., 360 DPI equivalent) even though the screen shows a scaled-down version
- Export multiplier: `productionWidth / screenWidth` applied to all objects before export
- Exported PNG is what gets saved to cart and sent to production

---

## Sidebar

### Layout

Collapsible right sidebar (~35% width when open, icon strip when collapsed). 4 tab buttons at the top of the sidebar, only one active at a time. Properties tab auto-activates when an object is selected on canvas.

### Tab 1: Upload

- Drag-and-drop zone: "Drop images here or click to browse"
- Accepts: JPEG, PNG, SVG, WebP (max 25MB per file)
- "Add Image" button alternative
- **Thumbnail library:** grid of uploaded image thumbnails. Click a thumbnail to add another instance to the canvas. Delete button (X) per thumbnail to remove from library.
- Upload reads file via `FileReader`, adds to canvas via `fabric.Image.fromURL()`

### Tab 2: Text

- **"Add Text" button** — inserts a new text object at canvas center with default text "Your text here"
- **Font family:** dropdown with 15 curated Google Fonts:
  - Sans-serif: Inter, Roboto, Montserrat, Oswald, Raleway, Bebas Neue, Anton
  - Serif: Playfair Display, Lora, Merriweather
  - Script: Pacifico, Dancing Script, Lobster
  - Display: Permanent Marker
  - Mono: Source Code Pro
- **Font size:** number input, 8-200pt, default 36
- **Color picker:** 10 preset swatches (black, white, red, blue, green, orange, gold, navy, maroon, gray) + hex input field
- **Bold / Italic:** toggle buttons
- **Alignment:** Left / Center / Right buttons

Font loading: Google Fonts loaded via `<link>` in the page head. Font list is a static constant.

### Tab 3: Layers

- Ordered list of all canvas objects (bottom layer at top of list, matching visual stacking)
- Each row: type icon (📷 image / 🔤 text) + name (filename or first 20 chars of text) + visibility toggle (eye icon) + delete button
- Click a row → selects that object on canvas, canvas scrolls to show it
- Drag rows to reorder (or up/down arrow buttons for simpler implementation)
- No objects: "Add images or text to start designing"

### Tab 4: Properties

Shows only when an object is selected on canvas. Auto-activates on selection.

**For all objects:**
- Position: X (inches) + Y (inches) number inputs
- Size: Width (inches) + Height (inches) number inputs + 🔗 lock aspect ratio toggle
- Scale presets: 50% / 75% / 100% / 125% / 150% buttons (relative to original size)
- Rotation: degree input + ↻ +90° button + ↺ -90° button
- Opacity: range slider 0-100%
- Delete: red "Delete" button

**Additional for text objects:**
- Font family dropdown (same as Text tab)
- Font size input
- Color picker (same as Text tab)
- Bold / Italic toggles
- Alignment buttons

**Coordinate system:** all position/size values displayed in inches relative to the print area. Internal Fabric.js pixel values converted using `pixelsPerInch = canvasWidth / printAreaWidthIn`.

---

## Page Integration

### Updated `/product/[id]` page layout

The design studio replaces the basic `ProductPreview` + `ProductConfigurator` when on the configurator page:

```
┌──────────────────────────────────────────────────────────┐
│  [Header]                                                │
├──────────────────────────────────────────────────────────┤
│  Product: Custom T-Shirt  │ Size: [XS][S][M]...  │ Qty  │
├───────────────────────────────┬──────────────────────────┤
│                               │  [Upload] [Text]         │
│                               │  [Layers] [Properties]   │
│     Fabric.js Canvas          │                          │
│     (print area + safe zone)  │  Active tab content      │
│                               │                          │
│                               │                          │
├───────────────────────────────┴──────────────────────────┤
│  [$24.99 × 3 = $74.97]          [Reset]  [Add to Cart]  │
└──────────────────────────────────────────────────────────┘
```

**Top bar:** product name + size selector (compact button group) + quantity + price — all in a single horizontal row

**Main area:** canvas (65%) + sidebar (35%)

**Bottom bar:** price summary + "Reset Design" link + "Add to Cart" button

**On "Add to Cart":**
1. Export canvas as PNG data URL (`exportDesign()`)
2. Save to sessionStorage cart with the design image
3. Show success toast
4. Update header cart badge

---

## Files

### New Files (8)

| File | Purpose |
|------|---------|
| `web/eagle-merch/lib/designCanvas.ts` | `useDesignCanvas` hook wrapping Fabric.js |
| `web/eagle-merch/components/design/DesignCanvas.tsx` | Canvas component with print area + safe zone overlay |
| `web/eagle-merch/components/design/DesignSidebar.tsx` | 4-tab collapsible sidebar container |
| `web/eagle-merch/components/design/UploadTab.tsx` | Image upload + thumbnail library |
| `web/eagle-merch/components/design/TextTab.tsx` | Text tool with fonts/size/color/alignment |
| `web/eagle-merch/components/design/LayersTab.tsx` | Layer list with reorder + visibility |
| `web/eagle-merch/components/design/PropertiesTab.tsx` | Position/size/rotation/scale/opacity controls |
| `web/eagle-merch/lib/fonts.ts` | Google Fonts list constant + loader |

### Modified Files (2)

| File | Change |
|------|--------|
| `web/eagle-merch/app/product/[id]/page.tsx` | Replace basic configurator with design canvas + sidebar |
| `web/eagle-merch/package.json` | Add `fabric` dependency |

---

## What We're NOT Building (Phase 2)

- No shapes (rectangles, circles, lines)
- No drawing/freehand tool
- No filters/effects (blur, shadow, etc.)
- No undo/redo history (Phase 3)
- No curved/arc text (Phase 3)
- No multi-select / grouping
- No clipboard (copy/paste)
- No templates/presets (Phase 3)
- No saved designs (Phase 4 — but serialization is ready)
- No collaborative editing

---

## Testing Strategy

**useDesignCanvas hook:**
- Unit test: addImage creates a fabric.Image object
- Unit test: addText creates a fabric.IText object
- Unit test: updateSelected changes position/size/rotation
- Unit test: deleteSelected removes object from canvas
- Unit test: getLayers returns correct layer order
- Unit test: moveLayer reorders correctly
- Unit test: exportDesign returns a valid data URL string
- Unit test: serializeDesign returns valid JSON

**Frontend:**
- Canvas renders at correct aspect ratio for product
- Safe zone dashed border visible inside print area
- Upload adds image to canvas at centered position
- Drag/resize/rotate gestures work on canvas objects
- Manual position/size/rotation inputs update canvas object
- Scale preset buttons apply correct scale
- Text tool adds editable text with selected font/size/color
- Layer list reflects canvas object order
- Layer visibility toggle hides/shows objects
- Properties tab shows controls for selected object
- Export generates PNG at production resolution
- Add to Cart saves exported design to sessionStorage
