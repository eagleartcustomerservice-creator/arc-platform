# Canvas Fundamentals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the CMA editor's single-texture canvas with per-layer GPU compositing, 12 blend modes, and auto-save so work survives a page refresh.

**Architecture:** Each layer stores a CPU `Uint8Array` (source of truth for save) and a `WebGLTexture` (consumed by compositor). A ping-pong GLSL compositor stacks layers with blend modes each frame. Strokes land in BrushEngine's scratch FBO; `endStroke()` un-premultiplies and merges into the active layer's CPU array, re-uploads to its GPU texture, and queues an 800ms-debounced PUT to the server.

**Tech Stack:** TypeScript, WebGL2, Fastify (Node.js), SQLite (better-sqlite3), Next.js 15 / React 19, Vitest (frontend tests), Node native test runner (backend tests).

---

## Codebase Context (read before starting any task)

- **Backend root:** `arc-core/` — Fastify server, SQLite migrations in `db/migrations/`, services in `src/services/`, routes in `src/routes/`
- **Route registration:** `src/server.ts` — imports route files and registers with `await v1.register(myRoutes)`
- **Frontend monorepo:** `arc-core/web/` — multiple Next.js apps + shared packages
- **chroma-engine package:** `web/chroma-engine/src/` — WebGL2 utilities (`EngineCore`, `BrushEngine`, shaders)
- **artist portal:** `web/chroma-artist-portal/` — Next.js app at port 3510
- **Shared API client:** `web/shared/lib/api-client.ts` — add all new CMA layer methods here
- **Backend test runner:** `cd arc-core && NODE_ENV=test node --experimental-strip-types --test --test-concurrency=1 tests/<file>.test.ts`
- **Frontend test runner:** `cd arc-core/web && npx vitest run`
- **Type-check (chroma-engine):** `cd arc-core/web/chroma-engine && npx tsc --noEmit`
- **Type-check (artist portal):** `cd arc-core/web/chroma-artist-portal && npx tsc --noEmit`

## Key Existing Files (read before modifying)

| File | What it does |
|------|-------------|
| `web/chroma-engine/src/BrushEngine.ts:77` | `beginStroke()` — needs FBO clear added |
| `web/chroma-engine/src/BrushEngine.ts:150` | `endStroke()` — returns premultiplied RGBA pixels via `gl.readPixels` |
| `web/chroma-engine/src/BrushEngine.ts:173` | `destroy()` — exists, releases FBO + program + VAO/VBO |
| `web/chroma-engine/src/EngineCore.ts:169` | `createFBO(w, h)` — allocates texture+framebuffer |
| `web/chroma-engine/src/EngineCore.ts:189` | `destroyFBO(fbo)` — releases GPU resources |
| `web/chroma-engine/src/EngineCore.ts:200` | `drawWithViewport(texture, w, h)` — applies pan/zoom to draw a texture to screen |
| `web/chroma-engine/src/EngineCore.ts:247` | `drawCheckerboard()` — draws the grey checker transparency background |
| `web/chroma-engine/src/shaders/blendModes.glsl.ts` | Existing ping-pong blend shader (use as reference for compositor) |
| `web/chroma-engine/src/index.ts` | Package exports — update to export new classes |
| `web/chroma-artist-portal/components/CmaCanvas.tsx` | Current canvas (rewrite in Task 9) |
| `web/chroma-artist-portal/hooks/useEditorState.ts` | Layer metadata + undo/redo React state (add `setLayers` in Task 5) |
| `arc-core/src/routes/chromaMasterArtist.ts` | Existing CMA document routes (reference for route style) |
| `arc-core/src/server.ts:705` | Where to add `v1.register(chromaMasterArtistLayerRoutes)` |
| `arc-core/db/migrations/441_rename_jarvis_to_cortex.sql` | Latest migration — next number is 442 |
| `web/shared/lib/api-client.ts:7151` | Existing `cma:` API client section |

---

## File Map

### New files
| Path | Responsibility |
|------|---------------|
| `arc-core/db/migrations/442_cma_layers.sql` | Schema: `cma_layers` + `cma_layer_pixels` tables |
| `arc-core/src/services/cmaLayerService.ts` | SQLite CRUD for layers + pixel blobs |
| `arc-core/src/routes/chromaMasterArtistLayers.ts` | Fastify routes for layer CRUD + pixels |
| `arc-core/tests/services/cmaLayer.test.ts` | Node test runner tests for CmaLayerService |
| `web/chroma-engine/src/LayerManager.ts` | CPU pixel ownership + GPU texture management |
| `web/chroma-engine/src/LayerCompositor.ts` | Ping-pong GLSL compositor with 12 blend modes |
| `web/chroma-engine/src/AutoSave.ts` | Debounced PUT for modified layers |
| `web/chroma-engine/tests/LayerManager.test.ts` | Vitest tests for CPU compositing logic |
| `web/chroma-engine/tests/AutoSave.test.ts` | Vitest tests for debounce + retry logic |

### Modified files
| Path | Change |
|------|--------|
| `arc-core/src/server.ts` | Import + register `chromaMasterArtistLayerRoutes` |
| `web/shared/lib/api-client.ts` | Add `cma.listLayers`, `cma.upsertLayer`, `cma.deleteLayer`, `cma.putLayerPixels`, `cma.getLayerPixels` |
| `web/chroma-engine/src/BrushEngine.ts` | `beginStroke()`: clear scratch FBO |
| `web/chroma-engine/src/index.ts` | Export `LayerManager`, `LayerCompositor`, `AutoSave` |
| `web/chroma-artist-portal/hooks/useEditorState.ts` | Add `setLayers(layers: Layer[])` |
| `web/chroma-artist-portal/components/CmaCanvas.tsx` | Full rewrite wiring LayerManager + LayerCompositor + AutoSave |

---

## Task 1: DB Migration — cma_layers + cma_layer_pixels

**Files:**
- Create: `arc-core/db/migrations/442_cma_layers.sql`

- [ ] **Step 1: Write the migration SQL**

```sql
-- 442  CMA Layer Persistence
-- Adds per-layer metadata and pixel blob storage for the Chroma Master Artist editor.

CREATE TABLE IF NOT EXISTS cma_layers (
  layer_id     TEXT    PRIMARY KEY,
  doc_id       TEXT    NOT NULL REFERENCES cma_documents(doc_id) ON DELETE CASCADE,
  name         TEXT    NOT NULL DEFAULT 'Layer',
  opacity      INTEGER NOT NULL DEFAULT 100,
  blend_mode   TEXT    NOT NULL DEFAULT 'normal',
  visible      INTEGER NOT NULL DEFAULT 1,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_cma_layers_doc_order
  ON cma_layers (doc_id, sort_order ASC);

CREATE TABLE IF NOT EXISTS cma_layer_pixels (
  layer_id    TEXT    PRIMARY KEY REFERENCES cma_layers(layer_id) ON DELETE CASCADE,
  pixels      BLOB    NOT NULL,
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
```

- [ ] **Step 2: Verify migration runs without errors**

```bash
cd arc-core
node --experimental-strip-types src/db/migrate.ts
```

Expected: No errors. Migration `442` appears in the log.

- [ ] **Step 3: Verify tables exist in the database**

```bash
cd arc-core
sqlite3 db/arc.sqlite ".tables" | tr ' ' '\n' | grep cma
```

Expected output includes:
```
cma_documents
cma_document_versions
cma_exports
cma_layer_pixels
cma_layers
```

- [ ] **Step 4: Commit**

```bash
git -C arc-core add db/migrations/442_cma_layers.sql
git -C arc-core commit -m "feat(cma): add cma_layers and cma_layer_pixels migration (#442)"
```

---

## Task 2: Backend CmaLayerService

**Files:**
- Create: `arc-core/src/services/cmaLayerService.ts`
- Create: `arc-core/tests/services/cmaLayer.test.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
// arc-core/tests/services/cmaLayer.test.ts
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { CmaLayerService } from '../../src/services/cmaLayerService.js';

function makeDb() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE cma_documents (
      doc_id TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT 'Untitled',
      description TEXT,
      owner_person_id TEXT NOT NULL,
      color_spec_id TEXT,
      pipeline_version TEXT,
      canvas_width_px INTEGER NOT NULL DEFAULT 3000,
      canvas_height_px INTEGER NOT NULL DEFAULT 3000,
      canvas_dpi INTEGER NOT NULL DEFAULT 300,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE cma_layers (
      layer_id   TEXT PRIMARY KEY,
      doc_id     TEXT NOT NULL,
      name       TEXT NOT NULL DEFAULT 'Layer',
      opacity    INTEGER NOT NULL DEFAULT 100,
      blend_mode TEXT NOT NULL DEFAULT 'normal',
      visible    INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE cma_layer_pixels (
      layer_id   TEXT PRIMARY KEY,
      pixels     BLOB NOT NULL,
      updated_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now'))
    );
    INSERT INTO cma_documents (doc_id, owner_person_id) VALUES ('doc_1', 'person_1');
  `);
  return db;
}

