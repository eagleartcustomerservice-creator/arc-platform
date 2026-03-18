# Merch Design Templates Phase 5 — Design Spec

**Date:** 2026-03-16
**Scope:** Pre-built design templates and presets for the Merch Studio design canvas
**Status:** Draft
**Series:** Merch Studio (Phase 5)

---

## Overview

Add 25 pre-built design templates (8 layout + 17 themed) that customers can choose as starting points in the design studio. Templates are Fabric.js JSON presets stored in the database, served via API, and loaded into the existing canvas. A modal picker appears on first entry to the configurator, and a 5th sidebar tab provides ongoing template access.

**Builds on:** Phase 2 (Fabric.js design studio with `serializeDesign()`/`loadDesign()` already implemented).

---

## Database

### Table: `merch_design_templates`

```sql
CREATE TABLE merch_design_templates (
  template_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('layout', 'themed')),
  subcategory TEXT,
  description TEXT,
  thumbnail_data_url TEXT,
  design_json TEXT NOT NULL,
  product_types TEXT NOT NULL DEFAULT 'all',
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'draft', 'archived')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

**Fields:**
- `category`: `layout` or `themed`
- `subcategory`: optional grouping (e.g., "celebration", "business", "sports")
- `product_types`: comma-separated compatibility list (`all`, `garment`, `novelty`, `drinkware`, `flat`, `cylindrical_wrap`, `round`)
- `design_json`: Fabric.js canvas JSON from `canvas.toJSON(['data'])`
- `thumbnail_data_url`: pre-rendered PNG preview as base64 data URL (placeholder colored rectangles for initial seed)
- `sort_order`: display ordering within category

---

## 25 Template Seeds

### Layout Templates (8)

| ID | Name | Description | Key Objects |
|----|------|-------------|-------------|
| `tmpl-layout-centered-logo` | Centered Logo | Logo centered with brand text below | Placeholder image (center) + text "YOUR BRAND" |
| `tmpl-layout-full-bleed` | Full Bleed Photo | Edge-to-edge photo fill | Single placeholder image filling entire canvas |
| `tmpl-layout-header-image` | Text Header + Image | Bold text header with image below | Text "YOUR TEXT" (top) + placeholder image (bottom 2/3) |
| `tmpl-layout-split-lr` | Split Left/Right | Vertical split with image and text | Placeholder image (left half) + text block (right half) |
| `tmpl-layout-circle-frame` | Circle Frame | Circular cropped image centered | Circle-clipped placeholder image + ring border |
| `tmpl-layout-bottom-banner` | Bottom Banner | Image with text banner at bottom | Placeholder image (full) + colored bar at bottom + text |
| `tmpl-layout-diagonal` | Diagonal Split | Diagonal division with image and color | Placeholder image (diagonal top) + colored triangle (bottom) |
| `tmpl-layout-grid-4` | Photo Grid 2×2 | Four photos in a grid | 4 placeholder images in 2×2 grid |

### Themed Templates (17)

| ID | Name | Subcategory | Key Objects |
|----|------|-------------|-------------|
| `tmpl-theme-birthday` | Birthday Celebration | celebration | Confetti pattern + "HAPPY BIRTHDAY" text + photo placeholder |
| `tmpl-theme-reunion` | Family Reunion | celebration | Tree graphic + "FAMILY REUNION 2026" + photo placeholder |
| `tmpl-theme-company` | Company Logo | business | Centered logo placeholder + tagline text + clean layout |
| `tmpl-theme-sports` | Sports Team | sports | Jersey-style number + team name text + logo placeholder |
| `tmpl-theme-wedding` | Wedding / Anniversary | celebration | Elegant script "Mr & Mrs" + date text + photo placeholder |
| `tmpl-theme-pet` | Pet Photo Feature | personal | Large photo placeholder + "BEST FRIEND" text + paw prints |
| `tmpl-theme-memorial` | In Memory | personal | Photo placeholder + "In Loving Memory" + dates text |
| `tmpl-theme-graduation` | Graduation | celebration | Cap graphic + "CLASS OF 2026" + photo placeholder |
| `tmpl-theme-baby` | Baby Shower | celebration | Soft pastel layout + "WELCOME BABY" + photo placeholder |
| `tmpl-theme-holiday` | Holiday / Christmas | seasonal | Festive colors + "MERRY CHRISTMAS" + photo placeholder |
| `tmpl-theme-patriotic` | Patriotic / USA | seasonal | Red/white/blue layout + stars + "USA" text |
| `tmpl-theme-music` | Music / Band | entertainment | Bold distressed text + logo placeholder + dark theme |
| `tmpl-theme-motivational` | Motivational Quote | personal | Large quote text + small attribution + minimal layout |
| `tmpl-theme-vintage` | Vintage / Retro | style | Distressed texture + retro font text + circular frame |
| `tmpl-theme-nature` | Nature / Landscape | style | Full bleed photo placeholder + subtle vignette overlay |
| `tmpl-theme-abstract` | Abstract Art | style | Geometric shapes in bold colors + text overlay |
| `tmpl-theme-minimal` | Minimal Modern | style | Clean white space + small centered text + thin line accents |

---

## Template JSON Structure

Each template is a Fabric.js JSON blob with placeholder objects:

```json
{
  "version": "6.0.0",
  "objects": [
    {
      "type": "image",
      "left": 150,
      "top": 100,
      "width": 200,
      "height": 200,
      "scaleX": 1,
      "scaleY": 1,
      "src": "",
      "data": {
        "placeholder": true,
        "label": "Your Logo Here",
        "layerId": "placeholder-1",
        "layerName": "Logo Placeholder"
      }
    },
    {
      "type": "i-text",
      "left": 150,
      "top": 340,
      "text": "YOUR BRAND",
      "fontSize": 48,
      "fontFamily": "Montserrat",
      "fontWeight": "bold",
      "fill": "#ffffff",
      "textAlign": "center",
      "data": {
        "layerId": "text-1",
        "layerName": "Brand Name"
      }
    }
  ]
}
```

**Placeholder images:** Objects with `data.placeholder: true` render as dashed rectangles with centered label text until the customer uploads their own image. The `DesignCanvas` component detects these and renders a visual placeholder state.

**Text objects:** Use real Fabric.js `i-text` objects with editable placeholder content. Customer double-clicks to edit.

---

## Template Picker Modal

### Component: `TemplatePicker.tsx`

Appears on first entry to `/product/[id]` configurator page.

**Layout:**
- Full-screen overlay with semi-transparent backdrop
- Centered modal: max-width 900px, max-height 80vh, scrollable
- Header: "Choose a Starting Point" + close X button
- "Start from Scratch" button (prominent, top of modal)
- Two sections: "Layouts" and "Themed Designs"
- Template cards in a responsive grid (3-4 per row)

**Template card:**
- Thumbnail preview (aspect ratio matching product print area)
- Template name
- "Use This" button on hover/tap
- Filtered by current product's `product_type` / `geometry_type` matching the template's `product_types` field

**On select:**
1. Load `design_json` into canvas via `canvasHandle.current.loadDesign(json)`
2. Dismiss modal
3. Canvas shows the template with placeholder objects ready for customization

**On "Start from Scratch":**
1. Dismiss modal
2. Canvas remains blank

**Persistence:** Store `templatePickerDismissed` in sessionStorage for the product so the modal doesn't re-appear on page refresh.

---

## Sidebar Templates Tab

### Component: `TemplatesTab.tsx`

5th tab added to `DesignSidebar`: Templates (grid icon)

**Content:**
- Category filter pills: All / Layouts / Themed
- Template cards in 2-column grid (smaller than modal cards)
- Each card: thumbnail + name + "Apply" button
- On apply mid-design: `window.confirm('This will replace your current design. Continue?')` → if yes, `canvasHandle.current.resetCanvas()` then `loadDesign(json)`

---

## Placeholder Rendering

When the canvas loads a template with `data.placeholder: true` image objects:

- Instead of rendering a broken image, render a dashed border rectangle at the object's position/size
- Center the `data.label` text inside the rectangle (e.g., "Your Logo Here")
- Gray background `#2a2a2a` with dashed `#666` border
- When the customer uploads an image, the placeholder is replaced with the real image at the same position/size

