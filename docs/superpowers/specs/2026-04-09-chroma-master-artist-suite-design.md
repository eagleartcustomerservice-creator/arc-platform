# Chroma Master Artist Suite — Full Suite Upgrade Design

**Date:** 2026-04-09
**Branch:** `personal-ai/canvas-loop-storyboard`
**Status:** Approved — ready for implementation planning

## Overview

Upgrade the Chroma Master Artist (CMA) from a foundational paint program to a full professional creative suite capable of producing masterpiece-level poster illustration, graphic design, and mixed-media work. The caliber target is a vintage travel poster (richly painted backgrounds, dimensional typography, ornate vector borders, precise illustration) with a future motion layer for Frame TV and digital picture frame distribution.

**Approach: Engine-First (4 phases)**
Each phase builds on a stable foundation. Phase 1 is infrastructure only — no artist-visible features, but everything in Phases 2–4 depends on it. Artists feel the upgrade starting Phase 2.

---

## Decisions

| Topic | Decision | Rationale |
|---|---|---|
| Animation architecture | Baked in from Phase 1 | Avoids painful schema migration later |
| Shape tools | Full vector objects (live editable) | Precision poster work needs resizable/recolorable objects |
| Brush system | Phased — Solid Pro now, wet media later | Ships fast; engine designed for Phase 2B expansion |
| Font system | 60 curated fonts + TTF/OTF upload | Targeted library beats 1,500 generic fonts for poster work |
| Google Fonts | API key hook in Settings (future) | Extensible without blocking initial ship |
| Color model | ICC-first, CMYK picker, soft-proof overlay | CMA and CMS must match color literally — no surprises at print |
| Texture system | Brush grain + texture layers (both) | Stroke-level grain + global canvas surface are separate creative decisions |

---

## Architecture

### Layer Type System

CMA expands from one layer type (raster) to four:

| Type | Purpose | Storage |
|---|---|---|
| `raster` | Paint with brushes, stamp shapes | RGBA pixel blob (existing) |
| `vector` | Live editable shapes, paths, text objects | `vector_objects` JSON array |
| `texture` | Tiling surface texture over canvas | `texture_asset_id` + scale/offset |
| `adjustment` | Non-destructive color/tone correction | `adjustment_type` + `params` JSON |

### Animation Metadata (all layer types)

```sql
animation_enabled  BOOLEAN DEFAULT FALSE
animation_timeline JSON DEFAULT NULL
-- timeline shape: { duration_ms, loop, keyframes: [{t_ms, opacity, transform, blend_mode}] }
```

Baked into the schema from Phase 1. Unused until Phase 4. No migration needed later.

### Color Model

Documents carry an ICC profile from creation. The CMYK picker converts to sRGB for GPU rendering. A soft-proof overlay pass gamut-maps the composited canvas through the document's ICC profile in real time, showing exactly what the sublimation output will look like. Export embeds the ICC profile — the CMS pipeline uses the same profile, producing a literal match.

```sql
color_profile          TEXT NOT NULL DEFAULT 'sRGB'  -- sRGB | AdobeRGB | USWebCoatedSWOP | custom
color_profile_icc_path TEXT DEFAULT NULL
```

### Compositor Pass Order

The user controls the full layer stack order — raster and vector layers are freely interleaved. Texture layers and adjustment layers behave contextually: a texture layer affects all layers below it in the stack; an adjustment layer affects all layers below it in the stack. The final ICC soft-proof pass applies to the fully composited result.

```
[user-ordered stack: raster, vector, texture, adjustment layers interleaved]
  ↓ each layer composited in stack order (bottom to top)
  ↓ texture layers tile over what's below at their stack position
  ↓ adjustment layers apply shader pass to composite below them
ICC soft-proof pass → Screen / Export
```

### Engine Rendering

- **WebGL2** handles raster layers (existing BrushEngine + LayerCompositor)
- **Canvas2D overlay** (above the WebGL canvas) handles vector layer rendering and hit-testing
- **GLSL shader passes** handle adjustment layers and ICC soft-proof
- **GPU tiling** handles texture layers via a repeat sampler

---

## Phase 1: Foundation

**Scope:** Schema, engine architecture, color model. Nothing visible to artists yet.

### Database Migrations