describe('CmaLayerService', () => {
  let svc: CmaLayerService;
  before(() => { svc = new CmaLayerService(makeDb()); });

  it('upserts and lists layers', () => {
    svc.upsertLayer({ layer_id: 'lyr_1', doc_id: 'doc_1', name: 'Background', sort_order: 0 });
    svc.upsertLayer({ layer_id: 'lyr_2', doc_id: 'doc_1', name: 'Foreground', sort_order: 1 });
    const layers = svc.listLayers('doc_1');
    assert.equal(layers.length, 2);
    assert.equal(layers[0].layer_id, 'lyr_1');
    assert.equal(layers[0].name, 'Background');
  });

  it('updates layer metadata on re-upsert', () => {
    svc.upsertLayer({ layer_id: 'lyr_1', doc_id: 'doc_1', name: 'Background', sort_order: 0 });
    svc.upsertLayer({ layer_id: 'lyr_1', doc_id: 'doc_1', name: 'BG Renamed', opacity: 80, sort_order: 0 });
    const layers = svc.listLayers('doc_1');
    const bg = layers.find(l => l.layer_id === 'lyr_1');
    assert.equal(bg?.name, 'BG Renamed');
    assert.equal(bg?.opacity, 80);
  });

  it('deletes a layer', () => {
    svc.upsertLayer({ layer_id: 'lyr_del', doc_id: 'doc_1', name: 'Delete Me', sort_order: 99 });
    svc.deleteLayer('lyr_del');
    const layers = svc.listLayers('doc_1');
    assert.ok(!layers.find(l => l.layer_id === 'lyr_del'));
  });

  it('upserts and retrieves pixel blob', () => {
    const pixels = Buffer.from([255, 0, 0, 255, 0, 255, 0, 255]); // 2 pixels RGBA
    svc.upsertPixels('lyr_1', pixels);
    const retrieved = svc.getPixels('lyr_1');
    assert.ok(retrieved !== null);
    assert.deepEqual(Array.from(retrieved!), Array.from(pixels));
  });

  it('returns null for missing pixels', () => {
    assert.equal(svc.getPixels('nonexistent'), null);
  });
});
```

- [ ] **Step 2: Run tests, confirm they fail**

```bash
cd arc-core
NODE_ENV=test node --experimental-strip-types --test tests/services/cmaLayer.test.ts
```

Expected: `TypeError: Cannot find module '../../src/services/cmaLayerService.js'`

- [ ] **Step 3: Implement CmaLayerService**

```typescript
// arc-core/src/services/cmaLayerService.ts
import type Database from 'better-sqlite3';

export interface LayerRow {
  layer_id: string;
  doc_id: string;
  name: string;
  opacity: number;
  blend_mode: string;
  visible: number;
  sort_order: number;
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
  }): LayerRow {
    this.db.prepare(`
      INSERT INTO cma_layers (layer_id, doc_id, name, opacity, blend_mode, visible, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (layer_id) DO UPDATE SET
        name       = excluded.name,
        opacity    = excluded.opacity,
        blend_mode = excluded.blend_mode,
        visible    = excluded.visible,
        sort_order = excluded.sort_order,
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    `).run(
      input.layer_id,
      input.doc_id,
      input.name ?? 'Layer',
      input.opacity ?? 100,
      input.blend_mode ?? 'normal',
      input.visible ?? 1,
      input.sort_order ?? 0,
    );
    return this.db.prepare('SELECT * FROM cma_layers WHERE layer_id = ?').get(input.layer_id) as LayerRow;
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

- [ ] **Step 4: Run tests, confirm they pass**

```bash
cd arc-core
NODE_ENV=test node --experimental-strip-types --test tests/services/cmaLayer.test.ts
```

Expected: All 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git -C arc-core add src/services/cmaLayerService.ts tests/services/cmaLayer.test.ts
git -C arc-core commit -m "feat(cma): add CmaLayerService with layer CRUD and pixel upsert"
```

---

## Task 3: Backend Layer Routes, Server Registration, and API Client

**Files:**
- Create: `arc-core/src/routes/chromaMasterArtistLayers.ts`
- Modify: `arc-core/src/server.ts` (add import + register)
- Modify: `web/shared/lib/api-client.ts` (add layer methods to `cma:` section)

- [ ] **Step 1: Create the route file**

```typescript
// arc-core/src/routes/chromaMasterArtistLayers.ts
import type { FastifyInstance } from 'fastify';
import { CmaLayerService } from '../services/cmaLayerService.js';

export default async function chromaMasterArtistLayerRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;
  const svc = new CmaLayerService(db);

  // Parse raw binary bodies for the pixels PUT endpoint
  fastify.addContentTypeParser(
    'application/octet-stream',
    { parseAs: 'buffer' },
    (_req: any, body: Buffer, done: (err: Error | null, body?: Buffer) => void) => done(null, body),
  );

  // ── Layers CRUD ───────────────────────────────────────────────

  // GET /chroma-artist/documents/:docId/layers
  fastify.get('/chroma-artist/documents/:docId/layers', async (req, reply) => {
    const { docId } = req.params as any;
    const layers = svc.listLayers(docId);
    return reply.send({ ok: true, data: layers });
  });

  // POST /chroma-artist/documents/:docId/layers
  fastify.post('/chroma-artist/documents/:docId/layers', async (req, reply) => {
    const { docId } = req.params as any;
    const body = req.body as any;
    const layer = svc.upsertLayer({
      layer_id: body.layer_id,
      doc_id: docId,
      name: body.name,
      opacity: body.opacity,
      blend_mode: body.blend_mode,
      visible: body.visible,
      sort_order: body.sort_order,
    });
    return reply.code(201).send({ ok: true, data: layer });
  });

  // PATCH /chroma-artist/documents/:docId/layers/:layerId
  fastify.patch('/chroma-artist/documents/:docId/layers/:layerId', async (req, reply) => {
    const { docId, layerId } = req.params as any;
    const body = req.body as any;
    const layer = svc.upsertLayer({ layer_id: layerId, doc_id: docId, ...body });
    return reply.send({ ok: true, data: layer });
  });

  // DELETE /chroma-artist/documents/:docId/layers/:layerId
  fastify.delete('/chroma-artist/documents/:docId/layers/:layerId', async (req, reply) => {
    const { layerId } = req.params as any;
    svc.deleteLayer(layerId);
    return reply.send({ ok: true });
  });

  // ── Pixel blobs ───────────────────────────────────────────────

  // GET /chroma-artist/documents/:docId/layers/:layerId/pixels
  fastify.get('/chroma-artist/documents/:docId/layers/:layerId/pixels', async (req, reply) => {
    const { layerId } = req.params as any;
    const pixels = svc.getPixels(layerId);
    if (!pixels) return reply.code(404).send({ ok: false, error: 'NOT_FOUND' });
    return reply
      .header('Content-Type', 'application/octet-stream')
      .send(pixels);
  });

  // PUT /chroma-artist/documents/:docId/layers/:layerId/pixels
  fastify.put('/chroma-artist/documents/:docId/layers/:layerId/pixels', async (req, reply) => {
    const { layerId } = req.params as any;
    const body = req.body as Buffer;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      return reply.code(400).send({ ok: false, error: 'EMPTY_BODY' });
    }
    svc.upsertPixels(layerId, body);
    return reply.send({ ok: true });
  });
}
```

- [ ] **Step 2: Register route in server.ts**

In `arc-core/src/server.ts`, add the import near line 76 (alongside `chromaMasterArtistRoutes`):

```typescript
import chromaMasterArtistLayerRoutes from './routes/chromaMasterArtistLayers.js';
```

And register it near line 705 (right after `chromaMasterArtistRoutes`):

```typescript
await v1.register(chromaMasterArtistLayerRoutes);
```

- [ ] **Step 3: Add layer methods to the API client**

In `web/shared/lib/api-client.ts`, find the `cma:` section (near line 7151) and add these methods before the closing `},` of the `cma` object:

```typescript
    listLayers: (docId: string) =>
      request(`/chroma-artist/documents/${encodeURIComponent(docId)}/layers`),

    upsertLayer: (docId: string, body: {
      layer_id: string; name?: string; opacity?: number;
      blend_mode?: string; visible?: number; sort_order?: number;
    }) =>
      request(`/chroma-artist/documents/${encodeURIComponent(docId)}/layers`, { method: 'POST', body }),

    patchLayer: (docId: string, layerId: string, body: {
      name?: string; opacity?: number; blend_mode?: string;
      visible?: number; sort_order?: number;
    }) =>
      request(`/chroma-artist/documents/${encodeURIComponent(docId)}/layers/${encodeURIComponent(layerId)}`, { method: 'PATCH', body }),

    deleteLayer: (docId: string, layerId: string) =>
      request(`/chroma-artist/documents/${encodeURIComponent(docId)}/layers/${encodeURIComponent(layerId)}`, { method: 'DELETE' }),

    putLayerPixels: async (docId: string, layerId: string, pixels: Uint8Array): Promise<void> => {
      const url = `${_baseUrl}${_apiPrefix}/chroma-artist/documents/${encodeURIComponent(docId)}/layers/${encodeURIComponent(layerId)}/pixels`;
      const headers: Record<string, string> = { 'Content-Type': 'application/octet-stream' };
      if (_sessionMode) {
        const csrf = getCsrfTokenFromCookie();
        if (csrf) headers['X-CSRF-Token'] = csrf;
      } else if (_accessToken) {
        headers.Authorization = `Bearer ${_accessToken}`;
      }
      const resp = await fetch(url, {
        method: 'PUT',
        headers,
        body: pixels,
        ...(_sessionMode ? { credentials: 'include' as RequestCredentials } : {}),
      });
      if (!resp.ok) throw new Error(`putLayerPixels failed: ${resp.status}`);
    },

    getLayerPixels: async (docId: string, layerId: string): Promise<Uint8Array | null> => {
      const url = `${_baseUrl}${_apiPrefix}/chroma-artist/documents/${encodeURIComponent(docId)}/layers/${encodeURIComponent(layerId)}/pixels`;
      const headers: Record<string, string> = {};
      if (_sessionMode) {
        const csrf = getCsrfTokenFromCookie();
        if (csrf) headers['X-CSRF-Token'] = csrf;
      } else if (_accessToken) {
        headers.Authorization = `Bearer ${_accessToken}`;
      }
      const resp = await fetch(url, {
        headers,
        ...(_sessionMode ? { credentials: 'include' as RequestCredentials } : {}),
      });
      if (resp.status === 404) return null;
      if (!resp.ok) throw new Error(`getLayerPixels failed: ${resp.status}`);
      return new Uint8Array(await resp.arrayBuffer());
    },
