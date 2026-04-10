# CMA Phase 1 — Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lay the schema, engine architecture, and color model that Phases 2–4 build on — 5 migrations, 4 new engine files, updated services, and 5 new backend routes. No artist-visible UI changes; all existing raster functionality unchanged.

**Architecture:** SQLite migrations add `layer_type` + type-specific columns to `cma_layers`, color profile to `cma_documents`, and three new asset tables. Four new engine classes (`ColorManager`, `VectorRenderer`, `TextureLayerRenderer`, `AdjustmentRenderer`) are added to `@arc/chroma-engine` and `LayerManager` gains a `layerType` field on `LayerMeta`. A new `CmaAssetService` + route file handles texture/ICC asset CRUD.

**Tech Stack:** TypeScript, better-sqlite3, Fastify 5, Vitest (engine tests), node:test (backend tests), WebGL2, Canvas2D

---

## File Map

### Created
- `db/migrations/446_cma_layers_type.sql`
- `db/migrations/447_cma_documents_color_profile.sql`
- `db/migrations/448_cma_texture_assets.sql`
- `db/migrations/449_cma_brush_presets.sql`
- `db/migrations/450_cma_font_assets.sql`
- `src/services/cmaAssetService.ts`
- `src/routes/chromaMasterArtistAssets.ts`
- `web/chroma-engine/src/ColorManager.ts`
- `web/chroma-engine/src/VectorRenderer.ts`
- `web/chroma-engine/src/TextureLayerRenderer.ts`
- `web/chroma-engine/src/AdjustmentRenderer.ts`
- `web/chroma-engine/src/shaders/adjustments.glsl.ts`
- `web/chroma-engine/tests/ColorManager.test.ts`
- `web/chroma-engine/tests/VectorRenderer.test.ts`
- `web/chroma-engine/tests/AdjustmentRenderer.test.ts`
- `tests/services/cmaAssetService.test.ts`
- `tests/routes/chromaMasterArtistAssets.test.ts`

### Modified
- `src/services/cmaLayerService.ts` — extend `LayerRow` + `upsertLayer` for new columns
- `src/services/cmaDocumentService.ts` — extend `createDocument` + `updateDocument` for color profile
- `src/server.ts` — register new asset route plugin
- `web/chroma-engine/src/LayerManager.ts` — add `layerType` to `LayerMeta`/`LayerState`
- `web/chroma-engine/src/index.ts` — export new classes

---

## Task 1: Database Migrations

**Files:**
- Create: `db/migrations/446_cma_layers_type.sql`
- Create: `db/migrations/447_cma_documents_color_profile.sql`
- Create: `db/migrations/448_cma_texture_assets.sql`
- Create: `db/migrations/449_cma_brush_presets.sql`
- Create: `db/migrations/450_cma_font_assets.sql`

- [ ] **Step 1.1: Write migration 446 — cma_layers type columns**

```sql
-- db/migrations/446_cma_layers_type.sql
-- Adds layer_type system and all type-specific columns to cma_layers.
-- All new columns default to backward-compatible values so existing raster rows are unaffected.

ALTER TABLE cma_layers ADD COLUMN layer_type TEXT NOT NULL DEFAULT 'raster';
ALTER TABLE cma_layers ADD COLUMN vector_objects JSON DEFAULT NULL;
ALTER TABLE cma_layers ADD COLUMN texture_asset_id TEXT DEFAULT NULL;
ALTER TABLE cma_layers ADD COLUMN texture_scale REAL NOT NULL DEFAULT 1.0;
ALTER TABLE cma_layers ADD COLUMN texture_offset_x REAL NOT NULL DEFAULT 0;
ALTER TABLE cma_layers ADD COLUMN texture_offset_y REAL NOT NULL DEFAULT 0;
ALTER TABLE cma_layers ADD COLUMN adjustment_type TEXT DEFAULT NULL;
ALTER TABLE cma_layers ADD COLUMN adjustment_params JSON DEFAULT NULL;
ALTER TABLE cma_layers ADD COLUMN animation_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cma_layers ADD COLUMN animation_timeline JSON DEFAULT NULL;
```

- [ ] **Step 1.2: Write migration 447 — cma_documents color profile**

```sql
-- db/migrations/447_cma_documents_color_profile.sql
-- Adds ICC color profile tracking to documents so CMA and CMS match color literally.

ALTER TABLE cma_documents ADD COLUMN color_profile TEXT NOT NULL DEFAULT 'sRGB';
ALTER TABLE cma_documents ADD COLUMN color_profile_icc_path TEXT DEFAULT NULL;
```

- [ ] **Step 1.3: Write migration 448 — cma_texture_assets table**

```sql
-- db/migrations/448_cma_texture_assets.sql
-- Asset registry for both texture layers (paper/canvas/fabric/aged/stone)
-- and brush grain textures (grain category). Shared table, separate categories.

CREATE TABLE IF NOT EXISTS cma_texture_assets (
  asset_id   TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  category   TEXT NOT NULL CHECK(category IN ('paper','canvas','fabric','aged','stone','grain')),
  file_path  TEXT NOT NULL,
  is_builtin INTEGER NOT NULL DEFAULT 1,
  owner_person_id TEXT DEFAULT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_cma_texture_assets_category
  ON cma_texture_assets (category);
```

- [ ] **Step 1.4: Write migration 449 — cma_brush_presets scaffold**

```sql
-- db/migrations/449_cma_brush_presets.sql
-- Scaffold for Phase 2 brush preset system. Created in Phase 1 so the
-- grain_asset_id FK can reference cma_texture_assets immediately.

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
```

- [ ] **Step 1.5: Write migration 450 — cma_font_assets scaffold**

```sql
-- db/migrations/450_cma_font_assets.sql
-- Scaffold for Phase 3 font system. google_fonts_id is populated when an
-- artist imports a font via the Google Fonts API key (set in Settings).

CREATE TABLE IF NOT EXISTS cma_font_assets (
  font_id         TEXT PRIMARY KEY,
  family          TEXT NOT NULL,
  style           TEXT NOT NULL,
  category        TEXT NOT NULL CHECK(category IN ('display','serif','sans','script','vintage','decorative','monospace')),
  file_path       TEXT NOT NULL,
  is_builtin      INTEGER NOT NULL DEFAULT 1,
  google_fonts_id TEXT DEFAULT NULL,
  owner_person_id TEXT DEFAULT NULL,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_cma_font_assets_category
  ON cma_font_assets (category);
```

- [ ] **Step 1.6: Verify migrations apply cleanly against the dev database**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
NODE_ENV=test node -e "
const Database = require('better-sqlite3');
const fs = require('fs');
const db = new Database(':memory:');
// Run existing migrations first (simplified — just check 446-450 apply without error)
['446','447','448','449','450'].forEach(n => {
  const files = fs.readdirSync('db/migrations').filter(f => f.startsWith(n));
  files.forEach(f => {
    const sql = fs.readFileSync('db/migrations/' + f, 'utf8');
    try { db.exec(sql); console.log('OK:', f); }
    catch(e) { console.error('FAIL:', f, e.message); process.exit(1); }
  });
});
console.log('All new migrations OK');
"
```

Expected: `OK: 446_cma_layers_type.sql` ... `All new migrations OK`

- [ ] **Step 1.7: Commit migrations**

```bash
git add db/migrations/446_cma_layers_type.sql \
        db/migrations/447_cma_documents_color_profile.sql \
        db/migrations/448_cma_texture_assets.sql \
        db/migrations/449_cma_brush_presets.sql \
        db/migrations/450_cma_font_assets.sql
git commit -m "feat(cma): migrations 446-450 — layer types, color profile, asset tables"
```

---

## Task 2: Update LayerRow and CmaLayerService

**Files:**
- Modify: `src/services/cmaLayerService.ts`
- Create: `tests/services/cmaLayerService_phase1.test.ts`

- [ ] **Step 2.1: Write the failing test**

```typescript
// tests/services/cmaLayerService_phase1.test.ts
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { CmaLayerService } from '../../src/services/cmaLayerService.js';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

function buildTestDb() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = OFF');
  // Run all CMA-related migrations in order
  const migDir = join(process.cwd(), 'db/migrations');
  const files = readdirSync(migDir)
    .filter(f => f.match(/^4[34]\d_cma/) || f.match(/^44[0-9]_cma/) || f.match(/^4[45]\d_cma/))
    .sort();
  for (const f of files) {
    db.exec(readFileSync(join(migDir, f), 'utf8'));
  }
  return db;
}

