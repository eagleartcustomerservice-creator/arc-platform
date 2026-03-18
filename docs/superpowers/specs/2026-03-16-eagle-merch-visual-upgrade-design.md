# Eagle Merch Homepage Visual Upgrade — Design Spec

**Date:** 2026-03-16
**Status:** Approved
**Scope:** Homepage hero section + product catalog cards visual enhancement
**Direction:** Immersive dark with atmospheric glow, eagle logo, product silhouettes

---

## 1. Overview

Upgrade the eagle-merch homepage from functional-but-plain to a premium, immersive dark experience. Add the eagle brush-stroke logo, atmospheric glow effects, and styled product silhouette cards.

### Goals

- Establish strong brand identity with the eagle logo
- Create an immersive, atmospheric first impression
- Replace placeholder product text with intentional SVG silhouettes
- Make the catalog feel premium, not "under construction"

### Non-goals

- Changing other pages (cart, checkout, account, design studio)
- Header/footer redesign (separate pass)
- Adding real product photography
- Changing API or data flow

---

## 2. Hero Section

### 2.1 Layout

```
┌──────────────────────────────────────────────┐
│  ◆ atmospheric orange glow (radial gradient) │
│                                              │
│      [Eagle Logo - 280px]                    │
│      with pulsing glow behind                │
│                                              │
│      EAGLE                                   │
│      Merch Studio                            │
│                                              │
│      Premium Custom Sublimation              │
│                                              │
│      [ Browse Products ▼ ]                   │
│                                              │
│  ◆─◆─◆─◆  trust signal glass pills  ◆─◆─◆  │
└──────────────────────────────────────────────┘
```

### 2.2 Eagle Logo

- Source: `/eagle-logo.png` (1024x1024 PNG, already copied to `eagle-merch/public/`)
- Display size: `h-[280px] w-auto` centered
- Atmospheric glow: radial gradient behind logo — `rgba(247,127,0,0.15)` spreading to transparent
- Subtle pulse animation: CSS `@keyframes` on the glow opacity (0.10 → 0.20 over 3s, ease-in-out, infinite)

### 2.3 Typography

- "EAGLE" wordmark: `text-5xl font-bold tracking-tight font-display` with gradient text `from-white via-white to-[#f77f00]`
- "Merch Studio": `text-lg font-medium text-white/50 tracking-widest uppercase`
- Tagline: `text-lg text-arc-text-3` — "Premium Custom Sublimation"

### 2.4 Background

- Base: `#0E0F14`
- Layer 1: Radial gradient from center — `rgba(247,127,0,0.08)` at center, transparent at 60%
- Layer 2: Radial gradient from bottom-left — `rgba(100,50,200,0.04)` for subtle cool-tone depth
- Layer 3: Subtle noise texture via CSS (optional, only if it enhances without performance cost)

### 2.5 CTA Button

- Orange solid: `bg-[#f77f00] hover:bg-[#f99d2a] text-black font-semibold`
- Glow shadow: `shadow-[0_0_30px_rgba(247,127,0,0.3)]`
- Hover: shadow intensifies to `0.5` opacity

### 2.6 Trust Signals

- Glass-morphism pill badges instead of plain text
- `bg-white/5 backdrop-blur-sm border border-white/10 rounded-full px-4 py-2`
- Orange star accent kept
- Wrap in flex row with gap

---

## 3. Product Catalog Cards

### 3.1 SVG Silhouettes

Create inline SVG silhouettes for each product type returned by the catalog API:

| Product Type | Silhouette Shape |
|-------------|-----------------|
| `garment` / t-shirt | Classic t-shirt outline |
| `hoodie` | Hoodie with hood outline |
| `mug` | Coffee mug profile |
| `hat` / `cap` | Baseball cap side view |
| `poster` / `canvas` | Rectangular frame |
| `phone_case` | Phone case outline |
| `tote_bag` | Tote bag with handles |
| `default` | Generic product box |

Each silhouette: `stroke-white/15 fill-none stroke-width-1.5`, viewBox sized appropriately.

### 3.2 Card Design

```
┌─────────────────────┐
│                     │
│   [SVG silhouette]  │  ← dark bg with subtle orange
│   with glow behind  │    radial glow behind shape
│                     │
├─────────────────────┤
│ Product Name        │  ← text-sm font-medium, clamp 2 lines
│ From $XX.XX         │  ← text-[#f77f00] font-semibold
│ ┌──────────┐        │
│ │ Category │        │  ← glass pill badge
│ └──────────┘        │
│           Customize →│  ← hover reveals orange
└─────────────────────┘
```

- Card background: `bg-[#141622]` with `border border-white/5`
- Silhouette area: 4:3 aspect ratio, centered SVG
- Glow behind silhouette: subtle `radial-gradient(circle, rgba(247,127,0,0.06) 0%, transparent 70%)`
- Hover state:
  - Card: `translateY(-4px)`, `border-[#f77f00]/30`, `shadow-[0_8px_30px_rgba(247,127,0,0.1)]`
  - Silhouette: opacity increases from `0.15` to `0.25`
  - Transition: `300ms ease`

### 3.3 Category Filter Pills

- Restyle to glass-morphism: `bg-white/5 backdrop-blur-sm border border-white/10`
- Active state: `bg-[#f77f00]/15 border-[#f77f00]/40 text-[#f77f00]` with glow `shadow-[0_0_15px_rgba(247,127,0,0.2)]`
- Remove the heavy box shadow on active, replace with subtle glow

---

## 4. Files Modified

| File | Changes |
|------|---------|
| `web/eagle-merch/app/page.tsx` | Hero redesign, trust signal glass pills, filter pill restyle |
| `web/eagle-merch/components/ProductCard.tsx` | SVG silhouettes, card glow effects, hover states |
| `web/eagle-merch/public/eagle-logo.png` | Already copied (no change needed) |

No new files required — all changes are modifications to existing components.

---

## 5. Animation & Performance

- Logo glow pulse: CSS `@keyframes` only, no JS. `animation: glow-pulse 3s ease-in-out infinite`
- Card hover transitions: CSS `transition` property, hardware-accelerated via `transform` and `opacity`
- No additional JS, no new dependencies
- Silhouettes are inline SVG (no network requests)