```

Note: `_baseUrl`, `_apiPrefix`, `_sessionMode`, `_accessToken`, and `getCsrfTokenFromCookie` are already in scope in the `api-client.ts` module. Look at how `cms.segmentSession` (near line 7131) uses the same pattern for raw fetch calls.

- [ ] **Step 4: Type-check the server**

```bash
cd arc-core
npx tsc --noEmit -p tsconfig.json 2>&1 | head -30
```

Expected: No errors.

- [ ] **Step 5: Type-check the shared api-client**

```bash
cd arc-core/web
npx tsc --noEmit -p shared/tsconfig.json 2>&1 | head -30
```

Expected: No errors (or only pre-existing errors unrelated to this change).

- [ ] **Step 6: Commit — two repos, two commits**

`arc-core` and `arc-core/web` are separate git repositories. Commit each separately:

```bash
# Backend: routes + server registration
git -C arc-core add src/routes/chromaMasterArtistLayers.ts src/server.ts
git -C arc-core commit -m "feat(cma): add layer CRUD + pixel endpoints, register routes"

# Frontend: api-client
git -C arc-core/web add shared/lib/api-client.ts
git -C arc-core/web commit -m "feat(cma): add layer + pixel methods to api-client"
```

---

## Task 4: BrushEngine — Clear Scratch FBO in beginStroke()

**Files:**
- Modify: `web/chroma-engine/src/BrushEngine.ts` (lines 77–79)

**Why:** Currently `beginStroke()` only resets `lastDabPos`. The scratch FBO retains pixels from the previous stroke, so the first frame of a new stroke shows ghost pixels from the old one.

- [ ] **Step 1: Read BrushEngine.ts lines 77–79**

```typescript
// Current beginStroke():
beginStroke(): void {
  this.lastDabPos = null;
}
```

- [ ] **Step 2: Add FBO clear**

Replace with:

```typescript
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
```

- [ ] **Step 3: Type-check**

```bash
cd arc-core/web/chroma-engine && npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 4: Manual smoke test**

Start the artist portal (`cd arc-core/web/chroma-artist-portal && npm run dev`), open a document, paint a stroke. Confirm: strokes no longer accumulate across beginStroke calls (each new stroke starts clean).

- [ ] **Step 5: Commit**

```bash
git -C arc-core/web add chroma-engine/src/BrushEngine.ts
git -C arc-core/web commit -m "fix(chroma-engine): clear scratch FBO at beginStroke to prevent ghost pixels"
```

---

## Task 5: useEditorState — Add setLayers for Server Hydration

**Files:**
- Modify: `web/chroma-artist-portal/hooks/useEditorState.ts`

**Why:** CmaCanvas needs to replace the default client-generated layers with layers fetched from the server on document open.

- [ ] **Step 1: Read useEditorState.ts**

Read `web/chroma-artist-portal/hooks/useEditorState.ts` in full before editing.

- [ ] **Step 2: Add setLayers to the hook body**

Find the `addLayer` callback (near line 110). Add `setLayers` below it:

```typescript
const setLayers = useCallback((incoming: Layer[]) => {
  setLayers_state(incoming);
  if (incoming.length > 0) {
    setActiveLayerIdState(incoming[incoming.length - 1].id);
  }
}, []);
```

Note: the internal `useState` setter is named `setLayers_state` to avoid a naming conflict. Change the `useState` declaration at line 76:

```typescript
const [layers, setLayers_state] = useState<Layer[]>(() => [makeLayer()]);
```

- [ ] **Step 3: Add setLayers to the return object**

In the `return {` block (near line 195), add:

```typescript
setLayers,
```

- [ ] **Step 4: Type-check**

```bash
cd arc-core/web/chroma-artist-portal && npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 5: Commit**

```bash
git -C arc-core/web add chroma-artist-portal/hooks/useEditorState.ts
git -C arc-core/web commit -m "feat(cma): add setLayers to useEditorState for server hydration"
```

---

## Task 6: LayerManager — CPU Pixel Management + GPU Texture Upload

**Files:**
- Create: `web/chroma-engine/src/LayerManager.ts`
- Create: `web/chroma-engine/tests/LayerManager.test.ts`

- [ ] **Step 1: Write the failing tests**

The CPU merge logic can be tested without WebGL (pass `null` for `gl` and skip GPU methods):

```typescript
// web/chroma-engine/tests/LayerManager.test.ts
import { describe, it } from 'vitest';
import { expect } from 'vitest';
import { LayerManager } from '../src/LayerManager';

// Minimal Layer type for tests (matches useEditorState.Layer)
const makeLayer = (id: string) => ({
  id, name: 'Layer', opacity: 100, blendMode: 'normal' as const, visible: true,
});