describe('CmaLayerService — Phase 1 layer_type fields', () => {
  let db: ReturnType<typeof buildTestDb>;
  let svc: CmaLayerService;

  before(() => {
    db = buildTestDb();
    svc = new CmaLayerService(db);
    // Insert a parent document so FK constraints don't fire
    db.prepare(`INSERT INTO cma_documents (doc_id, title, owner_person_id, canvas_width_px, canvas_height_px, canvas_dpi, status, created_at, updated_at)
      VALUES ('doc1','Test','person1',3000,3000,300,'active', datetime('now'), datetime('now'))`).run();
  });

  after(() => db.close());

  it('upserts a raster layer (default type)', () => {
    const row = svc.upsertLayer({ layer_id: 'lyr1', doc_id: 'doc1' });
    assert.equal(row.layer_type, 'raster');
    assert.equal(row.animation_enabled, 0);
    assert.equal(row.animation_timeline, null);
  });

  it('upserts a vector layer with vector_objects JSON', () => {
    const objects = JSON.stringify([{ id: 'obj1', type: 'rect', x: 0, y: 0 }]);
    const row = svc.upsertLayer({
      layer_id: 'lyr2', doc_id: 'doc1',
      layer_type: 'vector',
      vector_objects: objects,
    });
    assert.equal(row.layer_type, 'vector');
    assert.equal(row.vector_objects, objects);
  });

  it('upserts a texture layer with asset config', () => {
    const row = svc.upsertLayer({
      layer_id: 'lyr3', doc_id: 'doc1',
      layer_type: 'texture',
      texture_asset_id: 'asset-canvas-weave',
      texture_scale: 2.0,
      texture_offset_x: 0.1,
      texture_offset_y: 0.2,
    });
    assert.equal(row.layer_type, 'texture');
    assert.equal(row.texture_asset_id, 'asset-canvas-weave');
    assert.equal(row.texture_scale, 2.0);
  });

  it('upserts an adjustment layer with type + params', () => {
    const params = JSON.stringify({ blackPoint: 0, whitePoint: 255, gamma: 1.0 });
    const row = svc.upsertLayer({
      layer_id: 'lyr4', doc_id: 'doc1',
      layer_type: 'adjustment',
      adjustment_type: 'levels',
      adjustment_params: params,
    });
    assert.equal(row.layer_type, 'adjustment');
    assert.equal(row.adjustment_type, 'levels');
    assert.equal(row.adjustment_params, params);
  });

  it('sets animation_enabled and animation_timeline', () => {
    const timeline = JSON.stringify({ duration_ms: 8000, loop: true, keyframes: [] });
    const row = svc.upsertLayer({
      layer_id: 'lyr5', doc_id: 'doc1',
      animation_enabled: 1,
      animation_timeline: timeline,
    });
    assert.equal(row.animation_enabled, 1);
    assert.equal(row.animation_timeline, timeline);
  });
});
```

- [ ] **Step 2.2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
NODE_ENV=test node --test tests/services/cmaLayerService_phase1.test.ts 2>&1 | head -30
```

Expected: FAIL — `upsertLayer` doesn't accept `layer_type` yet.

- [ ] **Step 2.3: Update `LayerRow` and `upsertLayer` in `cmaLayerService.ts`**

Replace the full file content:

```typescript
// src/services/cmaLayerService.ts
import type Database from 'better-sqlite3';

export type LayerType = 'raster' | 'vector' | 'texture' | 'adjustment';

export interface LayerRow {
  layer_id: string;
  doc_id: string;
  name: string;
  opacity: number;
  blend_mode: string;
  visible: number;
  sort_order: number;
  layer_type: LayerType;
  vector_objects: string | null;
  texture_asset_id: string | null;
  texture_scale: number;
  texture_offset_x: number;
  texture_offset_y: number;
  adjustment_type: string | null;
  adjustment_params: string | null;
  animation_enabled: number;
  animation_timeline: string | null;
  created_at: string;
  updated_at: string;
}

export class CmaLayerService {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  upsertLayer(input: {
    layer_id: string;
    doc_id: string;
    name?: string;
    opacity?: number;
    blend_mode?: string;
    visible?: number;
    sort_order?: number;
    layer_type?: LayerType;
    vector_objects?: string | null;
    texture_asset_id?: string | null;
    texture_scale?: number;
    texture_offset_x?: number;
    texture_offset_y?: number;
    adjustment_type?: string | null;
    adjustment_params?: string | null;
    animation_enabled?: number;
    animation_timeline?: string | null;
  }): LayerRow {
    this.db.prepare(`
      INSERT INTO cma_layers (
        layer_id, doc_id, name, opacity, blend_mode, visible, sort_order,
        layer_type, vector_objects,
        texture_asset_id, texture_scale, texture_offset_x, texture_offset_y,
        adjustment_type, adjustment_params,
        animation_enabled, animation_timeline
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (layer_id) DO UPDATE SET
        name             = excluded.name,
        opacity          = excluded.opacity,
        blend_mode       = excluded.blend_mode,
        visible          = excluded.visible,
        sort_order       = excluded.sort_order,
        layer_type       = excluded.layer_type,
        vector_objects   = excluded.vector_objects,
        texture_asset_id = excluded.texture_asset_id,
        texture_scale    = excluded.texture_scale,
        texture_offset_x = excluded.texture_offset_x,
        texture_offset_y = excluded.texture_offset_y,
        adjustment_type  = excluded.adjustment_type,
        adjustment_params= excluded.adjustment_params,
        animation_enabled= excluded.animation_enabled,
        animation_timeline= excluded.animation_timeline,
        updated_at       = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    `).run(
      input.layer_id,
      input.doc_id,
      input.name ?? 'Layer',
      input.opacity ?? 100,
      input.blend_mode ?? 'normal',
      input.visible ?? 1,
      input.sort_order ?? 0,
      input.layer_type ?? 'raster',
      input.vector_objects ?? null,
      input.texture_asset_id ?? null,
      input.texture_scale ?? 1.0,
      input.texture_offset_x ?? 0,
      input.texture_offset_y ?? 0,
      input.adjustment_type ?? null,
      input.adjustment_params ?? null,
      input.animation_enabled ?? 0,
      input.animation_timeline ?? null,
    );
    const result = this.db.prepare(
      'SELECT * FROM cma_layers WHERE layer_id = ?'
    ).get(input.layer_id) as LayerRow | undefined;
    if (!result) throw new Error(`Layer ${input.layer_id} not found after upsert`);
    return result;
  }

  listLayers(doc_id: string): LayerRow[] {
    return this.db.prepare(
      'SELECT * FROM cma_layers WHERE doc_id = ? ORDER BY sort_order ASC'
    ).all(doc_id) as LayerRow[];
  }

  deleteLayer(layer_id: string): void {
    this.db.prepare('DELETE FROM cma_layers WHERE layer_id = ?').run(layer_id);
  }

  upsertPixels(layer_id: string, pixels: Buffer): void {
    this.db.prepare(`
      INSERT INTO cma_layer_pixels (layer_id, pixels, updated_at)
      VALUES (?, ?, unixepoch())
      ON CONFLICT (layer_id) DO UPDATE SET
        pixels     = excluded.pixels,
        updated_at = unixepoch()
    `).run(layer_id, pixels);
  }

  getPixels(layer_id: string): Buffer | null {
    const row = this.db.prepare(
      'SELECT pixels FROM cma_layer_pixels WHERE layer_id = ?'
    ).get(layer_id) as { pixels: Buffer } | undefined;
    return row?.pixels ?? null;
  }
}
```

- [ ] **Step 2.4: Run tests to verify they pass**

```bash
NODE_ENV=test node --test tests/services/cmaLayerService_phase1.test.ts 2>&1
```

Expected: 5 passing tests.

- [ ] **Step 2.5: Confirm existing layer tests still pass**

```bash
NODE_ENV=test node --test $(find tests -name '*.test.ts' | sort) 2>&1 | tail -5
```

Expected: 0 failures.

- [ ] **Step 2.6: Commit**

```bash
git add src/services/cmaLayerService.ts tests/services/cmaLayerService_phase1.test.ts
git commit -m "feat(cma): extend LayerRow + upsertLayer for layer_type, animation, texture, adjustment fields"
```

---

## Task 3: Update CmaDocumentService for Color Profile

**Files:**
- Modify: `src/services/cmaDocumentService.ts`
- Create: `tests/services/cmaDocumentService_colorProfile.test.ts`

- [ ] **Step 3.1: Write the failing test**

```typescript
// tests/services/cmaDocumentService_colorProfile.test.ts
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { CmaDocumentService } from '../../src/services/cmaDocumentService.js';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

function buildTestDb() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = OFF');
  const migDir = join(process.cwd(), 'db/migrations');
  readdirSync(migDir)
    .filter(f => /^4[34]\d_cma|^44[0-9]_cma|^4[45]\d_cma/.test(f))
    .sort()
    .forEach(f => db.exec(readFileSync(join(migDir, f), 'utf8')));
  return db;
}

describe('CmaDocumentService — color profile', () => {
  let db: ReturnType<typeof buildTestDb>;
  let svc: CmaDocumentService;

  before(() => { db = buildTestDb(); svc = new CmaDocumentService(db, { info: () => {} } as any); });
  after(() => db.close());

  it('createDocument defaults color_profile to sRGB', () => {
    const doc = svc.createDocument({ owner_person_id: 'p1', title: 'Test' });
    assert.equal(doc.color_profile, 'sRGB');
    assert.equal(doc.color_profile_icc_path, null);
  });

  it('createDocument accepts custom color_profile', () => {
    const doc = svc.createDocument({
      owner_person_id: 'p1',
      title: 'Print Accurate',
      color_profile: 'USWebCoatedSWOP',
    });
    assert.equal(doc.color_profile, 'USWebCoatedSWOP');
  });

  it('updateDocument can change color_profile', () => {
    const doc = svc.createDocument({ owner_person_id: 'p1', title: 'ICC Test' });
    const updated = svc.updateDocument(doc.doc_id, {
      color_profile: 'AdobeRGB',
      color_profile_icc_path: '/icc/adobe-rgb.icc',
    });
    assert.equal(updated.color_profile, 'AdobeRGB');
    assert.equal(updated.color_profile_icc_path, '/icc/adobe-rgb.icc');
  });
});
```

- [ ] **Step 3.2: Run test to verify it fails**

```bash
NODE_ENV=test node --test tests/services/cmaDocumentService_colorProfile.test.ts 2>&1 | head -20
```

Expected: FAIL — `color_profile` field doesn't exist yet.

- [ ] **Step 3.3: Update `CmaDocumentService`**

Find `createDocument` in `src/services/cmaDocumentService.ts` and update the INSERT + return type. Add `color_profile` and `color_profile_icc_path` to the input type and SQL:

```typescript
// Add to the createDocument input type:
color_profile?: string;
color_profile_icc_path?: string | null;

// Update the INSERT in createDocument:
this.db.prepare(`
  INSERT INTO cma_documents
    (doc_id, title, description, owner_person_id, canvas_width_px, canvas_height_px,
     canvas_dpi, color_spec_id, pipeline_version, status,
     color_profile, color_profile_icc_path, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`).run(
  docId, input.title ?? 'Untitled', input.description ?? null,
  input.owner_person_id,
  input.canvas_width_px ?? 3000, input.canvas_height_px ?? 3000, input.canvas_dpi ?? 300,
  input.color_spec_id ?? null, input.pipeline_version ?? null,
  'active',
  input.color_profile ?? 'sRGB',
  input.color_profile_icc_path ?? null,
  now, now,
);
```

Find `updateDocument` and add color profile fields to the SET clause and input type:

```typescript
// Add to updateDocument input type:
color_profile?: string;
color_profile_icc_path?: string | null;

// In updateDocument, add to the set-clause building logic:
if (updates.color_profile !== undefined) {
  setClauses.push('color_profile = ?');
  values.push(updates.color_profile);
}
if (updates.color_profile_icc_path !== undefined) {
  setClauses.push('color_profile_icc_path = ?');
  values.push(updates.color_profile_icc_path);
}
```

- [ ] **Step 3.4: Run tests to verify they pass**

```bash
NODE_ENV=test node --test tests/services/cmaDocumentService_colorProfile.test.ts 2>&1
```

Expected: 3 passing.

- [ ] **Step 3.5: Commit**

```bash
git add src/services/cmaDocumentService.ts tests/services/cmaDocumentService_colorProfile.test.ts
git commit -m "feat(cma): add color_profile + color_profile_icc_path to document service"
```

---

## Task 4: CmaAssetService + Backend Routes

**Files:**
- Create: `src/services/cmaAssetService.ts`
- Create: `src/routes/chromaMasterArtistAssets.ts`
- Create: `tests/services/cmaAssetService.test.ts`
- Create: `tests/routes/chromaMasterArtistAssets.test.ts`
- Modify: `src/server.ts`

- [ ] **Step 4.1: Write the failing service test**

```typescript
// tests/services/cmaAssetService.test.ts
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { CmaAssetService } from '../../src/services/cmaAssetService.js';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

function buildTestDb() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = OFF');
  const migDir = join(process.cwd(), 'db/migrations');
  readdirSync(migDir)
    .filter(f => /^44[0-9]_cma|^4[45]\d_cma/.test(f))
    .sort()
    .forEach(f => db.exec(readFileSync(join(migDir, f), 'utf8')));
  return db;
}

describe('CmaAssetService', () => {
  let db: ReturnType<typeof buildTestDb>;
  let svc: CmaAssetService;

  before(() => { db = buildTestDb(); svc = new CmaAssetService(db); });
  after(() => db.close());

  it('creates and retrieves a texture asset', () => {
    const asset = svc.createTextureAsset({
      name: 'Canvas Weave',
      category: 'canvas',
      file_path: '/assets/textures/canvas-weave.png',
      is_builtin: true,
    });
    assert.ok(asset.asset_id);
    assert.equal(asset.name, 'Canvas Weave');
    assert.equal(asset.category, 'canvas');
  });

  it('lists texture assets filtered by category', () => {
    svc.createTextureAsset({ name: 'Cold Press', category: 'paper', file_path: '/a.png', is_builtin: true });
    svc.createTextureAsset({ name: 'Rough Charcoal', category: 'grain', file_path: '/b.png', is_builtin: true });
    const paper = svc.listTextureAssets({ category: 'paper' });
    assert.ok(paper.every(a => a.category === 'paper'));
    assert.ok(paper.length >= 1);
  });

  it('creates and retrieves an ICC profile asset', () => {
    const icc = svc.createIccProfile({
      name: 'US Web Coated SWOP',
      profile_key: 'USWebCoatedSWOP',
      file_path: '/assets/icc/uswebcoatedswop.icc',
      is_builtin: true,
    });
    assert.ok(icc.profile_id);
    assert.equal(icc.profile_key, 'USWebCoatedSWOP');
  });

  it('lists ICC profiles', () => {
    const profiles = svc.listIccProfiles();
    assert.ok(profiles.length >= 1);
  });
});
```

- [ ] **Step 4.2: Run test to verify it fails**

```bash
NODE_ENV=test node --test tests/services/cmaAssetService.test.ts 2>&1 | head -10
```

Expected: FAIL — `CmaAssetService` doesn't exist.

- [ ] **Step 4.3: Create `CmaAssetService`**

```typescript
// src/services/cmaAssetService.ts
import type Database from 'better-sqlite3';
import { randomUUID } from 'crypto';

export type TextureCategory = 'paper' | 'canvas' | 'fabric' | 'aged' | 'stone' | 'grain';

export interface TextureAssetRow {
  asset_id: string;
  name: string;
  category: TextureCategory;
  file_path: string;
  is_builtin: number;
  owner_person_id: string | null;
  created_at: string;
}

export interface IccProfileRow {
  profile_id: string;
  profile_key: string;
  name: string;
  file_path: string;
  is_builtin: number;
  owner_person_id: string | null;
  created_at: string;
}

export class CmaAssetService {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  createTextureAsset(input: {
    name: string;
    category: TextureCategory;
    file_path: string;
    is_builtin: boolean;
    owner_person_id?: string;
  }): TextureAssetRow {
    const asset_id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO cma_texture_assets (asset_id, name, category, file_path, is_builtin, owner_person_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      asset_id, input.name, input.category, input.file_path,
      input.is_builtin ? 1 : 0,
      input.owner_person_id ?? null,
      now,
    );
    return this.db.prepare('SELECT * FROM cma_texture_assets WHERE asset_id = ?').get(asset_id) as TextureAssetRow;
  }

  listTextureAssets(opts: { category?: TextureCategory } = {}): TextureAssetRow[] {
    if (opts.category) {
      return this.db.prepare(
        'SELECT * FROM cma_texture_assets WHERE category = ? ORDER BY name ASC'
      ).all(opts.category) as TextureAssetRow[];
    }
    return this.db.prepare(
      'SELECT * FROM cma_texture_assets ORDER BY category ASC, name ASC'
    ).all() as TextureAssetRow[];
  }

  getTextureAsset(asset_id: string): TextureAssetRow | null {
    return this.db.prepare(
      'SELECT * FROM cma_texture_assets WHERE asset_id = ?'
    ).get(asset_id) as TextureAssetRow | null;
  }

  createIccProfile(input: {
    name: string;
    profile_key: string;
    file_path: string;
    is_builtin: boolean;
    owner_person_id?: string;
  }): IccProfileRow {
    const profile_id = randomUUID();
    const now = new Date().toISOString();
    // ICC profiles stored in a dedicated table created in this task's migration addendum
    this.db.prepare(`
      INSERT INTO cma_icc_profiles (profile_id, profile_key, name, file_path, is_builtin, owner_person_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      profile_id, input.profile_key, input.name, input.file_path,
      input.is_builtin ? 1 : 0,
      input.owner_person_id ?? null,
      now,
    );
    return this.db.prepare('SELECT * FROM cma_icc_profiles WHERE profile_id = ?').get(profile_id) as IccProfileRow;
  }

  listIccProfiles(): IccProfileRow[] {
    return this.db.prepare(
      'SELECT * FROM cma_icc_profiles ORDER BY name ASC'
    ).all() as IccProfileRow[];
  }
}
```

- [ ] **Step 4.4: Create migration 451 for `cma_icc_profiles` table** (needed by service above)

```sql
-- db/migrations/451_cma_icc_profiles.sql
-- ICC color profiles used for print-accurate color management.
-- Built-in profiles: sRGB, AdobeRGB, USWebCoatedSWOP.

