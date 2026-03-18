# Merch Multi-Zone Design Phase 6 — Design Spec

**Date:** 2026-03-16
**Scope:** Multi-zone design for apparel — independent canvases per garment panel (front/back/sleeves) with zone switching, copy actions, and per-zone export + production routing
**Status:** Draft
**Series:** Merch Studio (Phase 6)

---

## Overview

Upgrade the design studio to support multiple independent design zones for apparel products. Each garment panel (front, back, left sleeve, right sleeve, hood, etc.) gets its own Fabric.js canvas. Customers switch between zones via a tab bar, with a garment diagram showing which zone is active. Each zone exports independently for production. Novelties remain single-zone.

**Builds on:** Phase 2 (Fabric.js design studio with `useDesignCanvas`, `serializeDesign()`/`loadDesign()`).

---

## Core Architecture

### Zone State Management

Each garment product's panels (from `panels_json`) become independent design zones. Only one canvas is rendered at a time. Zone state is serialized/deserialized on switch.

**Data structure:**
```typescript
// Map of zoneId → serialized Fabric.js JSON
zoneStates: Map<string, string>

// Zone metadata from template panels
zones: Array<{ panelId: string; label: string; widthIn: number; heightIn: number }>
```

**Zone switch flow:**
1. Serialize current canvas → `zoneStates.set(currentZone, canvas.toJSON())`
2. Clear canvas
3. Resize canvas to target zone dimensions (sleeves are narrower than body)
4. Load target zone state → `canvas.loadFromJSON(zoneStates.get(targetZone))`
5. Update active zone indicator

### Activation Logic

- Product has 2+ panels in `panels_json` → multi-zone mode activates
- Product has 0-1 panels (novelties, single-surface) → existing single-canvas mode
- `useMultiZoneCanvas` wraps `useDesignCanvas` and adds zone management

---

## Zone Switcher

### Component: `ZoneSwitcher.tsx`

Rendered above the design canvas.

**Tab bar:**
- One tab per panel: "Front | Back | L. Sleeve | R. Sleeve"
- Active tab: `bg-[#f77f00]/10 text-[#f77f00] border-b-2 border-[#f77f00]`
- Inactive: `text-arc-text-3 hover:text-arc-text-1`
- Content indicator: small orange dot on tabs that have design content (non-empty canvas)
- Tab label from panel `label` field, abbreviated for sleeves ("L. Sleeve" instead of "Left Sleeve")

**Garment diagram:**
- Small garment SVG silhouette (from existing `GarmentSilhouettes`) displayed beside the tab bar
- Active zone highlighted in orange fill (low opacity `#f77f00/20` with `#f77f00` stroke)
- Non-active zones in gray
- Visual-only — not clickable (tabs are the primary interaction)
- For garments without detailed zone SVGs: show a simple rectangle with the zone label

**Dimensions display:**
- Below the tab bar: "Front Panel — 18 × 28 in" showing the active zone's print area dimensions

---

## Zone Actions

### Component: `ZoneActions.tsx`

Rendered below the zone switcher, above the canvas.

**"Apply to All Zones" button:**
- Small outlined button: `border border-arc-border-1 text-arc-text-2 text-xs px-3 py-1 rounded-lg hover:border-[#f77f00]`
- On click: `window.confirm('Copy this design to all other zones? This will overwrite existing designs on other zones.')` → if yes, serialize current canvas → write to all other zones in `zoneStates`
- Useful for all-over-print where the same pattern covers every panel

**"Copy to..." dropdown:**
- Small dropdown button beside "Apply to All"
- Options: list all other zone names (e.g., "Copy to Back", "Copy to L. Sleeve", "Copy to R. Sleeve")
- On select: same confirm → copy current zone JSON to the selected zone only
- Disabled if only 2 zones (just use "Apply to All")

---

## useMultiZoneCanvas Hook

### File: `web/eagle-merch/lib/multiZoneCanvas.ts`

Wraps `useDesignCanvas` with zone state management.

```typescript
interface ZoneInfo {
  panelId: string;
  label: string;
  widthIn: number;
  heightIn: number;
}

interface MultiZoneHandle {
  // Zone management
  activeZone: string;
  zones: ZoneInfo[];
  switchZone(zoneId: string): void;
  hasContent(zoneId: string): boolean;
  applyToAllZones(): void;
  copyToZone(targetZoneId: string): void;
  exportAllZones(): Record<string, string>;  // zoneId → PNG data URL
  serializeAllZones(): Record<string, string>;  // zoneId → Fabric.js JSON

  // Delegates to inner useDesignCanvas for current zone
  addImage(file: File): Promise<void>;
  addText(text?: string): void;
  getSelectedObject(): any;
  updateSelected(props: Record<string, any>): void;
  deleteSelected(): void;
  getLayers(): any[];
  moveLayer(id: string, direction: 'up' | 'down'): void;
  setLayerVisibility(id: string, visible: boolean): void;
  resetCanvas(): void;
}

function useMultiZoneCanvas(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  zones: ZoneInfo[],
  onSelectionChange?: (obj: any) => void,
): React.RefObject<MultiZoneHandle>
```