describe('LayerManager CPU compositing', () => {
  it('mergeStroke alpha-composites straight-alpha scratch onto transparent layer', () => {
    // 1x1 document
    const mgr = new LayerManager(null as any, 1, 1);
    mgr.addLayerCPU(makeLayer('lyr1'));

    // Scratch: a fully opaque red pixel (premultiplied: r=255*1, g=0, b=0, a=255)
    const scratch = new Uint8Array([255, 0, 0, 255]);
    mgr.mergeStroke('lyr1', scratch, false, null as any);

    const pixels = mgr.getCpuPixels('lyr1')!;
    // After un-premultiply: r=255, g=0, b=0, a=255.
    // Compositing onto transparent (a=0): result should be fully red.
    expect(pixels[0]).toBe(255); // R
    expect(pixels[1]).toBe(0);   // G
    expect(pixels[2]).toBe(0);   // B
    expect(pixels[3]).toBe(255); // A
  });

  it('mergeStroke un-premultiplies before compositing (50% opaque red over white)', () => {
    const mgr = new LayerManager(null as any, 1, 1);
    mgr.addLayerCPU(makeLayer('lyr1'));
    // Seed the layer with white (255, 255, 255, 255)
    const initial = new Uint8Array([255, 255, 255, 255]);
    mgr.getCpuPixels('lyr1')!.set(initial);

    // Scratch: premultiplied 50% opaque red => (128, 0, 0, 128)
    const scratch = new Uint8Array([128, 0, 0, 128]);
    mgr.mergeStroke('lyr1', scratch, false, null as any);

    const pixels = mgr.getCpuPixels('lyr1')!;
    // Un-premultiplied src: r=255, g=0, b=0, a=128 (0.5)
    // Alpha-over onto white: r = 255*0.5 + 255*0.5 = 255, g = 0*0.5 + 255*0.5 = 127, b = 127
    expect(pixels[0]).toBeGreaterThan(200); // R stays high
    expect(pixels[1]).toBeGreaterThan(100); // G partially covered
    expect(pixels[1]).toBeLessThan(150);
    expect(pixels[3]).toBe(255); // A remains fully opaque
  });

  it('mergeStroke eraser destination-out: transparent scratch erases layer pixels', () => {
    const mgr = new LayerManager(null as any, 1, 1);
    mgr.addLayerCPU(makeLayer('lyr1'));
    // Layer is solid red
    mgr.getCpuPixels('lyr1')!.set(new Uint8Array([255, 0, 0, 255]));

    // Eraser scratch: fully opaque white (premultiplied: 255, 255, 255, 255)
    const scratch = new Uint8Array([255, 255, 255, 255]);
    mgr.mergeStroke('lyr1', scratch, true /* eraser */, null as any);

    const pixels = mgr.getCpuPixels('lyr1')!;
    // Fully erased: alpha should be 0
    expect(pixels[3]).toBe(0);
  });

  it('serialize returns a copy of cpuPixels', () => {
    const mgr = new LayerManager(null as any, 2, 2);
    mgr.addLayerCPU(makeLayer('lyr1'));
    mgr.getCpuPixels('lyr1')!.fill(42);
    const copy = mgr.serialize('lyr1');
    expect(copy).toBeInstanceOf(Uint8Array);
    expect(copy[0]).toBe(42);
    // Modifying copy doesn't affect internal
    copy[0] = 0;
    expect(mgr.getCpuPixels('lyr1')![0]).toBe(42);
  });
});
```

- [ ] **Step 2: Run tests, confirm they fail**

```bash
cd arc-core/web && npx vitest run chroma-engine/tests/LayerManager.test.ts
```

Expected: `Cannot find module '../src/LayerManager'`

- [ ] **Step 3: Implement LayerManager**

```typescript
// web/chroma-engine/src/LayerManager.ts
import type { EngineCore, FBO } from './EngineCore';

export type BlendMode =
  | 'normal' | 'multiply' | 'screen' | 'overlay'
  | 'soft-light' | 'hard-light' | 'color-dodge' | 'color-burn'
  | 'darken' | 'lighten' | 'difference' | 'exclusion';

export interface LayerMeta {
  id: string;
  name: string;
  opacity: number;     // 0–100
  blendMode: BlendMode;
  visible: boolean;
}

export interface LayerState extends LayerMeta {
  cpuPixels: Uint8Array;         // straight-alpha RGBA, docWidth * docHeight * 4
  gpuTexture: WebGLTexture | null; // null when no WebGL context (test env)
}

export class LayerManager {
  private engine: EngineCore;
  private docWidth: number;
  private docHeight: number;
  private layers: Map<string, LayerState> = new Map();
  private order: string[] = []; // layer ids in display order (bottom to top)

  constructor(engine: EngineCore, docWidth: number, docHeight: number) {
    this.engine = engine;
    this.docWidth = docWidth;
    this.docHeight = docHeight;
  }

  /** Add a layer slot with zeroed cpuPixels and blank GPU texture. */
  addLayer(meta: LayerMeta, gl?: WebGL2RenderingContext): void {
    const cpuPixels = new Uint8Array(this.docWidth * this.docHeight * 4);
    const gpuTexture = gl ? this._createTexture(gl, cpuPixels) : null;
    this.layers.set(meta.id, { ...meta, cpuPixels, gpuTexture });
    if (!this.order.includes(meta.id)) this.order.push(meta.id);
  }

  /** Add a layer in CPU-only mode (no GPU texture). Used in tests and during
   *  document load before GL context is available. */
  addLayerCPU(meta: LayerMeta): void {
    const cpuPixels = new Uint8Array(this.docWidth * this.docHeight * 4);
    this.layers.set(meta.id, { ...meta, cpuPixels, gpuTexture: null });
    if (!this.order.includes(meta.id)) this.order.push(meta.id);
  }

  /** Load pixel data from the server (on document open). Creates GPU texture. */
  loadLayer(layerId: string, pixels: Uint8Array, gl: WebGL2RenderingContext): void {
    const state = this.layers.get(layerId);
    if (!state) return;
    state.cpuPixels.set(pixels.subarray(0, state.cpuPixels.length));
    if (state.gpuTexture) {
      this._uploadTexture(gl, state.gpuTexture, state.cpuPixels);
    } else {
      state.gpuTexture = this._createTexture(gl, state.cpuPixels);
    }
  }

  /**
   * Merge a stroke's premultiplied RGBA pixels into the layer's straight-alpha
   * cpuPixels, then re-upload the GPU texture.
   *
   * For brush strokes: alpha-over compositing.
   * For eraser: destination-out (clears alpha proportional to src alpha).
   *
   * @param gl  Pass null in test environments (skips GPU upload).
   */
  mergeStroke(
    layerId: string,
    premultPixels: Uint8Array,
    eraser: boolean,
    gl: WebGL2RenderingContext | null,
  ): void {
    const state = this.layers.get(layerId);
    if (!state) return;

    const dst = state.cpuPixels;
    const len = dst.length;

    for (let i = 0; i < len; i += 4) {
      const sA = premultPixels[i + 3]; // premultiplied alpha channel
      if (sA === 0) continue;          // transparent scratch pixel — nothing to do

      if (eraser) {
        // Destination-out: reduce dst alpha by src alpha
        const dA = dst[i + 3];
        const newA = Math.max(0, dA - sA);
        if (newA === 0) {
          dst[i] = dst[i + 1] = dst[i + 2] = dst[i + 3] = 0;
        } else {
          // Scale dst RGB to maintain correct straight-alpha values
          const scale = newA / dA;
          dst[i]     = Math.round(dst[i]     * scale);
          dst[i + 1] = Math.round(dst[i + 1] * scale);
          dst[i + 2] = Math.round(dst[i + 2] * scale);
          dst[i + 3] = newA;
        }
      } else {
        // Un-premultiply src
        const sAlpha = sA / 255;
        const sR = Math.round(premultPixels[i]     / sAlpha);
        const sG = Math.round(premultPixels[i + 1] / sAlpha);
        const sB = Math.round(premultPixels[i + 2] / sAlpha);

        // Porter-Duff over onto dst (straight alpha)
        const dA = dst[i + 3] / 255;
        const outA = sAlpha + dA * (1 - sAlpha);
        if (outA < 0.0001) continue;

        const outAInv = 1 / outA;
        dst[i]     = Math.round((sR * sAlpha + dst[i]     * dA * (1 - sAlpha)) * outAInv);
        dst[i + 1] = Math.round((sG * sAlpha + dst[i + 1] * dA * (1 - sAlpha)) * outAInv);
        dst[i + 2] = Math.round((sB * sAlpha + dst[i + 2] * dA * (1 - sAlpha)) * outAInv);
        dst[i + 3] = Math.round(outA * 255);
      }
    }

    if (gl && state.gpuTexture) {
      this._uploadTexture(gl, state.gpuTexture, dst);
    }
  }

  /** Restore cpuPixels from an undo snapshot and re-upload GPU texture. */
  restoreSnapshot(layerId: string, pixels: Uint8Array, gl: WebGL2RenderingContext): void {
    const state = this.layers.get(layerId);
    if (!state) return;
    state.cpuPixels.set(pixels.subarray(0, state.cpuPixels.length));
    if (state.gpuTexture) this._uploadTexture(gl, state.gpuTexture, state.cpuPixels);
  }

  setOpacity(layerId: string, opacity: number): void {
    const s = this.layers.get(layerId);
    if (s) s.opacity = opacity;
  }

  setBlendMode(layerId: string, blendMode: BlendMode): void {
    const s = this.layers.get(layerId);
    if (s) s.blendMode = blendMode;
  }

  setVisible(layerId: string, visible: boolean): void {
    const s = this.layers.get(layerId);
    if (s) s.visible = visible;
  }

  reorderLayers(orderedIds: string[]): void {
    this.order = orderedIds.filter(id => this.layers.has(id));
  }