CREATE TABLE IF NOT EXISTS cma_icc_profiles (
  profile_id      TEXT PRIMARY KEY,
  profile_key     TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  file_path       TEXT NOT NULL,
  is_builtin      INTEGER NOT NULL DEFAULT 1,
  owner_person_id TEXT DEFAULT NULL,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Seed built-in profiles
INSERT OR IGNORE INTO cma_icc_profiles (profile_id, profile_key, name, file_path, is_builtin, created_at)
VALUES
  ('icc-srgb',    'sRGB',              'sRGB IEC61966-2.1',     '/assets/icc/sRGB.icc',              1, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('icc-argb',    'AdobeRGB',          'Adobe RGB (1998)',       '/assets/icc/AdobeRGB1998.icc',      1, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('icc-swop',    'USWebCoatedSWOP',   'US Web Coated (SWOP)',   '/assets/icc/USWebCoatedSWOP.icc',   1, strftime('%Y-%m-%dT%H:%M:%fZ','now'));
```

- [ ] **Step 4.5: Run service tests to verify they pass**

```bash
NODE_ENV=test node --test tests/services/cmaAssetService.test.ts 2>&1
```

Expected: 4 passing.

- [ ] **Step 4.6: Write the failing route test**

```typescript
// tests/routes/chromaMasterArtistAssets.test.ts
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import Database from 'better-sqlite3';
import { chromaMasterArtistAssetsRoutes } from '../../src/routes/chromaMasterArtistAssets.js';
import { CmaAssetService } from '../../src/services/cmaAssetService.js';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

function buildTestDb() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = OFF');
  const migDir = join(process.cwd(), 'db/migrations');
  readdirSync(migDir)
    .filter(f => /^44[0-9]_cma|^4[45]\d_cma|^451_cma/.test(f))
    .sort()
    .forEach(f => db.exec(readFileSync(join(migDir, f), 'utf8')));
  return db;
}

describe('chromaMasterArtistAssetsRoutes', () => {
  let app: ReturnType<typeof Fastify>;

  before(async () => {
    const db = buildTestDb();
    app = Fastify();
    app.decorate('db', db);
    app.decorate('cmaAssetService', new CmaAssetService(db));
    await app.register(chromaMasterArtistAssetsRoutes);
    await app.ready();
  });

  after(() => app.close());

  it('GET /chroma-artist/assets/textures returns empty array initially', async () => {
    const res = await app.inject({ method: 'GET', url: '/chroma-artist/assets/textures' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(Array.isArray(body.data));
  });

  it('GET /chroma-artist/assets/textures?category=paper filters by category', async () => {
    // seed a paper texture via service
    const db = app.db as Database.Database;
    const svc = new CmaAssetService(db);
    svc.createTextureAsset({ name: 'Test Paper', category: 'paper', file_path: '/a.png', is_builtin: true });

    const res = await app.inject({ method: 'GET', url: '/chroma-artist/assets/textures?category=paper' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.data.some((a: any) => a.name === 'Test Paper'));
  });

  it('GET /chroma-artist/assets/icc-profiles returns built-in profiles', async () => {
    const res = await app.inject({ method: 'GET', url: '/chroma-artist/assets/icc-profiles' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.data.some((p: any) => p.profile_key === 'sRGB'));
  });

  it('PATCH /chroma-artist/documents/:docId/color-profile updates the profile', async () => {
    const db = app.db as Database.Database;
    db.prepare(`INSERT INTO cma_documents
      (doc_id,title,owner_person_id,canvas_width_px,canvas_height_px,canvas_dpi,status,color_profile,created_at,updated_at)
      VALUES ('doc-test','T','p1',3000,3000,300,'active','sRGB',datetime('now'),datetime('now'))
    `).run();

    const res = await app.inject({
      method: 'PATCH',
      url: '/chroma-artist/documents/doc-test/color-profile',
      payload: { color_profile: 'AdobeRGB' },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.color_profile, 'AdobeRGB');
  });
});
```

- [ ] **Step 4.7: Run route test to verify it fails**

```bash
NODE_ENV=test node --test tests/routes/chromaMasterArtistAssets.test.ts 2>&1 | head -10
```

Expected: FAIL — route file doesn't exist.

- [ ] **Step 4.8: Create the route file**

```typescript
// src/routes/chromaMasterArtistAssets.ts
import type { FastifyInstance } from 'fastify';
import type { CmaAssetService, TextureCategory } from '../services/cmaAssetService.js';
import type { CmaDocumentService } from '../services/cmaDocumentService.js';

declare module 'fastify' {
  interface FastifyInstance {
    cmaAssetService: CmaAssetService;
    cmaDocumentService: CmaDocumentService;
  }
}

export async function chromaMasterArtistAssetsRoutes(fastify: FastifyInstance) {
  // GET /chroma-artist/assets/textures[?category=paper]
  fastify.get('/chroma-artist/assets/textures', async (req, reply) => {
    const { category } = req.query as { category?: string };
    const assets = fastify.cmaAssetService.listTextureAssets(
      category ? { category: category as TextureCategory } : {}
    );
    return reply.send({ ok: true, data: assets });
  });

  // POST /chroma-artist/assets/textures
  fastify.post('/chroma-artist/assets/textures', async (req, reply) => {
    const body = req.body as {
      name: string;
      category: TextureCategory;
      file_path: string;
    };
    const asset = fastify.cmaAssetService.createTextureAsset({
      name: body.name,
      category: body.category,
      file_path: body.file_path,
      is_builtin: false,
    });
    return reply.status(201).send({ ok: true, data: asset });
  });

  // GET /chroma-artist/assets/icc-profiles
  fastify.get('/chroma-artist/assets/icc-profiles', async (_req, reply) => {
    const profiles = fastify.cmaAssetService.listIccProfiles();
    return reply.send({ ok: true, data: profiles });
  });

  // POST /chroma-artist/assets/icc-profiles
  fastify.post('/chroma-artist/assets/icc-profiles', async (req, reply) => {
    const body = req.body as { name: string; profile_key: string; file_path: string };
    const profile = fastify.cmaAssetService.createIccProfile({
      name: body.name,
      profile_key: body.profile_key,
      file_path: body.file_path,
      is_builtin: false,
    });
    return reply.status(201).send({ ok: true, data: profile });
  });

  // PATCH /chroma-artist/documents/:docId/color-profile
  fastify.patch('/chroma-artist/documents/:docId/color-profile', async (req, reply) => {
    const { docId } = req.params as { docId: string };
    const body = req.body as { color_profile: string; color_profile_icc_path?: string };
    const doc = fastify.cmaDocumentService.updateDocument(docId, {
      color_profile: body.color_profile,
      color_profile_icc_path: body.color_profile_icc_path ?? null,
    });
    if (!doc) return reply.status(404).send({ ok: false, error: 'Document not found' });
    return reply.send({ ok: true, data: doc });
  });
}
```

- [ ] **Step 4.9: Register the route in `server.ts`**

Find where other CMA routes are registered in `src/server.ts` and add:

```typescript
import { chromaMasterArtistAssetsRoutes } from './routes/chromaMasterArtistAssets.js';
// ...
fastify.register(chromaMasterArtistAssetsRoutes);
// Also decorate cmaAssetService:
fastify.decorate('cmaAssetService', new CmaAssetService(db));
```

- [ ] **Step 4.10: Run route tests to verify they pass**

```bash
NODE_ENV=test node --test tests/routes/chromaMasterArtistAssets.test.ts 2>&1
```

Expected: 4 passing.

- [ ] **Step 4.11: Commit**

```bash
git add src/services/cmaAssetService.ts \
        src/routes/chromaMasterArtistAssets.ts \
        src/server.ts \
        db/migrations/451_cma_icc_profiles.sql \
        tests/services/cmaAssetService.test.ts \
        tests/routes/chromaMasterArtistAssets.test.ts
git commit -m "feat(cma): CmaAssetService + asset routes (textures, ICC profiles, color-profile patch)"
```

---

## Task 5: ColorManager Engine Class

**Files:**
- Create: `web/chroma-engine/src/ColorManager.ts`
- Create: `web/chroma-engine/tests/ColorManager.test.ts`

- [ ] **Step 5.1: Write the failing test**

```typescript
// web/chroma-engine/tests/ColorManager.test.ts
import { describe, it } from 'vitest';
import { expect } from 'vitest';
import { ColorManager } from '../src/ColorManager';

describe('ColorManager', () => {
  it('cmykToRgb converts black (100K) to rgb(0,0,0)', () => {
    const mgr = new ColorManager();
    const rgb = mgr.cmykToRgb({ c: 0, m: 0, y: 0, k: 100 });
    expect(rgb).toEqual({ r: 0, g: 0, b: 0 });
  });

  it('cmykToRgb converts white (0,0,0,0) to rgb(255,255,255)', () => {
    const mgr = new ColorManager();
    expect(mgr.cmykToRgb({ c: 0, m: 0, y: 0, k: 0 })).toEqual({ r: 255, g: 255, b: 255 });
  });

  it('cmykToRgb converts pure cyan (100,0,0,0)', () => {
    const mgr = new ColorManager();
    const rgb = mgr.cmykToRgb({ c: 100, m: 0, y: 0, k: 0 });
    expect(rgb.r).toBe(0);
    expect(rgb.g).toBe(255);
    expect(rgb.b).toBe(255);
  });

  it('rgbToCmyk round-trips cyan approximately', () => {
    const mgr = new ColorManager();
    const cmyk = mgr.rgbToCmyk({ r: 0, g: 255, b: 255 });
    expect(cmyk.c).toBeGreaterThan(90);
    expect(cmyk.m).toBe(0);
    expect(cmyk.y).toBe(0);
    expect(cmyk.k).toBe(0);
  });

  it('rgbToCmyk converts black rgb(0,0,0) to 100K', () => {
    const mgr = new ColorManager();
    const cmyk = mgr.rgbToCmyk({ r: 0, g: 0, b: 0 });
    expect(cmyk.k).toBe(100);
  });

  it('getProfile returns default sRGB', () => {
    const mgr = new ColorManager();
    expect(mgr.getProfile()).toBe('sRGB');
  });

  it('setProfile updates profile and iccPath', () => {
    const mgr = new ColorManager();
    mgr.setProfile('AdobeRGB', '/icc/adobe.icc');
    expect(mgr.getProfile()).toBe('AdobeRGB');
    expect(mgr.getIccPath()).toBe('/icc/adobe.icc');
  });
});
```

- [ ] **Step 5.2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-engine/tests/ColorManager.test.ts --reporter=verbose 2>&1 | tail -15
```

Expected: FAIL — `ColorManager` not found.

- [ ] **Step 5.3: Create `ColorManager.ts`**

```typescript
// web/chroma-engine/src/ColorManager.ts

export interface CmykColor { c: number; m: number; y: number; k: number; }
export interface RgbColor  { r: number; g: number; b: number; }
export type ColorProfile = 'sRGB' | 'AdobeRGB' | 'USWebCoatedSWOP' | 'custom';

export class ColorManager {
  private profile: ColorProfile;
  private iccPath: string | null;

  constructor(profile: ColorProfile = 'sRGB', iccPath: string | null = null) {
    this.profile = profile;
    this.iccPath = iccPath;
  }

  cmykToRgb({ c, m, y, k }: CmykColor): RgbColor {
    const C = c / 100, M = m / 100, Y = y / 100, K = k / 100;
    return {
      r: Math.round(255 * (1 - C) * (1 - K)),
      g: Math.round(255 * (1 - M) * (1 - K)),
      b: Math.round(255 * (1 - Y) * (1 - K)),
    };
  }

  rgbToCmyk({ r, g, b }: RgbColor): CmykColor {
    const R = r / 255, G = g / 255, B = b / 255;
    const K = 1 - Math.max(R, G, B);
    if (K >= 1) return { c: 0, m: 0, y: 0, k: 100 };
    const d = 1 - K;
    return {
      c: Math.round(((1 - R - K) / d) * 100),
      m: Math.round(((1 - G - K) / d) * 100),
      y: Math.round(((1 - B - K) / d) * 100),
      k: Math.round(K * 100),
    };
  }

  getProfile(): ColorProfile   { return this.profile; }
  getIccPath(): string | null  { return this.iccPath; }

  setProfile(profile: ColorProfile, iccPath: string | null = null): void {
    this.profile = profile;
    this.iccPath = iccPath;
  }
}
```

- [ ] **Step 5.4: Run tests to verify they pass**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-engine/tests/ColorManager.test.ts --reporter=verbose 2>&1
```

Expected: 7 passing.

- [ ] **Step 5.5: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/chroma-engine/src/ColorManager.ts web/chroma-engine/tests/ColorManager.test.ts
git commit -m "feat(chroma-engine): add ColorManager — CMYK↔sRGB conversion, ICC profile tracking"
```

---

## Task 6: VectorRenderer Engine Class

**Files:**
- Create: `web/chroma-engine/src/VectorRenderer.ts`
- Create: `web/chroma-engine/tests/VectorRenderer.test.ts`

- [ ] **Step 6.1: Write the failing test**

```typescript
// web/chroma-engine/tests/VectorRenderer.test.ts
import { describe, it, beforeEach } from 'vitest';
import { expect } from 'vitest';
import { VectorRenderer, type VectorObject } from '../src/VectorRenderer';

// jsdom provides a Canvas2D stub — VectorRenderer must not throw on construction
describe('VectorRenderer', () => {
  let renderer: VectorRenderer;

  beforeEach(() => {
    renderer = new VectorRenderer(800, 600);
  });

  it('constructs without throwing', () => {
    expect(renderer).toBeTruthy();
  });

  it('getOverlayCanvas returns a canvas element', () => {
    const canvas = renderer.getOverlayCanvas();
    expect(canvas).toBeInstanceOf(HTMLCanvasElement);
    expect(canvas.width).toBe(800);
    expect(canvas.height).toBe(600);
  });

  it('resize updates overlay canvas dimensions', () => {
    renderer.resize(1920, 1080);
    const canvas = renderer.getOverlayCanvas();
    expect(canvas.width).toBe(1920);
    expect(canvas.height).toBe(1080);
  });

  it('renderObjects does not throw with an empty array', () => {
    expect(() => renderer.renderObjects([])).not.toThrow();
  });

  it('renderObjects does not throw with a rect object', () => {
    const obj: VectorObject = {
      id: 'r1', type: 'rect',
      x: 10, y: 10, width: 100, height: 50,
      rotation: 0, fill: '#ff0000', stroke: null,
      strokeWidth: 0, opacity: 1, props: {},
    };
    expect(() => renderer.renderObjects([obj])).not.toThrow();
  });

  it('renderObjects does not throw with an ellipse object', () => {
    const obj: VectorObject = {
      id: 'e1', type: 'ellipse',
      x: 50, y: 50, width: 80, height: 60,
      rotation: 0, fill: '#0000ff', stroke: '#000',
      strokeWidth: 2, opacity: 0.8, props: {},
    };
    expect(() => renderer.renderObjects([obj])).not.toThrow();
  });

  it('hitTest returns null when no objects', () => {
    expect(renderer.hitTest([], 10, 10)).toBeNull();
  });

  it('hitTest returns object at point (AABB)', () => {
    const obj: VectorObject = {
      id: 'r1', type: 'rect',
      x: 0, y: 0, width: 100, height: 100,
      rotation: 0, fill: '#f00', stroke: null,
      strokeWidth: 0, opacity: 1, props: {},
    };
    expect(renderer.hitTest([obj], 50, 50)).toBe(obj);
    expect(renderer.hitTest([obj], 150, 50)).toBeNull();
  });

  it('hitTest returns topmost (last) object when overlapping', () => {
    const a: VectorObject = { id: 'a', type: 'rect', x: 0, y: 0, width: 100, height: 100, rotation: 0, fill: '#f00', stroke: null, strokeWidth: 0, opacity: 1, props: {} };
    const b: VectorObject = { id: 'b', type: 'rect', x: 0, y: 0, width: 50, height: 50, rotation: 0, fill: '#00f', stroke: null, strokeWidth: 0, opacity: 1, props: {} };
    expect(renderer.hitTest([a, b], 25, 25)).toBe(b);
  });
});
```

- [ ] **Step 6.2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-engine/tests/VectorRenderer.test.ts --reporter=verbose 2>&1 | tail -15
```

Expected: FAIL — `VectorRenderer` not found.

- [ ] **Step 6.3: Create `VectorRenderer.ts`**

```typescript
// web/chroma-engine/src/VectorRenderer.ts

export type VectorObjectType = 'rect' | 'ellipse' | 'polygon' | 'star' | 'line' | 'path' | 'text';

export interface VectorObject {
  id: string;
  type: VectorObjectType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;   // degrees
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  opacity: number;    // 0–1
  props: Record<string, unknown>;  // type-specific (cornerRadius, sides, etc.)
}

export class VectorRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(width: number, height: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.canvas.style.cssText = 'position:absolute;top:0;left:0;pointer-events:none;';
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas2D context unavailable');
    this.ctx = ctx;
  }

  getOverlayCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  clear(): void {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  renderObjects(objects: VectorObject[]): void {
    this.clear();
    for (const obj of objects) {
      this.renderObject(obj);
    }
  }

  hitTest(objects: VectorObject[], x: number, y: number): VectorObject | null {
    for (let i = objects.length - 1; i >= 0; i--) {
      const o = objects[i];
      if (x >= o.x && x <= o.x + o.width && y >= o.y && y <= o.y + o.height) {
        return o;
      }
    }
    return null;
  }

  resize(width: number, height: number): void {
    this.canvas.width = width;
    this.canvas.height = height;
  }

  destroy(): void {
    this.canvas.remove();
  }

  private renderObject(obj: VectorObject): void {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = obj.opacity;
    // Translate to object center, rotate, translate back
    ctx.translate(obj.x + obj.width / 2, obj.y + obj.height / 2);
    ctx.rotate((obj.rotation * Math.PI) / 180);
    ctx.translate(-obj.width / 2, -obj.height / 2);

    switch (obj.type) {
      case 'rect':    this.drawRect(obj);    break;
      case 'ellipse': this.drawEllipse(obj); break;
      // polygon, star, line, path, text — implemented in Phase 3
      default: break;
    }
    ctx.restore();
  }

  private applyFillStroke(obj: VectorObject): void {
    if (obj.fill) {
      this.ctx.fillStyle = obj.fill;
      this.ctx.fill();
    }
    if (obj.stroke && obj.strokeWidth > 0) {
      this.ctx.strokeStyle = obj.stroke;
      this.ctx.lineWidth = obj.strokeWidth;
      this.ctx.stroke();
    }
  }

  private drawRect(obj: VectorObject): void {
    const radius = (obj.props.cornerRadius as number) ?? 0;
    this.ctx.beginPath();
    if (radius > 0 && this.ctx.roundRect) {
      this.ctx.roundRect(0, 0, obj.width, obj.height, radius);
    } else {
      this.ctx.rect(0, 0, obj.width, obj.height);
    }
    this.applyFillStroke(obj);
  }

  private drawEllipse(obj: VectorObject): void {
    this.ctx.beginPath();
    this.ctx.ellipse(obj.width / 2, obj.height / 2, obj.width / 2, obj.height / 2, 0, 0, Math.PI * 2);
    this.applyFillStroke(obj);
  }
}
```

- [ ] **Step 6.4: Run tests to verify they pass**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-engine/tests/VectorRenderer.test.ts --reporter=verbose 2>&1
```

Expected: 9 passing.

- [ ] **Step 6.5: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/chroma-engine/src/VectorRenderer.ts web/chroma-engine/tests/VectorRenderer.test.ts
git commit -m "feat(chroma-engine): add VectorRenderer — Canvas2D overlay for vector layer objects"
```

---

## Task 7: AdjustmentRenderer Engine Class

**Files:**
- Create: `web/chroma-engine/src/AdjustmentRenderer.ts`
- Create: `web/chroma-engine/src/shaders/adjustments.glsl.ts`
- Create: `web/chroma-engine/tests/AdjustmentRenderer.test.ts`

- [ ] **Step 7.1: Write the failing test**

```typescript
// web/chroma-engine/tests/AdjustmentRenderer.test.ts
import { describe, it } from 'vitest';
import { expect } from 'vitest';
import {
  AdjustmentRenderer,
  applyLevelsCpu,
  applyHueSatCpu,
  applyBrightnessContrastCpu,
  type LevelsParams,
  type HueSatParams,
  type BrightnessContrastParams,
} from '../src/AdjustmentRenderer';

// CPU fallback functions are used in tests (no WebGL in jsdom).
// They mirror the GLSL shader logic exactly so tests validate the math.

describe('AdjustmentRenderer CPU fallbacks', () => {
  it('applyLevelsCpu clamps white point — full white stays white', () => {
    const px = new Uint8ClampedArray([255, 255, 255, 255]);
    applyLevelsCpu(px, { blackPoint: 0, whitePoint: 255, gamma: 1.0 });
    expect(px[0]).toBe(255);
  });

  it('applyLevelsCpu raises black point — mid-grey darkens', () => {
    const px = new Uint8ClampedArray([128, 128, 128, 255]);
    applyLevelsCpu(px, { blackPoint: 64, whitePoint: 255, gamma: 1.0 });
    // value 128 with blackPoint=64, whitePoint=255: (128-64)/(255-64) = 64/191 ≈ 0.335 → ~85
    expect(px[0]).toBeGreaterThan(50);
    expect(px[0]).toBeLessThan(120);
  });

  it('applyLevelsCpu full black stays black regardless of blackPoint', () => {
    const px = new Uint8ClampedArray([0, 0, 0, 255]);
    applyLevelsCpu(px, { blackPoint: 20, whitePoint: 240, gamma: 1.0 });
    expect(px[0]).toBe(0);
  });

  it('applyHueSatCpu hue shift: 180deg shift changes red to cyan', () => {
    // red pixel
    const px = new Uint8ClampedArray([255, 0, 0, 255]);
    applyHueSatCpu(px, { hue: 180, saturation: 0, lightness: 0 });
    expect(px[2]).toBeGreaterThan(180); // blue/cyan channel high
    expect(px[0]).toBeLessThan(100);     // red channel low
  });

  it('applyHueSatCpu saturation: 0 desaturates to grey', () => {
    const px = new Uint8ClampedArray([255, 0, 0, 255]);
    applyHueSatCpu(px, { hue: 0, saturation: -100, lightness: 0 });
    // fully desaturated red (luma ≈ 0.299*255 ≈ 76)
    expect(px[0]).toBe(px[1]);
    expect(px[1]).toBe(px[2]);
  });

  it('applyBrightnessContrastCpu brightness +50 brightens mid-grey', () => {
    const px = new Uint8ClampedArray([128, 128, 128, 255]);
    applyBrightnessContrastCpu(px, { brightness: 50, contrast: 0 });
    expect(px[0]).toBeGreaterThan(128);
  });

  it('AdjustmentRenderer constructs type mapping without throwing', () => {
    const r = new AdjustmentRenderer();
    expect(r.getAvailableTypes()).toContain('levels');
    expect(r.getAvailableTypes()).toContain('hue_sat');
  });
});
```

- [ ] **Step 7.2: Run test to verify it fails**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-engine/tests/AdjustmentRenderer.test.ts --reporter=verbose 2>&1 | tail -15
```

Expected: FAIL.

- [ ] **Step 7.3: Create `adjustments.glsl.ts`**

```typescript
// web/chroma-engine/src/shaders/adjustments.glsl.ts

export const ADJUSTMENT_VERT = `#version 300 es
precision highp float;
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

export const LEVELS_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform float u_blackPoint;   // 0.0–1.0
uniform float u_whitePoint;   // 0.0–1.0
uniform float u_gamma;        // 0.1–10.0
in vec2 v_uv;
out vec4 fragColor;
void main() {
  vec4 c = texture(u_src, v_uv);
  vec3 rgb = clamp((c.rgb - u_blackPoint) / (u_whitePoint - u_blackPoint), 0.0, 1.0);
  rgb = pow(rgb, vec3(1.0 / u_gamma));
  fragColor = vec4(rgb, c.a);
}`;

export const HUE_SAT_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform float u_hue;          // -180.0–180.0 degrees
uniform float u_saturation;   // -100.0–100.0
uniform float u_lightness;    // -100.0–100.0
in vec2 v_uv;
out vec4 fragColor;

vec3 rgb2hsl(vec3 c) {
  float mx = max(max(c.r,c.g),c.b);
  float mn = min(min(c.r,c.g),c.b);
  float l = (mx+mn)*0.5;
  if(mx==mn) return vec3(0.0,0.0,l);
  float d = mx-mn;
  float s = l>0.5 ? d/(2.0-mx-mn) : d/(mx+mn);
  float h;
  if(mx==c.r)      h = (c.g-c.b)/d + (c.g<c.b ? 6.0 : 0.0);
  else if(mx==c.g) h = (c.b-c.r)/d + 2.0;
  else             h = (c.r-c.g)/d + 4.0;
  return vec3(h/6.0, s, l);
}

float hue2rgb(float p, float q, float t) {
  if(t<0.0) t+=1.0; if(t>1.0) t-=1.0;
  if(t<1.0/6.0) return p+(q-p)*6.0*t;
  if(t<1.0/2.0) return q;
  if(t<2.0/3.0) return p+(q-p)*(2.0/3.0-t)*6.0;
  return p;
}

vec3 hsl2rgb(vec3 c) {
  if(c.y==0.0) return vec3(c.z);
  float q = c.z<0.5 ? c.z*(1.0+c.y) : c.z+c.y-c.z*c.y;
  float p = 2.0*c.z-q;
  return vec3(hue2rgb(p,q,c.x+1.0/3.0), hue2rgb(p,q,c.x), hue2rgb(p,q,c.x-1.0/3.0));
}

void main() {
  vec4 src = texture(u_src, v_uv);
  vec3 hsl = rgb2hsl(src.rgb);
  hsl.x = fract(hsl.x + u_hue/360.0);
  hsl.y = clamp(hsl.y + u_saturation/100.0, 0.0, 1.0);
  hsl.z = clamp(hsl.z + u_lightness/100.0, 0.0, 1.0);
  fragColor = vec4(hsl2rgb(hsl), src.a);
}`;

export const BRIGHTNESS_CONTRAST_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform float u_brightness;  // -100.0–100.0
uniform float u_contrast;    // -100.0–100.0
in vec2 v_uv;
out vec4 fragColor;
void main() {
  vec4 c = texture(u_src, v_uv);
  float b = u_brightness / 100.0;
  float con = (u_contrast / 100.0) + 1.0;
  vec3 rgb = clamp(c.rgb + b, 0.0, 1.0);
  rgb = clamp((rgb - 0.5) * con + 0.5, 0.0, 1.0);
  fragColor = vec4(rgb, c.a);
}`;
```

- [ ] **Step 7.4: Create `AdjustmentRenderer.ts`**

```typescript
// web/chroma-engine/src/AdjustmentRenderer.ts

export type AdjustmentType =
  | 'levels' | 'hue_sat' | 'color_balance' | 'brightness_contrast' | 'vibrance' | 'curves';

export interface LevelsParams           { blackPoint: number; whitePoint: number; gamma: number; }
export interface HueSatParams           { hue: number; saturation: number; lightness: number; }
export interface BrightnessContrastParams { brightness: number; contrast: number; }
export interface VibranceParams         { vibrance: number; saturation: number; }
export interface ColorBalanceParams     {
  shadows: [number, number, number];
  midtones: [number, number, number];
  highlights: [number, number, number];
}
export type CurvePoint = [number, number];
export interface CurvesParams {
  composite: CurvePoint[];
  r: CurvePoint[]; g: CurvePoint[]; b: CurvePoint[];
}

const AVAILABLE_TYPES: AdjustmentType[] = [
  'levels', 'hue_sat', 'color_balance', 'brightness_contrast', 'vibrance', 'curves',
];

// ---------------------------------------------------------------------------
// CPU fallback functions — mirror GLSL shader math exactly.
// Used in tests (no WebGL) and as a reference implementation.
// ---------------------------------------------------------------------------

export function applyLevelsCpu(px: Uint8ClampedArray, p: LevelsParams): void {
  const lo = p.blackPoint / 255, hi = p.whitePoint / 255;
  const range = hi - lo || 0.001;
  for (let i = 0; i < px.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      let v = Math.max(0, Math.min(1, (px[i + c] / 255 - lo) / range));
      v = Math.pow(v, 1 / p.gamma);
      px[i + c] = Math.round(v * 255);
    }
  }
}

function rgb2hsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0)
        : mx === g ? (b - r) / d + 2
        :            (r - g) / d + 4;
  return [h / 6, s, l];
}

function hue2rgb(p: number, q: number, t: number): number {
  if (t < 0) t += 1; if (t > 1) t -= 1;
  if (t < 1/6) return p + (q - p) * 6 * t;
  if (t < 1/2) return q;
  if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
  return p;
}

function hsl2rgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1/3) * 255),
    Math.round(hue2rgb(p, q, h)       * 255),
    Math.round(hue2rgb(p, q, h - 1/3) * 255),
  ];
}

export function applyHueSatCpu(px: Uint8ClampedArray, p: HueSatParams): void {
  for (let i = 0; i < px.length; i += 4) {
    let [h, s, l] = rgb2hsl(px[i], px[i+1], px[i+2]);
    h = (h + p.hue / 360 + 1) % 1;
    s = Math.max(0, Math.min(1, s + p.saturation / 100));
    l = Math.max(0, Math.min(1, l + p.lightness  / 100));
    const [r2, g2, b2] = hsl2rgb(h, s, l);
    px[i] = r2; px[i+1] = g2; px[i+2] = b2;
  }
}

export function applyBrightnessContrastCpu(px: Uint8ClampedArray, p: BrightnessContrastParams): void {
  const b = p.brightness / 100;
  const con = p.contrast / 100 + 1;
  for (let i = 0; i < px.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      let v = Math.max(0, Math.min(1, px[i + c] / 255 + b));
      v = Math.max(0, Math.min(1, (v - 0.5) * con + 0.5));
      px[i + c] = Math.round(v * 255);
    }
  }
}

// ---------------------------------------------------------------------------
// AdjustmentRenderer — manages GPU shader programs for WebGL adjustment passes.
// In Phase 1 the GPU path is scaffolded; the CPU fallbacks are complete.
// ---------------------------------------------------------------------------

export class AdjustmentRenderer {
  getAvailableTypes(): AdjustmentType[] {
    return [...AVAILABLE_TYPES];
  }

  // GPU implementation wired in Phase 2 when AdjustmentLayer UI is built.
  // Stub here so the class is importable and testable.
  applyGpu(_gl: WebGL2RenderingContext, _type: AdjustmentType, _params: unknown): void {
    // Phase 2: compile and run the matching GLSL shader pass
  }
}
```

- [ ] **Step 7.5: Run tests to verify they pass**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-engine/tests/AdjustmentRenderer.test.ts --reporter=verbose 2>&1
```

Expected: 7 passing.

- [ ] **Step 7.6: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/chroma-engine/src/AdjustmentRenderer.ts \
        web/chroma-engine/src/shaders/adjustments.glsl.ts \
        web/chroma-engine/tests/AdjustmentRenderer.test.ts
git commit -m "feat(chroma-engine): add AdjustmentRenderer + CPU fallbacks for levels/hue-sat/brightness-contrast"
```

---

## Task 8: TextureLayerRenderer Engine Class

**Files:**
- Create: `web/chroma-engine/src/TextureLayerRenderer.ts`

> TextureLayerRenderer uses WebGL2 GPU tiling. Because jsdom has no WebGL support, this class is tested via integration with CmaCanvas (Phase 2). In Phase 1 we create the file, export the types, and verify it compiles cleanly.

- [ ] **Step 8.1: Create `TextureLayerRenderer.ts`**

```typescript
// web/chroma-engine/src/TextureLayerRenderer.ts

export interface TextureLayerConfig {
  assetId:   string;
  scale:     number;   // e.g. 1.0 = natural size, 2.0 = 2x zoom
  offsetX:   number;   // 0.0–1.0 (UV offset)
  offsetY:   number;
}

const VERT = `#version 300 es
precision highp float;
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform float u_scale;
uniform vec2  u_offset;
in vec2 v_uv;
out vec4 fragColor;
void main() {
  vec2 tiled = fract((v_uv + u_offset) * u_scale);
  fragColor = texture(u_tex, tiled);
}`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(`Shader compile error: ${gl.getShaderInfoLog(s)}`);
  }
  return s;
}

export class TextureLayerRenderer {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private textures = new Map<string, WebGLTexture>();

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    const vs = compileShader(gl, gl.VERTEX_SHADER,   VERT);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
    }
    this.program = prog;
  }

  async loadTexture(assetId: string, imageUrl: string): Promise<void> {
    const { gl } = this;
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error(`Failed to load texture: ${imageUrl}`));
      img.src = imageUrl;
    });
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.textures.set(assetId, tex);
  }

  hasTexture(assetId: string): boolean {
    return this.textures.has(assetId);
  }

  render(
    targetFBO: WebGLFramebuffer | null,
    config: TextureLayerConfig,
    quadVAO: WebGLVertexArrayObject,
  ): void {
    const { gl } = this;
    const tex = this.textures.get(config.assetId);
    if (!tex) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFBO);
    gl.useProgram(this.program);

    const uTex    = gl.getUniformLocation(this.program, 'u_tex');
    const uScale  = gl.getUniformLocation(this.program, 'u_scale');
    const uOffset = gl.getUniformLocation(this.program, 'u_offset');

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(uTex, 0);
    gl.uniform1f(uScale, config.scale);
    gl.uniform2f(uOffset, config.offsetX, config.offsetY);

    gl.bindVertexArray(quadVAO);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  destroy(): void {
    const { gl } = this;
    this.textures.forEach(t => gl.deleteTexture(t));
    this.textures.clear();
    gl.deleteProgram(this.program);
  }
}
```

- [ ] **Step 8.2: Verify TypeScript compilation**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-engine
npx tsc --noEmit 2>&1
```

Expected: no errors.

- [ ] **Step 8.3: Commit**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add web/chroma-engine/src/TextureLayerRenderer.ts
git commit -m "feat(chroma-engine): add TextureLayerRenderer — GPU repeat-sampler tiling for texture layers"
```

---

## Task 9: Extend LayerManager for Layer Type + Update Exports

**Files:**
- Modify: `web/chroma-engine/src/LayerManager.ts`
- Modify: `web/chroma-engine/src/index.ts`

- [ ] **Step 9.1: Add `layerType` to `LayerMeta` and `LayerState`**

In `web/chroma-engine/src/LayerManager.ts`, update the interfaces and `addLayerCPU` / `addLayer`:

```typescript
// Add to imports at top:
import type { VectorObject } from './VectorRenderer.js';
import type { TextureLayerConfig } from './TextureLayerRenderer.js';
import type { AdjustmentType } from './AdjustmentRenderer.js';

// Replace LayerMeta:
export type LayerType = 'raster' | 'vector' | 'texture' | 'adjustment';

export interface LayerMeta {
  id:        string;
  name:      string;
  opacity:   number;      // 0–100
  blendMode: BlendMode;
  visible:   boolean;
  layerType: LayerType;   // NEW — defaults to 'raster'
  // vector-layer fields
  vectorObjects?: VectorObject[];
  // texture-layer fields
  textureConfig?: TextureLayerConfig;
  // adjustment-layer fields
  adjustmentType?:   AdjustmentType;
  adjustmentParams?: Record<string, unknown>;
  // animation (Phase 4)
  animationEnabled?:  boolean;
  animationTimeline?: unknown;
}
```

Update `addLayer` and `addLayerCPU` to default `layerType` to `'raster'` if not provided:

```typescript
addLayer(meta: LayerMeta, gl?: WebGL2RenderingContext): void {
  const resolved: LayerMeta = { layerType: 'raster', ...meta };
  const cpuPixels = new Uint8Array(this.docWidth * this.docHeight * 4);
  const gpuTexture = gl ? this._createTexture(gl, cpuPixels) : null;
  this.layers.set(resolved.id, { ...resolved, cpuPixels, gpuTexture });
  if (!this.order.includes(resolved.id)) this.order.push(resolved.id);
}

addLayerCPU(meta: LayerMeta): void {
  const resolved: LayerMeta = { layerType: 'raster', ...meta };
  const cpuPixels = new Uint8Array(this.docWidth * this.docHeight * 4);
  this.layers.set(resolved.id, { ...resolved, cpuPixels, gpuTexture: null });
  if (!this.order.includes(resolved.id)) this.order.push(resolved.id);
}
```

- [ ] **Step 9.2: Verify existing LayerManager tests still pass**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-engine/tests/LayerManager.test.ts --reporter=verbose 2>&1
```

Expected: 4 passing (existing tests unchanged — `layerType` defaults to `'raster'`).

- [ ] **Step 9.3: Update `index.ts` exports**

Add to `web/chroma-engine/src/index.ts`:

```typescript
export { ColorManager }              from './ColorManager.js';
export type { CmykColor, RgbColor, ColorProfile } from './ColorManager.js';

export { VectorRenderer }            from './VectorRenderer.js';
export type { VectorObject, VectorObjectType } from './VectorRenderer.js';

export { TextureLayerRenderer }      from './TextureLayerRenderer.js';
export type { TextureLayerConfig }   from './TextureLayerRenderer.js';

export { AdjustmentRenderer, applyLevelsCpu, applyHueSatCpu, applyBrightnessContrastCpu } from './AdjustmentRenderer.js';
export type {
  AdjustmentType, LevelsParams, HueSatParams,
  BrightnessContrastParams, VibranceParams, CurvesParams,
} from './AdjustmentRenderer.js';

// Also re-export LayerType from LayerManager:
export type { LayerType } from './LayerManager.js';
```

- [ ] **Step 9.4: Verify full chroma-engine type-check passes**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-engine
npx tsc --noEmit 2>&1
```

Expected: no errors.

- [ ] **Step 9.5: Run all chroma-engine tests**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run chroma-engine/tests/ --reporter=verbose 2>&1
```

Expected: all passing (LayerManager + AutoSave existing + ColorManager + VectorRenderer + AdjustmentRenderer).

- [ ] **Step 9.6: Run all backend tests to confirm nothing broken**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
NODE_ENV=test node --test $(find tests -name '*.test.ts' | sort) 2>&1 | tail -10
```

Expected: 0 failures.

- [ ] **Step 9.7: Commit**

```bash
git add web/chroma-engine/src/LayerManager.ts web/chroma-engine/src/index.ts
git commit -m "feat(chroma-engine): extend LayerMeta with layerType + animation fields, export all new Phase 1 classes"
```

---

## Task 10: Final Integration Check

- [ ] **Step 10.1: Run all web tests**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx vitest run --reporter=verbose 2>&1 | tail -20
```

Expected: 0 failures. New count should include ColorManager (7), VectorRenderer (9), AdjustmentRenderer (7) on top of existing 452.

- [ ] **Step 10.2: Run all backend tests**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
NODE_ENV=test node --test $(find tests -name '*.test.ts' | sort) 2>&1 | tail -10
```

Expected: 0 failures.

- [ ] **Step 10.3: Type-check all portals**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npx tsc -p chroma-artist-portal/tsconfig.json --noEmit 2>&1
```

Expected: no errors.

- [ ] **Step 10.4: Final commit — Phase 1 complete**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git add -A
git commit -m "feat(cma): Phase 1 foundation complete — layer types, color model, asset service, engine renderers"
```

---

## Next Steps

Phase 1 ships the full foundation. Once merged:

- **Phase 2 plan:** `docs/superpowers/plans/2026-04-09-cma-phase2-creative-engine.md`
  Brush tips + grain, CMYK picker UI, soft-proof toggle, palette groups, harmony generator, gradient tool, texture layer UI.

- **Phase 3 plan:** `docs/superpowers/plans/2026-04-09-cma-phase3-tools.md`
  Vector shape primitives + preset library, font system, text effects, selection tools, adjustment layer UI.

- **Phase 4 plan:** `docs/superpowers/plans/2026-04-09-cma-phase4-motion.md`
  Animation timeline editor, keyframe system, motion presets, HEVC/WebM/APNG/GIF export via FFmpeg.
