# CMA Phase 6A — Brush Studio + Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Brush" tab to the right panel containing a full Brush Studio (all sliders) and a searchable Brush Library with 42 built-in presets across 7 categories.

**Architecture:** `BrushSettings` gains 5 new fields. A `BrushPreset[]` array lives in `chroma-engine/src/presets/brushes.ts`. The right panel grows a third tab. `BrushDabParams` gains spacing/jitter/bristle/wetMix support wired from `CmaCanvas`. Streamline smoothing lives in a `smoothedPosRef` in CmaCanvas's pointer handlers.

**Tech Stack:** TypeScript, React 19, WebGL2, Vitest/Testing Library

All test commands run from `web/`:
```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-artist-portal/tests/BrushStudioPanel.test.tsx --reporter=verbose
```

---

## File Map

| Action | File |
|--------|------|
| Modify | `web/chroma-artist-portal/hooks/useEditorState.ts` |
| Modify | `web/chroma-artist-portal/components/CmaCanvas.tsx` |
| Modify | `web/chroma-artist-portal/components/editor/RightPanel.tsx` |
| Modify | `web/chroma-artist-portal/app/artist/[docId]/page.tsx` |
| Modify | `web/chroma-engine/src/BrushEngine.ts` |
| Modify | `web/chroma-engine/src/index.ts` |
| Create | `web/chroma-engine/src/presets/brushes.ts` |
| Create | `web/chroma-artist-portal/components/editor/BrushStudioPanel.tsx` |
| Create | `web/chroma-artist-portal/components/editor/BrushLibraryPanel.tsx` |
| Test   | `web/chroma-engine/tests/brushPresets.test.ts` |
| Test   | `web/chroma-artist-portal/tests/BrushStudioPanel.test.tsx` |
| Test   | `web/chroma-artist-portal/tests/BrushLibraryPanel.test.tsx` |

---

## Task 1: Extend BrushSettings type