  deleteLayer(layerId: string, gl?: WebGL2RenderingContext): void {
    const state = this.layers.get(layerId);
    if (!state) return;
    if (gl && state.gpuTexture) gl.deleteTexture(state.gpuTexture);
    this.layers.delete(layerId);
    this.order = this.order.filter(id => id !== layerId);
  }

  /** Returns cpuPixels copy for save / undo snapshot. */
  serialize(layerId: string): Uint8Array {
    const state = this.layers.get(layerId);
    if (!state) return new Uint8Array(0);
    return state.cpuPixels.slice();
  }

  /** Returns layers in bottom-to-top display order. */
  getLayers(): LayerState[] {
    return this.order
      .map(id => this.layers.get(id))
      .filter((s): s is LayerState => s !== undefined);
  }

  /** Direct access to cpuPixels (tests and internal use only). */
  getCpuPixels(layerId: string): Uint8Array | null {
    return this.layers.get(layerId)?.cpuPixels ?? null;
  }

  private _createTexture(gl: WebGL2RenderingContext, pixels: Uint8Array): WebGLTexture {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA,
      this.docWidth, this.docHeight, 0,
      gl.RGBA, gl.UNSIGNED_BYTE, pixels,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  private _uploadTexture(gl: WebGL2RenderingContext, tex: WebGLTexture, pixels: Uint8Array): void {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texSubImage2D(
      gl.TEXTURE_2D, 0, 0, 0,
      this.docWidth, this.docHeight,
      gl.RGBA, gl.UNSIGNED_BYTE, pixels,
    );
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  destroy(gl?: WebGL2RenderingContext): void {
    if (gl) {
      for (const state of this.layers.values()) {
        if (state.gpuTexture) gl.deleteTexture(state.gpuTexture);
      }
    }
    this.layers.clear();
    this.order = [];
  }
}
```

- [ ] **Step 4: Run tests**

```bash
cd arc-core/web && npx vitest run chroma-engine/tests/LayerManager.test.ts
```

Expected: All 4 tests pass.

- [ ] **Step 5: Type-check chroma-engine**

```bash
cd arc-core/web/chroma-engine && npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 6: Commit**

```bash
git -C arc-core/web add chroma-engine/src/LayerManager.ts chroma-engine/tests/LayerManager.test.ts
git -C arc-core/web commit -m "feat(chroma-engine): add LayerManager with CPU compositing and GPU texture management"
```

---

## Task 7: LayerCompositor — Ping-Pong Blend Mode Compositor

**Files:**
- Create: `web/chroma-engine/src/LayerCompositor.ts`

**Note:** WebGL cannot run in jsdom — this class is verified by type-check and manual smoke test only, not unit tests.

- [ ] **Step 1: Implement LayerCompositor**

The compositor uses a ping-pong technique: two FBOs (A and B) of document resolution. For each visible layer, it draws (FBO-A as base, layer texture as src) → FBO-B, then swaps. The final result FBO's texture is returned. CmaCanvas passes this to `engine.drawWithViewport()`.

For the active layer, the compositor first composites the scratch texture (live brush preview) on top of the layer's `gpuTexture` before compositing with the accumulated result.

Blend mode integer mapping (matches `BlendMode` string to GLSL switch):

| `BlendMode` string | int |
|---------------------|-----|
| `normal`            | 0   |
| `multiply`          | 1   |
| `screen`            | 2   |
| `overlay`           | 3   |
| `soft-light`        | 4   |
| `hard-light`        | 5   |
| `color-dodge`       | 6   |
| `color-burn`        | 7   |
| `darken`            | 8   |
| `lighten`           | 9   |
| `difference`        | 10  |
| `exclusion`         | 11  |

```typescript
// web/chroma-engine/src/LayerCompositor.ts
import type { EngineCore, FBO } from './EngineCore';
import type { LayerState, BlendMode } from './LayerManager';

const BLEND_MODE_INT: Record<BlendMode, number> = {
  'normal': 0, 'multiply': 1, 'screen': 2, 'overlay': 3,
  'soft-light': 4, 'hard-light': 5, 'color-dodge': 6, 'color-burn': 7,
  'darken': 8, 'lighten': 9, 'difference': 10, 'exclusion': 11,
};

// Fullscreen vert (same quad as EngineCore)
const VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_position;
out vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

// Fragment: blend one layer (u_layer) onto an accumulator (u_base).
// If u_hasScratch is true, first composites the scratch texture onto u_layer
// to show the live brush preview.
const FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_base;
uniform sampler2D u_layer;
uniform float     u_opacity;      // 0.0-1.0
uniform int       u_blendMode;
uniform sampler2D u_scratch;
uniform bool      u_hasScratch;

vec3 blendNormal(vec3 b,vec3 s){return s;}
vec3 blendMultiply(vec3 b,vec3 s){return b*s;}
vec3 blendScreen(vec3 b,vec3 s){return 1.0-(1.0-b)*(1.0-s);}
vec3 blendOverlay(vec3 b,vec3 s){
  return vec3(
    b.r<0.5?2.0*b.r*s.r:1.0-2.0*(1.0-b.r)*(1.0-s.r),
    b.g<0.5?2.0*b.g*s.g:1.0-2.0*(1.0-b.g)*(1.0-s.g),
    b.b<0.5?2.0*b.b*s.b:1.0-2.0*(1.0-b.b)*(1.0-s.b));}
vec3 blendSoftLight(vec3 b,vec3 s){
  return vec3(
    s.r<0.5?b.r-(1.0-2.0*s.r)*b.r*(1.0-b.r):b.r+(2.0*s.r-1.0)*(sqrt(b.r)-b.r),
    s.g<0.5?b.g-(1.0-2.0*s.g)*b.g*(1.0-b.g):b.g+(2.0*s.g-1.0)*(sqrt(b.g)-b.g),
    s.b<0.5?b.b-(1.0-2.0*s.b)*b.b*(1.0-b.b):b.b+(2.0*s.b-1.0)*(sqrt(b.b)-b.b));}
vec3 blendHardLight(vec3 b,vec3 s){return blendOverlay(s,b);}
vec3 blendColorDodge(vec3 b,vec3 s){return min(b/max(1.0-s,0.001),vec3(1.0));}
vec3 blendColorBurn(vec3 b,vec3 s){return 1.0-min((1.0-b)/max(s,0.001),vec3(1.0));}
vec3 blendDarken(vec3 b,vec3 s){return min(b,s);}
vec3 blendLighten(vec3 b,vec3 s){return max(b,s);}
vec3 blendDifference(vec3 b,vec3 s){return abs(b-s);}
vec3 blendExclusion(vec3 b,vec3 s){return b+s-2.0*b*s;}

vec3 applyBlend(int m,vec3 b,vec3 s){
  if(m==0)return blendNormal(b,s);
  if(m==1)return blendMultiply(b,s);
  if(m==2)return blendScreen(b,s);
  if(m==3)return blendOverlay(b,s);
  if(m==4)return blendSoftLight(b,s);
  if(m==5)return blendHardLight(b,s);
  if(m==6)return blendColorDodge(b,s);
  if(m==7)return blendColorBurn(b,s);
  if(m==8)return blendDarken(b,s);
  if(m==9)return blendLighten(b,s);
  if(m==10)return blendDifference(b,s);
  if(m==11)return blendExclusion(b,s);
  return s;
}

// Porter-Duff over (straight alpha)
vec4 over(vec4 src,vec4 dst){
  float a=src.a+dst.a*(1.0-src.a);
  if(a<0.001)return vec4(0.0);
  return vec4((src.rgb*src.a+dst.rgb*dst.a*(1.0-src.a))/a,a);
}

void main(){
  vec4 base=texture(u_base,v_uv);
  vec4 layer=texture(u_layer,v_uv);

  // Composite live scratch preview on top of layer texture
  if(u_hasScratch){
    vec4 scratch=texture(u_scratch,v_uv);
    if(scratch.a>0.001){
      // scratch is premultiplied — un-premultiply for over compositing
      vec3 scrRgb=scratch.rgb/scratch.a;
      layer=over(vec4(scrRgb,scratch.a),layer);
    }
  }

  // Apply layer opacity
  layer.a*=u_opacity;

  // Apply blend mode to RGB
  vec3 blended=applyBlend(u_blendMode,base.rgb,layer.rgb);
  vec4 result=over(vec4(blended,layer.a),base);
  fragColor=result;
}`;

export class LayerCompositor {
  private engine: EngineCore;
  private docWidth: number;
  private docHeight: number;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private fboA: FBO;
  private fboB: FBO;

  // Uniform locations
  private uBase: WebGLUniformLocation | null;
  private uLayer: WebGLUniformLocation | null;
  private uOpacity: WebGLUniformLocation | null;
  private uBlendMode: WebGLUniformLocation | null;
  private uScratch: WebGLUniformLocation | null;
  private uHasScratch: WebGLUniformLocation | null;

  constructor(engine: EngineCore, docWidth: number, docHeight: number) {
    this.engine = engine;
    this.docWidth = docWidth;
    this.docHeight = docHeight;

    const { gl } = engine;
    this.program = engine.createProgram(VERT, FRAG);

    // Fullscreen quad VAO
    const positions = new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.fboA = engine.createFBO(docWidth, docHeight);
    this.fboB = engine.createFBO(docWidth, docHeight);

    this.uBase      = gl.getUniformLocation(this.program, 'u_base');
    this.uLayer     = gl.getUniformLocation(this.program, 'u_layer');
    this.uOpacity   = gl.getUniformLocation(this.program, 'u_opacity');
    this.uBlendMode = gl.getUniformLocation(this.program, 'u_blendMode');
    this.uScratch   = gl.getUniformLocation(this.program, 'u_scratch');
    this.uHasScratch = gl.getUniformLocation(this.program, 'u_hasScratch');
  }

  /**
   * Composite all visible layers bottom-to-top over an opaque white base.
   * Returns the WebGLTexture containing the composited result.
   * CmaCanvas should pass this to engine.drawWithViewport().
   *
   * @param scratchTex  Live BrushEngine scratch texture (null when not painting)
   * @param scratchLayerId  Which layer the scratch belongs to
   */
  draw(
    layers: LayerState[],
    scratchTex: WebGLTexture | null,
    scratchLayerId: string,
  ): WebGLTexture {
    const { gl } = this.engine;
    gl.useProgram(this.program);

    // Initialize FBO-A with opaque white (the canvas background)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA.framebuffer);
    gl.viewport(0, 0, this.docWidth, this.docHeight);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // Ping-pong: composite each visible layer onto the accumulated result
    let current = this.fboA; // accumulated result lives here
    let target  = this.fboB; // draw into here, then swap

    for (const layer of layers) {
      if (!layer.visible || !layer.gpuTexture) continue;

      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
      gl.viewport(0, 0, this.docWidth, this.docHeight);
      gl.disable(gl.BLEND); // shader handles all blending

      gl.uniform1i(this.uBase, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, current.texture);

      gl.uniform1i(this.uLayer, 1);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, layer.gpuTexture);

      gl.uniform1f(this.uOpacity, layer.opacity / 100);
      gl.uniform1i(this.uBlendMode, BLEND_MODE_INT[layer.blendMode] ?? 0);

      const hasScratch = scratchTex !== null && layer.id === scratchLayerId;
      gl.uniform1i(this.uHasScratch, hasScratch ? 1 : 0);
      if (hasScratch && scratchTex) {
        gl.uniform1i(this.uScratch, 2);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, scratchTex);
      }

      gl.bindVertexArray(this.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindVertexArray(null);

      // Swap
      [current, target] = [target, current];
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.engine.canvas.width, this.engine.canvas.height);

    return current.texture; // final composited result
  }

  destroy(): void {
    const { gl } = this.engine;
    this.engine.destroyFBO(this.fboA);
    this.engine.destroyFBO(this.fboB);
    gl.deleteProgram(this.program);
    gl.deleteVertexArray(this.vao);
    gl.deleteBuffer(this.vbo);
  }
}
```

- [ ] **Step 2: Type-check**

```bash
cd arc-core/web/chroma-engine && npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git -C arc-core/web add chroma-engine/src/LayerCompositor.ts
git -C arc-core/web commit -m "feat(chroma-engine): add LayerCompositor with 12-blend-mode ping-pong compositor"
```

---

## Task 8: AutoSave — Debounced Layer PUT

**Files:**
- Create: `web/chroma-engine/src/AutoSave.ts`
- Create: `web/chroma-engine/tests/AutoSave.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// web/chroma-engine/tests/AutoSave.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AutoSave } from '../src/AutoSave';
import type { LayerManager } from '../src/LayerManager';

function makeMockLayerManager(pixels = new Uint8Array([1,2,3,4])): LayerManager {
  return { serialize: vi.fn().mockReturnValue(pixels) } as unknown as LayerManager;
}

describe('AutoSave', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('does not flush immediately on markDirty', () => {
    const putFn = vi.fn().mockResolvedValue(undefined);
    const mgr = makeMockLayerManager();
    const svc = new AutoSave('doc1', mgr, 500, putFn);
    svc.markDirty('lyr1');
    expect(putFn).not.toHaveBeenCalled();
    svc.destroy();
  });

  it('flushes after debounce timeout', async () => {
    const putFn = vi.fn().mockResolvedValue(undefined);
    const mgr = makeMockLayerManager();
    const svc = new AutoSave('doc1', mgr, 500, putFn);
    svc.markDirty('lyr1');
    await vi.advanceTimersByTimeAsync(500);
    expect(putFn).toHaveBeenCalledWith('doc1', 'lyr1', expect.any(Uint8Array));
    svc.destroy();
  });

  it('resets debounce on repeated markDirty', async () => {
    const putFn = vi.fn().mockResolvedValue(undefined);
    const mgr = makeMockLayerManager();
    const svc = new AutoSave('doc1', mgr, 500, putFn);
    svc.markDirty('lyr1');
    await vi.advanceTimersByTimeAsync(300);
    svc.markDirty('lyr1'); // reset
    await vi.advanceTimersByTimeAsync(300);
    expect(putFn).not.toHaveBeenCalled(); // 300+300=600, but debounce reset at 300
    await vi.advanceTimersByTimeAsync(200);
    expect(putFn).toHaveBeenCalledTimes(1);
    svc.destroy();
  });

  it('status transitions: unsaved → saving → saved', async () => {
    let resolveFlush!: () => void;
    const putFn = vi.fn().mockImplementation(() => new Promise<void>(r => { resolveFlush = r; }));
    const mgr = makeMockLayerManager();
    const svc = new AutoSave('doc1', mgr, 100, putFn);
    expect(svc.getStatus()).toBe('saved');
    svc.markDirty('lyr1');
    expect(svc.getStatus()).toBe('unsaved');
    await vi.advanceTimersByTimeAsync(100);
    expect(svc.getStatus()).toBe('saving');
    resolveFlush();
    await vi.advanceTimersByTimeAsync(0);
    expect(svc.getStatus()).toBe('saved');
    svc.destroy();
  });
});
```

- [ ] **Step 2: Run tests, confirm they fail**

```bash
cd arc-core/web && npx vitest run chroma-engine/tests/AutoSave.test.ts
```

Expected: `Cannot find module '../src/AutoSave'`

- [ ] **Step 3: Implement AutoSave**

```typescript
// web/chroma-engine/src/AutoSave.ts
import type { LayerManager } from './LayerManager';

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