| Migration | Purpose |
|---|---|
| 443 | `cma_layers` — add `layer_type`, `vector_objects`, `texture_asset_id`, `texture_scale/offset_x/y`, `adjustment_type`, `adjustment_params`, `animation_enabled`, `animation_timeline` |
| 444 | `cma_documents` — add `color_profile`, `color_profile_icc_path` |
| 445 | `cma_texture_assets` — new table: `asset_id`, `name`, `category`, `file_path`, `is_builtin`, `created_at`. Categories cover both texture layers (`paper`, `canvas`, `fabric`, `aged`, `stone`) and brush grain (`grain`). `cma_brush_presets.grain_asset_id` references this table with `category = 'grain'`. |
| 446 | `cma_brush_presets` — scaffold for Phase 2: `preset_id`, `name`, `category`, `tip_shape`, `grain_asset_id`, `params`, `is_builtin` |
| 447 | `cma_font_assets` — scaffold for Phase 3: `font_id`, `family`, `style`, `category`, `file_path`, `is_builtin`, `google_fonts_id` |

All migrations are backward-compatible. Existing raster layers default to `layer_type = 'raster'`.

### New Engine Files

| File | Purpose |
|---|---|
| `VectorRenderer.ts` | Canvas2D overlay renderer for vector layers; handles shape drawing + hit-testing for object selection |
| `TextureLayerRenderer.ts` | GPU tiling pass using a repeat sampler; composites via existing LayerCompositor |
| `AdjustmentRenderer.ts` | GLSL shader passes per adjustment type (levels, curves, hue/sat, color balance, brightness/contrast, vibrance) |
| `ColorManager.ts` | ICC profile loading, CMYK↔sRGB conversion, real-time soft-proof overlay pass |

`LayerManager.ts` is extended to dispatch to the correct renderer per `layer_type`. No breaking changes to the existing raster path.

### New Backend Routes

```
GET  /chroma-artist/assets/textures              List built-in + custom texture assets
POST /chroma-artist/assets/textures              Upload custom texture PNG/JPG
GET  /chroma-artist/assets/icc-profiles          List available ICC profiles
POST /chroma-artist/assets/icc-profiles          Upload custom .icc file
PATCH /chroma-artist/documents/:docId/color-profile  Set ICC profile on document
```

---

## Phase 2: Creative Engine

**Scope:** First phase artists feel. Brush tips, grain, presets, CMYK/ICC color UI, palette groups, harmony generator, gradient tool, texture layer UI.

### Brush System

**20 tip shapes:** Round, Flat, Square, Fan, Wedge, Bristle, Star, Stamp, Calligraphy, Chalk, Charcoal, Ink Nib, Sponge, Splatter, Leaf, Grass, Ink Bleed, Dry Brush, Rough Edge, Custom PNG stamp.

**20 grain textures (built-in):** Canvas Weave, Cold Press Watercolor, Rough Charcoal, Fine Linen, Ink Bleed, Dry Brush Splinter, Coarse Stone, Smooth Vellum, Kraft Paper, Rice Paper, Burlap, Cracked Paint, Aged Parchment, Newsprint, Corrugated, Denim, Cork, Sandstone, Sponge, Custom upload (PNG).

**Grain controls:** scale slider, depth (intensity) slider.

**30+ categorized presets:**
- Pencils (6), Inking (5), Painting (8), Airbrushing (4), Textures (7)
- Save current brush as named preset
- Each preset stores: tip shape, grain asset, size, opacity, hardness, flow, spacing, scatter %, angle jitter %

**Pressure sensitivity:** Basic stylus pressure → size/opacity mapping in Phase 2. Full pressure curves (Bezier editor), tilt dynamics, and wet media (watercolor bleed, oil pull) are Phase 2B.

**`ToolOptionsBar` additions:** Tip shape icon grid, grain selector, scatter %, angle jitter %, spacing %. Preset save/load.

### Color Panel Upgrade

**Input modes:** HSB (existing), RGB, CMYK (new), HEX.

**CMYK picker:** C/M/Y/K sliders with color-accurate gradients. Live side-by-side swatch: screen color vs. print simulation color. Gamut warning indicator when color falls outside the document's ICC profile gamut.

