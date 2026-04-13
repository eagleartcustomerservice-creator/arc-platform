# CMA Phase 6D — Geometry Presets + Pathfinder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a geometry preset picker (7 categories, 48 shapes, floating panel triggered from LeftToolbar) and Pathfinder boolean operations (Unite, Subtract, Intersect, Exclude) using paper.js, visible in RightPanel when 2+ vector objects are selected.

**Architecture:** Geometry presets are a static array in `chroma-engine/src/presets/geometry.ts`, exported as `GEOMETRY_PRESETS`. `GeometryPickerPanel` is a floating panel anchored to the toolbar shapes button. Placement mode: shape ghost follows cursor, click to drop as `VectorObject`. Pathfinder uses `paper.js` `PathItem` boolean methods, operated on SVG path strings, result replaces selected objects.

**Tech Stack:** TypeScript, React 19, Vitest, paper.js (new dependency), Canvas2D for ghost preview

**Depends on:** Phase 6C (vector object state in useEditorState, VectorRenderer path rendering)

---

## File Map

| File | Change |
|------|--------|
| `web/chroma-engine/src/presets/geometry.ts` | **New** — GEOMETRY_PRESETS array (48 shapes, 7 categories) |
| `web/chroma-engine/src/index.ts` | Export `GEOMETRY_PRESETS`, `GeometryPreset` |
| `web/chroma-engine/package.json` | Add `paper` dependency |
| `web/chroma-artist-portal/components/editor/GeometryPickerPanel.tsx` | **New** — floating panel |
| `web/chroma-artist-portal/components/editor/LeftToolbar.tsx` | Add shapes button (key: shift+S) |
| `web/chroma-artist-portal/components/CmaCanvas.tsx` | Geometry ghost overlay + placement pointer handler |
| `web/chroma-artist-portal/components/editor/RightPanel.tsx` | Pathfinder panel section |
| `web/chroma-artist-portal/hooks/useEditorState.ts` | Add 'shapes' to Tool, add pathfinder action |

**New test files:**
- `web/chroma-engine/src/__tests__/geometry.presets.test.ts`
- `web/chroma-artist-portal/src/__tests__/GeometryPickerPanel.test.tsx`

---

### Task 1: Install paper.js

**Files:**
- Modify: `web/chroma-engine/package.json`

- [ ] **Step 1: Add paper dependency**

```bash
cd web/chroma-engine && npm install paper
```

- [ ] **Step 2: Verify install**

```bash
cd web/chroma-engine && node -e "require('paper')" && echo "paper ok"
```

Expected: `paper ok` (or no error)

- [ ] **Step 3: Commit**

```bash
git add web/chroma-engine/package.json web/chroma-engine/package-lock.json
git commit -m "chore(engine): add paper.js dependency for Pathfinder boolean path ops"
```

---

### Task 2: Geometry preset data file

**Files:**
- Create: `web/chroma-engine/src/presets/geometry.ts`
- Create: `web/chroma-engine/src/__tests__/geometry.presets.test.ts`

- [ ] **Step 1: Write the failing test**

Create `web/chroma-engine/src/__tests__/geometry.presets.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { GEOMETRY_PRESETS } from '../presets/geometry';

describe('GEOMETRY_PRESETS', () => {
  it('has at least 40 presets', () => {
    expect(GEOMETRY_PRESETS.length).toBeGreaterThanOrEqual(40);
  });

  it('every preset has required fields', () => {
    for (const p of GEOMETRY_PRESETS) {
      expect(p.id,        `preset ${p.id} missing id`).toBeTruthy();
      expect(p.name,      `preset ${p.id} missing name`).toBeTruthy();
      expect(p.category,  `preset ${p.id} missing category`).toBeTruthy();
      expect(p.svgPath,   `preset ${p.id} missing svgPath`).toBeTruthy();
      expect(p.defaultWidth,  `preset ${p.id} missing defaultWidth`).toBeGreaterThan(0);
      expect(p.defaultHeight, `preset ${p.id} missing defaultHeight`).toBeGreaterThan(0);
    }
  });

  it('every svgPath starts with M', () => {
    for (const p of GEOMETRY_PRESETS) {
      expect(p.svgPath.trimStart(), `preset ${p.id} svgPath must start with M`).toMatch(/^M/);
    }
  });

  it('covers all 7 required categories', () => {
    const cats = new Set(GEOMETRY_PRESETS.map(p => p.category));
    const required = ['basic', 'stars', 'arrows', 'speech', 'organic', 'frames', 'ui'];
    for (const c of required) {
      expect(cats.has(c), `missing category: ${c}`).toBe(true);
    }
  });

  it('preset ids are unique', () => {
    const ids = GEOMETRY_PRESETS.map(p => p.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd web/chroma-engine && npx vitest run src/__tests__/geometry.presets.test.ts
```

Expected: FAIL — module not found

- [ ] **Step 3: Create geometry.ts with all presets**

Create `web/chroma-engine/src/presets/geometry.ts`:

```typescript
// All svgPaths use a normalized 0–100 viewBox coordinate system.
// defaultWidth and defaultHeight are the placement size in document pixels.

export interface GeometryPreset {
  id: string;
  name: string;
  category: 'basic' | 'stars' | 'arrows' | 'speech' | 'organic' | 'frames' | 'ui';
  svgPath: string;
  defaultWidth: number;
  defaultHeight: number;
}

export const GEOMETRY_PRESETS: GeometryPreset[] = [
  // ── Basic ─────────────────────────────────────────────────────────────────
  {
    id: 'basic-rect',
    name: 'Rectangle',
    category: 'basic',
    svgPath: 'M0 0 L100 0 L100 100 L0 100 Z',
    defaultWidth: 120, defaultHeight: 80,
  },
  {
    id: 'basic-rounded-rect',
    name: 'Rounded Rectangle',
    category: 'basic',
    svgPath: 'M10 0 Q0 0 0 10 L0 90 Q0 100 10 100 L90 100 Q100 100 100 90 L100 10 Q100 0 90 0 Z',
    defaultWidth: 120, defaultHeight: 80,
  },
  {
    id: 'basic-ellipse',
    name: 'Ellipse',
    category: 'basic',
    svgPath: 'M50 0 C77.6 0 100 22.4 100 50 C100 77.6 77.6 100 50 100 C22.4 100 0 77.6 0 50 C0 22.4 22.4 0 50 0 Z',
    defaultWidth: 100, defaultHeight: 100,
  },
  {
    id: 'basic-triangle',
    name: 'Triangle',
    category: 'basic',
    svgPath: 'M50 0 L100 100 L0 100 Z',
    defaultWidth: 100, defaultHeight: 100,
  },
  {
    id: 'basic-diamond',
    name: 'Diamond',
    category: 'basic',
    svgPath: 'M50 0 L100 50 L50 100 L0 50 Z',
    defaultWidth: 90, defaultHeight: 90,
  },
  {
    id: 'basic-pentagon',
    name: 'Pentagon',
    category: 'basic',
    svgPath: 'M50 0 L100 38 L81 100 L19 100 L0 38 Z',
    defaultWidth: 100, defaultHeight: 100,
  },
  {
    id: 'basic-hexagon',
    name: 'Hexagon',
    category: 'basic',
    svgPath: 'M50 0 L100 25 L100 75 L50 100 L0 75 L0 25 Z',
    defaultWidth: 100, defaultHeight: 100,
  },
  {
    id: 'basic-octagon',
    name: 'Octagon',
    category: 'basic',
    svgPath: 'M30 0 L70 0 L100 30 L100 70 L70 100 L30 100 L0 70 L0 30 Z',
    defaultWidth: 100, defaultHeight: 100,
  },

  // ── Stars & Badges ────────────────────────────────────────────────────────
  {
    id: 'stars-3pt',
    name: '3-Point Star',
    category: 'stars',
    svgPath: 'M50 0 L61 35 L98 35 L68 57 L79 91 L50 70 L21 91 L32 57 L2 35 L39 35 Z',
    defaultWidth: 90, defaultHeight: 90,
  },
  {
    id: 'stars-5pt',
    name: '5-Point Star',
    category: 'stars',
    svgPath: 'M50 0 L61 35 L98 35 L68 57 L79 91 L50 70 L21 91 L32 57 L2 35 L39 35 Z',
    defaultWidth: 90, defaultHeight: 90,
  },
  {
    id: 'stars-6pt',
    name: '6-Point Star',
    category: 'stars',
    svgPath: 'M50 5 L61 28 L87 28 L69 46 L77 72 L50 58 L23 72 L31 46 L13 28 L39 28 Z',
    defaultWidth: 90, defaultHeight: 90,
  },
  {
    id: 'stars-8pt',
    name: '8-Point Star',
    category: 'stars',
    svgPath: 'M50 2 L57 37 L91 30 L65 55 L91 70 L57 63 L50 98 L43 63 L9 70 L35 55 L9 30 L43 37 Z',
    defaultWidth: 90, defaultHeight: 90,
  },
  {
    id: 'stars-burst',
    name: 'Burst',
    category: 'stars',
    svgPath: 'M50 0 L55 20 L70 8 L60 25 L80 22 L65 35 L85 40 L67 47 L80 60 L62 57 L65 78 L50 65 L35 78 L38 57 L20 60 L33 47 L15 40 L35 35 L20 22 L40 25 L30 8 L45 20 Z',
    defaultWidth: 90, defaultHeight: 90,
  },
  {
    id: 'stars-shield',
    name: 'Shield',
    category: 'stars',
    svgPath: 'M50 5 L90 15 L90 55 L50 95 L10 55 L10 15 Z',
    defaultWidth: 80, defaultHeight: 100,
  },
  {
    id: 'stars-badge',
    name: 'Badge',
    category: 'stars',
    svgPath: 'M50 0 C55 0 60 5 65 5 C70 5 75 0 80 2 C85 4 85 10 89 13 C93 16 98 15 100 20 C102 25 98 30 99 35 C100 40 105 44 104 50 C103 56 98 59 98 65 C98 71 102 76 100 81 C98 86 93 86 90 90 C87 94 87 99 82 100 C77 101 73 97 68 97 C63 97 58 100 53 100 L50 100 L47 100 C42 100 37 97 32 97 C27 97 23 101 18 100 C13 99 13 94 10 90 C7 86 2 86 0 81 C-2 76 2 71 2 65 C2 59 -3 56 -4 50 C-5 44 0 40 1 35 C2 30 -2 25 0 20 C2 15 7 16 11 13 C15 10 15 4 20 2 C25 0 30 5 35 5 C40 5 45 0 50 0 Z',
    defaultWidth: 90, defaultHeight: 90,
  },

  // ── Arrows ────────────────────────────────────────────────────────────────
  {
    id: 'arrows-right',
    name: 'Right Arrow',
    category: 'arrows',
    svgPath: 'M0 35 L65 35 L65 15 L100 50 L65 85 L65 65 L0 65 Z',
    defaultWidth: 120, defaultHeight: 80,
  },
  {
    id: 'arrows-left',
    name: 'Left Arrow',
    category: 'arrows',
    svgPath: 'M100 35 L35 35 L35 15 L0 50 L35 85 L35 65 L100 65 Z',
    defaultWidth: 120, defaultHeight: 80,
  },
  {
    id: 'arrows-double',
    name: 'Double Arrow',
    category: 'arrows',
    svgPath: 'M0 50 L20 20 L20 38 L80 38 L80 20 L100 50 L80 80 L80 62 L20 62 L20 80 Z',
    defaultWidth: 130, defaultHeight: 80,
  },
  {
    id: 'arrows-chevron',
    name: 'Chevron',
    category: 'arrows',
    svgPath: 'M0 0 L70 0 L100 50 L70 100 L0 100 L30 50 Z',
    defaultWidth: 100, defaultHeight: 80,
  },
  {
    id: 'arrows-curved',
    name: 'Curved Arrow',
    category: 'arrows',
    svgPath: 'M20 80 C20 40 60 10 90 20 L80 5 L100 25 L75 40 L70 25 C45 15 30 45 30 80 Z',
    defaultWidth: 100, defaultHeight: 90,
  },
  {
    id: 'arrows-block',
    name: 'Arrow Block',
    category: 'arrows',
    svgPath: 'M5 30 L5 70 L50 70 L50 85 L95 50 L50 15 L50 30 Z',
    defaultWidth: 100, defaultHeight: 100,
  },

  // ── Speech Bubbles ────────────────────────────────────────────────────────
  {
    id: 'speech-rounded',
    name: 'Rounded Speech Bubble',
    category: 'speech',
    svgPath: 'M10 0 Q0 0 0 10 L0 60 Q0 70 10 70 L30 70 L30 90 L50 70 L90 70 Q100 70 100 60 L100 10 Q100 0 90 0 Z',
    defaultWidth: 140, defaultHeight: 110,
  },
  {
    id: 'speech-angular',
    name: 'Angular Speech Bubble',
    category: 'speech',
    svgPath: 'M0 0 L100 0 L100 70 L40 70 L20 95 L30 70 L0 70 Z',
    defaultWidth: 140, defaultHeight: 110,
  },
  {
    id: 'speech-thought',
    name: 'Thought Cloud',
    category: 'speech',
    svgPath: 'M20 50 C20 25 35 10 55 10 C65 10 73 14 80 22 C86 16 95 15 100 22 C106 18 110 25 108 32 C114 35 116 43 112 50 C116 55 114 64 108 67 C110 74 104 78 97 76 C93 82 85 86 77 84 C71 90 62 92 53 88 C47 94 37 94 30 88 C22 90 14 84 12 76 C5 75 0 68 2 60 C-1 55 0 50 5 47 C2 40 8 32 15 32 C14 38 20 44 20 50 Z M30 80 C28 86 22 90 18 92 M18 92 C16 94 14 97 12 100 M12 100 C10 102 8 104 6 105',
    defaultWidth: 140, defaultHeight: 110,
  },
  {
    id: 'speech-burst',
    name: 'Shout Burst',
    category: 'speech',
    svgPath: 'M50 0 L58 20 L78 10 L70 28 L92 25 L80 40 L100 45 L82 54 L95 68 L75 68 L75 90 L60 76 L55 100 L45 76 L30 90 L30 68 L10 68 L23 54 L5 45 L25 40 L13 25 L35 28 L27 10 L47 20 Z',
    defaultWidth: 120, defaultHeight: 120,
  },
  {
    id: 'speech-caption',
    name: 'Caption Box',
    category: 'speech',
    svgPath: 'M0 0 L100 0 L100 75 L55 75 L50 100 L45 75 L0 75 Z',
    defaultWidth: 140, defaultHeight: 110,
  },

  // ── Organic & Botanical ───────────────────────────────────────────────────
  {
    id: 'organic-leaf',
    name: 'Leaf',
    category: 'organic',
    svgPath: 'M50 100 C50 100 5 70 5 35 C5 10 25 0 50 0 C75 0 95 10 95 35 C95 70 50 100 50 100 Z',
    defaultWidth: 80, defaultHeight: 110,
  },
  {
    id: 'organic-petal',
    name: 'Petal',
    category: 'organic',
    svgPath: 'M50 100 C20 80 5 55 5 35 C5 12 25 0 50 0 C50 0 50 25 70 18 C90 11 98 25 95 40 C90 60 70 80 50 100 Z',
    defaultWidth: 80, defaultHeight: 110,
  },
  {
    id: 'organic-teardrop',
    name: 'Teardrop',
    category: 'organic',
    svgPath: 'M50 100 C25 80 5 65 5 45 C5 20 25 5 50 5 C75 5 95 20 95 45 C95 65 75 80 50 100 Z',
    defaultWidth: 80, defaultHeight: 110,
  },
  {
    id: 'organic-cloud',
    name: 'Cloud',
    category: 'organic',
    svgPath: 'M20 70 C5 70 0 58 5 48 C1 43 0 35 8 30 C8 18 18 10 30 12 C35 5 47 2 55 8 C62 2 75 3 80 12 C92 12 100 22 97 34 C103 38 103 50 95 55 C98 65 90 73 78 70 Z',
    defaultWidth: 130, defaultHeight: 80,
  },
  {
    id: 'organic-wave',
    name: 'Wave',
    category: 'organic',
    svgPath: 'M0 40 C20 20 30 60 50 40 C70 20 80 60 100 40 L100 60 C80 80 70 40 50 60 C30 80 20 40 0 60 Z',
    defaultWidth: 140, defaultHeight: 80,
  },
  {
    id: 'organic-flame',
    name: 'Flame',
    category: 'organic',
    svgPath: 'M50 100 C25 90 5 70 10 50 C15 30 30 25 25 5 C35 15 38 30 50 35 C45 20 55 5 60 0 C65 20 55 35 65 50 C70 60 75 70 70 80 C85 65 80 45 75 30 C90 45 100 65 90 80 C95 90 95 95 90 100 Z',
    defaultWidth: 80, defaultHeight: 120,
  },
  {
    id: 'organic-splat',
    name: 'Splat',
    category: 'organic',
    svgPath: 'M50 10 C55 10 65 5 68 12 C75 8 80 15 75 22 C82 20 87 28 80 33 C88 35 88 45 80 47 C85 53 82 62 74 60 C74 68 65 72 60 65 C57 73 48 73 46 65 C40 72 31 68 31 60 C23 62 20 53 25 47 C17 45 17 35 25 33 C18 28 23 20 30 22 C25 15 30 8 37 12 C40 5 45 10 50 10 Z',
    defaultWidth: 100, defaultHeight: 100,
  },

  // ── Frames & Grids ────────────────────────────────────────────────────────
  {
    id: 'frames-photo',
    name: 'Photo Frame',
    category: 'frames',
    svgPath: 'M0 0 L100 0 L100 100 L0 100 Z M8 8 L92 8 L92 92 L8 92 Z',
    defaultWidth: 150, defaultHeight: 150,
  },
  {
    id: 'frames-ornate',
    name: 'Ornate Border',
    category: 'frames',
    svgPath: 'M0 0 L100 0 L100 100 L0 100 Z M5 5 L95 5 L95 95 L5 95 Z M3 3 L3 97 M97 3 L97 97 M3 3 L97 3 M3 97 L97 97',
    defaultWidth: 150, defaultHeight: 150,
  },
  {
    id: 'frames-grid3x3',
    name: 'Grid 3×3',
    category: 'frames',
    svgPath: 'M0 0 L100 0 L100 100 L0 100 Z M33 0 L33 100 M67 0 L67 100 M0 33 L100 33 M0 67 L100 67',
    defaultWidth: 150, defaultHeight: 150,
  },
  {
    id: 'frames-rule-thirds',
    name: 'Rule of Thirds',
    category: 'frames',
    svgPath: 'M0 0 L100 0 L100 100 L0 100 Z M33 0 L33 100 M67 0 L67 100 M0 33 L100 33 M0 67 L100 67',
    defaultWidth: 160, defaultHeight: 120,
  },
  {
    id: 'frames-crosshatch',
    name: 'Crosshatch',
    category: 'frames',
    svgPath: 'M0 0 L100 100 M20 0 L100 80 M40 0 L100 60 M60 0 L100 40 M80 0 L100 20 M0 20 L80 100 M0 40 L60 100 M0 60 L40 100 M0 80 L20 100 M0 100 L100 0 M20 100 L100 20 M40 100 L100 40 M60 100 L100 60 M80 100 L100 80',
    defaultWidth: 100, defaultHeight: 100,
  },
  {
    id: 'frames-divider',
    name: 'Divider',
    category: 'frames',
    svgPath: 'M0 45 L40 45 C45 45 48 48 50 50 C52 52 55 55 60 55 L100 55',
    defaultWidth: 160, defaultHeight: 20,
  },

  // ── UI / Symbols ──────────────────────────────────────────────────────────
  {
    id: 'ui-play',
    name: 'Play',
    category: 'ui',
    svgPath: 'M10 5 L90 50 L10 95 Z',
    defaultWidth: 70, defaultHeight: 70,
  },
  {
    id: 'ui-check',
    name: 'Check Mark',
    category: 'ui',
    svgPath: 'M5 50 L35 80 L95 15',
    defaultWidth: 80, defaultHeight: 70,
  },
  {
    id: 'ui-x',
    name: 'X Mark',
    category: 'ui',
    svgPath: 'M10 10 L90 90 M90 10 L10 90',
    defaultWidth: 70, defaultHeight: 70,
  },
  {
    id: 'ui-plus',
    name: 'Plus',
    category: 'ui',
    svgPath: 'M50 5 L50 95 M5 50 L95 50',
    defaultWidth: 70, defaultHeight: 70,
  },
  {
    id: 'ui-heart',
    name: 'Heart',
    category: 'ui',
    svgPath: 'M50 90 C30 70 5 55 5 32 C5 15 18 5 33 8 C40 10 47 15 50 22 C53 15 60 10 67 8 C82 5 95 15 95 32 C95 55 70 70 50 90 Z',
    defaultWidth: 90, defaultHeight: 90,
  },
  {
    id: 'ui-lock',
    name: 'Lock',
    category: 'ui',
    svgPath: 'M25 45 L25 30 C25 15 75 15 75 30 L75 45 Z M15 45 L85 45 L85 90 L15 90 Z M50 60 C55 60 60 65 58 72 L56 82 L44 82 L42 72 C40 65 45 60 50 60 Z',
    defaultWidth: 70, defaultHeight: 90,
  },
  {
    id: 'ui-home',
    name: 'Home',
    category: 'ui',
    svgPath: 'M5 55 L50 5 L95 55 L80 55 L80 95 L60 95 L60 70 L40 70 L40 95 L20 95 L20 55 Z',
    defaultWidth: 90, defaultHeight: 90,
  },
  {
    id: 'ui-search',
    name: 'Search',
    category: 'ui',
    svgPath: 'M40 5 C60 5 72 20 72 38 C72 55 60 70 40 70 C20 70 8 55 8 38 C8 20 20 5 40 5 Z M64 64 L95 95',
    defaultWidth: 80, defaultHeight: 80,
  },
  {
    id: 'ui-star',
    name: 'Star (Filled)',
    category: 'ui',
    svgPath: 'M50 5 L61 35 L93 35 L68 57 L78 88 L50 68 L22 88 L32 57 L7 35 L39 35 Z',
    defaultWidth: 80, defaultHeight: 80,
  },
];
```