**Files:**
- Modify: `web/chroma-artist-portal/hooks/useEditorState.ts`
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx` (DEFAULT_BRUSH constant at line ~219)
- Test: `web/chroma-artist-portal/tests/useEditorState.test.ts`

- [ ] **Step 1: Write failing test** — add to `web/chroma-artist-portal/tests/useEditorState.test.ts`:

```typescript
it('brushSettings includes streamline, wetMix, bristleCount, sizeJitter, opacityJitter', () => {
  const { result } = renderHook(() => useEditorState(800, 600));
  const bs = result.current.brushSettings;
  expect(bs.streamline).toBe(0);
  expect(bs.wetMix).toBe(0);
  expect(bs.bristleCount).toBe(0);
  expect(bs.sizeJitter).toBe(0);
  expect(bs.opacityJitter).toBe(0);
  expect(['circle','ellipse','flat','bristle','scatter']).toContain(bs.tipShape);
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-artist-portal/tests/useEditorState.test.ts --reporter=verbose
```
Expected: FAIL — `streamline` not on type.

- [ ] **Step 3: Extend `BrushSettings` in `useEditorState.ts`**

Replace the `BrushSettings` interface (lines 14–29) with:
```typescript
export interface BrushSettings {
  size: number;
  opacity: number;
  hardness: number;
  flow: number;
  tipShape: 'circle' | 'ellipse' | 'flat' | 'bristle' | 'scatter';
  tipAspect: number;      // 0.1–1.0
  tipAngle: number;       // 0–360
  scatter: number;        // 0–50
  spacing: number;        // 0.05–1.0 (fraction of radius between dabs)
  angleJitter: number;    // 0–180
  grainAssetId: string | null;
  grainScale: number;     // 0.1–5.0
  grainDepth: number;     // 0–100
  streamline: number;     // 0–1 (input smoothing)
  wetMix: number;         // 0–1 (0 = pure fg, 1 = full canvas pickup)
  bristleCount: number;   // 0–20 sub-dabs (0 = single dab)
  sizeJitter: number;     // 0–100
  opacityJitter: number;  // 0–100
  presetId: string | null;
}
```

Update the `useState<BrushSettings>` initial value (around line 92) to add the new fields:
```typescript
const [brushSettings, setBrushSettingsState] = useState<BrushSettings>({
  size: 30, opacity: 100, hardness: 80, flow: 100,
  tipShape: 'circle', tipAspect: 1.0, tipAngle: 0,
  scatter: 0, spacing: 0.25, angleJitter: 0,
  grainAssetId: null, grainScale: 1.0, grainDepth: 0,
  streamline: 0, wetMix: 0, bristleCount: 0,
  sizeJitter: 0, opacityJitter: 0,
  presetId: null,
});
```

- [ ] **Step 4: Update `DEFAULT_BRUSH` in `CmaCanvas.tsx`** (around line 219):

```typescript
const DEFAULT_BRUSH: BrushSettings = {
  size: 30, opacity: 100, hardness: 80, flow: 100,
  tipShape: 'circle', tipAspect: 1.0, tipAngle: 0,
  scatter: 0, spacing: 0.25, angleJitter: 0,
  grainAssetId: null, grainScale: 1.0, grainDepth: 0,
  streamline: 0, wetMix: 0, bristleCount: 0,
  sizeJitter: 0, opacityJitter: 0,
  presetId: null,
};
```

- [ ] **Step 5: Run test to verify it passes**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-artist-portal/tests/useEditorState.test.ts --reporter=verbose
```
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add web/chroma-artist-portal/hooks/useEditorState.ts web/chroma-artist-portal/components/CmaCanvas.tsx web/chroma-artist-portal/tests/useEditorState.test.ts
git commit -m "feat(cma): extend BrushSettings with streamline/wetMix/bristle/jitter fields"
```

---

## Task 2: Brush preset data file

**Files:**
- Create: `web/chroma-engine/src/presets/brushes.ts`
- Modify: `web/chroma-engine/src/index.ts`
- Test: `web/chroma-engine/tests/brushPresets.test.ts`

- [ ] **Step 1: Write failing test** — create `web/chroma-engine/tests/brushPresets.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { BRUSH_PRESETS, type BrushPreset } from '../src/presets/brushes';

describe('BRUSH_PRESETS', () => {
  it('exports at least 40 presets', () => {
    expect(BRUSH_PRESETS.length).toBeGreaterThanOrEqual(40);
  });

  it('every preset has required fields', () => {
    for (const p of BRUSH_PRESETS) {
      expect(p.preset_id, `${p.name} missing preset_id`).toBeTruthy();
      expect(p.name, `${p.preset_id} missing name`).toBeTruthy();
      expect(['inking','painting','watercolor','charcoal_chalk','gouache_oils','texture_special','calligraphy'])
        .toContain(p.category);
      expect(p.params.size).toBeGreaterThan(0);
      expect(p.params.opacity).toBeGreaterThanOrEqual(0);
      expect(p.params.opacity).toBeLessThanOrEqual(100);
    }
  });

  it('covers all 7 categories', () => {
    const cats = new Set(BRUSH_PRESETS.map(p => p.category));
    expect(cats.size).toBe(7);
  });

  it('every preset_id is unique', () => {
    const ids = BRUSH_PRESETS.map(p => p.preset_id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-engine/tests/brushPresets.test.ts --reporter=verbose
```
Expected: FAIL — module not found.

- [ ] **Step 3: Create `web/chroma-engine/src/presets/brushes.ts`**

```typescript
// web/chroma-engine/src/presets/brushes.ts

export interface BrushPreset {
  preset_id: string;
  name: string;
  category: 'inking' | 'painting' | 'watercolor' | 'charcoal_chalk' | 'gouache_oils' | 'texture_special' | 'calligraphy';
  is_builtin: 1;
  params: {
    size: number; opacity: number; hardness: number; flow: number;
    tipShape: 'circle' | 'ellipse' | 'flat' | 'bristle' | 'scatter';
    tipAspect: number; tipAngle: number; scatter: number; spacing: number;
    angleJitter: number; grainAssetId: null; grainScale: number; grainDepth: number;
    streamline: number; wetMix: number; bristleCount: number;
    sizeJitter: number; opacityJitter: number; presetId: string;
  };
}

const BASE = { grainAssetId: null as null, grainScale: 1.0, grainDepth: 0, is_builtin: 1 as const };

export const BRUSH_PRESETS: BrushPreset[] = [
  // ── Inking ──────────────────────────────────────────────────────────────────
  { preset_id: 'ink-studio-pen', name: 'Studio Pen', category: 'inking', is_builtin: 1,
    params: { ...BASE, size: 6, opacity: 100, hardness: 100, flow: 100, tipShape: 'circle',
      tipAspect: 1.0, tipAngle: 0, scatter: 0, spacing: 0.10, angleJitter: 0,
      streamline: 0.5, wetMix: 0, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'ink-studio-pen' } },
  { preset_id: 'ink-tech-pen', name: 'Technical Pen', category: 'inking', is_builtin: 1,
    params: { ...BASE, size: 3, opacity: 100, hardness: 100, flow: 100, tipShape: 'circle',
      tipAspect: 1.0, tipAngle: 0, scatter: 0, spacing: 0.05, angleJitter: 0,
      streamline: 0.6, wetMix: 0, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'ink-tech-pen' } },
  { preset_id: 'ink-syrup', name: 'Syrup', category: 'inking', is_builtin: 1,
    params: { ...BASE, size: 8, opacity: 90, hardness: 80, flow: 80, tipShape: 'circle',
      tipAspect: 1.0, tipAngle: 0, scatter: 0, spacing: 0.10, angleJitter: 0,
      streamline: 0.4, wetMix: 0.1, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'ink-syrup' } },
  { preset_id: 'ink-fineliner', name: 'Fineliner', category: 'inking', is_builtin: 1,
    params: { ...BASE, size: 2, opacity: 100, hardness: 100, flow: 100, tipShape: 'circle',
      tipAspect: 1.0, tipAngle: 0, scatter: 0, spacing: 0.05, angleJitter: 0,
      streamline: 0.7, wetMix: 0, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'ink-fineliner' } },
  { preset_id: 'ink-brush-pen', name: 'Brush Pen', category: 'inking', is_builtin: 1,
    params: { ...BASE, size: 12, opacity: 100, hardness: 60, flow: 80, tipShape: 'circle',
      tipAspect: 1.0, tipAngle: 0, scatter: 0, spacing: 0.15, angleJitter: 0,
      streamline: 0.3, wetMix: 0, bristleCount: 0, sizeJitter: 20, opacityJitter: 5, presetId: 'ink-brush-pen' } },
  { preset_id: 'ink-gel-pen', name: 'Gel Pen', category: 'inking', is_builtin: 1,
    params: { ...BASE, size: 4, opacity: 90, hardness: 95, flow: 90, tipShape: 'circle',
      tipAspect: 1.0, tipAngle: 0, scatter: 0, spacing: 0.08, angleJitter: 0,
      streamline: 0.5, wetMix: 0, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'ink-gel-pen' } },

  // ── Painting ────────────────────────────────────────────────────────────────
  { preset_id: 'paint-round', name: 'Round Brush', category: 'painting', is_builtin: 1,
    params: { ...BASE, size: 30, opacity: 80, hardness: 50, flow: 60, tipShape: 'circle',
      tipAspect: 1.0, tipAngle: 0, scatter: 0, spacing: 0.20, angleJitter: 0,
      streamline: 0.2, wetMix: 0.3, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'paint-round' } },
  { preset_id: 'paint-flat', name: 'Flat Brush', category: 'painting', is_builtin: 1,
    params: { ...BASE, size: 40, opacity: 80, hardness: 60, flow: 70, tipShape: 'flat',
      tipAspect: 0.25, tipAngle: 0, scatter: 0, spacing: 0.15, angleJitter: 0,
      streamline: 0.2, wetMix: 0.2, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'paint-flat' } },
  { preset_id: 'paint-fan', name: 'Fan Brush', category: 'painting', is_builtin: 1,
    params: { ...BASE, size: 50, opacity: 60, hardness: 30, flow: 50, tipShape: 'flat',
      tipAspect: 0.15, tipAngle: 0, scatter: 8, spacing: 0.30, angleJitter: 0,
      streamline: 0.1, wetMix: 0.1, bristleCount: 0, sizeJitter: 15, opacityJitter: 0, presetId: 'paint-fan' } },
  { preset_id: 'paint-filbert', name: 'Filbert', category: 'painting', is_builtin: 1,
    params: { ...BASE, size: 35, opacity: 75, hardness: 45, flow: 65, tipShape: 'ellipse',
      tipAspect: 0.6, tipAngle: 0, scatter: 0, spacing: 0.20, angleJitter: 0,
      streamline: 0.2, wetMix: 0.25, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'paint-filbert' } },
  { preset_id: 'paint-bristle-round', name: 'Bristle Round', category: 'painting', is_builtin: 1,
    params: { ...BASE, size: 25, opacity: 70, hardness: 40, flow: 60, tipShape: 'bristle',
      tipAspect: 1.0, tipAngle: 0, scatter: 3, spacing: 0.20, angleJitter: 0,
      streamline: 0.2, wetMix: 0.4, bristleCount: 8, sizeJitter: 0, opacityJitter: 10, presetId: 'paint-bristle-round' } },
  { preset_id: 'paint-bristle-flat', name: 'Bristle Flat', category: 'painting', is_builtin: 1,
    params: { ...BASE, size: 40, opacity: 70, hardness: 45, flow: 60, tipShape: 'bristle',
      tipAspect: 0.3, tipAngle: 0, scatter: 4, spacing: 0.20, angleJitter: 0,
      streamline: 0.2, wetMix: 0.35, bristleCount: 10, sizeJitter: 0, opacityJitter: 10, presetId: 'paint-bristle-flat' } },
  { preset_id: 'paint-palette-knife', name: 'Palette Knife', category: 'painting', is_builtin: 1,
    params: { ...BASE, size: 60, opacity: 90, hardness: 90, flow: 100, tipShape: 'flat',
      tipAspect: 0.15, tipAngle: 0, scatter: 0, spacing: 0.15, angleJitter: 0,
      streamline: 0.1, wetMix: 0.5, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'paint-palette-knife' } },

  // ── Watercolor ───────────────────────────────────────────────────────────────
  { preset_id: 'wc-wet-wash', name: 'Wet Wash', category: 'watercolor', is_builtin: 1,
    params: { ...BASE, size: 60, opacity: 40, hardness: 10, flow: 40, tipShape: 'circle',
      tipAspect: 1.0, tipAngle: 0, scatter: 5, spacing: 0.15, angleJitter: 0,
      streamline: 0.1, wetMix: 0.6, bristleCount: 0, sizeJitter: 20, opacityJitter: 30, presetId: 'wc-wet-wash' } },
  { preset_id: 'wc-dry-brush', name: 'Dry Brush', category: 'watercolor', is_builtin: 1,
    params: { ...BASE, size: 40, opacity: 70, hardness: 70, flow: 50, tipShape: 'bristle',
      tipAspect: 1.0, tipAngle: 0, scatter: 6, spacing: 0.25, angleJitter: 0,
      streamline: 0.1, wetMix: 0.1, bristleCount: 6, sizeJitter: 10, opacityJitter: 15, presetId: 'wc-dry-brush' } },
  { preset_id: 'wc-blooming', name: 'Blooming', category: 'watercolor', is_builtin: 1,
    params: { ...BASE, size: 80, opacity: 25, hardness: 5, flow: 25, tipShape: 'circle',
      tipAspect: 1.0, tipAngle: 0, scatter: 15, spacing: 0.10, angleJitter: 0,
      streamline: 0.0, wetMix: 0.8, bristleCount: 0, sizeJitter: 40, opacityJitter: 50, presetId: 'wc-blooming' } },
  { preset_id: 'wc-granulating', name: 'Granulating', category: 'watercolor', is_builtin: 1,
    params: { ...BASE, size: 45, opacity: 55, hardness: 30, flow: 45, tipShape: 'scatter',
      tipAspect: 1.0, tipAngle: 0, scatter: 12, spacing: 0.20, angleJitter: 0,
      streamline: 0.1, wetMix: 0.3, bristleCount: 0, sizeJitter: 30, opacityJitter: 20, presetId: 'wc-granulating' } },
  { preset_id: 'wc-wet-edge', name: 'Wet Edge', category: 'watercolor', is_builtin: 1,
    params: { ...BASE, size: 50, opacity: 50, hardness: 15, flow: 50, tipShape: 'ellipse',
      tipAspect: 0.7, tipAngle: 0, scatter: 8, spacing: 0.18, angleJitter: 0,
      streamline: 0.1, wetMix: 0.5, bristleCount: 0, sizeJitter: 0, opacityJitter: 25, presetId: 'wc-wet-edge' } },
  { preset_id: 'wc-lifting', name: 'Lifting', category: 'watercolor', is_builtin: 1,
    params: { ...BASE, size: 35, opacity: 60, hardness: 40, flow: 55, tipShape: 'circle',
      tipAspect: 1.0, tipAngle: 0, scatter: 3, spacing: 0.20, angleJitter: 0,
      streamline: 0.2, wetMix: 0.2, bristleCount: 0, sizeJitter: 5, opacityJitter: 0, presetId: 'wc-lifting' } },

  // ── Charcoal & Chalk ─────────────────────────────────────────────────────────
  { preset_id: 'cc-soft-charcoal', name: 'Soft Charcoal', category: 'charcoal_chalk', is_builtin: 1,
    params: { ...BASE, size: 30, opacity: 60, hardness: 20, flow: 50, tipShape: 'ellipse',
      tipAspect: 0.7, tipAngle: 20, scatter: 5, spacing: 0.20, angleJitter: 0,
      streamline: 0.0, wetMix: 0, bristleCount: 0, sizeJitter: 0, opacityJitter: 15, presetId: 'cc-soft-charcoal' } },
  { preset_id: 'cc-hard-charcoal', name: 'Hard Charcoal', category: 'charcoal_chalk', is_builtin: 1,
    params: { ...BASE, size: 15, opacity: 80, hardness: 60, flow: 70, tipShape: 'ellipse',
      tipAspect: 0.6, tipAngle: 20, scatter: 2, spacing: 0.15, angleJitter: 0,
      streamline: 0.2, wetMix: 0, bristleCount: 0, sizeJitter: 0, opacityJitter: 5, presetId: 'cc-hard-charcoal' } },
  { preset_id: 'cc-white-chalk', name: 'White Chalk', category: 'charcoal_chalk', is_builtin: 1,
    params: { ...BASE, size: 20, opacity: 70, hardness: 40, flow: 60, tipShape: 'circle',
      tipAspect: 1.0, tipAngle: 0, scatter: 4, spacing: 0.20, angleJitter: 0,
      streamline: 0.0, wetMix: 0, bristleCount: 0, sizeJitter: 0, opacityJitter: 10, presetId: 'cc-white-chalk' } },
  { preset_id: 'cc-pastel', name: 'Pastel', category: 'charcoal_chalk', is_builtin: 1,
    params: { ...BASE, size: 35, opacity: 60, hardness: 30, flow: 50, tipShape: 'circle',
      tipAspect: 1.0, tipAngle: 0, scatter: 8, spacing: 0.25, angleJitter: 0,
      streamline: 0.0, wetMix: 0, bristleCount: 0, sizeJitter: 10, opacityJitter: 20, presetId: 'cc-pastel' } },
  { preset_id: 'cc-conte', name: 'Conte Crayon', category: 'charcoal_chalk', is_builtin: 1,
    params: { ...BASE, size: 12, opacity: 90, hardness: 70, flow: 80, tipShape: 'ellipse',
      tipAspect: 0.5, tipAngle: 45, scatter: 3, spacing: 0.10, angleJitter: 0,
      streamline: 0.3, wetMix: 0, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'cc-conte' } },
  { preset_id: 'cc-smudge-stick', name: 'Smudge Stick', category: 'charcoal_chalk', is_builtin: 1,
    params: { ...BASE, size: 40, opacity: 50, hardness: 15, flow: 40, tipShape: 'ellipse',
      tipAspect: 0.8, tipAngle: 0, scatter: 6, spacing: 0.30, angleJitter: 0,
      streamline: 0.0, wetMix: 0, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'cc-smudge-stick' } },

  // ── Gouache & Oils ───────────────────────────────────────────────────────────
  { preset_id: 'go-gouache-thick', name: 'Gouache Thick', category: 'gouache_oils', is_builtin: 1,
    params: { ...BASE, size: 35, opacity: 95, hardness: 80, flow: 90, tipShape: 'circle',
      tipAspect: 1.0, tipAngle: 0, scatter: 0, spacing: 0.20, angleJitter: 0,
      streamline: 0.2, wetMix: 0.1, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'go-gouache-thick' } },
  { preset_id: 'go-gouache-wash', name: 'Gouache Wash', category: 'gouache_oils', is_builtin: 1,
    params: { ...BASE, size: 50, opacity: 60, hardness: 30, flow: 60, tipShape: 'ellipse',
      tipAspect: 0.8, tipAngle: 0, scatter: 3, spacing: 0.20, angleJitter: 0,
      streamline: 0.1, wetMix: 0.3, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'go-gouache-wash' } },
  { preset_id: 'go-oil-loaded', name: 'Oil Loaded', category: 'gouache_oils', is_builtin: 1,
    params: { ...BASE, size: 40, opacity: 85, hardness: 60, flow: 80, tipShape: 'bristle',
      tipAspect: 1.0, tipAngle: 0, scatter: 2, spacing: 0.20, angleJitter: 0,
      streamline: 0.2, wetMix: 0.4, bristleCount: 5, sizeJitter: 0, opacityJitter: 5, presetId: 'go-oil-loaded' } },
  { preset_id: 'go-oil-dry', name: 'Oil Dry', category: 'gouache_oils', is_builtin: 1,
    params: { ...BASE, size: 30, opacity: 75, hardness: 70, flow: 70, tipShape: 'bristle',
      tipAspect: 1.0, tipAngle: 0, scatter: 5, spacing: 0.25, angleJitter: 0,
      streamline: 0.1, wetMix: 0.2, bristleCount: 4, sizeJitter: 5, opacityJitter: 10, presetId: 'go-oil-dry' } },
  { preset_id: 'go-impasto', name: 'Impasto', category: 'gouache_oils', is_builtin: 1,
    params: { ...BASE, size: 55, opacity: 100, hardness: 90, flow: 100, tipShape: 'flat',
      tipAspect: 0.4, tipAngle: 0, scatter: 0, spacing: 0.15, angleJitter: 0,
      streamline: 0.1, wetMix: 0.2, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'go-impasto' } },

  // ── Texture & Special ────────────────────────────────────────────────────────
  { preset_id: 'tx-spatter', name: 'Spatter', category: 'texture_special', is_builtin: 1,
    params: { ...BASE, size: 40, opacity: 70, hardness: 50, flow: 60, tipShape: 'scatter',
      tipAspect: 1.0, tipAngle: 0, scatter: 20, spacing: 0.30, angleJitter: 0,
      streamline: 0.0, wetMix: 0, bristleCount: 0, sizeJitter: 50, opacityJitter: 40, presetId: 'tx-spatter' } },
  { preset_id: 'tx-sponge', name: 'Sponge', category: 'texture_special', is_builtin: 1,
    params: { ...BASE, size: 50, opacity: 50, hardness: 15, flow: 40, tipShape: 'scatter',
      tipAspect: 1.0, tipAngle: 0, scatter: 15, spacing: 0.20, angleJitter: 0,
      streamline: 0.0, wetMix: 0, bristleCount: 0, sizeJitter: 30, opacityJitter: 35, presetId: 'tx-sponge' } },
  { preset_id: 'tx-stipple', name: 'Stipple', category: 'texture_special', is_builtin: 1,
    params: { ...BASE, size: 20, opacity: 80, hardness: 80, flow: 70, tipShape: 'circle',
      tipAspect: 1.0, tipAngle: 0, scatter: 8, spacing: 0.40, angleJitter: 0,
      streamline: 0.0, wetMix: 0, bristleCount: 0, sizeJitter: 20, opacityJitter: 10, presetId: 'tx-stipple' } },
  { preset_id: 'tx-spray', name: 'Spray', category: 'texture_special', is_builtin: 1,
    params: { ...BASE, size: 60, opacity: 50, hardness: 5, flow: 40, tipShape: 'scatter',
      tipAspect: 1.0, tipAngle: 0, scatter: 25, spacing: 0.10, angleJitter: 0,
      streamline: 0.0, wetMix: 0, bristleCount: 0, sizeJitter: 60, opacityJitter: 50, presetId: 'tx-spray' } },
  { preset_id: 'tx-star-scatter', name: 'Star Scatter', category: 'texture_special', is_builtin: 1,
    params: { ...BASE, size: 15, opacity: 90, hardness: 90, flow: 80, tipShape: 'scatter',
      tipAspect: 1.0, tipAngle: 0, scatter: 18, spacing: 0.50, angleJitter: 180,
      streamline: 0.0, wetMix: 0, bristleCount: 0, sizeJitter: 40, opacityJitter: 0, presetId: 'tx-star-scatter' } },
  { preset_id: 'tx-noise', name: 'Noise', category: 'texture_special', is_builtin: 1,
    params: { ...BASE, size: 25, opacity: 65, hardness: 40, flow: 55, tipShape: 'scatter',
      tipAspect: 1.0, tipAngle: 0, scatter: 12, spacing: 0.20, angleJitter: 90,
      streamline: 0.0, wetMix: 0, bristleCount: 0, sizeJitter: 35, opacityJitter: 30, presetId: 'tx-noise' } },
  { preset_id: 'tx-crackle', name: 'Crackle', category: 'texture_special', is_builtin: 1,
    params: { ...BASE, size: 30, opacity: 80, hardness: 60, flow: 70, tipShape: 'bristle',
      tipAspect: 1.0, tipAngle: 0, scatter: 10, spacing: 0.30, angleJitter: 45,
      streamline: 0.0, wetMix: 0, bristleCount: 12, sizeJitter: 0, opacityJitter: 0, presetId: 'tx-crackle' } },

  // ── Calligraphy ──────────────────────────────────────────────────────────────
  { preset_id: 'cal-flat', name: 'Flat Calligraphy', category: 'calligraphy', is_builtin: 1,
    params: { ...BASE, size: 20, opacity: 100, hardness: 95, flow: 100, tipShape: 'flat',
      tipAspect: 0.2, tipAngle: 45, scatter: 0, spacing: 0.05, angleJitter: 0,
      streamline: 0.6, wetMix: 0, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'cal-flat' } },
  { preset_id: 'cal-monoline', name: 'Monoline', category: 'calligraphy', is_builtin: 1,
    params: { ...BASE, size: 5, opacity: 100, hardness: 100, flow: 100, tipShape: 'circle',
      tipAspect: 1.0, tipAngle: 0, scatter: 0, spacing: 0.05, angleJitter: 0,
      streamline: 0.7, wetMix: 0, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'cal-monoline' } },
  { preset_id: 'cal-script', name: 'Script Brush', category: 'calligraphy', is_builtin: 1,
    params: { ...BASE, size: 15, opacity: 90, hardness: 70, flow: 85, tipShape: 'ellipse',
      tipAspect: 0.5, tipAngle: 35, scatter: 0, spacing: 0.10, angleJitter: 0,
      streamline: 0.5, wetMix: 0, bristleCount: 0, sizeJitter: 10, opacityJitter: 0, presetId: 'cal-script' } },
  { preset_id: 'cal-marker-broad', name: 'Marker Broad', category: 'calligraphy', is_builtin: 1,
    params: { ...BASE, size: 25, opacity: 90, hardness: 90, flow: 90, tipShape: 'flat',
      tipAspect: 0.3, tipAngle: 0, scatter: 0, spacing: 0.05, angleJitter: 0,
      streamline: 0.3, wetMix: 0, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'cal-marker-broad' } },
  { preset_id: 'cal-marker-fine', name: 'Marker Fine', category: 'calligraphy', is_builtin: 1,
    params: { ...BASE, size: 8, opacity: 95, hardness: 95, flow: 95, tipShape: 'circle',
      tipAspect: 1.0, tipAngle: 0, scatter: 0, spacing: 0.05, angleJitter: 0,
      streamline: 0.4, wetMix: 0, bristleCount: 0, sizeJitter: 0, opacityJitter: 0, presetId: 'cal-marker-fine' } },
];
```

- [ ] **Step 4: Export from `web/chroma-engine/src/index.ts`** — append to the file:

```typescript
export { BRUSH_PRESETS } from './presets/brushes';
export type { BrushPreset } from './presets/brushes';
```

- [ ] **Step 5: Run test to verify it passes**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-engine/tests/brushPresets.test.ts --reporter=verbose
```
Expected: PASS (4 tests)

- [ ] **Step 6: Commit**

```bash
git add web/chroma-engine/src/presets/brushes.ts web/chroma-engine/src/index.ts web/chroma-engine/tests/brushPresets.test.ts
git commit -m "feat(cma): add brush preset library (42 presets, 7 categories)"
```

---

## Task 3: BrushStudioPanel component

**Files:**
- Create: `web/chroma-artist-portal/components/editor/BrushStudioPanel.tsx`
- Test: `web/chroma-artist-portal/tests/BrushStudioPanel.test.tsx`

- [ ] **Step 1: Write failing test** — create `web/chroma-artist-portal/tests/BrushStudioPanel.test.tsx`:

```typescript
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BrushStudioPanel } from '../components/editor/BrushStudioPanel';
import type { BrushSettings } from '../hooks/useEditorState';

const BASE_SETTINGS: BrushSettings = {
  size: 30, opacity: 100, hardness: 80, flow: 100,
  tipShape: 'circle', tipAspect: 1.0, tipAngle: 0,
  scatter: 0, spacing: 0.25, angleJitter: 0,
  grainAssetId: null, grainScale: 1.0, grainDepth: 0,
  streamline: 0, wetMix: 0, bristleCount: 0,
  sizeJitter: 0, opacityJitter: 0,
  presetId: null,
};

describe('BrushStudioPanel', () => {
  it('renders tip shape selector', () => {
    const onChange = vi.fn();
    render(<BrushStudioPanel settings={BASE_SETTINGS} onChange={onChange} grainAssets={[]} />);
    expect(screen.getByText(/tip shape/i)).toBeTruthy();
  });

  it('renders all slider labels', () => {
    render(<BrushStudioPanel settings={BASE_SETTINGS} onChange={vi.fn()} grainAssets={[]} />);
    expect(screen.getByText(/scatter/i)).toBeTruthy();
    expect(screen.getByText(/streamline/i)).toBeTruthy();
    expect(screen.getByText(/wet mix/i)).toBeTruthy();
    expect(screen.getByText(/bristle/i)).toBeTruthy();
    expect(screen.getByText(/size jitter/i)).toBeTruthy();
    expect(screen.getByText(/opacity jitter/i)).toBeTruthy();
  });

  it('calls onChange with partial patch when slider changes', () => {
    const onChange = vi.fn();
    render(<BrushStudioPanel settings={BASE_SETTINGS} onChange={onChange} grainAssets={[]} />);
    const sliders = document.querySelectorAll('input[type="range"]');
    fireEvent.change(sliders[0], { target: { value: '50' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(typeof Object.values(onChange.mock.calls[0][0])[0]).toBe('number');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-artist-portal/tests/BrushStudioPanel.test.tsx --reporter=verbose
```
Expected: FAIL — module not found.

- [ ] **Step 3: Create `web/chroma-artist-portal/components/editor/BrushStudioPanel.tsx`**

```typescript
'use client';
import React from 'react';
import type { BrushSettings } from '@/hooks/useEditorState';

interface GrainAsset { asset_id: string; name: string; file_path: string; }

interface Props {
  settings: BrushSettings;
  onChange: (patch: Partial<BrushSettings>) => void;
  grainAssets: GrainAsset[];
}

function Slider({
  label, value, min, max, step = 1,
  field, onChange,
}: {
  label: string; value: number; min: number; max: number; step?: number;
  field: keyof BrushSettings; onChange: (patch: Partial<BrushSettings>) => void;
}) {
  return (
    <div className="mb-2">
      <div className="flex justify-between mb-0.5">
        <span className="text-[0.6rem] text-arc-text-2 uppercase tracking-wide">{label}</span>
        <span className="text-[0.6rem] text-arc-text-3">{typeof value === 'number' ? (step < 1 ? value.toFixed(2) : Math.round(value)) : value}</span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange({ [field]: parseFloat(e.target.value) } as Partial<BrushSettings>)}
        className="w-full h-1 accent-[#67e8f9] cursor-pointer"
      />
    </div>
  );
}

const TIP_SHAPES: BrushSettings['tipShape'][] = ['circle', 'ellipse', 'flat', 'bristle', 'scatter'];

export function BrushStudioPanel({ settings, onChange, grainAssets }: Props) {
  return (
    <div className="px-3 py-2 overflow-y-auto flex-1">
      {/* Tip Shape */}
      <div className="mb-3">
        <p className="text-[0.6rem] text-arc-text-2 uppercase tracking-wide mb-1">Tip Shape</p>
        <div className="grid grid-cols-5 gap-1">
          {TIP_SHAPES.map(shape => (
            <button
              key={shape}
              onClick={() => onChange({ tipShape: shape, presetId: null })}
              title={shape}
              className={[
                'py-1 rounded text-[0.55rem] font-medium capitalize transition-colors',
                settings.tipShape === shape
                  ? 'bg-[#67e8f9]/20 border border-[#67e8f9]/50 text-[#67e8f9]'
                  : 'bg-arc-bg-2 border border-transparent text-arc-text-3 hover:text-arc-text-1',
              ].join(' ')}
            >
              {shape === 'scatter' ? 'Scat.' : shape.slice(0,4)}
            </button>
          ))}
        </div>
      </div>

      <Slider label="Size"          value={settings.size}          min={1}   max={500} field="size"          onChange={p => onChange({ ...p, presetId: null })} />
      <Slider label="Opacity"       value={settings.opacity}       min={0}   max={100} field="opacity"       onChange={p => onChange({ ...p, presetId: null })} />
      <Slider label="Hardness"      value={settings.hardness}      min={0}   max={100} field="hardness"      onChange={p => onChange({ ...p, presetId: null })} />
      <Slider label="Flow"          value={settings.flow}          min={0}   max={100} field="flow"          onChange={p => onChange({ ...p, presetId: null })} />
      <Slider label="Scatter"       value={settings.scatter}       min={0}   max={50}  field="scatter"       onChange={p => onChange({ ...p, presetId: null })} />
      <Slider label="Spacing"       value={settings.spacing}       min={0.05} max={1.0} step={0.05} field="spacing" onChange={p => onChange({ ...p, presetId: null })} />
      <Slider label="Angle"         value={settings.tipAngle}      min={0}   max={360} field="tipAngle"      onChange={p => onChange({ ...p, presetId: null })} />
      <Slider label="Aspect"        value={settings.tipAspect}     min={0.1} max={1.0} step={0.05} field="tipAspect" onChange={p => onChange({ ...p, presetId: null })} />
      <Slider label="Angle Jitter"  value={settings.angleJitter}   min={0}   max={180} field="angleJitter"   onChange={p => onChange({ ...p, presetId: null })} />
      <Slider label="Size Jitter"   value={settings.sizeJitter}    min={0}   max={100} field="sizeJitter"    onChange={p => onChange({ ...p, presetId: null })} />
      <Slider label="Opacity Jitter" value={settings.opacityJitter} min={0}  max={100} field="opacityJitter" onChange={p => onChange({ ...p, presetId: null })} />
      <Slider label="Wet Mix"       value={settings.wetMix}        min={0}   max={1.0} step={0.05} field="wetMix" onChange={p => onChange({ ...p, presetId: null })} />
      <Slider label="Streamline"    value={settings.streamline}    min={0}   max={0.95} step={0.05} field="streamline" onChange={p => onChange({ ...p, presetId: null })} />

      {settings.tipShape === 'bristle' && (
        <Slider label="Bristle Count" value={settings.bristleCount} min={0} max={20} field="bristleCount" onChange={p => onChange({ ...p, presetId: null })} />
      )}

      {/* Grain */}
      {grainAssets.length > 0 && (
        <div className="mt-3 border-t border-arc-border-1 pt-2">
          <p className="text-[0.6rem] text-arc-text-2 uppercase tracking-wide mb-1">Grain</p>
          <select
            value={settings.grainAssetId ?? ''}
            onChange={e => onChange({ grainAssetId: e.target.value || null, presetId: null })}
            className="w-full bg-arc-bg-2 border border-arc-border-1 rounded text-[0.65rem] text-arc-text-1 px-2 py-1 mb-1"
          >
            <option value="">None</option>
            {grainAssets.map(a => (
              <option key={a.asset_id} value={a.asset_id}>{a.name}</option>
            ))}
          </select>
          {settings.grainAssetId && (
            <>
              <Slider label="Grain Scale" value={settings.grainScale} min={0.1} max={5.0} step={0.1} field="grainScale" onChange={p => onChange({ ...p, presetId: null })} />
              <Slider label="Grain Depth" value={settings.grainDepth} min={0} max={100} field="grainDepth" onChange={p => onChange({ ...p, presetId: null })} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-artist-portal/tests/BrushStudioPanel.test.tsx --reporter=verbose
```
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add web/chroma-artist-portal/components/editor/BrushStudioPanel.tsx web/chroma-artist-portal/tests/BrushStudioPanel.test.tsx
git commit -m "feat(cma): add BrushStudioPanel with all sliders and tip shape selector"
```

---

## Task 4: BrushLibraryPanel component

**Files:**
- Create: `web/chroma-artist-portal/components/editor/BrushLibraryPanel.tsx`
- Test: `web/chroma-artist-portal/tests/BrushLibraryPanel.test.tsx`

- [ ] **Step 1: Write failing test** — create `web/chroma-artist-portal/tests/BrushLibraryPanel.test.tsx`:

```typescript
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BrushLibraryPanel } from '../components/editor/BrushLibraryPanel';
import { BRUSH_PRESETS } from '@arc/chroma-engine';

describe('BrushLibraryPanel', () => {
  it('renders category tabs', () => {
    render(<BrushLibraryPanel presets={BRUSH_PRESETS} activePresetId={null} onSelect={vi.fn()} />);
    expect(screen.getByText(/inking/i)).toBeTruthy();
    expect(screen.getByText(/painting/i)).toBeTruthy();
    expect(screen.getByText(/watercolor/i)).toBeTruthy();
  });

  it('shows presets for active category', () => {
    render(<BrushLibraryPanel presets={BRUSH_PRESETS} activePresetId={null} onSelect={vi.fn()} />);
    // Default category is inking
    expect(screen.getByText('Studio Pen')).toBeTruthy();
  });

  it('filters by search query', () => {
    render(<BrushLibraryPanel presets={BRUSH_PRESETS} activePresetId={null} onSelect={vi.fn()} />);
    const input = screen.getByPlaceholderText(/search/i);
    fireEvent.change(input, { target: { value: 'Wet Wash' } });
    expect(screen.getByText('Wet Wash')).toBeTruthy();
    expect(screen.queryByText('Studio Pen')).toBeNull();
  });

  it('calls onSelect with preset when clicked', () => {
    const onSelect = vi.fn();
    render(<BrushLibraryPanel presets={BRUSH_PRESETS} activePresetId={null} onSelect={onSelect} />);
    fireEvent.click(screen.getByText('Studio Pen'));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ preset_id: 'ink-studio-pen' }));
  });

  it('highlights active preset', () => {
    const { container } = render(
      <BrushLibraryPanel presets={BRUSH_PRESETS} activePresetId="ink-studio-pen" onSelect={vi.fn()} />
    );
    const active = container.querySelector('[aria-pressed="true"]');
    expect(active).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-artist-portal/tests/BrushLibraryPanel.test.tsx --reporter=verbose
```
Expected: FAIL — module not found.

- [ ] **Step 3: Create `web/chroma-artist-portal/components/editor/BrushLibraryPanel.tsx`**

```typescript
'use client';
import { useState, useMemo } from 'react';
import type { BrushPreset } from '@arc/chroma-engine';

interface Props {
  presets: BrushPreset[];
  activePresetId: string | null;
  onSelect: (preset: BrushPreset) => void;
}

const CATEGORY_LABELS: Record<BrushPreset['category'], string> = {
  inking: 'Inking',
  painting: 'Painting',
  watercolor: 'Watercolor',
  charcoal_chalk: 'Charcoal',
  gouache_oils: 'Gouache/Oils',
  texture_special: 'Texture',
  calligraphy: 'Calligraphy',
};

const CATEGORIES = Object.keys(CATEGORY_LABELS) as BrushPreset['category'][];

export function BrushLibraryPanel({ presets, activePresetId, onSelect }: Props) {
  const [activeCategory, setActiveCategory] = useState<BrushPreset['category']>('inking');
  const [search, setSearch] = useState('');

  const displayed = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q) return presets.filter(p => p.name.toLowerCase().includes(q));
    return presets.filter(p => p.category === activeCategory);
  }, [presets, activeCategory, search]);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Search */}
      <div className="px-2 pt-2 pb-1 shrink-0">
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search brushes…"
          className="w-full bg-arc-bg-2 border border-arc-border-1 rounded text-[0.65rem] text-arc-text-1 px-2 py-1 placeholder:text-arc-text-3"
        />
      </div>

      {/* Category tabs — only shown when not searching */}
      {!search && (
        <div className="shrink-0 overflow-x-auto flex border-b border-arc-border-1">
          {CATEGORIES.map(cat => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={[
                'shrink-0 px-2 py-1.5 text-[0.55rem] font-semibold uppercase tracking-wide whitespace-nowrap transition-colors',
                activeCategory === cat
                  ? 'border-b-2 border-[#67e8f9] text-[#67e8f9] bg-[#67e8f9]/5'
                  : 'border-b-2 border-transparent text-arc-text-3 hover:text-arc-text-1',
              ].join(' ')}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>
      )}

      {/* Preset list */}
      <div className="flex-1 overflow-y-auto">
        {displayed.length === 0 && (
          <p className="text-[0.65rem] text-arc-text-3 px-3 py-3">No brushes found.</p>
        )}
        {displayed.map(p => (
          <button
            key={p.preset_id}
            aria-pressed={p.preset_id === activePresetId}
            onClick={() => onSelect(p)}
            className={[
              'w-full text-left px-3 py-1.5 text-[0.7rem] text-arc-text-1 hover:bg-arc-bg-2 transition-colors flex items-center gap-2',
              p.preset_id === activePresetId ? 'bg-[#67e8f9]/10 border-l-2 border-[#67e8f9]' : 'border-l-2 border-transparent',
            ].join(' ')}
          >
            {p.name}
          </button>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-artist-portal/tests/BrushLibraryPanel.test.tsx --reporter=verbose
```
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add web/chroma-artist-portal/components/editor/BrushLibraryPanel.tsx web/chroma-artist-portal/tests/BrushLibraryPanel.test.tsx
git commit -m "feat(cma): add BrushLibraryPanel with category tabs and search"
```

---

## Task 5: Add Brush tab to RightPanel

**Files:**
- Modify: `web/chroma-artist-portal/components/editor/RightPanel.tsx`
- Test: `web/chroma-artist-portal/tests/RightPanel.test.tsx`

- [ ] **Step 1: Write failing test** — add to `web/chroma-artist-portal/tests/RightPanel.test.tsx`:

```typescript
// Add this test to the existing RightPanel test file:
it('renders a Brush tab in the tab bar', () => {
  const { screen } = renderRightPanel(); // use existing helper or render directly
  expect(screen.getByText('Brush')).toBeTruthy();
});
```

If the test file doesn't have a render helper, add a minimal render at the top of the new test:
```typescript
it('renders Brush tab', () => {
  const noOp = () => {};
  render(
    <RightPanel
      color={{ h: 0, s: 0, b: 0, a: 100 }} swatches={[]}
      onColorChange={noOp} onAddSwatch={noOp} onRemoveSwatch={noOp}
      layers={[]} activeLayerId="" onLayerSelect={noOp} onLayerAdd={noOp}
      onLayerDelete={noOp} onLayerReorder={noOp} onLayerOpacity={noOp}
      onLayerBlendMode={noOp} onLayerVisibility={noOp} onLayerRename={noOp}
      getLayerTexture={() => null}
      brushSettings={{ size:30, opacity:100, hardness:80, flow:100, tipShape:'circle',
        tipAspect:1, tipAngle:0, scatter:0, spacing:0.25, angleJitter:0,
        grainAssetId:null, grainScale:1, grainDepth:0, streamline:0, wetMix:0,
        bristleCount:0, sizeJitter:0, opacityJitter:0, presetId:null }}
      onBrushChange={noOp}
      brushPresets={[]}
      grainAssets={[]}
      activeTool="brush"
    />
  );
  expect(screen.getByText('Brush')).toBeTruthy();
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-artist-portal/tests/RightPanel.test.tsx --reporter=verbose
```
Expected: FAIL

- [ ] **Step 3: Add brush props to RightPanel interface + implement Brush tab**

Replace the `Props` interface in `RightPanel.tsx` — add these fields after the existing Adjustment props:

```typescript
  // Brush Studio
  activeTool?: Tool;
  brushSettings?: BrushSettings;
  onBrushChange?: (patch: Partial<BrushSettings>) => void;
  brushPresets?: BrushPreset[];
  grainAssets?: { asset_id: string; name: string; file_path: string }[];
```

Add these imports at top of `RightPanel.tsx`:
```typescript
import { BrushStudioPanel } from './BrushStudioPanel';
import { BrushLibraryPanel } from './BrushLibraryPanel';
import type { BrushSettings, Tool } from '@/hooks/useEditorState';
import type { BrushPreset } from '@arc/chroma-engine';
```

Replace the `useState<'layers' | 'adjust'>` with:
```typescript
const [activeTab, setActiveTab] = useState<'layers' | 'brush' | 'adjust'>('layers');
const [brushSubTab, setBrushSubTab] = useState<'studio' | 'library'>('library');
```

Replace the `useEffect` that auto-activates Adjust tab:
```typescript
useEffect(() => {
  if (selectedLayer?.layerType === 'adjustment') setActiveTab('adjust');
}, [selectedLayer]);

useEffect(() => {
  const tool = props.activeTool;
  if (tool === 'brush' || tool === 'eraser') setActiveTab('brush');
}, [props.activeTool]);
```

Replace the tab bar `<div>` (the flex row with Layers/Adjust buttons) with:
```typescript
<div className="flex shrink-0 border-b border-arc-border-1" style={{ background: '#1a1a1a' }}>
  {(['layers', 'brush', 'adjust'] as const).map(tab => {
    const disabled = tab === 'adjust' && adjustDisabled;
    const label = tab === 'layers' ? 'Layers' : tab === 'brush' ? 'Brush' : 'Adjust';
    return (
      <button
        key={tab}
        disabled={disabled}
        onClick={() => { if (!disabled) setActiveTab(tab); }}
        className="flex-1 py-1.5 text-[0.6rem] font-semibold uppercase tracking-wide transition-colors"
        style={
          disabled
            ? { borderBottom: '2px solid transparent', color: '#555', cursor: 'not-allowed' }
            : activeTab === tab
            ? { borderBottom: '2px solid #67e8f9', background: '#222', color: '#67e8f9' }
            : { borderBottom: '2px solid transparent', color: '#888' }
        }
      >{label}</button>
    );
  })}
</div>
```

Replace the tab content section:
```typescript
{activeTab === 'layers' && (
  <LayersPanel
    layers={layers} activeLayerId={activeLayerId} onSelect={onLayerSelect}
    onAdd={onLayerAdd} onAddAdjustment={onAddAdjustment} onAddTextureLayer={onAddTextureLayer}
    onDelete={onLayerDelete} onReorder={onLayerReorder} onOpacityChange={onLayerOpacity}
    onBlendModeChange={onLayerBlendMode} onVisibilityToggle={onLayerVisibility}
    onRename={onLayerRename} getLayerTexture={getLayerTexture}
  />
)}

{activeTab === 'brush' && (
  <div className="flex flex-col flex-1 overflow-hidden">
    {/* Studio / Library sub-tabs */}
    <div className="flex shrink-0 border-b border-arc-border-1" style={{ background: '#161820' }}>
      {(['library', 'studio'] as const).map(sub => (
        <button key={sub} onClick={() => setBrushSubTab(sub)}
          className="flex-1 py-1 text-[0.55rem] font-semibold uppercase tracking-wide transition-colors"
          style={brushSubTab === sub
            ? { borderBottom: '2px solid #67e8f9', color: '#67e8f9' }
            : { borderBottom: '2px solid transparent', color: '#666' }}>
          {sub === 'library' ? 'Library' : 'Studio'}
        </button>
      ))}
    </div>
    {brushSubTab === 'library'
      ? <BrushLibraryPanel
          presets={props.brushPresets ?? []}
          activePresetId={props.brushSettings?.presetId ?? null}
          onSelect={preset => props.onBrushChange?.({ ...preset.params })}
        />
      : props.brushSettings
        ? <BrushStudioPanel
            settings={props.brushSettings}
            onChange={patch => props.onBrushChange?.(patch)}
            grainAssets={props.grainAssets ?? []}
          />
        : <p className="text-[0.65rem] text-arc-text-3 px-3 py-3">No brush selected</p>
    }
  </div>
)}

{activeTab === 'adjust' && (
  <div className="flex-1 overflow-y-auto">
    {selectedLayer?.adjustmentType && selectedLayer?.adjustmentParams != null ? (
      <AdjustmentPanel
        type={selectedLayer.adjustmentType}
        params={selectedLayer.adjustmentParams as any}
        onChange={(newParams: any) => onUpdateAdjustmentParams?.(selectedLayer.id, newParams)}
      />
    ) : (
      <p className="text-[0.65rem] text-arc-text-3 px-3 py-4">Select an adjustment layer</p>
    )}
  </div>
)}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-artist-portal/tests/RightPanel.test.tsx --reporter=verbose
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add web/chroma-artist-portal/components/editor/RightPanel.tsx web/chroma-artist-portal/tests/RightPanel.test.tsx
git commit -m "feat(cma): add Brush tab to RightPanel with Studio and Library sub-tabs"
```

---

## Task 6: Extend BrushDabParams + BrushEngine

**Files:**
- Modify: `web/chroma-engine/src/BrushEngine.ts`
- Test: `web/chroma-engine/tests/BrushEngine.test.ts`

- [ ] **Step 1: Write failing tests** — add to `web/chroma-engine/tests/BrushEngine.test.ts`:

```typescript
describe('BrushEngine — spacing param', () => {
  it('accepts spacing in BrushDabParams without throwing', () => {
    const { engine, brush } = makeTestBrush();
    brush.beginStroke();
    expect(() => brush.addDab({
      docX: 50, docY: 50, radiusPx: 10, hardness: 80,
      color: [255, 0, 0, 255], flow: 100,
      spacing: 0.5,
    })).not.toThrow();
    engine.gl.getExtension('WEBGL_lose_context')?.loseContext();
  });
});

describe('BrushEngine — sizeJitter / opacityJitter', () => {
  it('accepts jitter params in BrushDabParams without throwing', () => {
    const { engine, brush } = makeTestBrush();
    brush.beginStroke();
    expect(() => brush.addDab({
      docX: 50, docY: 50, radiusPx: 10, hardness: 80,
      color: [255, 0, 0, 255], flow: 100,
      sizeJitter: 50, opacityJitter: 30,
    })).not.toThrow();
    engine.gl.getExtension('WEBGL_lose_context')?.loseContext();
  });
});

describe('BrushEngine — bristleCount', () => {
  it('accepts bristleCount in BrushDabParams without throwing', () => {
    const { engine, brush } = makeTestBrush();
    brush.beginStroke();
    expect(() => brush.addDab({
      docX: 50, docY: 50, radiusPx: 10, hardness: 80,
      color: [255, 0, 0, 255], flow: 100,
      bristleCount: 8,
    })).not.toThrow();
    engine.gl.getExtension('WEBGL_lose_context')?.loseContext();
  });
});

describe('BrushEngine — wetMixSampleColor', () => {
  it('accepts wetMixSampleColor in BrushDabParams without throwing', () => {
    const { engine, brush } = makeTestBrush();
    brush.beginStroke();
    expect(() => brush.addDab({
      docX: 50, docY: 50, radiusPx: 10, hardness: 80,
      color: [255, 0, 0, 255], flow: 100,
      wetMix: 0.5, wetMixSampleColor: [128, 64, 32, 255],
    })).not.toThrow();
    engine.gl.getExtension('WEBGL_lose_context')?.loseContext();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-engine/tests/BrushEngine.test.ts --reporter=verbose
```
Expected: FAIL on new tests.

- [ ] **Step 3: Extend `BrushDabParams` interface** — in `BrushEngine.ts`, replace the `BrushDabParams` interface:

```typescript
export interface BrushDabParams {
  docX: number;
  docY: number;
  radiusPx: number;
  hardness: number;
  color: [number, number, number, number];
  flow: number;
  isEraser?: boolean;
  tipAspect?: number;            // 0.1–1.0, default 1.0
  tipAngle?: number;             // degrees, default 0
  scatter?: number;              // px random offset per dab, default 0
  spacing?: number;              // fraction of radius between dabs, default 0.25
  grainTexture?: WebGLTexture | null;
  grainScale?: number;           // UV scale, default 1.0
  grainDepth?: number;           // 0–1, default 0
  sizeJitter?: number;           // 0–100, % random variation per dab, default 0
  opacityJitter?: number;        // 0–100, % random variation per dab, default 0
  bristleCount?: number;         // 0–20, sub-dabs for bristle mode, default 0
  wetMix?: number;               // 0–1, blend with canvas color, default 0
  wetMixSampleColor?: [number, number, number, number]; // pre-sampled canvas RGBA 0-255
}
```

- [ ] **Step 4: Update `addDab` in `BrushEngine.ts`** to use the new params:

In `addDab`, replace the destructuring and spacing line:

```typescript
addDab(params: BrushDabParams): void {
  const { gl } = this.engine;
  const {
    docX, docY, radiusPx, hardness, color, flow,
    tipAspect = 1.0,
    tipAngle = 0,
    scatter = 0,
    spacing = 0.25,
    grainTexture = null,
    grainScale = 1.0,
    grainDepth = 0,
    sizeJitter = 0,
    opacityJitter = 0,
    bristleCount = 0,
    wetMix = 0,
    wetMixSampleColor,
  } = params;

  // Compute blended color if wetMix > 0
  let finalColor = color;
  if (wetMix > 0 && wetMixSampleColor) {
    const t = wetMix;
    finalColor = [
      Math.round(color[0] * (1 - t) + wetMixSampleColor[0] * t),
      Math.round(color[1] * (1 - t) + wetMixSampleColor[1] * t),
      Math.round(color[2] * (1 - t) + wetMixSampleColor[2] * t),
      Math.round(color[3] * (1 - t) + wetMixSampleColor[3] * t),
    ] as [number, number, number, number];
  }

  const uvX = docX / this.docWidth;
  const uvY = docY / this.docHeight;
  const uvR = radiusPx / Math.min(this.docWidth, this.docHeight);
  const uvScatter = scatter / Math.min(this.docWidth, this.docHeight);

  const spacingDist = uvR * spacing;
  const dabs: [number, number][] = [];
  if (this.lastDabPos) {
    const [lx, ly] = this.lastDabPos;
    const dist = Math.hypot(uvX - lx, uvY - ly);
    if (dist > spacingDist) {
      const steps = Math.floor(dist / spacingDist);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        dabs.push([lx + (uvX - lx) * t, ly + (uvY - ly) * t]);
      }
    }
  }
  dabs.push([uvX, uvY]);
  this.lastDabPos = [uvX, uvY];

  gl.bindFramebuffer(gl.FRAMEBUFFER, this.paintFBO.framebuffer);
  gl.viewport(0, 0, this.docWidth, this.docHeight);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  gl.useProgram(this.program);
  gl.uniform1f(this.uHardness, hardness / 100);
  gl.uniform1f(this.uTipAspect, tipAspect);
  gl.uniform1f(this.uTipAngle, (tipAngle * Math.PI) / 180);
  gl.uniform1f(this.uGrainDepth, grainDepth);
  gl.uniform1f(this.uGrainScale, grainScale);
  gl.uniform1i(this.uHasGrain, grainTexture ? 1 : 0);

  if (grainTexture) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, grainTexture);
    gl.uniform1i(this.uGrain, 0);
  }

  gl.bindVertexArray(this.vao);

  for (const [cx, cy] of dabs) {
    const sx = uvScatter > 0 ? (Math.random() - 0.5) * 2 * uvScatter : 0;
    const sy = uvScatter > 0 ? (Math.random() - 0.5) * 2 * uvScatter : 0;

    // Jitter radius and alpha per dab
    const jitteredR = sizeJitter > 0
      ? uvR * (1 + (Math.random() - 0.5) * (sizeJitter / 100))
      : uvR;
    const jitteredFlow = opacityJitter > 0
      ? Math.max(0, (flow / 100) * (1 + (Math.random() - 0.5) * (opacityJitter / 100)))
      : flow / 100;

    const a = finalColor[3] / 255;
    gl.uniform1f(this.uRadius, jitteredR);
    gl.uniform1f(this.uFlow, jitteredFlow);
    gl.uniform4f(this.uColor,
      finalColor[0] / 255 * a,
      finalColor[1] / 255 * a,
      finalColor[2] / 255 * a,
      a,
    );

    if (bristleCount > 0) {
      // Render bristleCount sub-dabs radially offset from center
      for (let b = 0; b < bristleCount; b++) {
        const angle = (b / bristleCount) * Math.PI * 2;
        const bOffset = jitteredR * 0.6;
        const bx = cx + sx + Math.cos(angle) * bOffset;
        const by = cy + sy + Math.sin(angle) * bOffset;
        const subR = jitteredR * (0.3 + Math.random() * 0.3);
        const subFlow = jitteredFlow * (0.4 + Math.random() * 0.4);
        gl.uniform1f(this.uRadius, subR);
        gl.uniform1f(this.uFlow, subFlow);
        gl.uniform4f(this.uColor,
          finalColor[0] / 255 * a,
          finalColor[1] / 255 * a,
          finalColor[2] / 255 * a,
          a * subFlow,
        );
        gl.uniform2f(this.uDabCenter, bx, 1.0 - by);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    } else {
      gl.uniform2f(this.uDabCenter, cx + sx, 1.0 - (cy + sy));
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
  }

  gl.bindVertexArray(null);
  gl.disable(gl.BLEND);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const { canvas } = this.engine;
  gl.viewport(0, 0, canvas.width, canvas.height);
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-engine/tests/BrushEngine.test.ts --reporter=verbose
```
Expected: all tests PASS (including existing ones)

- [ ] **Step 6: Commit**

```bash
git add web/chroma-engine/src/BrushEngine.ts web/chroma-engine/tests/BrushEngine.test.ts
git commit -m "feat(cma): extend BrushEngine with spacing, jitter, bristle, wetMix support"
```

---

## Task 7: CmaCanvas — streamline smoothing + pass new params

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx`

- [ ] **Step 1: Add `smoothedPosRef` and pass new brush params**

In `CmaCanvas`, find the block of `useRef` declarations (around line 304). Add after `autoSaveRef`:

```typescript
const smoothedPosRef = useRef<{ x: number; y: number } | null>(null);
```

In `LiveProps` interface (around line 202), no changes needed — `brushSettings` already contains all new fields.

Find where `brush.addDab()` is called in the pointer handlers inside the mount `useEffect`. The call looks like:
```typescript
brush.addDab({
  docX, docY, radiusPx: ..., hardness: ..., color: ..., flow: ...,
  tipAspect: ..., tipAngle: ..., scatter: ..., grainTexture: ..., grainScale: ..., grainDepth: ...,
});
```

Replace this call with:
```typescript
// Apply streamline smoothing
const rawX = docX;
const rawY = docY;
let smoothX = rawX;
let smoothY = rawY;
if (bs.streamline > 0 && smoothedPosRef.current) {
  const s = Math.min(bs.streamline, 0.95);
  smoothX = smoothedPosRef.current.x + (1 - s) * (rawX - smoothedPosRef.current.x);
  smoothY = smoothedPosRef.current.y + (1 - s) * (rawY - smoothedPosRef.current.y);
}
smoothedPosRef.current = { x: smoothX, y: smoothY };

// Sample canvas color for wetMix if needed
let wetMixSampleColor: [number, number, number, number] | undefined;
if (bs.wetMix > 0 && compositorRef.current) {
  const gl = engineRef.current?.gl;
  if (gl) {
    const px = Math.round(smoothX);
    const py = Math.round(smoothY);
    const sample = new Uint8Array(4);
    // Read from compositor's output FBO — bind it, read, unbind
    const compFBO = (compositorRef.current as any).outputFBO;
    if (compFBO?.framebuffer) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, compFBO.framebuffer);
      // flip Y: WebGL origin is bottom-left, doc origin is top-left
      gl.readPixels(px, docHeight - 1 - py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      wetMixSampleColor = [sample[0], sample[1], sample[2], sample[3]];
    }
  }
}

brush.addDab({
  docX: smoothX, docY: smoothY,
  radiusPx: bs.size / 2,
  hardness: bs.hardness,
  color: [r, g, b, Math.round(bs.opacity / 100 * 255)],
  flow: bs.flow,
  isEraser: liveRef.current.activeTool === 'eraser',
  tipAspect: bs.tipAspect,
  tipAngle: bs.tipAngle,
  scatter: bs.scatter,
  spacing: bs.spacing,
  angleJitter: bs.angleJitter,
  grainTexture: grainTex ?? null,
  grainScale: bs.grainScale,
  grainDepth: bs.grainDepth / 100,
  sizeJitter: bs.sizeJitter,
  opacityJitter: bs.opacityJitter,
  bristleCount: bs.bristleCount,
  wetMix: bs.wetMix,
  wetMixSampleColor,
});
```

Also reset `smoothedPosRef` on pointer up/down:
- On pointer down: `smoothedPosRef.current = null;`
- On pointer up: `smoothedPosRef.current = null;`

- [ ] **Step 2: Run existing CmaCanvas tests**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-artist-portal/tests/ --reporter=verbose
```
Expected: all existing tests still PASS

- [ ] **Step 3: Commit**

```bash
git add web/chroma-artist-portal/components/CmaCanvas.tsx
git commit -m "feat(cma): add streamline smoothing and pass jitter/bristle/wetMix to BrushEngine"
```

---

## Task 8: Wire brush props into the editor page

**Files:**
- Modify: `web/chroma-artist-portal/app/artist/[docId]/page.tsx`

- [ ] **Step 1: Add brush props to `RightPanel` usage in the page**

In `page.tsx`, find the `<RightPanel ...>` usage. Add these props to the `RightPanel` call:

```typescript
activeTool={activeTool}
brushSettings={brushSettings}
onBrushChange={(patch) => setBrushSettings(patch)}
brushPresets={BRUSH_PRESETS}
grainAssets={grainAssets}
```

Add the import at the top of the file:
```typescript
import { BRUSH_PRESETS } from '@arc/chroma-engine';
```

The `grainAssets` array comes from the existing grain assets state in the page (already loaded for the TexturePicker/BrushPresetPicker). If it's not already in state, add:
```typescript
const [grainAssets, setGrainAssets] = useState<{ asset_id: string; name: string; file_path: string }[]>([]);
```
and load it in the existing `useEffect` that loads grain data, or alongside `brushPresets`.

- [ ] **Step 2: Run type-check to verify no TS errors**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx tsc --noEmit
```
Expected: 0 errors

- [ ] **Step 3: Run all portal tests**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-artist-portal/tests/ --reporter=verbose
```
Expected: all tests PASS

- [ ] **Step 4: Commit**

```bash
git add web/chroma-artist-portal/app/artist/[docId]/page.tsx
git commit -m "feat(cma): wire BrushStudioPanel and BrushLibraryPanel into editor page"
```