**Soft-proof toggle:** Eye + print icon in the top canvas toolbar. Toggles the ICC soft-proof compositor pass on/off. When on, the canvas displays exactly what the sublimation output will look like.

**Palette groups:** Named swatch groups per artwork (e.g. "Ybor Warm"). Add/rename/delete groups. 32 swatches per group. Recent colors history.

**Harmony generator:** Generates complementary, triadic, analogous, and split-complementary palettes from the current foreground color.

**Gradient tool:** Multi-stop gradient editor (linear and radial). Apply as a fill to a selected vector shape, or flatten a gradient directly onto the active raster layer (renders the gradient into the layer's pixel buffer — destructive, undoable).

### Texture Layer UI

New "Add Texture Layer" button in LayersPanel. Opens texture picker: category tabs (paper / canvas / fabric / aged / stone), thumbnail grid, scale slider, offset X/Y inputs, blend mode selector, opacity slider. Live preview on canvas as controls are adjusted. Texture layers display with a distinct tile icon in the layer stack.

---

## Phase 3: Tools

**Scope:** Vector shape engine, geometry preset library, font system, text effects, selection tools, adjustment layer UI.

### Vector Shape Engine

**6 primitive tools:**

| Tool | Details |
|---|---|
| Rectangle / Rounded Rect | Drag to draw; corner radius slider; Shift for square |
| Ellipse / Circle | Shift-lock for perfect circle |
| Polygon | 3–12 sides; drag to scale; rotate handle |
| Star | 3–12 points; inner/outer radius ratio slider |
| Line / Arrow | Arrowhead style (none/open/filled) on either/both ends |
| Pen / Bezier Path | Click to add anchor points; drag handles for curves; close path |

**Shape properties panel** (context-sensitive, appears when object is selected):
- Fill: solid color / gradient / none
- Stroke: color, width, dashed pattern
- Opacity
- Corner radius (per-corner for rectangles)
- Transform: W, H, X, Y, rotation, flip H/V
- Arrange: bring forward, send back, align (left/center/right/top/middle/bottom)
- Flatten to raster: merges object pixels onto the layer's raster buffer

### Geometry Preset Library

50 SVG path presets across 7 categories — all vector, infinitely scalable:

| Category | Count |
|---|---|
| Ornate Borders | 12 |
| Corner Flourishes | 8 |
| Dividers / Rules | 10 |
| Badges / Seals | 8 |
| Tile / Mosaic Patterns | 6 |
| Arrows / Pointers | 6 |
| Custom (save from canvas) | unlimited |

Presets are dropped onto the canvas, resized/recolored freely, and flattened to raster when the artist is done with them.

### Font System

**60 curated fonts across 7 categories** — all commercially licensed:
Display / Poster, Script & Handwritten, Serif & Slab Serif, Sans-Serif, Vintage / Retro, Decorative, Monospace.

**Upload:** TTF and OTF files. Stored in `cma_font_assets` with `is_builtin = false`.

**Google Fonts:** `google_fonts_id` field in `cma_font_assets` is ready. The Settings panel will include a "Google Fonts API Key" field — when set, a font browser becomes available for search/download/cache.

### Text Effects

Text lives as a text object on a vector layer. Fully editable while live. Rasterizes to pixel layer on flatten.

| Effect | Controls |
|---|---|
| Gradient fill | Linear / radial, multi-stop, angle |
| Stroke outline | Color, width, position (inside / center / outside) |
| Drop shadow | Offset X/Y, blur radius, color, opacity |
| Bevel / Emboss | Depth, angle, highlight color, shadow color |
| Text on arc / path | Arc radius, flip, offset along path |
| Tracking / Kerning | Letter spacing, pair kerning, line height |

### Selection Tools

| Tool | Details |
|---|---|
| Marquee (Rectangular) | Draw rectangular selection; add (Shift) / subtract (Alt); feather edge slider |
| Lasso (Free-form) | Freehand path; closes on mouse release; same add/subtract/feather |
| Magic Wand | Flood-fill by color tolerance; contiguous or sample-all-layers; threshold slider |
| Fill / Paint Bucket | Flood-fill with foreground color or gradient; respects active selection; tolerance + anti-alias |

All selection tools support: copy, cut, move selection contents, transform selection (scale/rotate), inverse selection, deselect.

### Adjustment Layers

All non-destructive — stored as parameter JSON, recalculated live via GLSL shader pass. Edit or delete anytime.

| Type | Controls |
|---|---|
| Levels | Black/white point + gamma; per-channel (R/G/B/composite) |
| Curves | Cubic spline control points; composite + per-channel |
| Hue / Saturation | H/S/L sliders; target specific color ranges (reds, yellows, greens, etc.) |
| Color Balance | Shadows / midtones / highlights CMY-RGB shift |
| Brightness / Contrast | B/C sliders; legacy mode toggle |
| Vibrance | Boosts low-saturation colors while protecting already-saturated tones |

---

## Phase 4: Motion

**Scope:** Animation timeline editor, keyframe system, motion presets, multi-format export. Uses `animation_timeline` field baked in during Phase 1.

### Animation Timeline Editor

A docked panel below the canvas (collapsible). One track per layer.

**Timeline controls:**
- Play / pause / scrub
- Current time display (MM:SS.mmm)
- Duration setting (default 8s)
- FPS setting (12 / 24 / 30 / 60)
- Loop toggle

**Keyframe system:**
- Click on a track at any time position to add a keyframe diamond
- Keyframe stores values for all animatable properties at that time
- Tween line drawn between keyframes
- Click a keyframe to edit its values in the Properties panel
- Easing per keyframe pair: linear, ease-in, ease-out, ease-in-out, spring, step

### Animatable Properties (per layer)

- Opacity (0–100%)
- Position X / Y (px)
- Scale X / Y (%)
- Rotation (degrees)
- Blend mode (cross-fades between modes at keyframe boundary)
- Adjustment layer params (e.g. animate a Curves node over time for color grade changes)

### Motion Presets

One-click presets that write keyframes automatically:

| Preset | Effect |
|---|---|
| Flicker | Random opacity oscillation — lamp flame, neon, candlelight |
| Slow Drift | Gentle looping X/Y position offset — clouds, atmosphere, parallax |
| Breathe | Subtle scale pulse — organic subjects, living elements |
| Pan Across | Layer travels across canvas — trolley, vehicle, subject entrance |
| Fade In / Out | Opacity envelope — scene intro, element reveal |
| Ken Burns | Slow zoom + pan combination — cinematic still-image effect |
| Particle Overlay | Dust, sparkle, rain, or snow rendered onto a dedicated raster layer via a GPU particle system shader — not a new layer type |

### Export Formats

| Format | Use Case |
|---|---|
| HEVC H.265 (.mov / .mp4) | Samsung Frame, LG Gallery, Apple TV — 4K/8K, alpha channel supported |
| WebM (VP9 / AV1) | Web display, digital signage, browser-based frame players |
| Animated PNG (APNG) | Lossless with alpha; iOS Live Photo compatible |
| GIF | Legacy / social sharing; palette-optimized on export |
| CMA Native (.cma) | Lossless project bundle — all layers, keyframes, assets; round-trip editable |

**Render pipeline:** Server-side FFmpeg encode. The client submits a render job; the backend composites frames and encodes. The CMS pipeline is updated to accept `.cma` bundles for animated artwork versioning.

---

## Testing Strategy

- **Phase 1:** Migration tests (backward compat, all existing raster layers unaffected), engine unit tests for VectorRenderer, TextureLayerRenderer, AdjustmentRenderer, ColorManager (CMYK conversion accuracy, ICC round-trip)
- **Phase 2:** Brush preset round-trip (save/load params), CMYK↔sRGB conversion accuracy against known values, texture layer compositing
- **Phase 3:** Vector object CRUD (add/transform/flatten/delete), font upload + render, text effect shader output, selection flood-fill accuracy, adjustment layer GLSL output
- **Phase 4:** Keyframe interpolation accuracy, motion preset keyframe generation, export format validation (FFmpeg output dimensions + duration), CMA bundle serialize/deserialize

---

## Out of Scope (This Spec)

- Wet media / watercolor bleed / oil pull (Phase 2B — separate spec)
- Full pressure curve editor / tilt dynamics (Phase 2B)
- Collaboration / multiplayer (separate spec)
- Google Fonts live browser (API key hook is ready; full UI is a separate feature)
- Filters (blur, sharpen, noise) — separate spec after Phase 3
- 3D layers or depth-based effects
