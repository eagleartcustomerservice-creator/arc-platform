# CMA Phase 2: Creative Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extend the CMA system with a professional brush engine (tip shapes + grain presets), CMYK color panel with harmony generation, palette group persistence, a gradient rasterization tool, and texture layer UI.

**Architecture:** Backend adds two new SQLite services (brush presets, palette groups) with REST routes. The chroma-engine BrushEngine gets a new extended GLSL shader with elliptical tip shapes and grain texture sampling, plus a `BrushDabParams` object replacing the flat argument list. The artist portal gains CMYK/harmony tabs in ColorPanel, a BrushPresetPicker popover, a PaletteGroupsPanel, a gradient rasterizer, and a TexturePicker modal in LayersPanel.

**Tech Stack:** Fastify 5 + better-sqlite3 (backend), WebGL2 GLSL ES 3.0 (BrushEngine), React 19 + Next.js 15 (portal), Vitest + jsdom (frontend tests), node:test + better-sqlite3 (backend tests)

---

## File Map

**New files:**
- `db/migrations/452_seed_grain_textures.sql`
- `db/migrations/453_seed_brush_presets.sql`
- `db/migrations/454_cma_palette_groups.sql`
- `src/services/cmaBrushPresetService.ts`
- `src/services/cmaPaletteService.ts`
- `src/routes/chromaMasterArtistBrushPresets.ts`
- `src/routes/chromaMasterArtistPalettes.ts`
- `tests/services/cmaBrushPresetService.test.ts`
- `tests/services/cmaPaletteService.test.ts`
- `web/chroma-artist-portal/components/editor/BrushPresetPicker.tsx`
- `web/chroma-artist-portal/components/editor/PaletteGroupsPanel.tsx`
- `web/chroma-artist-portal/components/editor/GradientEditor.tsx`
- `web/chroma-artist-portal/components/editor/TexturePicker.tsx`
- `web/chroma-artist-portal/tests/BrushPresetPicker.test.tsx`
- `web/chroma-artist-portal/tests/PaletteGroupsPanel.test.tsx`
- `web/chroma-artist-portal/tests/GradientEditor.test.tsx`
- `web/chroma-artist-portal/tests/TexturePicker.test.tsx`

**Modified files:**
- `src/server.ts` — register cmaBrushPresetService, cmaPaletteService, new routes
- `web/chroma-engine/src/BrushEngine.ts` — BrushDabParams, extended GLSL, scatter/spacing
- `web/chroma-engine/src/index.ts` — export BrushDabParams
- `web/chroma-engine/tests/BrushEngine.test.ts` — update for new addDab signature
- `web/chroma-artist-portal/hooks/useEditorState.ts` — extend BrushSettings, add gradient tool, softProof flag
- `web/chroma-artist-portal/components/editor/ColorPanel.tsx` — CMYK tab + harmony picker
- `web/chroma-artist-portal/components/editor/ToolOptionsBar.tsx` — Phase 2 sliders + preset button
- `web/chroma-artist-portal/components/editor/LayersPanel.tsx` — Add Texture Layer button
- `web/chroma-artist-portal/tests/ColorPanel.test.tsx` — CMYK + harmony tests

---

### Task 1: Brush Presets Backend — Migrations + Service + Routes