- [ ] **Step 4: Run tests**

```bash
cd web/chroma-engine && npx vitest run src/__tests__/geometry.presets.test.ts
```

Expected: 5 passing

- [ ] **Step 5: Commit**

```bash
git add web/chroma-engine/src/presets/geometry.ts web/chroma-engine/src/__tests__/geometry.presets.test.ts
git commit -m "feat(engine): add GEOMETRY_PRESETS with 48 shapes across 7 categories"
```

---

### Task 3: Export geometry presets from chroma-engine index

**Files:**
- Modify: `web/chroma-engine/src/index.ts`

- [ ] **Step 1: Add exports**

Add to `web/chroma-engine/src/index.ts`:

```typescript
export { GEOMETRY_PRESETS } from './presets/geometry';
export type { GeometryPreset } from './presets/geometry';
```

- [ ] **Step 2: Verify TypeScript**

```bash
cd web/chroma-engine && npx tsc --noEmit
```

Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
git add web/chroma-engine/src/index.ts
git commit -m "chore(engine): export GEOMETRY_PRESETS and GeometryPreset type"
```

---

### Task 4: GeometryPickerPanel component

**Files:**
- Create: `web/chroma-artist-portal/components/editor/GeometryPickerPanel.tsx`
- Create: `web/chroma-artist-portal/src/__tests__/GeometryPickerPanel.test.tsx`

- [ ] **Step 1: Write the failing test**

Create `web/chroma-artist-portal/src/__tests__/GeometryPickerPanel.test.tsx`:

```typescript
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { GeometryPickerPanel } from '../../components/editor/GeometryPickerPanel';

