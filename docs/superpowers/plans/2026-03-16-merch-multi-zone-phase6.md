# Merch Multi-Zone Design Phase 6 — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add multi-zone design support for apparel — independent Fabric.js canvases per garment panel (front/back/sleeves) with zone switching, copy actions, per-zone export, and multi-zone production routing.

**Architecture:** `useMultiZoneCanvas` hook wraps `useDesignCanvas` with zone state management (serialize/load on switch). `ZoneSwitcher` renders tab bar + garment diagram. `ZoneActions` provides copy operations. Cart stores zone-keyed image map. Production routing creates jobs per zone per unit.

**Tech Stack:** Next.js 15, React 19, TypeScript, Fabric.js

**Spec:** `docs/superpowers/specs/2026-03-16-merch-multi-zone-phase6-design.md`

---

### Task 1: Migration — zone_images_json on order items

**Files:**
- Create: `db/migrations/435_merch_zone_images.sql`

- [ ] **Step 1: Create migration**

```sql
ALTER TABLE merch_order_items ADD COLUMN zone_images_json TEXT;
```

Check existing migration numbers — use next available.

- [ ] **Step 2: Commit**

```bash
git add db/migrations/435_merch_zone_images.sql
git commit -m "feat(merch): migration — zone_images_json on order items"
```

---

### Task 2: Create useMultiZoneCanvas hook

**Files:**
- Create: `web/eagle-merch/lib/multiZoneCanvas.ts`

- [ ] **Step 1: Create the hook**

`'use client'` module. Wraps `useDesignCanvas` with zone state management.

**Key state:**
- `activeZoneRef: string` — current zone ID
- `zoneStatesRef: Map<string, string>` — zone ID → serialized Fabric.js JSON
- `zonesRef: ZoneInfo[]` — panel definitions from template

**Key methods:**

`switchZone(zoneId)`:
1. If canvas initialized: serialize current canvas JSON → store in zoneStates map
2. Set activeZone = zoneId
3. Get target zone dimensions from zonesRef
4. Resize canvas to match zone dimensions (update the Fabric.js canvas width/height)
5. Load target zone state from zoneStates (if exists, else clear canvas)
6. Trigger `onZoneChange` callback for UI updates

`hasContent(zoneId)`: check if zoneStates has entry with objects.length > 0

`applyToAllZones()`: serialize current canvas → write same JSON to all zones in zoneStatesRef

`copyToZone(targetId)`: serialize current → write to specific zone

`exportAllZones()`: for each zone, temporarily switch to it (serialize current first), export PNG, then switch back. Return `Record<string, string>`.

`serializeAllZones()`: read all entries from zoneStatesRef map (plus serialize current active zone). No canvas switching needed for zones already in the map.

The hook delegates `addImage`, `addText`, `updateSelected`, `deleteSelected`, `getLayers`, `moveLayer`, `setLayerVisibility`, `resetCanvas` directly to the inner `useDesignCanvas` handle.

**For single-zone products** (1 or 0 panels): the hook works with a single zone named "main", behaving identically to the current single-canvas flow.

- [ ] **Step 2: Commit**

```bash
git add web/eagle-merch/lib/multiZoneCanvas.ts
git commit -m "feat(merch): useMultiZoneCanvas hook — zone state management + canvas switching"
```

---

### Task 3: Create ZoneSwitcher + ZoneActions components

**Files:**
- Create: `web/eagle-merch/components/design/ZoneSwitcher.tsx`
- Create: `web/eagle-merch/components/design/ZoneActions.tsx`

- [ ] **Step 1: Create ZoneSwitcher**

Props:
```typescript
{
  zones: Array<{ panelId: string; label: string; widthIn: number; heightIn: number }>;
  activeZone: string;
  onSwitchZone: (zoneId: string) => void;
  hasContent: (zoneId: string) => boolean;
  garmentType?: string;
}
```