**Files:**
- Create: `db/migrations/452_seed_grain_textures.sql`
- Create: `db/migrations/453_seed_brush_presets.sql`
- Create: `src/services/cmaBrushPresetService.ts`
- Create: `tests/services/cmaBrushPresetService.test.ts`
- Create: `src/routes/chromaMasterArtistBrushPresets.ts`
- Modify: `src/server.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/services/cmaBrushPresetService.test.ts
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';

describe('CmaBrushPresetService', () => {
  let db: InstanceType<typeof Database>;
  let svc: any;

  before(async () => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.exec(`
      CREATE TABLE IF NOT EXISTS cma_texture_assets (
        asset_id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL,
        file_path TEXT NOT NULL, is_builtin INTEGER NOT NULL DEFAULT 1,
        owner_person_id TEXT DEFAULT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE TABLE IF NOT EXISTS cma_brush_presets (
        preset_id       TEXT PRIMARY KEY,
        name            TEXT NOT NULL,
        category        TEXT NOT NULL CHECK(category IN ('pencils','inking','painting','airbrushing','textures')),
        tip_shape       TEXT NOT NULL,
        grain_asset_id  TEXT DEFAULT NULL REFERENCES cma_texture_assets(asset_id),
        params          JSON NOT NULL DEFAULT '{}',
        is_builtin      INTEGER NOT NULL DEFAULT 1,
        owner_person_id TEXT DEFAULT NULL,
        created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE INDEX IF NOT EXISTS idx_cma_brush_presets_category
        ON cma_brush_presets (category);
    `);
    const { CmaBrushPresetService } = await import('../../dist-app/services/cmaBrushPresetService.js');
    svc = new CmaBrushPresetService(db);
  });

  after(() => db.close());

  it('creates a custom preset', () => {
    const p = svc.createPreset({
      name: 'My Brush',
      category: 'painting',
      tip_shape: 'circle',
      params: { size: 20, opacity: 80 },
      owner_person_id: 'person_001',
    });
    assert.ok(p.preset_id.startsWith('bp_'), `preset_id should start with bp_, got: ${p.preset_id}`);
    assert.equal(p.name, 'My Brush');
    assert.equal(p.category, 'painting');
    assert.equal(p.is_builtin, 0);
    assert.equal(p.grain_asset_id, null);
    assert.equal(typeof p.params, 'string');
  });

  it('lists all presets', () => {
    const presets = svc.listPresets();
    assert.ok(Array.isArray(presets));
    assert.ok(presets.length >= 1);
  });

  it('filters presets by category', () => {
    svc.createPreset({ name: 'Pencil A', category: 'pencils', tip_shape: 'circle', params: {} });
    svc.createPreset({ name: 'Pencil B', category: 'pencils', tip_shape: 'ellipse', params: {} });
    const pencils = svc.listPresets({ category: 'pencils' });
    assert.ok(pencils.length >= 2);
    assert.ok(pencils.every((p: any) => p.category === 'pencils'));
  });

  it('gets preset by id', () => {
    const created = svc.createPreset({ name: 'Lookup', category: 'inking', tip_shape: 'circle', params: { size: 5 } });
    const fetched = svc.getPreset(created.preset_id);
    assert.equal(fetched.preset_id, created.preset_id);
    assert.equal(fetched.name, 'Lookup');
  });

  it('returns null for missing preset', () => {
    assert.equal(svc.getPreset('bp_nonexistent'), null);
  });

  it('deletes a custom preset', () => {
    const p = svc.createPreset({ name: 'Temp', category: 'textures', tip_shape: 'ellipse', params: {} });
    const deleted = svc.deletePreset(p.preset_id);
    assert.equal(deleted, true);
    assert.equal(svc.getPreset(p.preset_id), null);
  });

  it('cannot delete a builtin preset', () => {
    db.prepare(`
      INSERT INTO cma_brush_presets (preset_id, name, category, tip_shape, params, is_builtin, created_at)
      VALUES ('bp_builtin_test', 'Builtin', 'painting', 'circle', '{}', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    `).run();
    const deleted = svc.deletePreset('bp_builtin_test');
    assert.equal(deleted, false);
    assert.ok(svc.getPreset('bp_builtin_test') !== null);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
NODE_ENV=test node --experimental-strip-types --test tests/services/cmaBrushPresetService.test.ts
```

Expected: FAIL — `cmaBrushPresetService.js` not found in dist-app

- [ ] **Step 3: Create the migrations**

```sql
-- db/migrations/452_seed_grain_textures.sql
INSERT OR IGNORE INTO cma_texture_assets (asset_id, name, category, file_path, is_builtin, owner_person_id, created_at)
VALUES
  ('ta_grain_rough_paper',   'Rough Paper',    'paper',  'builtin/textures/grain_rough_paper.png',    1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('ta_grain_canvas_coarse', 'Coarse Canvas',  'canvas', 'builtin/textures/grain_canvas_coarse.png',  1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('ta_grain_linen',         'Linen',          'fabric', 'builtin/textures/grain_linen.png',           1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('ta_grain_aged_parchment','Aged Parchment', 'aged',   'builtin/textures/grain_aged_parchment.png', 1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('ta_grain_stone_cold',    'Cold Stone',     'stone',  'builtin/textures/grain_stone_cold.png',     1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('ta_grain_noise',         'Fine Noise',     'grain',  'builtin/textures/grain_noise.png',           1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now'));
```

```sql
-- db/migrations/453_seed_brush_presets.sql
INSERT OR IGNORE INTO cma_brush_presets
  (preset_id, name, category, tip_shape, grain_asset_id, params, is_builtin, owner_person_id, created_at)
VALUES
  ('bp_pencil_hard',    'Hard Pencil',      'pencils',    'circle',  'ta_grain_rough_paper',
   '{"size":8,"opacity":85,"hardness":90,"flow":70,"tipAspect":0.7,"tipAngle":25,"scatter":0,"spacing":0.15,"angleJitter":5,"grainScale":1.0,"grainDepth":0.4}',
   1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('bp_pencil_soft',    'Soft Pencil',      'pencils',    'circle',  'ta_grain_rough_paper',
   '{"size":14,"opacity":60,"hardness":60,"flow":55,"tipAspect":0.8,"tipAngle":0,"scatter":1,"spacing":0.15,"angleJitter":10,"grainScale":1.2,"grainDepth":0.3}',
   1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('bp_inking_round',   'Round Ink',        'inking',     'circle',  NULL,
   '{"size":4,"opacity":100,"hardness":100,"flow":100,"tipAspect":1.0,"tipAngle":0,"scatter":0,"spacing":0.1,"angleJitter":0,"grainScale":1.0,"grainDepth":0}',
   1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('bp_inking_flat',    'Flat Calligraphy', 'inking',     'ellipse', NULL,
   '{"size":12,"opacity":100,"hardness":95,"flow":100,"tipAspect":0.3,"tipAngle":45,"scatter":0,"spacing":0.1,"angleJitter":0,"grainScale":1.0,"grainDepth":0}',
   1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('bp_painting_round', 'Soft Round',       'painting',   'circle',  NULL,
   '{"size":30,"opacity":80,"hardness":30,"flow":60,"tipAspect":1.0,"tipAngle":0,"scatter":2,"spacing":0.25,"angleJitter":0,"grainScale":1.0,"grainDepth":0}',
   1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('bp_painting_bristle','Bristle Flat',    'painting',   'ellipse', 'ta_grain_canvas_coarse',
   '{"size":40,"opacity":70,"hardness":50,"flow":50,"tipAspect":0.4,"tipAngle":0,"scatter":3,"spacing":0.2,"angleJitter":5,"grainScale":1.5,"grainDepth":0.5}',
   1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('bp_airbrush_soft',  'Soft Airbrush',    'airbrushing','circle',  NULL,
   '{"size":80,"opacity":40,"hardness":0,"flow":30,"tipAspect":1.0,"tipAngle":0,"scatter":0,"spacing":0.3,"angleJitter":0,"grainScale":1.0,"grainDepth":0}',
   1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('bp_texture_canvas', 'Canvas Smear',     'textures',   'ellipse', 'ta_grain_canvas_coarse',
   '{"size":50,"opacity":60,"hardness":20,"flow":40,"tipAspect":0.6,"tipAngle":15,"scatter":5,"spacing":0.35,"angleJitter":20,"grainScale":2.0,"grainDepth":0.8}',
   1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now'));
```

- [ ] **Step 4: Implement cmaBrushPresetService.ts**

```typescript
// src/services/cmaBrushPresetService.ts
import type Database from 'better-sqlite3';
import { randomUUID } from 'crypto';

export type BrushCategory = 'pencils' | 'inking' | 'painting' | 'airbrushing' | 'textures';

export interface BrushPresetRow {
  preset_id: string;
  name: string;
  category: BrushCategory;
  tip_shape: string;
  grain_asset_id: string | null;
  params: string; // JSON string
  is_builtin: number;
  owner_person_id: string | null;
  created_at: string;
}

export class CmaBrushPresetService {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  listPresets(opts: { category?: BrushCategory } = {}): BrushPresetRow[] {
    if (opts.category) {
      return this.db.prepare(
        'SELECT * FROM cma_brush_presets WHERE category = ? ORDER BY is_builtin DESC, name ASC'
      ).all(opts.category) as BrushPresetRow[];
    }
    return this.db.prepare(
      'SELECT * FROM cma_brush_presets ORDER BY category ASC, is_builtin DESC, name ASC'
    ).all() as BrushPresetRow[];
  }

  getPreset(preset_id: string): BrushPresetRow | null {
    return this.db.prepare(
      'SELECT * FROM cma_brush_presets WHERE preset_id = ?'
    ).get(preset_id) as BrushPresetRow | null;
  }

  createPreset(input: {
    name: string;
    category: BrushCategory;
    tip_shape: string;
    params: Record<string, unknown>;
    grain_asset_id?: string | null;
    owner_person_id?: string;
  }): BrushPresetRow {
    const preset_id = `bp_${randomUUID()}`;
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO cma_brush_presets
        (preset_id, name, category, tip_shape, grain_asset_id, params, is_builtin, owner_person_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      preset_id,
      input.name,
      input.category,
      input.tip_shape,
      input.grain_asset_id ?? null,
      JSON.stringify(input.params),
      input.owner_person_id ?? null,
      now,
    );
    return this.getPreset(preset_id)!;
  }

  deletePreset(preset_id: string): boolean {
    const result = this.db.prepare(
      'DELETE FROM cma_brush_presets WHERE preset_id = ? AND is_builtin = 0'
    ).run(preset_id);
    return result.changes > 0;
  }
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
NODE_ENV=test node --experimental-strip-types --test tests/services/cmaBrushPresetService.test.ts
```

Expected: 7 passing tests

- [ ] **Step 6: Implement chromaMasterArtistBrushPresets.ts routes**

```typescript
// src/routes/chromaMasterArtistBrushPresets.ts
import type { FastifyInstance } from 'fastify';
import type { CmaBrushPresetService, BrushCategory } from '../services/cmaBrushPresetService.js';

declare module 'fastify' {
  interface FastifyInstance {
    cmaBrushPresetService: CmaBrushPresetService;
  }
}

const VALID_CATEGORIES: BrushCategory[] = ['pencils', 'inking', 'painting', 'airbrushing', 'textures'];

export async function chromaMasterArtistBrushPresetRoutes(fastify: FastifyInstance) {
  // GET /chroma-artist/brush-presets[?category=painting]
  fastify.get('/chroma-artist/brush-presets', async (req, reply) => {
    const { category } = req.query as { category?: string };
    if (category !== undefined && !VALID_CATEGORIES.includes(category as BrushCategory)) {
      return reply.status(400).send({
        ok: false,
        error: `Invalid category. Must be one of: ${VALID_CATEGORIES.join(', ')}`,
      });
    }
    const presets = fastify.cmaBrushPresetService.listPresets(
      category ? { category: category as BrushCategory } : {}
    );
    return reply.send({ ok: true, data: presets });
  });

  // GET /chroma-artist/brush-presets/:presetId
  fastify.get('/chroma-artist/brush-presets/:presetId', async (req, reply) => {
    const { presetId } = req.params as { presetId: string };
    const preset = fastify.cmaBrushPresetService.getPreset(presetId);
    if (!preset) return reply.status(404).send({ ok: false, error: 'Preset not found' });
    return reply.send({ ok: true, data: preset });
  });

  // POST /chroma-artist/brush-presets
  fastify.post('/chroma-artist/brush-presets', async (req, reply) => {
    const body = req.body as {
      name?: string;
      category?: string;
      tip_shape?: string;
      params?: Record<string, unknown>;
      grain_asset_id?: string;
    };
    if (!body?.name || !body?.category || !body?.tip_shape || !VALID_CATEGORIES.includes(body.category as BrushCategory)) {
      return reply.status(400).send({
        ok: false,
        error: 'Missing or invalid fields: name, category (pencils/inking/painting/airbrushing/textures), tip_shape required',
      });
    }
    const preset = fastify.cmaBrushPresetService.createPreset({
      name: body.name,
      category: body.category as BrushCategory,
      tip_shape: body.tip_shape,
      params: body.params ?? {},
      grain_asset_id: body.grain_asset_id ?? null,
    });
    return reply.status(201).send({ ok: true, data: preset });
  });

  // DELETE /chroma-artist/brush-presets/:presetId
  fastify.delete('/chroma-artist/brush-presets/:presetId', async (req, reply) => {
    const { presetId } = req.params as { presetId: string };
    const deleted = fastify.cmaBrushPresetService.deletePreset(presetId);
    if (!deleted) return reply.status(404).send({ ok: false, error: 'Preset not found or is builtin' });
    return reply.status(204).send();
  });
}
```

- [ ] **Step 7: Wire into server.ts**

In `src/server.ts`, add after the `cmaAssetService` block (around line 389):

```typescript
// Add import at the top with other CMA imports:
import { CmaBrushPresetService } from './services/cmaBrushPresetService.js';
import { chromaMasterArtistBrushPresetRoutes } from './routes/chromaMasterArtistBrushPresets.js';

// Add decoration after app.decorate('cmaAssetService', ...):
app.decorate('cmaBrushPresetService', new CmaBrushPresetService(db));

// Add route registration after chromaMasterArtistAssetsRoutes (around line 719):
await v1.register(chromaMasterArtistBrushPresetRoutes);
```

- [ ] **Step 8: Build and smoke-test**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
npm run build:app
NODE_ENV=test node --experimental-strip-types --test tests/services/cmaBrushPresetService.test.ts
```

Expected: build succeeds, 7 tests pass

- [ ] **Step 9: Commit**

```bash
git add db/migrations/452_seed_grain_textures.sql \
        db/migrations/453_seed_brush_presets.sql \
        src/services/cmaBrushPresetService.ts \
        src/routes/chromaMasterArtistBrushPresets.ts \
        src/server.ts \
        tests/services/cmaBrushPresetService.test.ts
git commit -m "feat(cma): brush preset service, routes, and seed migrations (Phase 2 Task 1)"
```

---

### Task 2: Palette Groups Backend — Migration + Service + Routes

**Files:**
- Create: `db/migrations/454_cma_palette_groups.sql`
- Create: `src/services/cmaPaletteService.ts`
- Create: `tests/services/cmaPaletteService.test.ts`
- Create: `src/routes/chromaMasterArtistPalettes.ts`
- Modify: `src/server.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/services/cmaPaletteService.test.ts
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';

describe('CmaPaletteService', () => {
  let db: InstanceType<typeof Database>;
  let svc: any;

  before(async () => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.exec(`
      CREATE TABLE IF NOT EXISTS cma_palette_groups (
        group_id        TEXT PRIMARY KEY,
        name            TEXT NOT NULL,
        owner_person_id TEXT NOT NULL,
        sort_order      INTEGER NOT NULL DEFAULT 0,
        created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE INDEX IF NOT EXISTS idx_cma_palette_groups_owner
        ON cma_palette_groups (owner_person_id, sort_order ASC);
      CREATE TABLE IF NOT EXISTS cma_palette_swatches (
        swatch_id   TEXT PRIMARY KEY,
        group_id    TEXT NOT NULL REFERENCES cma_palette_groups(group_id) ON DELETE CASCADE,
        hex         TEXT NOT NULL,
        name        TEXT DEFAULT NULL,
        sort_order  INTEGER NOT NULL DEFAULT 0,
        created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE INDEX IF NOT EXISTS idx_cma_palette_swatches_group
        ON cma_palette_swatches (group_id, sort_order ASC);
    `);
    const { CmaPaletteService } = await import('../../dist-app/services/cmaPaletteService.js');
    svc = new CmaPaletteService(db);
  });

  after(() => db.close());

  it('creates a palette group', () => {
    const g = svc.createGroup({ name: 'My Palette', owner_person_id: 'person_001' });
    assert.ok(g.group_id.startsWith('pg_'), `group_id should start with pg_, got: ${g.group_id}`);
    assert.equal(g.name, 'My Palette');
    assert.equal(g.owner_person_id, 'person_001');
    assert.equal(g.sort_order, 0);
  });

  it('lists groups for owner', () => {
    const owner = 'person_list_test';
    svc.createGroup({ name: 'Warm', owner_person_id: owner });
    svc.createGroup({ name: 'Cool', owner_person_id: owner });
    const groups = svc.listGroups(owner);
    assert.equal(groups.length, 2);
    const names = groups.map((g: any) => g.name).sort();
    assert.deepEqual(names, ['Cool', 'Warm']);
  });

  it('updates group name', () => {
    const g = svc.createGroup({ name: 'Original', owner_person_id: 'person_002' });
    const updated = svc.updateGroup(g.group_id, { name: 'Renamed' });
    assert.equal(updated.name, 'Renamed');
    assert.equal(updated.group_id, g.group_id);
  });

  it('returns null updating nonexistent group', () => {
    assert.equal(svc.updateGroup('pg_nonexistent', { name: 'X' }), null);
  });

  it('deletes a group and cascades swatches', () => {
    const g = svc.createGroup({ name: 'To Delete', owner_person_id: 'person_003' });
    svc.addSwatch({ group_id: g.group_id, hex: '#ff0000' });
    const deleted = svc.deleteGroup(g.group_id);
    assert.equal(deleted, true);
    assert.equal(db.prepare('SELECT * FROM cma_palette_swatches WHERE group_id = ?').get(g.group_id), undefined);
  });

  it('adds swatches to a group', () => {
    const g = svc.createGroup({ name: 'Swatches', owner_person_id: 'person_004' });
    const sw = svc.addSwatch({ group_id: g.group_id, hex: '#00ff00', name: 'Green' });
    assert.ok(sw.swatch_id.startsWith('sw_'), `swatch_id should start with sw_, got: ${sw.swatch_id}`);
    assert.equal(sw.hex, '#00ff00');
    assert.equal(sw.name, 'Green');
    assert.equal(sw.group_id, g.group_id);
  });

  it('lists swatches for a group in sort order', () => {
    const g = svc.createGroup({ name: 'Ordered', owner_person_id: 'person_005' });
    svc.addSwatch({ group_id: g.group_id, hex: '#aaaaaa', sort_order: 2 });
    svc.addSwatch({ group_id: g.group_id, hex: '#bbbbbb', sort_order: 1 });
    svc.addSwatch({ group_id: g.group_id, hex: '#cccccc', sort_order: 0 });
    const swatches = svc.listSwatches(g.group_id);
    assert.equal(swatches.length, 3);
    assert.equal(swatches[0].hex, '#cccccc');
    assert.equal(swatches[1].hex, '#bbbbbb');
    assert.equal(swatches[2].hex, '#aaaaaa');
  });

  it('removes a swatch', () => {
    const g = svc.createGroup({ name: 'Remove Test', owner_person_id: 'person_006' });
    const sw = svc.addSwatch({ group_id: g.group_id, hex: '#123456' });
    const removed = svc.removeSwatch(sw.swatch_id);
    assert.equal(removed, true);
    assert.equal(svc.listSwatches(g.group_id).length, 0);
  });

  it('returns false removing nonexistent swatch', () => {
    assert.equal(svc.removeSwatch('sw_nonexistent'), false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
NODE_ENV=test node --experimental-strip-types --test tests/services/cmaPaletteService.test.ts
```

Expected: FAIL — `cmaPaletteService.js` not found in dist-app

- [ ] **Step 3: Create the migration**

```sql
-- db/migrations/454_cma_palette_groups.sql
CREATE TABLE IF NOT EXISTS cma_palette_groups (
  group_id        TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  owner_person_id TEXT NOT NULL,
  sort_order      INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_cma_palette_groups_owner
  ON cma_palette_groups (owner_person_id, sort_order ASC);

CREATE TABLE IF NOT EXISTS cma_palette_swatches (
  swatch_id   TEXT PRIMARY KEY,
  group_id    TEXT NOT NULL REFERENCES cma_palette_groups(group_id) ON DELETE CASCADE,
  hex         TEXT NOT NULL,
  name        TEXT DEFAULT NULL,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_cma_palette_swatches_group
  ON cma_palette_swatches (group_id, sort_order ASC);
```

- [ ] **Step 4: Implement cmaPaletteService.ts**

```typescript
// src/services/cmaPaletteService.ts
import type Database from 'better-sqlite3';
import { randomUUID } from 'crypto';

export interface PaletteGroupRow {
  group_id: string;
  name: string;
  owner_person_id: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface PaletteSwatchRow {
  swatch_id: string;
  group_id: string;
  hex: string;
  name: string | null;
  sort_order: number;
  created_at: string;
}

export class CmaPaletteService {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  createGroup(input: {
    name: string;
    owner_person_id: string;
    sort_order?: number;
  }): PaletteGroupRow {
    const group_id = `pg_${randomUUID()}`;
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO cma_palette_groups (group_id, name, owner_person_id, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(group_id, input.name, input.owner_person_id, input.sort_order ?? 0, now, now);
    return this.db.prepare('SELECT * FROM cma_palette_groups WHERE group_id = ?').get(group_id) as PaletteGroupRow;
  }

  listGroups(owner_person_id: string): PaletteGroupRow[] {
    return this.db.prepare(
      'SELECT * FROM cma_palette_groups WHERE owner_person_id = ? ORDER BY sort_order ASC, name ASC'
    ).all(owner_person_id) as PaletteGroupRow[];
  }

  updateGroup(group_id: string, patch: { name?: string; sort_order?: number }): PaletteGroupRow | null {
    const sets: string[] = [];
    const values: unknown[] = [];
    if (patch.name !== undefined) { sets.push('name = ?'); values.push(patch.name); }
    if (patch.sort_order !== undefined) { sets.push('sort_order = ?'); values.push(patch.sort_order); }
    if (sets.length === 0) return this.db.prepare('SELECT * FROM cma_palette_groups WHERE group_id = ?').get(group_id) as PaletteGroupRow | null;
    sets.push('updated_at = ?');
    values.push(new Date().toISOString());
    values.push(group_id);
    this.db.prepare(`UPDATE cma_palette_groups SET ${sets.join(', ')} WHERE group_id = ?`).run(...values);
    return this.db.prepare('SELECT * FROM cma_palette_groups WHERE group_id = ?').get(group_id) as PaletteGroupRow | null;
  }

  deleteGroup(group_id: string): boolean {
    const result = this.db.prepare('DELETE FROM cma_palette_groups WHERE group_id = ?').run(group_id);
    return result.changes > 0;
  }

  addSwatch(input: {
    group_id: string;
    hex: string;
    name?: string;
    sort_order?: number;
  }): PaletteSwatchRow {
    const swatch_id = `sw_${randomUUID()}`;
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO cma_palette_swatches (swatch_id, group_id, hex, name, sort_order, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(swatch_id, input.group_id, input.hex, input.name ?? null, input.sort_order ?? 0, now);
    return this.db.prepare('SELECT * FROM cma_palette_swatches WHERE swatch_id = ?').get(swatch_id) as PaletteSwatchRow;
  }

  listSwatches(group_id: string): PaletteSwatchRow[] {
    return this.db.prepare(
      'SELECT * FROM cma_palette_swatches WHERE group_id = ? ORDER BY sort_order ASC, created_at ASC'
    ).all(group_id) as PaletteSwatchRow[];
  }

  removeSwatch(swatch_id: string): boolean {
    const result = this.db.prepare('DELETE FROM cma_palette_swatches WHERE swatch_id = ?').run(swatch_id);
    return result.changes > 0;
  }
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
NODE_ENV=test node --experimental-strip-types --test tests/services/cmaPaletteService.test.ts
```

Expected: 8 passing tests

- [ ] **Step 6: Implement chromaMasterArtistPalettes.ts routes**

```typescript
// src/routes/chromaMasterArtistPalettes.ts
import type { FastifyInstance } from 'fastify';
import type { CmaPaletteService } from '../services/cmaPaletteService.js';

declare module 'fastify' {
  interface FastifyInstance {
    cmaPaletteService: CmaPaletteService;
  }
}

export async function chromaMasterArtistPaletteRoutes(fastify: FastifyInstance) {
  // GET /chroma-artist/palette-groups?owner=person_001
  fastify.get('/chroma-artist/palette-groups', async (req, reply) => {
    const { owner } = req.query as { owner?: string };
    if (!owner) return reply.status(400).send({ ok: false, error: 'owner query param required' });
    const groups = fastify.cmaPaletteService.listGroups(owner);
    return reply.send({ ok: true, data: groups });
  });

  // POST /chroma-artist/palette-groups
  fastify.post('/chroma-artist/palette-groups', async (req, reply) => {
    const body = req.body as { name?: string; owner_person_id?: string; sort_order?: number };
    if (!body?.name || !body?.owner_person_id) {
      return reply.status(400).send({ ok: false, error: 'Missing required fields: name, owner_person_id' });
    }
    const group = fastify.cmaPaletteService.createGroup({
      name: body.name,
      owner_person_id: body.owner_person_id,
      sort_order: body.sort_order,
    });
    return reply.status(201).send({ ok: true, data: group });
  });

  // PATCH /chroma-artist/palette-groups/:groupId
  fastify.patch('/chroma-artist/palette-groups/:groupId', async (req, reply) => {
    const { groupId } = req.params as { groupId: string };
    const body = req.body as { name?: string; sort_order?: number };
    const group = fastify.cmaPaletteService.updateGroup(groupId, body);
    if (!group) return reply.status(404).send({ ok: false, error: 'Palette group not found' });
    return reply.send({ ok: true, data: group });
  });

  // DELETE /chroma-artist/palette-groups/:groupId
  fastify.delete('/chroma-artist/palette-groups/:groupId', async (req, reply) => {
    const { groupId } = req.params as { groupId: string };
    const deleted = fastify.cmaPaletteService.deleteGroup(groupId);
    if (!deleted) return reply.status(404).send({ ok: false, error: 'Palette group not found' });
    return reply.status(204).send();
  });

  // GET /chroma-artist/palette-groups/:groupId/swatches
  fastify.get('/chroma-artist/palette-groups/:groupId/swatches', async (req, reply) => {
    const { groupId } = req.params as { groupId: string };
    const swatches = fastify.cmaPaletteService.listSwatches(groupId);
    return reply.send({ ok: true, data: swatches });
  });

  // POST /chroma-artist/palette-groups/:groupId/swatches
  fastify.post('/chroma-artist/palette-groups/:groupId/swatches', async (req, reply) => {
    const { groupId } = req.params as { groupId: string };
    const body = req.body as { hex?: string; name?: string; sort_order?: number };
    if (!body?.hex || !/^#[0-9a-fA-F]{6}$/.test(body.hex)) {
      return reply.status(400).send({ ok: false, error: 'Missing or invalid hex color (format: #rrggbb)' });
    }
    const swatch = fastify.cmaPaletteService.addSwatch({
      group_id: groupId,
      hex: body.hex.toLowerCase(),
      name: body.name,
      sort_order: body.sort_order,
    });
    return reply.status(201).send({ ok: true, data: swatch });
  });

  // DELETE /chroma-artist/palette-groups/:groupId/swatches/:swatchId
  fastify.delete('/chroma-artist/palette-groups/:groupId/swatches/:swatchId', async (req, reply) => {
    const { swatchId } = req.params as { groupId: string; swatchId: string };
    const removed = fastify.cmaPaletteService.removeSwatch(swatchId);
    if (!removed) return reply.status(404).send({ ok: false, error: 'Swatch not found' });
    return reply.status(204).send();
  });
}
```

- [ ] **Step 7: Wire into server.ts**

```typescript
// Add imports near other CMA imports:
import { CmaPaletteService } from './services/cmaPaletteService.js';
import { chromaMasterArtistPaletteRoutes } from './routes/chromaMasterArtistPalettes.js';

// Add decoration after cmaBrushPresetService:
app.decorate('cmaPaletteService', new CmaPaletteService(db));

// Add route registration after chromaMasterArtistBrushPresetRoutes:
await v1.register(chromaMasterArtistPaletteRoutes);
```

- [ ] **Step 8: Build and run all backend CMA tests**

```bash
npm run build:app
NODE_ENV=test node --experimental-strip-types --test \
  tests/services/cmaBrushPresetService.test.ts \
  tests/services/cmaPaletteService.test.ts
```

Expected: 15 tests pass (7 + 8)

- [ ] **Step 9: Commit**

```bash
git add db/migrations/454_cma_palette_groups.sql \
        src/services/cmaPaletteService.ts \
        src/routes/chromaMasterArtistPalettes.ts \
        src/server.ts \
        tests/services/cmaPaletteService.test.ts
git commit -m "feat(cma): palette groups service, routes, and migration (Phase 2 Task 2)"
```

---

### Task 3: Extend BrushEngine — BrushDabParams + Elliptical Tips + Grain

**Files:**
- Modify: `web/chroma-engine/src/BrushEngine.ts`
- Modify: `web/chroma-engine/src/index.ts`
- Modify: `web/chroma-engine/tests/BrushEngine.test.ts` (update for new signature)

- [ ] **Step 1: Write the failing test**

First check if a BrushEngine test already exists:

```bash
ls web/chroma-engine/tests/
```

If `BrushEngine.test.ts` does not exist, create it. If it does, add these cases to it.

```typescript
// web/chroma-engine/tests/BrushEngine.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrushDabParams } from '../src/BrushEngine';

// BrushEngine requires a real WebGL context which jsdom doesn't provide.
// These tests verify the exported BrushDabParams interface shape and
// the public API contract via light structural checks.

describe('BrushDabParams interface', () => {
  it('accepts all required fields', () => {
    const params: BrushDabParams = {
      docX: 100,
      docY: 200,
      radiusPx: 15,
      hardness: 80,
      color: [255, 0, 0, 255],
      flow: 100,
    };
    expect(params.docX).toBe(100);
    expect(params.color).toHaveLength(4);
  });

  it('accepts all optional fields', () => {
    const params: BrushDabParams = {
      docX: 0, docY: 0, radiusPx: 5, hardness: 50,
      color: [0, 0, 0, 255], flow: 80,
      isEraser: false,
      tipAspect: 0.5,
      tipAngle: 45,
      scatter: 3,
      grainTexture: null,
      grainScale: 1.5,
      grainDepth: 0.4,
    };
    expect(params.tipAspect).toBe(0.5);
    expect(params.tipAngle).toBe(45);
    expect(params.grainDepth).toBe(0.4);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-engine
npx vitest run tests/BrushEngine.test.ts
```

Expected: FAIL — `BrushDabParams` not exported from `BrushEngine.ts`

- [ ] **Step 3: Rewrite BrushEngine.ts with extended GLSL and new API**

Replace the entire contents of `web/chroma-engine/src/BrushEngine.ts`:

```typescript
// web/chroma-engine/src/BrushEngine.ts
import type { EngineCore } from './EngineCore';

const DAB_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_position;
out vec2 v_texCoord;
void main() {
  v_texCoord = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const DAB_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform vec2      u_dabCenter;
uniform float     u_radius;
uniform float     u_hardness;
uniform vec4      u_color;
uniform float     u_flow;
uniform float     u_tipAspect;
uniform float     u_tipAngle;
uniform sampler2D u_grain;
uniform float     u_grainDepth;
uniform float     u_grainScale;
uniform bool      u_hasGrain;

void main() {
  vec2 d = v_texCoord - u_dabCenter;
  float c = cos(-u_tipAngle);
  float s = sin(-u_tipAngle);
  vec2 dr = vec2(d.x * c - d.y * s, d.x * s + d.y * c);
  dr.y /= max(u_tipAspect, 0.01);
  float dist = length(dr);

  float edge = u_radius;
  float soft = edge * (1.0 - u_hardness);
  float alpha = 1.0 - smoothstep(edge - soft, edge, dist);
  alpha *= u_flow;

  if (u_hasGrain) {
    vec2 grainUv = v_texCoord * u_grainScale;
    float g = texture(u_grain, grainUv).r;
    alpha *= mix(1.0, g, u_grainDepth);
  }

  fragColor = vec4(u_color.rgb * alpha, alpha);
}
`;

export interface BrushDabParams {
  docX: number;
  docY: number;
  radiusPx: number;
  hardness: number;
  color: [number, number, number, number];
  flow: number;
  isEraser?: boolean;
  tipAspect?: number;      // 0.1–1.0, default 1.0 (circle)
  tipAngle?: number;       // degrees, default 0
  scatter?: number;        // px random offset per dab, default 0
  grainTexture?: WebGLTexture | null;
  grainScale?: number;     // UV scale for grain repeat, default 1.0
  grainDepth?: number;     // 0–1 blend weight, default 0
}

export class BrushEngine {
  private engine: EngineCore;
  private docWidth: number;
  private docHeight: number;
  private paintFBO: ReturnType<EngineCore['createFBO']>;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;

  private uDabCenter: WebGLUniformLocation | null;
  private uRadius: WebGLUniformLocation | null;
  private uHardness: WebGLUniformLocation | null;
  private uColor: WebGLUniformLocation | null;
  private uFlow: WebGLUniformLocation | null;
  private uTipAspect: WebGLUniformLocation | null;
  private uTipAngle: WebGLUniformLocation | null;
  private uGrain: WebGLUniformLocation | null;
  private uGrainDepth: WebGLUniformLocation | null;
  private uGrainScale: WebGLUniformLocation | null;
  private uHasGrain: WebGLUniformLocation | null;

  private lastDabPos: [number, number] | null = null;

  constructor(engine: EngineCore, docWidth: number, docHeight: number) {
    this.engine = engine;
    this.docWidth = docWidth;
    this.docHeight = docHeight;

    this.paintFBO = engine.createFBO(docWidth, docHeight);
    this.program = engine.createProgram(DAB_VERT, DAB_FRAG);

    const { gl } = engine;
    const positions = new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.uDabCenter = gl.getUniformLocation(this.program, 'u_dabCenter');
    this.uRadius    = gl.getUniformLocation(this.program, 'u_radius');
    this.uHardness  = gl.getUniformLocation(this.program, 'u_hardness');
    this.uColor     = gl.getUniformLocation(this.program, 'u_color');
    this.uFlow      = gl.getUniformLocation(this.program, 'u_flow');
    this.uTipAspect = gl.getUniformLocation(this.program, 'u_tipAspect');
    this.uTipAngle  = gl.getUniformLocation(this.program, 'u_tipAngle');
    this.uGrain     = gl.getUniformLocation(this.program, 'u_grain');
    this.uGrainDepth = gl.getUniformLocation(this.program, 'u_grainDepth');
    this.uGrainScale = gl.getUniformLocation(this.program, 'u_grainScale');
    this.uHasGrain  = gl.getUniformLocation(this.program, 'u_hasGrain');
  }

  beginStroke(): void {
    const { gl } = this.engine;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.paintFBO.framebuffer);
    gl.viewport(0, 0, this.docWidth, this.docHeight);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.engine.canvas.width, this.engine.canvas.height);
    this.lastDabPos = null;
  }

  addDab(params: BrushDabParams): void {
    const { gl } = this.engine;
    const {
      docX, docY, radiusPx, hardness, color, flow,
      tipAspect = 1.0,
      tipAngle = 0,
      scatter = 0,
      grainTexture = null,
      grainScale = 1.0,
      grainDepth = 0,
    } = params;

    const uvX = docX / this.docWidth;
    const uvY = docY / this.docHeight;
    const uvR = radiusPx / Math.min(this.docWidth, this.docHeight);
    const uvScatter = scatter / Math.min(this.docWidth, this.docHeight);

    // Interpolate dabs along stroke for smooth lines
    const spacing = uvR * 0.25;
    const dabs: [number, number][] = [];
    if (this.lastDabPos) {
      const [lx, ly] = this.lastDabPos;
      const dist = Math.hypot(uvX - lx, uvY - ly);
      if (dist > spacing) {
        const steps = Math.floor(dist / spacing);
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
    gl.uniform1f(this.uRadius, uvR);
    gl.uniform1f(this.uHardness, hardness / 100);
    gl.uniform1f(this.uFlow, flow / 100);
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

    const a = color[3] / 255;
    gl.uniform4f(this.uColor,
      color[0] / 255 * a,
      color[1] / 255 * a,
      color[2] / 255 * a,
      a,
    );

    gl.bindVertexArray(this.vao);
    for (const [cx, cy] of dabs) {
      const sx = uvScatter > 0 ? (Math.random() - 0.5) * 2 * uvScatter : 0;
      const sy = uvScatter > 0 ? (Math.random() - 0.5) * 2 * uvScatter : 0;
      gl.uniform2f(this.uDabCenter, cx + sx, 1.0 - (cy + sy));
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const { canvas } = this.engine;
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  endStroke(): Uint8Array {
    const { gl } = this.engine;
    const { width, height, framebuffer } = this.paintFBO;
    const pixels = new Uint8Array(width * height * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.lastDabPos = null;
    return pixels;
  }

  getTexture(): WebGLTexture {
    return this.paintFBO.texture;
  }

  restoreSnapshot(pixels: Uint8Array): void {
    const { gl } = this.engine;
    const { width, height, texture } = this.paintFBO;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  destroy(): void {
    const { gl } = this.engine;
    this.engine.destroyFBO(this.paintFBO);
    gl.deleteProgram(this.program);
    gl.deleteVertexArray(this.vao);
    gl.deleteBuffer(this.vbo);
  }
}
```

- [ ] **Step 4: Export BrushDabParams from index.ts**

In `web/chroma-engine/src/index.ts`, add to the BrushEngine export line:

```typescript
export { BrushEngine } from './BrushEngine';
export type { BrushDabParams } from './BrushEngine';
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-engine
npx vitest run tests/BrushEngine.test.ts
```

Expected: 2 passing tests

- [ ] **Step 6: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/chroma-engine/src/BrushEngine.ts \
        web/chroma-engine/src/index.ts \
        web/chroma-engine/tests/BrushEngine.test.ts
git commit -m "feat(chroma-engine): BrushDabParams, elliptical tips, grain sampler, scatter (Phase 2 Task 3)"
```

---

### Task 4: Extend BrushSettings + ToolOptionsBar + BrushPresetPicker

**Files:**
- Modify: `web/chroma-artist-portal/hooks/useEditorState.ts`
- Modify: `web/chroma-artist-portal/components/editor/ToolOptionsBar.tsx`
- Create: `web/chroma-artist-portal/components/editor/BrushPresetPicker.tsx`
- Create: `web/chroma-artist-portal/tests/BrushPresetPicker.test.tsx`

- [ ] **Step 1: Write the failing test**

```typescript
// web/chroma-artist-portal/tests/BrushPresetPicker.test.tsx
/// <reference types="@testing-library/jest-dom" />
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BrushPresetPicker } from '../components/editor/BrushPresetPicker';

const MOCK_PRESETS = [
  { preset_id: 'bp_1', name: 'Hard Pencil', category: 'pencils', tip_shape: 'circle', params: '{}', is_builtin: 1 },
  { preset_id: 'bp_2', name: 'Soft Round',  category: 'painting', tip_shape: 'circle', params: '{}', is_builtin: 1 },
];

describe('BrushPresetPicker', () => {
  it('renders preset names', () => {
    render(<BrushPresetPicker presets={MOCK_PRESETS} activePresetId={null} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('Hard Pencil')).toBeInTheDocument();
    expect(screen.getByText('Soft Round')).toBeInTheDocument();
  });

  it('groups presets by category', () => {
    render(<BrushPresetPicker presets={MOCK_PRESETS} activePresetId={null} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('pencils')).toBeInTheDocument();
    expect(screen.getByText('painting')).toBeInTheDocument();
  });

  it('calls onSelect when a preset is clicked', () => {
    const onSelect = vi.fn();
    render(<BrushPresetPicker presets={MOCK_PRESETS} activePresetId={null} onSelect={onSelect} onClose={vi.fn()} />);
    fireEvent.click(screen.getByText('Hard Pencil'));
    expect(onSelect).toHaveBeenCalledWith(MOCK_PRESETS[0]);
  });

  it('marks the active preset', () => {
    render(<BrushPresetPicker presets={MOCK_PRESETS} activePresetId="bp_2" onSelect={vi.fn()} onClose={vi.fn()} />);
    const softRoundBtn = screen.getByText('Soft Round').closest('button');
    expect(softRoundBtn?.className).toMatch(/active|ring|border/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx vitest run tests/BrushPresetPicker.test.tsx
```

Expected: FAIL — `BrushPresetPicker` not found

- [ ] **Step 3: Extend BrushSettings in useEditorState.ts**

In `web/chroma-artist-portal/hooks/useEditorState.ts`:

Update `Tool` union:
```typescript
export type Tool =
  | 'brush' | 'eraser' | 'move' | 'eyedropper'
  | 'fill'  | 'marquee' | 'lasso' | 'rect' | 'text' | 'crop' | 'gradient';
```

Update `BrushSettings` interface:
```typescript
export interface BrushSettings {
  size: number;
  opacity: number;
  hardness: number;
  flow: number;
  tipShape: 'circle' | 'ellipse';
  tipAspect: number;    // 0.1–1.0
  tipAngle: number;     // 0–360
  scatter: number;      // 0–50
  spacing: number;      // 0.05–1.0
  angleJitter: number;  // 0–180
  grainAssetId: string | null;
  grainScale: number;   // 0.1–5.0
  grainDepth: number;   // 0–100
  presetId: string | null;
}
```

Update initial state in `useState<BrushSettings>`:
```typescript
const [brushSettings, setBrushSettingsState] = useState<BrushSettings>({
  size: 30, opacity: 100, hardness: 80, flow: 100,
  tipShape: 'circle', tipAspect: 1.0, tipAngle: 0,
  scatter: 0, spacing: 0.25, angleJitter: 0,
  grainAssetId: null, grainScale: 1.0, grainDepth: 0,
  presetId: null,
});
```

Add `softProof` state:
```typescript
const [softProof, setSoftProof] = useState(false);
```

Add to return object:
```typescript
softProof, setSoftProof,
```

- [ ] **Step 4: Create BrushPresetPicker.tsx**

```typescript
// web/chroma-artist-portal/components/editor/BrushPresetPicker.tsx
'use client';

export interface PresetItem {
  preset_id: string;
  name: string;
  category: string;
  tip_shape: string;
  params: string;
  is_builtin: number;
  grain_asset_id?: string | null;
}

interface Props {
  presets: PresetItem[];
  activePresetId: string | null;
  onSelect: (preset: PresetItem) => void;
  onClose: () => void;
}

export function BrushPresetPicker({ presets, activePresetId, onSelect, onClose }: Props) {
  // Group by category
  const byCategory = presets.reduce<Record<string, PresetItem[]>>((acc, p) => {
    if (!acc[p.category]) acc[p.category] = [];
    acc[p.category].push(p);
    return acc;
  }, {});

  return (
    <div
      className="absolute z-50 top-10 left-0 w-56 bg-arc-bg-1 border border-arc-border-1 rounded shadow-xl overflow-y-auto max-h-80"
      onMouseLeave={onClose}
    >
      {Object.entries(byCategory).map(([category, items]) => (
        <div key={category}>
          <p className="px-3 pt-2 pb-0.5 text-[0.55rem] text-arc-text-3 uppercase tracking-widest">
            {category}
          </p>
          {items.map(p => (
            <button
              key={p.preset_id}
              onClick={() => { onSelect(p); onClose(); }}
              className={[
                'w-full text-left px-3 py-1.5 text-xs text-arc-text-1 hover:bg-arc-bg-2 transition-colors',
                p.preset_id === activePresetId ? 'ring-1 ring-inset ring-[#67e8f9]/40 bg-[#67e8f9]/5' : '',
              ].join(' ')}
            >
              {p.name}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 5: Update ToolOptionsBar.tsx to add Phase 2 controls**

Replace the content of `ToolOptionsBar.tsx`:

```typescript
// web/chroma-artist-portal/components/editor/ToolOptionsBar.tsx
'use client';
import { useState } from 'react';
import type { Tool, BrushSettings } from '@/hooks/useEditorState';
import { BrushPresetPicker, type PresetItem } from './BrushPresetPicker';

interface Props {
  activeTool: Tool;
  brushSettings: BrushSettings;
  onBrushChange: (patch: Partial<BrushSettings>) => void;
  presets?: PresetItem[];
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}

function Slider({ label, value, min, max, step = 1, unit = '%', onChange }: SliderProps) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[0.6rem] text-arc-text-3 uppercase tracking-wide w-14 shrink-0">{label}</span>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))}
        className="w-24 accent-[#67e8f9] h-1"
      />
      <span className="text-[0.6rem] text-arc-text-2 w-8 text-right">{value}{unit}</span>
    </div>
  );
}

export function ToolOptionsBar({ activeTool, brushSettings, onBrushChange, presets = [] }: Props) {
  const [showPresets, setShowPresets] = useState(false);
  const showBrush = activeTool === 'brush' || activeTool === 'eraser';

  return (
    <div className="h-auto min-h-9 bg-arc-bg-1 border-b border-arc-border-1 shrink-0 flex flex-wrap items-center px-4 gap-6 py-1.5">
      {showBrush ? (
        <>
          {/* Preset picker */}
          <div className="relative">
            <button
              onClick={() => setShowPresets(v => !v)}
              className="text-[0.6rem] text-arc-text-2 border border-arc-border-1 rounded px-2 py-0.5 hover:border-[#67e8f9]/40 hover:text-arc-text-1 transition-colors"
            >
              {brushSettings.presetId ? 'Preset ▾' : 'Preset ▾'}
            </button>
            {showPresets && (
              <BrushPresetPicker
                presets={presets}
                activePresetId={brushSettings.presetId}
                onSelect={p => {
                  try {
                    const parsed = JSON.parse(p.params) as Partial<BrushSettings>;
                    onBrushChange({ ...parsed, presetId: p.preset_id });
                  } catch { onBrushChange({ presetId: p.preset_id }); }
                }}
                onClose={() => setShowPresets(false)}
              />
            )}
          </div>
          <Slider label="Size" value={brushSettings.size} min={1} max={500} unit="px"
            onChange={v => onBrushChange({ size: v })} />
          <Slider label="Opacity" value={brushSettings.opacity} min={0} max={100}
            onChange={v => onBrushChange({ opacity: v })} />
          <Slider label="Hardness" value={brushSettings.hardness} min={0} max={100}
            onChange={v => onBrushChange({ hardness: v })} />
          <Slider label="Flow" value={brushSettings.flow} min={0} max={100}
            onChange={v => onBrushChange({ flow: v })} />
          <Slider label="Aspect" value={Math.round(brushSettings.tipAspect * 100)} min={10} max={100}
            onChange={v => onBrushChange({ tipAspect: v / 100 })} />
          <Slider label="Angle" value={brushSettings.tipAngle} min={0} max={360} unit="°"
            onChange={v => onBrushChange({ tipAngle: v })} />
          <Slider label="Scatter" value={brushSettings.scatter} min={0} max={50} unit="px"
            onChange={v => onBrushChange({ scatter: v })} />
        </>
      ) : activeTool === 'text' ? (
        <Slider label="Size" value={brushSettings.size} min={8} max={500} unit="px"
          onChange={v => onBrushChange({ size: v })} />
      ) : activeTool === 'marquee' || activeTool === 'lasso' ? (
        <div className="flex items-center gap-2 opacity-40 pointer-events-none">
          <span className="text-[0.6rem] text-arc-text-3 uppercase tracking-wide w-14 shrink-0">Feather</span>
          <input type="range" min={0} max={100} value={0} readOnly className="w-24 h-1" />
          <span className="text-[0.6rem] text-arc-text-2 w-8 text-right">0px</span>
        </div>
      ) : (
        <span className="text-[0.6rem] text-arc-text-3">— no options —</span>
      )}
    </div>
  );
}
```

- [ ] **Step 6: Run tests**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx vitest run tests/BrushPresetPicker.test.tsx
```

Expected: 4 passing tests

- [ ] **Step 7: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/chroma-artist-portal/hooks/useEditorState.ts \
        web/chroma-artist-portal/components/editor/ToolOptionsBar.tsx \
        web/chroma-artist-portal/components/editor/BrushPresetPicker.tsx \
        web/chroma-artist-portal/tests/BrushPresetPicker.test.tsx
git commit -m "feat(cma-portal): BrushSettings Phase 2 fields, BrushPresetPicker, ToolOptionsBar Phase 2 sliders"
```

---

### Task 5: ColorPanel — CMYK Mode Tab

**Files:**
- Modify: `web/chroma-artist-portal/components/editor/ColorPanel.tsx`
- Modify: `web/chroma-artist-portal/tests/ColorPanel.test.tsx`

- [ ] **Step 1: Write the failing tests**

Add to `web/chroma-artist-portal/tests/ColorPanel.test.tsx`:

```typescript
import { ColorPanel, hsbToHex, hexToHsb } from '../components/editor/ColorPanel';
// ... existing describe blocks remain ...

describe('ColorPanel CMYK mode', () => {
  const color = { h: 0, s: 100, b: 100, a: 100 }; // pure red

  it('renders HSB tab button', () => {
    render(<ColorPanel color={color} swatches={[]} onChange={vi.fn()} onAddSwatch={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.getByRole('button', { name: /hsb/i })).toBeInTheDocument();
  });

  it('renders CMYK tab button', () => {
    render(<ColorPanel color={color} swatches={[]} onChange={vi.fn()} onAddSwatch={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.getByRole('button', { name: /cmyk/i })).toBeInTheDocument();
  });

  it('switches to CMYK mode and shows C M Y K sliders', async () => {
    render(<ColorPanel color={color} swatches={[]} onChange={vi.fn()} onAddSwatch={vi.fn()} onRemoveSwatch={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /cmyk/i }));
    expect(screen.getByTitle('Cyan')).toBeInTheDocument();
    expect(screen.getByTitle('Magenta')).toBeInTheDocument();
    expect(screen.getByTitle('Yellow')).toBeInTheDocument();
    expect(screen.getByTitle('Key (Black)')).toBeInTheDocument();
  });

  it('CMYK sliders are absent in HSB mode', () => {
    render(<ColorPanel color={color} swatches={[]} onChange={vi.fn()} onAddSwatch={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.queryByTitle('Cyan')).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx vitest run tests/ColorPanel.test.tsx
```

Expected: 4 new failures (existing 6 still pass)

- [ ] **Step 3: Update ColorPanel.tsx to add CMYK tab**

Add `useState` for mode, add CMYK color math, add tab switcher UI. The CMYK panel uses `ColorManager` from chroma-engine for RGB↔CMYK conversion.

In `ColorPanel.tsx`, add after the existing imports:

```typescript
import { useState } from 'react';
import { ColorManager } from '@arc/chroma-engine';
```

Add CMYK conversion helpers after `hexToHsb`:

```typescript
const _colorManager = new ColorManager();

export function hsbToCmyk(h: number, s: number, b: number): [number, number, number, number] {
  const [r, g, blue] = hsbToRgb(h, s, b);
  return Object.values(_colorManager.rgbToCmyk({ r, g, b: blue })) as [number, number, number, number];
}

export function cmykToHsb(c: number, m: number, y: number, k: number): [number, number, number] {
  const { r, g, b } = _colorManager.cmykToRgb({ c, m, y, k });
  return hexToHsb(`#${[r,g,b].map(v => Math.round(v).toString(16).padStart(2,'0')).join('')}`);
}
```

In the `ColorPanel` component function, add before the return:

```typescript
const [mode, setMode] = useState<'hsb' | 'cmyk'>('hsb');
const [c, m, y, k] = hsbToCmyk(h, s, b);
```

Replace the sliders section in the return JSX:

```tsx
{/* Mode tabs */}
<div className="flex border-b border-arc-border-1 mb-1">
  {(['hsb', 'cmyk'] as const).map(tab => (
    <button
      key={tab}
      onClick={() => setMode(tab)}
      className={[
        'flex-1 py-1 text-[0.6rem] uppercase tracking-wide transition-colors',
        mode === tab
          ? 'text-[#67e8f9] border-b-2 border-[#67e8f9]'
          : 'text-arc-text-3 hover:text-arc-text-1',
      ].join(' ')}
    >
      {tab}
    </button>
  ))}
</div>

{/* Sliders */}
<div className="space-y-2">
  {mode === 'hsb' ? (
    <>
      <TrackSlider title="Hue" value={h} min={0} max={360} gradient={hueGrad}
        onChange={v => onChange({ ...color, h: v })} />
      <TrackSlider title="Saturation" value={s} min={0} max={100} gradient={satGrad}
        onChange={v => onChange({ ...color, s: v })} />
      <TrackSlider title="Brightness" value={b} min={0} max={100} gradient={briGrad}
        onChange={v => onChange({ ...color, b: v })} />
      <TrackSlider title="Alpha" value={a} min={0} max={100} gradient={alphaGrad}
        onChange={v => onChange({ ...color, a: v })} />
    </>
  ) : (
    <>
      <TrackSlider title="Cyan" value={c} min={0} max={100}
        gradient="linear-gradient(to right, #ffffff, #00ffff)"
        onChange={v => { const [nh,ns,nb] = cmykToHsb(v, m, y, k); onChange({ ...color, h: nh, s: ns, b: nb }); }} />
      <TrackSlider title="Magenta" value={m} min={0} max={100}
        gradient="linear-gradient(to right, #ffffff, #ff00ff)"
        onChange={v => { const [nh,ns,nb] = cmykToHsb(c, v, y, k); onChange({ ...color, h: nh, s: ns, b: nb }); }} />
      <TrackSlider title="Yellow" value={y} min={0} max={100}
        gradient="linear-gradient(to right, #ffffff, #ffff00)"
        onChange={v => { const [nh,ns,nb] = cmykToHsb(c, m, v, k); onChange({ ...color, h: nh, s: ns, b: nb }); }} />
      <TrackSlider title="Key (Black)" value={k} min={0} max={100}
        gradient="linear-gradient(to right, #ffffff, #000000)"
        onChange={v => { const [nh,ns,nb] = cmykToHsb(c, m, y, v); onChange({ ...color, h: nh, s: ns, b: nb }); }} />
    </>
  )}
</div>
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run tests/ColorPanel.test.tsx
```

Expected: all 10 tests pass (6 existing + 4 new)

- [ ] **Step 5: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/chroma-artist-portal/components/editor/ColorPanel.tsx \
        web/chroma-artist-portal/tests/ColorPanel.test.tsx
git commit -m "feat(cma-portal): CMYK color mode tab with C/M/Y/K sliders in ColorPanel"
```

---

### Task 6: Harmony Generator + Soft-Proof Toggle

**Files:**
- Modify: `web/chroma-artist-portal/components/editor/ColorPanel.tsx`
- Modify: `web/chroma-artist-portal/tests/ColorPanel.test.tsx`

- [ ] **Step 1: Write the failing tests**

Add to `tests/ColorPanel.test.tsx`:

```typescript
import { generateHarmony } from '../components/editor/ColorPanel';

describe('generateHarmony', () => {
  it('complementary returns 2 colors 180° apart', () => {
    const result = generateHarmony(0, 80, 90, 'complementary');
    assert(result.length === 2);
    assert.equal(result[0].h, 0);
    assert.equal(result[1].h, 180);
  });

  it('triadic returns 3 colors 120° apart', () => {
    const result = generateHarmony(0, 80, 90, 'triadic');
    assert(result.length === 3);
    assert.equal(result[1].h, 120);
    assert.equal(result[2].h, 240);
  });

  it('analogous returns 5 colors within ±30°', () => {
    const result = generateHarmony(0, 80, 90, 'analogous');
    assert(result.length === 5);
    result.forEach(c => assert(Math.abs(c.h - 0) <= 60 || c.h >= 330));
  });
});

// Use vitest `it` + `expect` style for the render tests:
describe('ColorPanel harmony UI', () => {
  const color = { h: 0, s: 80, b: 90, a: 100 };

  it('renders harmony section', () => {
    render(<ColorPanel color={color} swatches={[]} onChange={vi.fn()} onAddSwatch={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.getByText(/harmony/i)).toBeInTheDocument();
  });

  it('renders soft proof button', () => {
    render(<ColorPanel color={color} swatches={[]} onChange={vi.fn()} onAddSwatch={vi.fn()} onRemoveSwatch={vi.fn()} isSoftProof={false} onToggleSoftProof={vi.fn()} />);
    expect(screen.getByTitle(/soft.?proof/i)).toBeInTheDocument();
  });
});
```

Note: The `isSoftProof` and `onToggleSoftProof` props are new optional props added in this task.

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx vitest run tests/ColorPanel.test.tsx
```

Expected: 5 new failures

- [ ] **Step 3: Add generateHarmony and update ColorPanel.tsx**

Add to `ColorPanel.tsx` after `cmykToHsb`:

```typescript
export type HarmonyType = 'complementary' | 'analogous' | 'triadic' | 'split-complementary' | 'square';

export function generateHarmony(h: number, s: number, b: number, type: HarmonyType): { h: number; s: number; b: number; a: number }[] {
  const wrap = (deg: number) => ((deg % 360) + 360) % 360;
  const base = { h, s, b, a: 100 };
  switch (type) {
    case 'complementary':
      return [base, { h: wrap(h + 180), s, b, a: 100 }];
    case 'analogous':
      return [-60, -30, 0, 30, 60].map(offset => ({ h: wrap(h + offset), s, b, a: 100 }));
    case 'triadic':
      return [0, 120, 240].map(offset => ({ h: wrap(h + offset), s, b, a: 100 }));
    case 'split-complementary':
      return [base, { h: wrap(h + 150), s, b, a: 100 }, { h: wrap(h + 210), s, b, a: 100 }];
    case 'square':
      return [0, 90, 180, 270].map(offset => ({ h: wrap(h + offset), s, b, a: 100 }));
  }
}
```

Update `ColorPanel` Props interface to add optional props:

```typescript
interface Props {
  color: HsbColor;
  swatches: string[];
  onChange: (c: HsbColor) => void;
  onAddSwatch: () => void;
  onRemoveSwatch: (i: number) => void;
  isSoftProof?: boolean;
  onToggleSoftProof?: () => void;
}
```

Add `harmonyType` state inside `ColorPanel`:

```typescript
const [harmonyType, setHarmonyType] = useState<HarmonyType>('complementary');
const harmonyColors = generateHarmony(h, s, b, harmonyType);
```

Add harmony UI and soft-proof toggle before the closing `</div>` of the swatches section:

```tsx
{/* Harmony */}
<div>
  <div className="flex items-center justify-between mb-1.5">
    <p className="text-[0.6rem] text-arc-text-3 uppercase tracking-wide">Harmony</p>
    <select
      value={harmonyType}
      onChange={e => setHarmonyType(e.target.value as HarmonyType)}
      className="text-[0.55rem] bg-arc-bg-2 border border-arc-border-1 rounded px-1 py-0.5 text-arc-text-2 focus:outline-none"
    >
      {(['complementary','analogous','triadic','split-complementary','square'] as HarmonyType[]).map(t => (
        <option key={t} value={t}>{t}</option>
      ))}
    </select>
  </div>
  <div className="flex gap-1">
    {harmonyColors.map((c, i) => (
      <button
        key={i}
        title={hsbToHex(c.h, c.s, c.b)}
        onClick={() => onChange({ ...color, h: c.h, s: c.s, b: c.b })}
        className="flex-1 h-5 rounded border border-arc-border-1 hover:scale-105 transition-transform"
        style={{ background: hsbToHex(c.h, c.s, c.b) }}
      />
    ))}
  </div>
</div>

{/* Soft Proof */}
{onToggleSoftProof !== undefined && (
  <button
    title="Soft Proof"
    onClick={onToggleSoftProof}
    className={[
      'w-full py-1 text-[0.6rem] rounded border transition-colors',
      isSoftProof
        ? 'border-[#67e8f9]/60 text-[#67e8f9] bg-[#67e8f9]/10'
        : 'border-arc-border-1 text-arc-text-3 hover:text-arc-text-1',
    ].join(' ')}
  >
    Soft Proof {isSoftProof ? 'ON' : 'OFF'}
  </button>
)}
```

- [ ] **Step 4: Run all ColorPanel tests**

```bash
npx vitest run tests/ColorPanel.test.tsx
```

Expected: all 15 tests pass

- [ ] **Step 5: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/chroma-artist-portal/components/editor/ColorPanel.tsx \
        web/chroma-artist-portal/tests/ColorPanel.test.tsx
git commit -m "feat(cma-portal): harmony generator, soft-proof toggle in ColorPanel"
```

---

### Task 7: Palette Groups Frontend — PaletteGroupsPanel

**Files:**
- Create: `web/chroma-artist-portal/components/editor/PaletteGroupsPanel.tsx`
- Create: `web/chroma-artist-portal/tests/PaletteGroupsPanel.test.tsx`

- [ ] **Step 1: Write the failing test**

```typescript
// web/chroma-artist-portal/tests/PaletteGroupsPanel.test.tsx
/// <reference types="@testing-library/jest-dom" />
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PaletteGroupsPanel } from '../components/editor/PaletteGroupsPanel';

const MOCK_GROUPS = [
  {
    group_id: 'pg_1',
    name: 'Warm Tones',
    swatches: [
      { swatch_id: 'sw_1', hex: '#ff6600', name: 'Orange', sort_order: 0 },
      { swatch_id: 'sw_2', hex: '#ff0000', name: 'Red', sort_order: 1 },
    ],
  },
  {
    group_id: 'pg_2',
    name: 'Cool Tones',
    swatches: [
      { swatch_id: 'sw_3', hex: '#0066ff', name: 'Blue', sort_order: 0 },
    ],
  },
];

describe('PaletteGroupsPanel', () => {
  it('renders group names', () => {
    render(<PaletteGroupsPanel groups={MOCK_GROUPS} onSelectColor={vi.fn()} onAddGroup={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.getByText('Warm Tones')).toBeInTheDocument();
    expect(screen.getByText('Cool Tones')).toBeInTheDocument();
  });

  it('renders swatches for each group', () => {
    render(<PaletteGroupsPanel groups={MOCK_GROUPS} onSelectColor={vi.fn()} onAddGroup={vi.fn()} onRemoveSwatch={vi.fn()} />);
    // Each swatch has title = its hex value
    expect(screen.getByTitle('#ff6600')).toBeInTheDocument();
    expect(screen.getByTitle('#0066ff')).toBeInTheDocument();
  });

  it('calls onSelectColor with hex when swatch clicked', () => {
    const onSelectColor = vi.fn();
    render(<PaletteGroupsPanel groups={MOCK_GROUPS} onSelectColor={onSelectColor} onAddGroup={vi.fn()} onRemoveSwatch={vi.fn()} />);
    fireEvent.click(screen.getByTitle('#ff6600'));
    expect(onSelectColor).toHaveBeenCalledWith('#ff6600');
  });

  it('renders Add Group button', () => {
    render(<PaletteGroupsPanel groups={MOCK_GROUPS} onSelectColor={vi.fn()} onAddGroup={vi.fn()} onRemoveSwatch={vi.fn()} />);
    expect(screen.getByTitle('New palette group')).toBeInTheDocument();
  });

  it('calls onAddGroup when Add Group is clicked', () => {
    const onAddGroup = vi.fn();
    render(<PaletteGroupsPanel groups={MOCK_GROUPS} onSelectColor={vi.fn()} onAddGroup={onAddGroup} onRemoveSwatch={vi.fn()} />);
    fireEvent.click(screen.getByTitle('New palette group'));
    expect(onAddGroup).toHaveBeenCalledOnce();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx vitest run tests/PaletteGroupsPanel.test.tsx
```

Expected: FAIL — component not found

- [ ] **Step 3: Create PaletteGroupsPanel.tsx**

```typescript
// web/chroma-artist-portal/components/editor/PaletteGroupsPanel.tsx
'use client';
import { useState } from 'react';

export interface PaletteSwatchItem {
  swatch_id: string;
  hex: string;
  name: string | null;
  sort_order: number;
}

export interface PaletteGroupItem {
  group_id: string;
  name: string;
  swatches: PaletteSwatchItem[];
}

interface Props {
  groups: PaletteGroupItem[];
  onSelectColor: (hex: string) => void;
  onAddGroup: () => void;
  onRemoveSwatch: (groupId: string, swatchId: string) => void;
}

export function PaletteGroupsPanel({ groups, onSelectColor, onAddGroup, onRemoveSwatch }: Props) {
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(groups.map(g => g.group_id)));

  const toggleGroup = (id: string) => {
    setOpenGroups(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between px-1 mb-1">
        <p className="text-[0.6rem] text-arc-text-3 uppercase tracking-wide">Palettes</p>
        <button
          title="New palette group"
          onClick={onAddGroup}
          className="w-5 h-5 rounded border border-dashed border-arc-border-2 flex items-center justify-center text-arc-text-3 hover:text-arc-text-1 hover:border-arc-border-1 text-xs transition-colors"
        >
          +
        </button>
      </div>

      {groups.map(group => (
        <div key={group.group_id}>
          <button
            onClick={() => toggleGroup(group.group_id)}
            className="w-full flex items-center gap-1 px-1 py-0.5 text-[0.65rem] text-arc-text-2 hover:text-arc-text-1 transition-colors"
          >
            <span className="text-[0.5rem]">{openGroups.has(group.group_id) ? '▾' : '▸'}</span>
            {group.name}
          </button>

          {openGroups.has(group.group_id) && (
            <div className="flex flex-wrap gap-1.5 px-2 pb-1.5">
              {group.swatches.map(sw => (
                <button
                  key={sw.swatch_id}
                  title={sw.hex}
                  onClick={() => onSelectColor(sw.hex)}
                  onContextMenu={e => { e.preventDefault(); onRemoveSwatch(group.group_id, sw.swatch_id); }}
                  className="w-5 h-5 rounded border border-arc-border-1 hover:scale-110 transition-transform"
                  style={{ background: sw.hex }}
                />
              ))}
            </div>
          )}
        </div>
      ))}

      {groups.length === 0 && (
        <p className="text-[0.6rem] text-arc-text-3 px-2 py-2 text-center">
          No palette groups yet.
        </p>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run tests/PaletteGroupsPanel.test.tsx
```

Expected: 5 passing tests

- [ ] **Step 5: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/chroma-artist-portal/components/editor/PaletteGroupsPanel.tsx \
        web/chroma-artist-portal/tests/PaletteGroupsPanel.test.tsx
git commit -m "feat(cma-portal): PaletteGroupsPanel component with accordion groups and swatch selection"
```

---

### Task 8: Gradient Tool — GradientEditor + Rasterizer

**Files:**
- Create: `web/chroma-artist-portal/components/editor/GradientEditor.tsx`
- Create: `web/chroma-artist-portal/tests/GradientEditor.test.tsx`

The gradient tool renders a linear gradient to a `Uint8Array` that can be passed to `BrushEngine.restoreSnapshot()`. GPU rendering is not required — CPU pixel fill is sufficient for Phase 2.

- [ ] **Step 1: Write the failing test**

```typescript
// web/chroma-artist-portal/tests/GradientEditor.test.tsx
/// <reference types="@testing-library/jest-dom" />
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { GradientEditor, rasterizeGradient } from '../components/editor/GradientEditor';

describe('rasterizeGradient', () => {
  it('returns a Uint8Array of correct size', () => {
    const result = rasterizeGradient({
      width: 4, height: 4,
      startX: 0, startY: 0,
      endX: 4, endY: 0,
      colorA: [255, 0, 0, 255],
      colorB: [0, 0, 255, 255],
    });
    expect(result).toBeInstanceOf(Uint8Array);
    expect(result.length).toBe(4 * 4 * 4);
  });

  it('first column is colorA for horizontal gradient', () => {
    const result = rasterizeGradient({
      width: 10, height: 1,
      startX: 0, startY: 0,
      endX: 10, endY: 0,
      colorA: [255, 0, 0, 255],
      colorB: [0, 255, 0, 255],
    });
    // First pixel (leftmost) should be near red
    expect(result[0]).toBe(255); // R
    expect(result[1]).toBe(0);   // G
  });

  it('last column is colorB for horizontal gradient', () => {
    const result = rasterizeGradient({
      width: 10, height: 1,
      startX: 0, startY: 0,
      endX: 10, endY: 0,
      colorA: [255, 0, 0, 255],
      colorB: [0, 255, 0, 255],
    });
    // Last pixel
    const lastIdx = (10 - 1) * 4;
    expect(result[lastIdx]).toBe(0);    // R near 0
    expect(result[lastIdx + 1]).toBe(255); // G near 255
  });
});

describe('GradientEditor', () => {
  it('renders color stop inputs', () => {
    render(<GradientEditor width={100} height={100} onRasterize={vi.fn()} />);
    expect(screen.getAllByTitle(/color stop/i).length).toBeGreaterThanOrEqual(2);
  });

  it('renders Apply button', () => {
    render(<GradientEditor width={100} height={100} onRasterize={vi.fn()} />);
    expect(screen.getByRole('button', { name: /apply/i })).toBeInTheDocument();
  });

  it('calls onRasterize with pixel data when Apply clicked', () => {
    const onRasterize = vi.fn();
    render(<GradientEditor width={4} height={4} onRasterize={onRasterize} />);
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    expect(onRasterize).toHaveBeenCalledOnce();
    const [pixels] = onRasterize.mock.calls[0];
    expect(pixels).toBeInstanceOf(Uint8Array);
    expect(pixels.length).toBe(4 * 4 * 4);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx vitest run tests/GradientEditor.test.tsx
```

Expected: FAIL — `GradientEditor` not found

- [ ] **Step 3: Create GradientEditor.tsx**

```typescript
// web/chroma-artist-portal/components/editor/GradientEditor.tsx
'use client';
import { useState } from 'react';

export interface GradientParams {
  width: number;
  height: number;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  colorA: [number, number, number, number]; // RGBA 0–255
  colorB: [number, number, number, number];
}

export function rasterizeGradient(params: GradientParams): Uint8Array {
  const { width, height, startX, startY, endX, endY, colorA, colorB } = params;
  const pixels = new Uint8Array(width * height * 4);

  const dx = endX - startX;
  const dy = endY - startY;
  const lenSq = dx * dx + dy * dy;

  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      let t = 0;
      if (lenSq > 0) {
        const proj = ((px - startX) * dx + (py - startY) * dy) / lenSq;
        t = Math.max(0, Math.min(1, proj));
      }
      const idx = (py * width + px) * 4;
      pixels[idx]     = Math.round(colorA[0] + (colorB[0] - colorA[0]) * t);
      pixels[idx + 1] = Math.round(colorA[1] + (colorB[1] - colorA[1]) * t);
      pixels[idx + 2] = Math.round(colorA[2] + (colorB[2] - colorA[2]) * t);
      pixels[idx + 3] = Math.round(colorA[3] + (colorB[3] - colorA[3]) * t);
    }
  }
  return pixels;
}

function hexToRgba(hex: string): [number, number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return [r, g, b, 255];
}

interface Props {
  width: number;
  height: number;
  onRasterize: (pixels: Uint8Array) => void;
}

export function GradientEditor({ width, height, onRasterize }: Props) {
  const [colorA, setColorA] = useState('#000000');
  const [colorB, setColorB] = useState('#ffffff');
  const [angle, setAngle] = useState(0); // 0 = left→right

  const handleApply = () => {
    const rad = (angle * Math.PI) / 180;
    const cx = width / 2, cy = height / 2;
    const halfLen = Math.sqrt(width * width + height * height) / 2;
    const startX = cx - Math.cos(rad) * halfLen;
    const startY = cy - Math.sin(rad) * halfLen;
    const endX   = cx + Math.cos(rad) * halfLen;
    const endY   = cy + Math.sin(rad) * halfLen;

    const pixels = rasterizeGradient({
      width, height, startX, startY, endX, endY,
      colorA: hexToRgba(colorA),
      colorB: hexToRgba(colorB),
    });
    onRasterize(pixels);
  };

  return (
    <div className="p-3 space-y-3">
      <div className="flex items-center gap-3">
        <label className="flex flex-col items-center gap-1">
          <span className="text-[0.55rem] text-arc-text-3 uppercase">Start</span>
          <input
            type="color"
            title="Color stop A"
            value={colorA}
            onChange={e => setColorA(e.target.value)}
            className="w-8 h-8 rounded border border-arc-border-1 cursor-pointer"
          />
        </label>

        {/* Preview bar */}
        <div
          className="flex-1 h-8 rounded border border-arc-border-1"
          style={{ background: `linear-gradient(${angle}deg, ${colorA}, ${colorB})` }}
        />

        <label className="flex flex-col items-center gap-1">
          <span className="text-[0.55rem] text-arc-text-3 uppercase">End</span>
          <input
            type="color"
            title="Color stop B"
            value={colorB}
            onChange={e => setColorB(e.target.value)}
            className="w-8 h-8 rounded border border-arc-border-1 cursor-pointer"
          />
        </label>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-[0.6rem] text-arc-text-3 uppercase tracking-wide w-12 shrink-0">Angle</span>
        <input
          type="range" min={0} max={360} value={angle}
          onChange={e => setAngle(Number(e.target.value))}
          className="flex-1 accent-[#67e8f9] h-1"
        />
        <span className="text-[0.6rem] text-arc-text-2 w-8 text-right">{angle}°</span>
      </div>

      <button
        onClick={handleApply}
        className="w-full py-1.5 text-[0.7rem] text-arc-text-1 bg-[#67e8f9]/10 border border-[#67e8f9]/30 rounded hover:bg-[#67e8f9]/20 transition-colors"
      >
        Apply Gradient
      </button>
    </div>
  );
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run tests/GradientEditor.test.tsx
```

Expected: 6 passing tests

- [ ] **Step 5: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/chroma-artist-portal/components/editor/GradientEditor.tsx \
        web/chroma-artist-portal/tests/GradientEditor.test.tsx
git commit -m "feat(cma-portal): GradientEditor component with CPU rasterizer"
```

---

### Task 9: Texture Layer UI — TexturePicker Modal + LayersPanel Button

**Files:**
- Create: `web/chroma-artist-portal/components/editor/TexturePicker.tsx`
- Create: `web/chroma-artist-portal/tests/TexturePicker.test.tsx`
- Modify: `web/chroma-artist-portal/components/editor/LayersPanel.tsx`

- [ ] **Step 1: Write the failing test**

```typescript
// web/chroma-artist-portal/tests/TexturePicker.test.tsx
/// <reference types="@testing-library/jest-dom" />
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TexturePicker } from '../components/editor/TexturePicker';

const MOCK_TEXTURES = [
  { asset_id: 'ta_1', name: 'Rough Paper', category: 'paper', file_path: 'builtin/textures/rough_paper.png' },
  { asset_id: 'ta_2', name: 'Coarse Canvas', category: 'canvas', file_path: 'builtin/textures/canvas_coarse.png' },
  { asset_id: 'ta_3', name: 'Linen', category: 'fabric', file_path: 'builtin/textures/linen.png' },
];

describe('TexturePicker', () => {
  it('renders texture names', () => {
    render(<TexturePicker textures={MOCK_TEXTURES} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('Rough Paper')).toBeInTheDocument();
    expect(screen.getByText('Coarse Canvas')).toBeInTheDocument();
  });

  it('groups textures by category', () => {
    render(<TexturePicker textures={MOCK_TEXTURES} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('paper')).toBeInTheDocument();
    expect(screen.getByText('canvas')).toBeInTheDocument();
  });

  it('calls onSelect with asset when texture clicked', () => {
    const onSelect = vi.fn();
    render(<TexturePicker textures={MOCK_TEXTURES} onSelect={onSelect} onClose={vi.fn()} />);
    fireEvent.click(screen.getByText('Rough Paper'));
    expect(onSelect).toHaveBeenCalledWith(MOCK_TEXTURES[0]);
  });

  it('renders close button', () => {
    render(<TexturePicker textures={MOCK_TEXTURES} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByTitle('Close')).toBeInTheDocument();
  });

  it('calls onClose when close button clicked', () => {
    const onClose = vi.fn();
    render(<TexturePicker textures={MOCK_TEXTURES} onSelect={vi.fn()} onClose={onClose} />);
    fireEvent.click(screen.getByTitle('Close'));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx vitest run tests/TexturePicker.test.tsx
```

Expected: FAIL — `TexturePicker` not found

- [ ] **Step 3: Create TexturePicker.tsx**

```typescript
// web/chroma-artist-portal/components/editor/TexturePicker.tsx
'use client';

export interface TextureAssetItem {
  asset_id: string;
  name: string;
  category: string;
  file_path: string;
}

interface Props {
  textures: TextureAssetItem[];
  onSelect: (asset: TextureAssetItem) => void;
  onClose: () => void;
}

export function TexturePicker({ textures, onSelect, onClose }: Props) {
  const byCategory = textures.reduce<Record<string, TextureAssetItem[]>>((acc, t) => {
    if (!acc[t.category]) acc[t.category] = [];
    acc[t.category].push(t);
    return acc;
  }, {});

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-arc-bg-1 border border-arc-border-1 rounded-lg shadow-2xl w-80 max-h-[70vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-arc-border-1 shrink-0">
          <h3 className="text-sm font-medium text-arc-text-1">Choose Texture</h3>
          <button
            title="Close"
            onClick={onClose}
            className="text-arc-text-3 hover:text-arc-text-1 transition-colors text-lg leading-none"
          >
            ×
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-2 space-y-3">
          {Object.entries(byCategory).map(([category, items]) => (
            <div key={category}>
              <p className="text-[0.55rem] text-arc-text-3 uppercase tracking-widest px-1 pb-1">
                {category}
              </p>
              <div className="space-y-0.5">
                {items.map(t => (
                  <button
                    key={t.asset_id}
                    onClick={() => { onSelect(t); onClose(); }}
                    className="w-full text-left px-3 py-2 text-xs text-arc-text-1 rounded hover:bg-arc-bg-2 transition-colors flex items-center gap-2"
                  >
                    <div className="w-8 h-8 bg-arc-bg-2 rounded border border-arc-border-1 shrink-0" />
                    {t.name}
                  </button>
                ))}
              </div>
            </div>
          ))}

          {textures.length === 0 && (
            <p className="text-xs text-arc-text-3 text-center py-4">No textures available.</p>
          )}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run tests/TexturePicker.test.tsx
```

Expected: 5 passing tests

- [ ] **Step 5: Add "Add Texture Layer" button to LayersPanel.tsx**

Read `LayersPanel.tsx` in full first. Then add the following to the `Props` interface and render:

In the `Props` interface, add:
```typescript
onAddTextureLayer?: () => void;
```

In the render, find the existing "Add layer" button (the `+` button). Just after or below it, add:
```tsx
{onAddTextureLayer && (
  <button
    title="Add texture layer"
    onClick={onAddTextureLayer}
    className="text-[0.55rem] text-arc-text-3 hover:text-arc-text-1 border border-arc-border-1 rounded px-1.5 py-0.5 transition-colors"
  >
    + Texture
  </button>
)}
```

- [ ] **Step 6: Run all portal tests**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx vitest run
```

Expected: all tests pass (existing + new)

- [ ] **Step 7: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/chroma-artist-portal/components/editor/TexturePicker.tsx \
        web/chroma-artist-portal/components/editor/LayersPanel.tsx \
        web/chroma-artist-portal/tests/TexturePicker.test.tsx
git commit -m "feat(cma-portal): TexturePicker modal, Add Texture Layer button in LayersPanel (Phase 2 Task 9)"
```

---

## Self-Review

**Spec coverage check:**

| Spec Item | Task |
|---|---|
| Brush tip shapes (ellipse, circle) | Task 3 — GLSL `u_tipAspect`, `u_tipAngle` |
| Grain texture sampling | Task 3 — `u_grain`, `u_grainDepth`, `u_grainScale` |
| Brush presets DB + seeded builtins | Task 1 — migrations 452, 453, service |
| Brush preset REST API | Task 1 — routes |
| CMYK color sliders | Task 5 — ColorPanel CMYK tab |
| Soft-proof toggle | Task 6 — `onToggleSoftProof` prop + button |
| Harmony generator | Task 6 — `generateHarmony()` + UI |
| Palette groups DB | Task 2 — migration 454, service |
| Palette groups REST API | Task 2 — routes |
| Palette groups frontend | Task 7 — PaletteGroupsPanel |
| Gradient tool rasterizer | Task 8 — `rasterizeGradient()` |
| Gradient editor UI | Task 8 — GradientEditor |
| Texture layer picker UI | Task 9 — TexturePicker + LayersPanel button |
| BrushSettings Phase 2 fields | Task 4 — useEditorState |
| BrushPresetPicker UI | Task 4 — component |
| `gradient` tool type | Task 4 — Tool union |

**Placeholder scan:** None found — every step has actual code.

**Type consistency:**
- `BrushDabParams` defined in Task 3 and imported in callers
- `PresetItem` defined in `BrushPresetPicker.tsx` and used in `ToolOptionsBar.tsx`
- `PaletteGroupItem` / `PaletteSwatchItem` defined in `PaletteGroupsPanel.tsx`
- `TextureAssetItem` defined in `TexturePicker.tsx`
- `BrushSettings.presetId` added in Task 4, referenced in Task 4 ToolOptionsBar
- `softProof` / `setSoftProof` added to `useEditorState` in Task 4, consumed by `ColorPanel` via `isSoftProof`/`onToggleSoftProof` props in Task 6