export type PutPixelsFn = (
  docId: string,
  layerId: string,
  pixels: Uint8Array,
) => Promise<void>;

export class AutoSave {
  private docId: string;
  private layerManager: LayerManager;
  private debounceMs: number;
  private putPixels: PutPixelsFn;
  private dirty: Set<string> = new Set();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private status: SaveStatus = 'saved';

  constructor(
    docId: string,
    layerManager: LayerManager,
    debounceMs: number,
    putPixels?: PutPixelsFn,
  ) {
    this.docId = docId;
    this.layerManager = layerManager;
    this.debounceMs = debounceMs;
    this.putPixels = putPixels ?? this._defaultPut.bind(this);
  }

  markDirty(layerId: string): void {
    this.dirty.add(layerId);
    this.status = 'unsaved';
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), this.debounceMs);
  }

  async flush(): Promise<void> {
    if (this.dirty.size === 0) return;
    const toSave = [...this.dirty];
    this.dirty.clear();
    this.timer = null;
    this.status = 'saving';

    const results = await Promise.allSettled(
      toSave.map(layerId => {
        const pixels = this.layerManager.serialize(layerId);
        return this.putPixels(this.docId, layerId, pixels);
      }),
    );

    const anyFailed = results.some(r => r.status === 'rejected');
    if (anyFailed) {
      // Retry failed layers once after 2s
      const failedIds = toSave.filter((_, i) => results[i].status === 'rejected');
      setTimeout(async () => {
        const retries = await Promise.allSettled(
          failedIds.map(layerId => {
            const pixels = this.layerManager.serialize(layerId);
            return this.putPixels(this.docId, layerId, pixels);
          }),
        );
        const stillFailed = retries.some(r => r.status === 'rejected');
        this.status = stillFailed ? 'error' : (this.dirty.size > 0 ? 'unsaved' : 'saved');
      }, 2000);
    } else {
      this.status = this.dirty.size > 0 ? 'unsaved' : 'saved';
    }
  }

  getStatus(): SaveStatus {
    return this.status;
  }

  destroy(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private async _defaultPut(docId: string, layerId: string, pixels: Uint8Array): Promise<void> {
    // Import lazily to avoid circular deps; api-client is a browser module
    const { api } = await import('@arc/shared/lib/api-client');
    await (api.cma as any).putLayerPixels(docId, layerId, pixels);
  }
}
```

- [ ] **Step 4: Run tests**

```bash
cd arc-core/web && npx vitest run chroma-engine/tests/AutoSave.test.ts
```

Expected: All 4 tests pass.

- [ ] **Step 5: Type-check**

```bash
cd arc-core/web/chroma-engine && npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 6: Commit**