Renders:
1. **Tab bar:** horizontal flex of zone tabs. Each tab: abbreviated label (e.g., "Front", "Back", "L. Sleeve"), active = `bg-[#f77f00]/10 text-[#f77f00] border-b-2 border-[#f77f00]`, inactive = `text-arc-text-3`. Orange dot indicator if `hasContent(zoneId)` returns true.
2. **Garment diagram:** small (80×100px) garment SVG silhouette with the active zone highlighted. For simplicity: render a simplified rectangle diagram with labeled sections rather than the full garment SVG. Active zone section: `fill: rgba(247,127,0,0.15); stroke: #f77f00`. Other zones: `fill: transparent; stroke: #444`.
3. **Dimensions label:** below tabs — "Front Panel — 18 × 28 in" for active zone.

Don't render if only 1 zone (single-zone products).

- [ ] **Step 2: Create ZoneActions**

Props:
```typescript
{
  zones: Array<{ panelId: string; label: string }>;
  activeZone: string;
  onApplyToAll: () => void;
  onCopyToZone: (targetId: string) => void;
}
```

Renders:
1. "Apply to All Zones" button: small outlined `text-xs px-3 py-1.5 rounded-lg border border-arc-border-1 text-arc-text-2 hover:border-[#f77f00] hover:text-[#f77f00]`
2. "Copy to..." dropdown: button that opens a small menu listing other zone names. Each option calls `onCopyToZone(targetId)`.
3. Both trigger `window.confirm()` before executing.

Don't render if only 1 zone.

- [ ] **Step 3: Commit**

```bash
git add web/eagle-merch/components/design/ZoneSwitcher.tsx web/eagle-merch/components/design/ZoneActions.tsx
git commit -m "feat(merch): ZoneSwitcher tabs + ZoneActions copy controls"
```

---

### Task 4: Update cart with zone images

**Files:**
- Modify: `web/eagle-merch/lib/cart.ts`

- [ ] **Step 1: Update CartItem interface**

Read the file. Add `zoneImages` field to `CartItem`:

```typescript
interface CartItem {
  // ... existing fields
  zoneImages?: Record<string, string>;  // zoneId → PNG data URL (multi-zone)
}
```

Keep `imageDataUrl` as the front zone preview for cart thumbnails. `zoneImages` is optional — single-zone products don't set it.

- [ ] **Step 2: Commit**

```bash
git add web/eagle-merch/lib/cart.ts
git commit -m "feat(merch): add zoneImages to CartItem for multi-zone support"
```

---

### Task 5: Integrate multi-zone into product page

**Files:**
- Modify: `web/eagle-merch/app/product/[id]/page.tsx`
- Modify: `web/eagle-merch/components/design/DesignCanvas.tsx`

- [ ] **Step 1: Update DesignCanvas to accept dynamic dimensions**

Read `DesignCanvas.tsx`. The `printArea` prop currently has fixed dimensions. Update to accept changes — when `printArea.widthIn` or `heightIn` changes (zone switch), the canvas should resize. Add a `useEffect` that watches `printArea` changes and triggers a canvas resize.

- [ ] **Step 2: Update product page with multi-zone**

Read `web/eagle-merch/app/product/[id]/page.tsx`. Major changes:

1. **Import new components:**
```typescript
import { useMultiZoneCanvas } from '../../../lib/multiZoneCanvas';
import { ZoneSwitcher } from '../../../components/design/ZoneSwitcher';
import { ZoneActions } from '../../../components/design/ZoneActions';
```

2. **Determine zones from product template:**
```typescript
const zones = product.panels?.length > 1
  ? product.panels.map((p: any) => ({
      panelId: p.panel || p.panel_id,
      label: p.label,
      widthIn: product.size_chart?.[selectedSize]?.[p.panel || p.panel_id]?.w ?? 18,
      heightIn: product.size_chart?.[selectedSize]?.[p.panel || p.panel_id]?.h ?? 28,
    }))
  : [{ panelId: 'main', label: 'Design', widthIn: printArea.widthIn, heightIn: printArea.heightIn }];
```