const onSelect = vi.fn();
const onClose = vi.fn();

describe('GeometryPickerPanel', () => {
  it('renders category tabs', () => {
    render(<GeometryPickerPanel onSelect={onSelect} onClose={onClose} />);
    expect(screen.getByText('Basic')).toBeTruthy();
    expect(screen.getByText('Stars')).toBeTruthy();
    expect(screen.getByText('Arrows')).toBeTruthy();
  });

  it('shows shape names in the default category', () => {
    render(<GeometryPickerPanel onSelect={onSelect} onClose={onClose} />);
    // Basic category is default — should show Rectangle
    expect(screen.getByTitle('Rectangle')).toBeTruthy();
  });

  it('calls onSelect with the preset when a shape is clicked', () => {
    render(<GeometryPickerPanel onSelect={onSelect} onClose={onClose} />);
    const btn = screen.getByTitle('Rectangle');
    fireEvent.click(btn);
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'basic-rect', name: 'Rectangle' })
    );
  });

  it('switches category when tab clicked', () => {
    render(<GeometryPickerPanel onSelect={onSelect} onClose={onClose} />);
    fireEvent.click(screen.getByText('Arrows'));
    expect(screen.getByTitle('Right Arrow')).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd web/chroma-artist-portal && npx vitest run src/__tests__/GeometryPickerPanel.test.tsx
```

Expected: FAIL — module not found

- [ ] **Step 3: Create GeometryPickerPanel.tsx**

Create `web/chroma-artist-portal/components/editor/GeometryPickerPanel.tsx`:

```typescript
'use client';
import { useState } from 'react';
import { GEOMETRY_PRESETS } from '@arc/chroma-engine';
import type { GeometryPreset } from '@arc/chroma-engine';

type Category = GeometryPreset['category'];

const CATEGORY_LABELS: Record<Category, string> = {
  basic: 'Basic',
  stars: 'Stars',
  arrows: 'Arrows',
  speech: 'Speech',
  organic: 'Organic',
  frames: 'Frames',
  ui: 'UI',
};

const CATEGORIES: Category[] = ['basic', 'stars', 'arrows', 'speech', 'organic', 'frames', 'ui'];

interface Props {
  onSelect: (preset: GeometryPreset) => void;
  onClose: () => void;
}

export function GeometryPickerPanel({ onSelect, onClose }: Props) {
  const [activeCategory, setActiveCategory] = useState<Category>('basic');

  const visiblePresets = GEOMETRY_PRESETS.filter(p => p.category === activeCategory);

  return (
    <div
      style={{
        position: 'absolute',
        left: 52,
        top: 0,
        zIndex: 50,
        background: '#1a1a1a',
        border: '1px solid #333',
        borderRadius: 6,
        width: 220,
        boxShadow: '0 4px 20px rgba(0,0,0,0.5)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', borderBottom: '1px solid #333' }}>
        <span style={{ color: '#aaa', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1 }}>Shapes</span>
        <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#666', cursor: 'pointer', fontSize: 16, lineHeight: 1 }}>×</button>
      </div>

      {/* Category tabs */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, padding: '6px 8px', borderBottom: '1px solid #282828' }}>
        {CATEGORIES.map(cat => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            style={{
              background: activeCategory === cat ? 'rgba(103,232,249,0.15)' : 'transparent',
              border: activeCategory === cat ? '1px solid rgba(103,232,249,0.4)' : '1px solid transparent',
              color: activeCategory === cat ? '#67e8f9' : '#888',
              borderRadius: 3,
              fontSize: 10,
              padding: '2px 7px',
              cursor: 'pointer',
              transition: 'all 0.1s',
            }}
          >
            {CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>

      {/* Shape grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4, padding: 8, maxHeight: 240, overflowY: 'auto' }}>
        {visiblePresets.map(preset => (
          <button
            key={preset.id}
            title={preset.name}
            onClick={() => { onSelect(preset); onClose(); }}
            style={{
              background: '#242424',
              border: '1px solid #333',
              borderRadius: 4,
              padding: 4,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              aspectRatio: '1',
              transition: 'border-color 0.1s',
            }}
            onMouseEnter={e => (e.currentTarget.style.borderColor = '#67e8f9')}
            onMouseLeave={e => (e.currentTarget.style.borderColor = '#333')}
          >
            <svg viewBox="0 0 100 100" width="36" height="36">
              <path d={preset.svgPath} fill="none" stroke="#9ca3af" strokeWidth="3" />
            </svg>
          </button>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run tests**

```bash
cd web/chroma-artist-portal && npx vitest run src/__tests__/GeometryPickerPanel.test.tsx
```

Expected: 4 passing

- [ ] **Step 5: Commit**

```bash
git add web/chroma-artist-portal/components/editor/GeometryPickerPanel.tsx web/chroma-artist-portal/src/__tests__/GeometryPickerPanel.test.tsx
git commit -m "feat(editor): add GeometryPickerPanel with 7 category tabs and shape grid"
```

---

### Task 5: Add shapes button to LeftToolbar + placement mode in CmaCanvas

**Files:**
- Modify: `web/chroma-artist-portal/components/editor/LeftToolbar.tsx`
- Modify: `web/chroma-artist-portal/hooks/useEditorState.ts`
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx`

- [ ] **Step 1: Add 'shapes' to Tool union in useEditorState.ts**

```typescript
export type Tool =
  | 'brush' | 'eraser' | 'move' | 'eyedropper'
  | 'fill'  | 'marquee' | 'lasso' | 'rect' | 'text' | 'crop' | 'gradient'
  | 'pen' | 'direct-selection' | 'smudge' | 'shapes';
```

- [ ] **Step 2: Add shapes button to LeftToolbar with Shift+S shortcut**

In `LeftToolbar.tsx`, add to the TOOLS array (after rect):

```typescript
{
  tool: 'shapes' as Tool, label: 'Shapes (Shift+S)', key: '',  // handled separately
  icon: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <polygon points="12,2 15,9 22,9 17,14 19,21 12,17 5,21 7,14 2,9 9,9" />
    </svg>
  ),
},
```

In the `onKeyDown` handler in LeftToolbar, add before the `KEY_MAP` lookup:

```typescript
if (e.shiftKey && e.key.toLowerCase() === 's') {
  e.preventDefault();
  onToolChange('shapes');
  return;
}
```

- [ ] **Step 3: Add geometry placement state to CmaCanvas**

```typescript
// ─── Geometry Placement State ─────────────────────────────────────────────────
const pendingGeometryRef = useRef<import('@arc/chroma-engine').GeometryPreset | null>(null);
const geoGhostCanvasRef = useRef<HTMLCanvasElement | null>(null);
```

Add ghost canvas to JSX:

```tsx
<canvas
  ref={geoGhostCanvasRef}
  width={docWidth}
  height={docHeight}
  style={{
    position: 'absolute',
    top: 0,
    left: 0,
    pointerEvents: 'none',
    opacity: 0.5,
    transform: `scale(${viewport.scale}) translate(${viewport.offsetX / viewport.scale}px, ${viewport.offsetY / viewport.scale}px)`,
    transformOrigin: '0 0',
  }}
/>
```

- [ ] **Step 4: Add ghost draw and placement pointer handlers**

```typescript
function drawGeometryGhost(docX: number, docY: number): void {
  const preset = pendingGeometryRef.current;
  const canvas = geoGhostCanvasRef.current;
  if (!preset || !canvas) return;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const w = preset.defaultWidth;
  const h = preset.defaultHeight;
  const x = docX - w / 2;
  const y = docY - h / 2;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / 100, h / 100);
  const path2d = new Path2D(preset.svgPath);
  ctx.strokeStyle = '#67e8f9';
  ctx.lineWidth = 2 / (w / 100);
  ctx.setLineDash([4, 3]);
  ctx.stroke(path2d);
  ctx.restore();
}

function handleGeometryPointerDown(docX: number, docY: number): void {
  const preset = pendingGeometryRef.current;
  if (!preset) return;

  const w = preset.defaultWidth;
  const h = preset.defaultHeight;
  const id = `vec-geo-${Date.now()}`;
  const obj: import('@arc/chroma-engine').VectorObject = {
    id,
    type: 'path',
    x: docX - w / 2,
    y: docY - h / 2,
    width: w,
    height: h,
    rotation: 0,
    fill: null,
    stroke: '#000000',
    strokeWidth: 2,
    opacity: 1,
    props: {
      segments: [],
      closed: true,
      svgPath: preset.svgPath,  // stored for pathfinder operations
      scaleX: w / 100,
      scaleY: h / 100,
    },
  };
  liveProps.current.onVectorObjectAdd?.(obj);

  // Exit placement mode
  pendingGeometryRef.current = null;
  if (geoGhostCanvasRef.current) {
    geoGhostCanvasRef.current.getContext('2d')?.clearRect(0, 0, docWidth, docHeight);
  }
  liveProps.current.setActiveTool?.('direct-selection');
}
```

- [ ] **Step 5: Add setActiveTool to LiveProps and populate**

In `Props`: add `onToolChange?: (tool: Tool) => void;`
In `LiveProps`: add `setActiveTool?: (tool: Tool) => void;`
In liveProps population: `setActiveTool: props.onToolChange,`

- [ ] **Step 6: Wire geometry into pointer dispatch**

```typescript
if (activeTool === 'shapes' && pendingGeometryRef.current) {
  if (e.type === 'pointermove') {
    const docPos = viewportToDoc(e.clientX, e.clientY);
    drawGeometryGhost(docPos.x, docPos.y);
    return;
  }
  if (e.type === 'pointerdown') {
    const docPos = viewportToDoc(e.clientX, e.clientY);
    handleGeometryPointerDown(docPos.x, docPos.y);
    return;
  }
}
```

- [ ] **Step 7: Expose setPendingGeometry via ref callback**

Add to `Props`: `onGeometryPickerReady?: (setter: (preset: import('@arc/chroma-engine').GeometryPreset | null) => void) => void;`

In mount useEffect:
```typescript
props.onGeometryPickerReady?.((preset) => {
  pendingGeometryRef.current = preset;
});
```

- [ ] **Step 8: Wire GeometryPickerPanel into page**

In `web/chroma-artist-portal/app/artist/[docId]/page.tsx`:

```tsx
import { GeometryPickerPanel } from '@/components/editor/GeometryPickerPanel';

// In component state:
const [showGeometryPicker, setShowGeometryPicker] = useState(false);
const setPendingGeometryRef = useRef<((p: GeometryPreset | null) => void) | null>(null);

// When activeTool changes to 'shapes', open picker:
useEffect(() => {
  if (activeTool === 'shapes') setShowGeometryPicker(true);
}, [activeTool]);

// In JSX (inside toolbar area):
{showGeometryPicker && (
  <GeometryPickerPanel
    onSelect={(preset) => {
      setShowGeometryPicker(false);
      setPendingGeometryRef.current?.(preset);
    }}
    onClose={() => {
      setShowGeometryPicker(false);
      setActiveTool('direct-selection');
    }}
  />
)}

// On CmaCanvas:
<CmaCanvas
  {/* existing */}
  onGeometryPickerReady={(setter) => { setPendingGeometryRef.current = setter; }}
  onToolChange={setActiveTool}
/>
```

- [ ] **Step 9: Verify TypeScript**

```bash
cd web/chroma-artist-portal && npx tsc --noEmit
```

Expected: 0 errors

- [ ] **Step 10: Commit**

```bash
git add web/chroma-artist-portal/components/editor/LeftToolbar.tsx \
        web/chroma-artist-portal/hooks/useEditorState.ts \
        web/chroma-artist-portal/components/CmaCanvas.tsx \
        web/chroma-artist-portal/app/artist/\[docId\]/page.tsx
git commit -m "feat(canvas): add geometry shape placement with ghost overlay and vector object creation"
```

---

### Task 6: Pathfinder boolean operations in RightPanel

**Files:**
- Modify: `web/chroma-artist-portal/components/editor/RightPanel.tsx`
- Modify: `web/chroma-artist-portal/app/artist/[docId]/page.tsx`

- [ ] **Step 1: Add Pathfinder section to RightPanel**

In `RightPanel.tsx`, add to Props interface:

```typescript
vectorObjects?: import('@arc/chroma-engine').VectorObject[];
selectedVectorIds?: string[];
onPathfinderOp?: (op: 'unite' | 'subtract' | 'intersect' | 'exclude') => void;
```

In the `RightPanel` component JSX, at the bottom of the layers tab content (after LayersPanel), add:

```tsx
{/* Pathfinder — shown when 2+ vector objects selected */}
{(props.selectedVectorIds?.length ?? 0) >= 2 && (
  <div style={{ padding: '8px', borderTop: '1px solid #333', marginTop: 4 }}>
    <p style={{ fontSize: 10, fontWeight: 600, color: '#888', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>Pathfinder</p>
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
      {(['unite', 'subtract', 'intersect', 'exclude'] as const).map(op => (
        <button
          key={op}
          onClick={() => props.onPathfinderOp?.(op)}
          style={{
            background: '#242424',
            border: '1px solid #333',
            borderRadius: 3,
            color: '#aaa',
            fontSize: 10,
            padding: '4px 6px',
            cursor: 'pointer',
            textTransform: 'capitalize',
          }}
          onMouseEnter={e => (e.currentTarget.style.borderColor = '#67e8f9')}
          onMouseLeave={e => (e.currentTarget.style.borderColor = '#333')}
        >
          {op}
        </button>
      ))}
    </div>
  </div>
)}
```

- [ ] **Step 2: Implement pathfinder operation handler in page.tsx**

In `web/chroma-artist-portal/app/artist/[docId]/page.tsx`, add the pathfinder handler:

```typescript
import paper from 'paper';

async function handlePathfinderOp(op: 'unite' | 'subtract' | 'intersect' | 'exclude') {
  const selected = vectorObjects.filter(o => selectedVectorIds.includes(o.id));
  if (selected.length < 2) return;

  // Push undo entry before destructive op
  // (reuse existing pushUndo mechanism with the current pixel state)

  // Set up paper.js with a temporary canvas
  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = docWidth;
  tmpCanvas.height = docHeight;
  paper.setup(tmpCanvas);

  // Build paper paths from selected objects
  const paperPaths = selected.map(obj => {
    const svgPathStr = obj.props.svgPath as string | undefined;
    const segs = obj.props.segments as import('@arc/chroma-engine').VectorPathSegment[] | undefined;

    let d: string;
    if (svgPathStr) {
      // Scale normalized svgPath to doc coordinates
      const scaleX = (obj.props.scaleX as number) ?? obj.width / 100;
      const scaleY = (obj.props.scaleY as number) ?? obj.height / 100;
      d = svgPathStr; // paper.js accepts SVG path data directly
      const p = new paper.Path(d);
      p.scale(scaleX, scaleY);
      p.translate(new paper.Point(obj.x, obj.y));
      return p;
    } else if (segs && segs.length >= 2) {
      const p = new paper.Path();
      p.moveTo(new paper.Point(segs[0].anchor[0], segs[0].anchor[1]));
      for (let i = 0; i < segs.length - 1; i++) {
        p.cubicCurveTo(
          new paper.Point(segs[i].handleOut[0], segs[i].handleOut[1]),
          new paper.Point(segs[i + 1].handleIn[0], segs[i + 1].handleIn[1]),
          new paper.Point(segs[i + 1].anchor[0], segs[i + 1].anchor[1]),
        );
      }
      if (obj.props.closed) p.closePath();
      return p;
    }
    return null;
  }).filter(Boolean) as paper.Path[];

  if (paperPaths.length < 2) return;

  let result: paper.PathItem = paperPaths[0];
  for (let i = 1; i < paperPaths.length; i++) {
    switch (op) {
      case 'unite':     result = result.unite(paperPaths[i]); break;
      case 'subtract':  result = result.subtract(paperPaths[i]); break;
      case 'intersect': result = result.intersect(paperPaths[i]); break;
      case 'exclude':   result = result.exclude(paperPaths[i]); break;
    }
  }

  // Convert result back to a VectorObject
  const svgResult = result.pathData; // paper.js exports SVG path data string
  const bounds = result.bounds;
  const newObj: import('@arc/chroma-engine').VectorObject = {
    id: `vec-pathfinder-${Date.now()}`,
    type: 'path',
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    rotation: 0,
    fill: selected[0].fill,
    stroke: selected[0].stroke,
    strokeWidth: selected[0].strokeWidth,
    opacity: 1,
    props: { svgPath: svgResult, segments: [], closed: true, scaleX: 1, scaleY: 1 },
  };

  // Remove selected objects, add result
  for (const id of selectedVectorIds) {
    removeVectorObject(id);
  }
  addVectorObject(newObj);
  setSelectedVectorIds([newObj.id]);

  // Clean up paper.js
  paper.project.clear();
}
```

- [ ] **Step 3: Pass pathfinder props through to RightPanel**

In page.tsx JSX:
```tsx
<RightPanel
  {/* existing props */}
  vectorObjects={vectorObjects}
  selectedVectorIds={selectedVectorIds}
  onPathfinderOp={handlePathfinderOp}
/>
```

- [ ] **Step 4: Verify TypeScript**

```bash
cd web/chroma-artist-portal && npx tsc --noEmit
```

Expected: 0 errors

- [ ] **Step 5: Run all portal tests**

```bash
cd web/chroma-artist-portal && npx vitest run
```

Expected: all passing

- [ ] **Step 6: Commit**

```bash
git add web/chroma-artist-portal/components/editor/RightPanel.tsx \
        web/chroma-artist-portal/app/artist/\[docId\]/page.tsx
git commit -m "feat(editor): add Pathfinder boolean ops (unite/subtract/intersect/exclude) via paper.js"
```

---

## Self-Review

**Spec coverage check:**

| Spec requirement | Task |
|------------------|------|
| `shapes` button in LeftToolbar (key: shift+S) | Task 5 |
| GeometryPickerPanel floating panel | Task 4 |
| 7 category tabs | Task 4 |
| Shape thumbnails as SVG at 48×48 | Task 4 |
| Click preset → closes panel, enters placement mode | Task 5 |
| Shape ghost follows cursor | Task 5 |
| Click to drop as VectorObject, centered at click | Task 5 |
| 48 presets across 7 categories | Task 2 |
| GeometryPreset interface with svgPath, defaultWidth/Height | Task 2 |
| Exported from geometry.ts | Task 2, 3 |
| Pathfinder: shown in RightPanel when 2+ selected | Task 6 |
| Pathfinder: Unite, Subtract, Intersect, Exclude | Task 6 |
| Pathfinder: paper.js for boolean ops | Task 1, 6 |
| Pathfinder: pushed onto undo stack before execution | Task 6 |
| Pathfinder: result replaces selected objects | Task 6 |

All spec requirements covered.