**Implementation:**
- Internally creates one `useDesignCanvas` instance
- Manages `zoneStates: Map<string, string>` in a ref
- `switchZone()`: serialize current → clear → resize canvas → load target
- `hasContent()`: checks if zone JSON has any objects
- `exportAllZones()`: iterates all zones, temporarily loads each, exports PNG, restores current
- `serializeAllZones()`: returns all zone JSONs (no canvas switching needed — just reads from map)

**Canvas resizing on zone switch:**
- Each zone has its own `widthIn × heightIn` from the template's size chart
- When switching zones, the canvas aspect ratio and pixel dimensions update
- The `DesignCanvas` component receives dynamic `printArea` props

---

## Template Picker Integration

Existing templates work as-is — they apply to the currently active zone.

Future enhancement (not Phase 6): multi-zone templates with `{ "zones": { "front": {...}, "back": {...} } }` structure that load all zones at once.

---

## Cart Integration

### Updated CartItem

```typescript
interface CartItem {
  templateId: string;
  productName: string;
  size: string;
  quantity: number;
  unitPriceCents: number;
  imageDataUrl: string | null;           // front zone preview (for cart thumbnail)
  zoneImages: Record<string, string>;    // all zones: { front: "data:...", back: "data:...", ... }
  placementMode: string;
  addedAt: string;
}
```

**On "Add to Cart":**
1. `multiZoneHandle.exportAllZones()` → gets all zone PNGs
2. `imageDataUrl` = the front zone image (for cart thumbnail display)
3. `zoneImages` = full zone map
4. For single-zone products: `zoneImages` has one entry, `imageDataUrl` is the same image

**Cart display:** shows front zone thumbnail. No change to cart page UI needed.

---

## Production Routing Update

### Updated order creation

When creating sublimation jobs from a multi-zone order item:

```typescript
const zoneImages = JSON.parse(item.zone_images_json);
for (const [zoneId, imageDataUrl] of Object.entries(zoneImages)) {
  // Get zone dimensions from template panels
  const panel = template.panels.find(p => p.panelId === zoneId);
  // Create print job with zone-specific dimensions
  // Create sublimation job linked to print job
  // Title: "Order #abc — T-Shirt (M) Front unit 1/3"
}
```

Each zone × each unit = one sublimation job. A t-shirt order of qty 3 with front + back + 2 sleeves = 12 production jobs.

### Migration

```sql
ALTER TABLE merch_order_items ADD COLUMN zone_images_json TEXT;
-- design_data_url stays for backward compatibility with single-zone orders
```

---

## Files

### New Files (3)

| File | Purpose |
|------|---------|
| `web/eagle-merch/lib/multiZoneCanvas.ts` | `useMultiZoneCanvas` hook |
| `web/eagle-merch/components/design/ZoneSwitcher.tsx` | Tab bar + garment diagram |
| `web/eagle-merch/components/design/ZoneActions.tsx` | "Apply to All" + "Copy to..." |

### Modified Files (5)

| File | Change |
|------|--------|
| `db/migrations/435_merch_zone_images.sql` | Add `zone_images_json` to `merch_order_items` |
| `web/eagle-merch/lib/cart.ts` | Add `zoneImages` to CartItem interface |
| `web/eagle-merch/app/product/[id]/page.tsx` | Use `useMultiZoneCanvas` for garments, add ZoneSwitcher + ZoneActions |
| `web/eagle-merch/components/design/DesignCanvas.tsx` | Accept dynamic dimensions for zone switching |
| `src/routes/eagleMerch.ts` | Update order job creation to iterate zones |

---

## What We're NOT Building

- No multi-zone for novelties (single-surface products)
- No multi-zone templates (apply to active zone only)
- No zone-specific template filtering
- No 3D garment preview (future project — saved in memory)
- No clickable garment diagram (visual indicator only)
- No zone-level undo/redo
- No drag-between-zones (copy only)

---

## Testing Strategy

**useMultiZoneCanvas:**
- switchZone preserves state of previous zone
- hasContent returns true for non-empty zones
- applyToAllZones copies current to all others
- copyToZone copies to specific target only
- exportAllZones returns PNG data URLs for all zones

**Frontend:**
- Zone tabs appear for garment products (2+ panels)
- Zone tabs do NOT appear for novelties
- Switching zones changes canvas dimensions
- Content indicator dots appear on zones with designs
- Apply to All copies design to all zones
- Copy to specific zone works
- Add to Cart exports all zones
- Cart shows front zone thumbnail

**Production routing:**
- Multi-zone order creates correct number of jobs (zones × quantity)
- Each job has correct zone-specific dimensions
- Single-zone orders still work unchanged