3. **Use `useMultiZoneCanvas` instead of `useDesignCanvas`:**
```typescript
const multiZoneHandle = useMultiZoneCanvas(canvasRef, zones, setSelectedObject);
```

4. **Add zone state:**
```typescript
const [activeZone, setActiveZone] = useState(zones[0]?.panelId || 'main');
```

5. **Render ZoneSwitcher + ZoneActions above the canvas** (only if zones.length > 1):
```tsx
{zones.length > 1 && (
  <>
    <ZoneSwitcher
      zones={zones}
      activeZone={activeZone}
      onSwitchZone={(zoneId) => {
        multiZoneHandle.current?.switchZone(zoneId);
        setActiveZone(zoneId);
      }}
      hasContent={(id) => multiZoneHandle.current?.hasContent(id) ?? false}
      garmentType={product.garment_type}
    />
    <ZoneActions
      zones={zones}
      activeZone={activeZone}
      onApplyToAll={() => { if (window.confirm('Copy this design to all zones?')) multiZoneHandle.current?.applyToAllZones(); }}
      onCopyToZone={(id) => { if (window.confirm(`Copy to ${zones.find(z => z.panelId === id)?.label}?`)) multiZoneHandle.current?.copyToZone(id); }}
    />
  </>
)}
```

6. **Update "Add to Cart":**
```typescript
const zoneExports = multiZoneHandle.current?.exportAllZones() ?? {};
const frontImage = zoneExports[zones[0]?.panelId] ?? zoneExports['main'] ?? '';
addToCart({
  ...existingFields,
  imageDataUrl: frontImage,
  zoneImages: Object.keys(zoneExports).length > 1 ? zoneExports : undefined,
});
```

7. **Update dynamic printArea for canvas:** pass the active zone's dimensions to DesignCanvas.

8. **Wire sidebar delegates** to `multiZoneHandle` instead of `canvasHandle`.

- [ ] **Step 3: Verify build**

```bash
cd web/eagle-merch && npx next build 2>&1 | tail -20
```

- [ ] **Step 4: Commit**

```bash
git add web/eagle-merch/app/product/[id]/page.tsx web/eagle-merch/components/design/DesignCanvas.tsx
git commit -m "feat(merch): integrate multi-zone design — zone switcher, dynamic canvas, zone exports"
```

---

### Task 6: Update production routing for multi-zone

**Files:**
- Modify: `src/routes/eagleMerch.ts`

- [ ] **Step 1: Update order job creation**

Read the POST /orders handler. Currently it creates one job per unit from `design_data_url`. Update to handle `zone_images_json`:

1. When the order item has `zoneImages` in the payload, store as `zone_images_json` on the `merch_order_items` row
2. When creating sublimation jobs: if `zone_images_json` exists, parse it and create one job per zone per unit. Look up per-zone dimensions from the template's size chart.
3. If no `zone_images_json` (single-zone), fall back to existing `design_data_url` behavior.

Job title format: `"Order #abc — T-Shirt (M) Front unit 1/3"`

- [ ] **Step 2: Commit**

```bash
git add src/routes/eagleMerch.ts
git commit -m "feat(merch): multi-zone production routing — per-zone sublimation jobs"
```

---

### Task 7: Final verification

- [ ] **Step 1: Visual smoke test**

1. Open a t-shirt product → verify zone tabs (Front / Back / L. Sleeve / R. Sleeve)
2. Upload an image to Front → orange dot appears on Front tab
3. Switch to Back → canvas is blank (independent zone)
4. Add text on Back → switch back to Front → front design still there
5. Click "Apply to All Zones" → confirm → all zones now have the front design
6. Click "Copy to..." → select "Back" → confirm → Back zone updated
7. Add to Cart → verify cart shows front zone thumbnail
8. Open a novelty (mug) → verify NO zone tabs (single canvas)
9. Checkout with a multi-zone order → verify production jobs created per zone per unit