```bash
git -C arc-core/web add chroma-engine/src/AutoSave.ts chroma-engine/tests/AutoSave.test.ts
git -C arc-core/web commit -m "feat(chroma-engine): add AutoSave with debounced PUT and retry"
```

---

## Task 9: Export New Classes from chroma-engine index

**Files:**
- Modify: `web/chroma-engine/src/index.ts`

- [ ] **Step 1: Add exports**

Add to `web/chroma-engine/src/index.ts`:

```typescript
export { LayerManager } from './LayerManager';
export type { LayerMeta, LayerState, BlendMode } from './LayerManager';
export { LayerCompositor } from './LayerCompositor';
export { AutoSave } from './AutoSave';
export type { SaveStatus, PutPixelsFn } from './AutoSave';
```

- [ ] **Step 2: Type-check**

```bash
cd arc-core/web/chroma-engine && npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git -C arc-core/web add chroma-engine/src/index.ts
git -C arc-core/web commit -m "feat(chroma-engine): export LayerManager, LayerCompositor, AutoSave from index"
```

---

## Task 10: CmaCanvas Rewrite + Save Status Indicator

**Files:**
- Modify: `web/chroma-artist-portal/components/CmaCanvas.tsx` (full rewrite)
- Modify: `web/chroma-artist-portal/app/artist/[docId]/page.tsx` (add save status indicator to topbar)

**Note:** This task wires everything together. Read `CmaCanvas.tsx` and `page.tsx` in full before starting.

### CmaCanvas Rewrite

The new `CmaCanvas` creates a `LayerManager`, `LayerCompositor`, and `AutoSave` alongside `EngineCore` and `BrushEngine`. On mount it fetches layer metadata + pixels from the server. On stroke end it calls `mergeStroke`, `pushUndo`, and `autoSave.markDirty`. The render loop calls `compositor.draw()` → passes result texture to `engine.drawWithViewport()`.

Layer metadata mutations (add/delete/rename/opacity/blend mode/visibility/reorder) happen in `useEditorState` as before — but on the GPU side they're reflected by calling the corresponding `LayerManager` methods (and syncing to server via `api.cma.patchLayer`).

- [ ] **Step 1: Write the new CmaCanvas**