Implementation: extend `useDesignCanvas` to detect placeholder objects after `loadDesign()` and replace them with custom-rendered placeholders. When `addImage()` is called while a placeholder is selected, replace the placeholder with the uploaded image.

---

## API

### Extend: `src/routes/eagleMerch.ts`

**`GET /merch/templates`**

Query params:
- `category`: `layout` | `themed` (optional)
- `product_type`: filter by compatible product types (optional)

Returns `{ ok: true, templates: [...] }` with id, name, category, subcategory, description, thumbnail_data_url, product_types. Does NOT return `design_json` in the list (too large) — only on individual fetch.

**`GET /merch/templates/:id`**

Returns full template including `design_json`.

---

## Files

### New Files (3)

| File | Purpose |
|------|---------|
| `db/migrations/434_merch_design_templates.sql` | Table + 25 template seeds with Fabric.js JSON |
| `web/eagle-merch/components/design/TemplatePicker.tsx` | Modal template picker (entry point) |
| `web/eagle-merch/components/design/TemplatesTab.tsx` | Sidebar tab for browsing/applying templates |

### Modified Files (5)

| File | Change |
|------|--------|
| `src/routes/eagleMerch.ts` | Add GET /merch/templates + GET /merch/templates/:id |
| `src/routes/routeMap.ts` | Add template routes as public |
| `web/eagle-merch/components/design/DesignSidebar.tsx` | Add 5th tab (Templates) |
| `web/eagle-merch/components/design/DesignCanvas.tsx` | Render placeholder objects with dashed borders + labels |
| `web/eagle-merch/app/product/[id]/page.tsx` | Show TemplatePicker modal on first entry |

---

## What We're NOT Building

- No admin UI for template management (SQL seeds only)
- No template preview on the product mockup before applying
- No template favoriting or rating
- No user-submitted templates
- No template versioning
- No animated template previews

---

## Testing Strategy

**Backend:**
- Unit test: GET /merch/templates returns 25 active templates
- Unit test: category filter returns only matching templates
- Unit test: GET /merch/templates/:id returns full design_json

**Frontend:**
- Template picker modal appears on first configurator entry
- "Start from Scratch" dismisses modal with blank canvas
- Selecting a template loads objects into canvas
- Placeholder images render as dashed rectangles with labels
- Uploading an image replaces a selected placeholder
- Sidebar Templates tab shows all templates
- Applying template mid-design shows confirm dialog
- Template filtering by product type works