```typescript
// web/chroma-artist-portal/components/CmaCanvas.tsx
'use client';
import { useEffect, useRef, useCallback } from 'react';
import { EngineCore, BrushEngine, LayerManager, LayerCompositor, AutoSave } from '@arc/chroma-engine';
import type { SaveStatus } from '@arc/chroma-engine';
import type { Tool, BrushSettings, HsbColor, Layer, UndoEntry } from '@/hooks/useEditorState';
import { hsbToRgb } from './editor/ColorPanel';
import { api } from '@arc/shared/lib/api-client';

interface Props {
  docId: string;
  docWidth: number;
  docHeight: number;
  activeTool?: Tool;
  brushSettings?: BrushSettings;
  foregroundColor?: HsbColor;
  isPanningRef?: React.MutableRefObject<boolean>;
  layers?: Layer[];
  activeLayerId?: string;
  onReady?: (engine: EngineCore, brush: BrushEngine) => void;
  onStrokeEnd?: (entry: UndoEntry) => void;
  onColorPicked?: (color: HsbColor) => void;
  onLayersLoaded?: (layers: Layer[]) => void;
  onSaveStatusChange?: (status: SaveStatus) => void;
}

interface LiveProps {
  activeTool: Tool;
  brushSettings: BrushSettings;
  foregroundColor: HsbColor;
  isPanningRef: React.MutableRefObject<boolean>;
  activeLayerId: string;
  layers: Layer[];
  onStrokeEnd?: (entry: UndoEntry) => void;
  onColorPicked?: (color: HsbColor) => void;
  onSaveStatusChange?: (status: SaveStatus) => void;
}

const DEFAULT_BRUSH: BrushSettings = { size: 30, opacity: 100, hardness: 80, flow: 100 };
const DEFAULT_COLOR: HsbColor = { h: 0, s: 0, b: 0, a: 100 };
const DEFAULT_PANNING_REF: React.MutableRefObject<boolean> = { current: false };

export function CmaCanvas({
  docId,
  docWidth, docHeight,
  activeTool = 'brush',
  brushSettings = DEFAULT_BRUSH,
  foregroundColor = DEFAULT_COLOR,
  isPanningRef = DEFAULT_PANNING_REF,
  layers = [],
  activeLayerId = '',
  onReady, onStrokeEnd, onColorPicked, onLayersLoaded, onSaveStatusChange,
}: Props) {
  const canvasRef    = useRef<HTMLCanvasElement>(null);
  const engineRef    = useRef<EngineCore | null>(null);
  const brushRef     = useRef<BrushEngine | null>(null);
  const layerMgrRef  = useRef<LayerManager | null>(null);
  const compositorRef = useRef<LayerCompositor | null>(null);
  const autoSaveRef  = useRef<AutoSave | null>(null);
  const liveRef      = useRef<LiveProps>({
    activeTool, brushSettings, foregroundColor,
    isPanningRef, activeLayerId, layers, onStrokeEnd, onColorPicked, onSaveStatusChange,
  });
  const onReadyRef      = useRef(onReady);
  const onLayersLoadedRef = useRef(onLayersLoaded);

  // Keep live refs fresh every render
  useEffect(() => { onReadyRef.current = onReady; });
  useEffect(() => { onLayersLoadedRef.current = onLayersLoaded; });
  useEffect(() => {
    liveRef.current = {
      activeTool, brushSettings, foregroundColor,
      isPanningRef, activeLayerId, layers, onStrokeEnd, onColorPicked, onSaveStatusChange,
    };
  });

  // Sync layer metadata changes into LayerManager every render
  useEffect(() => {
    const mgr = layerMgrRef.current;
    if (!mgr) return;
    for (const layer of layers) {
      mgr.setOpacity(layer.id, layer.opacity);
      mgr.setBlendMode(layer.id, layer.blendMode as any);
      mgr.setVisible(layer.id, layer.visible);
    }
    mgr.reorderLayers(layers.map(l => l.id));
  }, [layers]);

  // Mount / unmount (once per docWidth/docHeight)
  useEffect(() => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;

    let engine: EngineCore;
    let brush: BrushEngine;
    let layerMgr: LayerManager;
    let compositor: LayerCompositor;
    let autoSave: AutoSave;

    try {
      engine    = new EngineCore(canvas);
      brush     = new BrushEngine(engine, docWidth, docHeight);
      layerMgr  = new LayerManager(engine, docWidth, docHeight);
      compositor = new LayerCompositor(engine, docWidth, docHeight);
      autoSave  = new AutoSave(
        docId,
        layerMgr,
        800,
        async (dId, lId, pixels) => {
          await (api.cma as any).putLayerPixels(dId, lId, pixels);
          liveRef.current.onSaveStatusChange?.(autoSave.getStatus());
        },
      );
    } catch (e) {
      console.error('[CmaCanvas] init failed:', e);
      return;
    }

    engineRef.current    = engine;
    brushRef.current     = brush;
    layerMgrRef.current  = layerMgr;
    compositorRef.current = compositor;
    autoSaveRef.current  = autoSave;

    engine.viewport.setImageSize(docWidth, docHeight);
    engine.viewport.attach(canvas, () => {});

    let fitted = false;
    const ro = new ResizeObserver(entries => {
      const { width, height } = entries[0]?.contentRect ?? {};
      if (!width || !height) return;
      engine.resize(width, height);
      if (!fitted) { engine.viewport.fit(); fitted = true; }
    });
    ro.observe(canvas.parentElement ?? canvas);

    // Load layers from server
    (async () => {
      try {
        const result = await (api.cma as any).listLayers(docId);
        const serverLayers: any[] = result?.data ?? [];

        if (serverLayers.length === 0) {
          // New document — create a default layer on the server
          const defaultLayer: Layer = {
            id: `layer-${Date.now()}-1`,
            name: 'Layer 1',
            opacity: 100,
            blendMode: 'normal',
            visible: true,
          };
          await (api.cma as any).upsertLayer(docId, {
            layer_id: defaultLayer.id,
            name: defaultLayer.name,
            opacity: defaultLayer.opacity,
            blend_mode: defaultLayer.blendMode,
            visible: 1,
            sort_order: 0,
          });
          layerMgr.addLayer(defaultLayer, engine.gl);
          onLayersLoadedRef.current?.([defaultLayer]);
        } else {
          // Hydrate from server
          const loadedLayers: Layer[] = serverLayers.map((sl: any) => ({
            id: sl.layer_id,
            name: sl.name,
            opacity: sl.opacity,
            blendMode: sl.blend_mode as any,
            visible: Boolean(sl.visible),
          }));
          // Add all layer slots first
          for (const layer of loadedLayers) {
            layerMgr.addLayer(layer, engine.gl);
          }
          layerMgr.reorderLayers(loadedLayers.map(l => l.id));
          // Load pixel data in parallel
          await Promise.all(
            loadedLayers.map(async layer => {
              try {
                const pixels = await (api.cma as any).getLayerPixels(docId, layer.id);
                if (pixels) layerMgr.loadLayer(layer.id, pixels, engine.gl);
              } catch { /* empty layer — leave transparent */ }
            }),
          );
          onLayersLoadedRef.current?.(loadedLayers);
        }
      } catch (e) {
        console.warn('[CmaCanvas] layer load failed:', e);
      }
    })();

    // Pointer events
    let painting = false;

    function pointerDown(e: PointerEvent) {
      const { activeTool, isPanningRef } = liveRef.current;
      if (isPanningRef.current) return;
      if (activeTool !== 'brush' && activeTool !== 'eraser') return;
      painting = true;
      canvas.setPointerCapture(e.pointerId);
      brush.beginStroke();
      paintDab(e);
    }

    function pointerMove(e: PointerEvent) {
      if (!painting) return;
      paintDab(e);
    }

    function pointerUp(e: PointerEvent) {
      if (!painting) return;
      painting = false;
      paintDab(e);
      commitStroke(e);
    }

    function pointerCancel() {
      if (!painting) return;
      painting = false;
      brush.endStroke(); // discard; beginStroke already cleared FBO
    }

    function paintDab(e: PointerEvent) {
      const { brushSettings, foregroundColor, activeTool } = liveRef.current;
      const doc = engine.screenToDoc(e.clientX, e.clientY);
      if (!doc) return;
      const [r, g, b] = hsbToRgb(foregroundColor.h, foregroundColor.s, foregroundColor.b);
      const alpha = Math.round(foregroundColor.a / 100 * 255);
      brush.addDab(
        doc.x, doc.y,
        brushSettings.size / 2,
        brushSettings.hardness,
        [r, g, b, alpha],
        (brushSettings.flow / 100) * (brushSettings.opacity / 100) * 100,
        activeTool === 'eraser',
      );
    }

    function commitStroke(e: PointerEvent) {
      const { activeLayerId, activeTool, onStrokeEnd, onSaveStatusChange } = liveRef.current;
      const scratchPixels = brush.endStroke();
      layerMgr.mergeStroke(activeLayerId, scratchPixels, activeTool === 'eraser', engine.gl);
      // Undo snapshot: copy of the merged cpuPixels
      const snapshot = layerMgr.serialize(activeLayerId);
      onStrokeEnd?.({ layerId: activeLayerId, pixels: snapshot });
      autoSave.markDirty(activeLayerId);
      onSaveStatusChange?.(autoSave.getStatus());
    }

    canvas.addEventListener('pointerdown', pointerDown);
    canvas.addEventListener('pointermove', pointerMove);
    canvas.addEventListener('pointerup', pointerUp);
    canvas.addEventListener('pointercancel', pointerCancel);

    // Render loop
    const { gl } = engine;
    engine.startRenderLoop(() => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.1, 0.1, 0.1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);

      engine.drawCheckerboard();

      const { layers: currentLayers, activeLayerId: activeId } = liveRef.current;
      const layerStates = layerMgr.getLayers();

      // Pass scratch texture only while painting
      const scratchTex = painting ? brush.getTexture() : null;
      const composited = compositor.draw(layerStates, scratchTex, activeId);
      engine.drawWithViewport(composited, docWidth, docHeight);
    });

    onReadyRef.current?.(engine, brush);

    return () => {
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerup', pointerUp);
      canvas.removeEventListener('pointercancel', pointerCancel);
      ro.disconnect();
      engine.viewport.detach(canvas);
      autoSave.destroy();
      compositor.destroy();
      layerMgr.destroy(engine.gl);
      brush.destroy();
      engine.destroy();
      engineRef.current = layerMgrRef.current = compositorRef.current = autoSaveRef.current = brushRef.current = null;
    };
  }, [docId, docWidth, docHeight]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full"
      style={{
        display: 'block',
        cursor: activeTool === 'brush' || activeTool === 'eraser' ? 'crosshair' : 'default',
      }}
    />
  );
}
```

### page.tsx Changes

Add `onLayersLoaded`, `onSaveStatusChange`, and save indicator to the topbar.

- [ ] **Step 2: Update page.tsx**

Read `web/chroma-artist-portal/app/artist/[docId]/page.tsx` first. Then:

1. Add `saveStatus` state:
```typescript
const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved' | 'error'>('saved');
```

2. Pass `docId` and new callbacks to `CmaCanvas`:
```tsx
<CmaCanvas
  docId={docId}
  docWidth={doc.canvas_width_px}
  docHeight={doc.canvas_height_px}
  ...existing props...
  onLayersLoaded={(serverLayers) => state.setLayers(serverLayers)}
  onSaveStatusChange={setSaveStatus}
/>
```

3. In the menubar `<div>` (line 85), add the save indicator after the title:
```tsx
<span className={`text-[10px] font-medium ${
  saveStatus === 'saved'   ? 'text-emerald-400' :
  saveStatus === 'saving'  ? 'text-arc-text-3' :
  saveStatus === 'error'   ? 'text-red-400' :
  'text-arc-text-3'
}`}>
  {saveStatus === 'saved'   ? '● Saved' :
   saveStatus === 'saving'  ? '● Saving…' :
   saveStatus === 'error'   ? '● Save failed' :
   '● Unsaved'}
</span>
```

4. Import `SaveStatus` from chroma-engine (needed for the type). Add to imports:
```typescript
import type { SaveStatus } from '@arc/chroma-engine';
```

- [ ] **Step 3: Type-check the artist portal**

```bash
cd arc-core/web/chroma-artist-portal && npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 4: Manual smoke test**

Start the backend and artist portal:
```bash
# Terminal 1
cd arc-core && node --experimental-strip-types src/server.ts

# Terminal 2
cd arc-core/web/chroma-artist-portal && npm run dev
```

Open a document. Verify:
1. Canvas shows white background (not dark gray)
2. Paint a stroke — it renders on the white canvas
3. Add a second layer from the panel — paint on it
4. Toggle layer visibility — strokes on hidden layer disappear
5. After 800ms idle, topbar shows "● Saved"
6. Refresh the page — painted strokes reappear (persistence works)

- [ ] **Step 5: Commit**

```bash
git -C arc-core/web add \
  chroma-artist-portal/components/CmaCanvas.tsx \
  chroma-artist-portal/app/artist/\[docId\]/page.tsx
git -C arc-core/web commit -m "feat(cma): integrate LayerManager/Compositor/AutoSave into CmaCanvas, add save indicator"
```

---

## Final Verification

- [ ] Run all frontend tests:
```bash
cd arc-core/web && npx vitest run
```
Expected: All tests pass including `LayerManager.test.ts` and `AutoSave.test.ts`.

- [ ] Run all backend tests:
```bash
cd arc-core && NODE_ENV=test node --experimental-strip-types --test --test-concurrency=1 tests/services/cmaLayer.test.ts
```
Expected: All 5 tests pass.

- [ ] Type-check all packages:
```bash
cd arc-core/web/chroma-engine && npx tsc --noEmit
cd arc-core/web/chroma-artist-portal && npx tsc --noEmit
```
Expected: No errors.
