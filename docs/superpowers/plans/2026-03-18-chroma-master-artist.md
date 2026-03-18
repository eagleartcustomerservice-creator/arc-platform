# Chroma Master Artist — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a professional-grade artist creation portal (Illustrator + InDesign + Freeform class) that feeds into the existing Chroma Master Studio reproduction pipeline — creating a closed-loop from creation → editioning → proof → print → verification.

**Architecture:** Separate Next.js portal (`web/chroma-artist-portal/`) sharing one Fastify backend with CMS. CMA documents export as deterministic raster masters into CMS sessions for proof/verification. Shared WebGL engine extracted to `packages/chroma-engine/`. Plugin-based tool system where tools emit commands (never mutate directly), enabling undo/redo, multiplayer, and deterministic exports.

**Tech Stack:** Next.js 15, React 19, TypeScript, WebGL2, Sharp (server compositor), SQLite (better-sqlite3), Fastify 5, JWT + CBAC auth

---

## Plan Structure

This build is decomposed into 7 sub-plans, each producing working, testable software:

| Sub-Plan | Name | Dependencies | Estimated Tasks |
|----------|------|-------------|----------------|
| 1 | Foundation | None | 12 |
| 2 | Document Kernel | 1 | 15 |
| 3 | Rendering Engine | 1 | 18 |
| 4 | Tool System | 2, 3 | 22 |
| 5 | Server Compositor + Export Bridge | 1, 2 | 10 |
| 6 | Edition System | 2, 4 | 8 |
| 7 | Professional UI Shell | 3, 4 | 14 |

**Total estimated tasks: ~99**

Build order: 1 → (2 + 3 in parallel) → 4 → 5 → (6 + 7 in parallel)

---

## Sub-Plan 1: Foundation

**Goal:** Portal scaffold, database schema, backend service skeleton, auth capabilities, API client methods — everything needed before document/rendering work begins.

### File Structure

```
# New files
db/migrations/440_cma_documents.sql
src/services/cmaDocumentService.ts
src/routes/chromaMasterArtist.ts
src/auth/capabilities.ts                          # MODIFY — add CMA_* caps
src/auth/roleMap.ts                                # MODIFY — wire caps to roles
web/chroma-artist-portal/                          # New portal (scaffold)
  app/layout.tsx
  app/page.tsx
  app/login/page.tsx
  app/globals.css
  app/artist/page.tsx                              # Document list
  app/artist/[docId]/page.tsx                      # Editor entry
  components/ArtistShell.tsx                       # Top-level shell
  next.config.ts
  package.json
  tsconfig.json
  postcss.config.mjs
web/shared/lib/types.ts                            # MODIFY — add CMA types
web/shared/lib/api-client.ts                       # MODIFY — add CMA API methods
```

---

### Task 1.1: Database Migration — CMA Tables

**Files:**
- Create: `db/migrations/440_cma_documents.sql`

- [ ] **Step 1: Write the migration SQL**

```sql
-- =============================================================================
-- 440 — Chroma Master Artist: Documents, Versions, Exports
--
-- Three core tables for the CMA document lifecycle:
--   1. cma_documents — top-level document metadata
--   2. cma_document_versions — immutable snapshots (doc_json)
--   3. cma_exports — export jobs bridging CMA → CMS sessions
-- =============================================================================

CREATE TABLE IF NOT EXISTS cma_documents (
  doc_id                TEXT PRIMARY KEY,
  title                 TEXT NOT NULL DEFAULT 'Untitled',
  description           TEXT,
  owner_person_id       TEXT NOT NULL,
  color_spec_id         TEXT,
  pipeline_version      TEXT,
  canvas_width_px       INTEGER NOT NULL DEFAULT 3000,
  canvas_height_px      INTEGER NOT NULL DEFAULT 3000,
  canvas_dpi            INTEGER NOT NULL DEFAULT 300,
  status                TEXT NOT NULL DEFAULT 'active'
                        CHECK(status IN ('active','archived','deleted')),
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_cma_documents_owner
  ON cma_documents(owner_person_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS cma_document_versions (
  version_id            TEXT PRIMARY KEY,
  doc_id                TEXT NOT NULL REFERENCES cma_documents(doc_id) ON DELETE CASCADE,
  version_number        INTEGER NOT NULL,
  doc_json              TEXT NOT NULL,
  doc_json_sha256       TEXT NOT NULL,
  asset_bundle_hash     TEXT,
  font_manifest_hash    TEXT,
  snapshot_label        TEXT,
  created_by            TEXT NOT NULL,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(doc_id, version_number),
  UNIQUE(doc_id, doc_json_sha256)
);

CREATE INDEX IF NOT EXISTS idx_cma_doc_versions_doc
  ON cma_document_versions(doc_id, version_number DESC);

CREATE TABLE IF NOT EXISTS cma_exports (
  export_id             TEXT PRIMARY KEY,
  doc_id                TEXT NOT NULL REFERENCES cma_documents(doc_id) ON DELETE CASCADE,
  version_id            TEXT NOT NULL REFERENCES cma_document_versions(version_id) ON DELETE CASCADE,
  canvas_id             TEXT NOT NULL,
  status                TEXT NOT NULL DEFAULT 'pending'
                        CHECK(status IN ('pending','compositing','bridging','completed','failed')),
  master_object_key     TEXT,
  master_sha256         TEXT,
  master_width          INTEGER,
  master_height         INTEGER,
  master_dpi            INTEGER,
  cms_session_id        TEXT,
  proof_graph_json      TEXT,
  color_spec_id         TEXT,
  pipeline_version      TEXT,
  error_message         TEXT,
  params_json           TEXT,
  created_by            TEXT NOT NULL,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  completed_at          TEXT
);

CREATE INDEX IF NOT EXISTS idx_cma_exports_doc
  ON cma_exports(doc_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cma_exports_status
  ON cma_exports(status, created_at DESC);
```

- [ ] **Step 2: Verify migration runs cleanly**

Run: `sqlite3 db/arc.sqlite < db/migrations/440_cma_documents.sql`
Expected: No errors, tables created

- [ ] **Step 3: Commit**

```bash
git add db/migrations/440_cma_documents.sql
git commit -m "feat(cma): add document, version, export tables (migration 440)"
```

---

### Task 1.2: Auth Capabilities — CMA Permissions

**Files:**
- Modify: `src/auth/capabilities.ts`
- Modify: `src/auth/roleMap.ts`

- [ ] **Step 1: Add CMA capabilities to capabilities.ts**

Add after the existing CMS capabilities block:

```typescript
// ── Chroma Master Artist ──────────────────────────────────
CMA_DOCUMENTS_CREATE:    'cap:cma.documents.create',
CMA_DOCUMENTS_READ:      'cap:cma.documents.read',
CMA_DOCUMENTS_UPDATE:    'cap:cma.documents.update',
CMA_DOCUMENTS_DELETE:    'cap:cma.documents.delete',
CMA_VERSIONS_CREATE:     'cap:cma.versions.create',
CMA_VERSIONS_READ:       'cap:cma.versions.read',
CMA_EXPORT_CREATE:       'cap:cma.export.create',
CMA_EXPORT_READ:         'cap:cma.export.read',
CMA_ADMIN:               'cap:cma.admin',
```

- [ ] **Step 2: Wire capabilities to roles in roleMap.ts**

Add CMA caps to the `artist` and `admin` roles (follow existing pattern).

- [ ] **Step 3: Commit**

```bash
git add src/auth/capabilities.ts src/auth/roleMap.ts
git commit -m "feat(cma): add CMA auth capabilities and role mappings"
```

---

### Task 1.3: Backend Service — CmaDocumentService

**Files:**
- Create: `src/services/cmaDocumentService.ts`

- [ ] **Step 1: Write failing test**

Create: `tests/services/cmaDocumentService.test.ts`

```typescript
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';

describe('CmaDocumentService', () => {
  let db: Database.Database;
  let svc: any;

  before(async () => {
    db = new Database(':memory:');
    // Run migrations inline for test
    db.exec(`
      CREATE TABLE cma_documents (
        doc_id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT 'Untitled',
        description TEXT, owner_person_id TEXT NOT NULL,
        color_spec_id TEXT, pipeline_version TEXT,
        canvas_width_px INTEGER NOT NULL DEFAULT 3000,
        canvas_height_px INTEGER NOT NULL DEFAULT 3000,
        canvas_dpi INTEGER NOT NULL DEFAULT 300,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE TABLE cma_document_versions (
        version_id TEXT PRIMARY KEY, doc_id TEXT NOT NULL,
        version_number INTEGER NOT NULL, doc_json TEXT NOT NULL,
        doc_json_sha256 TEXT NOT NULL, asset_bundle_hash TEXT,
        font_manifest_hash TEXT, snapshot_label TEXT,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        UNIQUE(doc_id, version_number), UNIQUE(doc_id, doc_json_sha256)
      );
      CREATE TABLE cma_exports (
        export_id TEXT PRIMARY KEY, doc_id TEXT NOT NULL,
        version_id TEXT NOT NULL, canvas_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        master_object_key TEXT, master_sha256 TEXT,
        master_width INTEGER, master_height INTEGER, master_dpi INTEGER,
        cms_session_id TEXT, proof_graph_json TEXT,
        color_spec_id TEXT, pipeline_version TEXT,
        error_message TEXT, params_json TEXT,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        completed_at TEXT
      );
    `);
    const { CmaDocumentService } = await import('../../src/services/cmaDocumentService.js');
    svc = new CmaDocumentService(db, console);
  });

  after(() => db.close());

  it('creates a document', () => {
    const doc = svc.createDocument({
      title: 'Test Artwork',
      owner_person_id: 'person_abc',
      canvas_width_px: 4000,
      canvas_height_px: 3000,
      canvas_dpi: 300,
    });
    assert.ok(doc.doc_id.startsWith('cma_'));
    assert.equal(doc.title, 'Test Artwork');
    assert.equal(doc.status, 'active');
  });

  it('creates a version snapshot', () => {
    const docs = svc.listDocuments({ owner_person_id: 'person_abc' });
    const ver = svc.createVersion({
      doc_id: docs[0].doc_id,
      doc_json: JSON.stringify({ canvases: [], layers: [] }),
      created_by: 'person_abc',
    });
    assert.ok(ver.version_id.startsWith('cmv_'));
    assert.equal(ver.version_number, 1);
  });

  it('lists documents for owner', () => {
    const docs = svc.listDocuments({ owner_person_id: 'person_abc' });
    assert.equal(docs.length, 1);
    assert.equal(docs[0].title, 'Test Artwork');
  });

  it('gets document by id', () => {
    const docs = svc.listDocuments({ owner_person_id: 'person_abc' });
    const doc = svc.getDocumentById(docs[0].doc_id);
    assert.equal(doc.title, 'Test Artwork');
  });

  it('creates an export job', () => {
    const docs = svc.listDocuments({ owner_person_id: 'person_abc' });
    const versions = svc.listVersions(docs[0].doc_id);
    const exp = svc.createExport({
      doc_id: docs[0].doc_id,
      version_id: versions[0].version_id,
      canvas_id: 'canv_main',
      created_by: 'person_abc',
    });
    assert.ok(exp.export_id.startsWith('cmx_'));
    assert.equal(exp.status, 'pending');
  });
});
```

- [ ] **Step 2: Run test — verify it fails**

Run: `NODE_ENV=test node --test tests/services/cmaDocumentService.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement CmaDocumentService**

```typescript
// src/services/cmaDocumentService.ts
import type Database from 'better-sqlite3';
import crypto from 'node:crypto';

function genId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function sha256(data: string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export class CmaDocumentService {
  private readonly db: Database.Database;
  private readonly log: any;

  constructor(db: Database.Database, logger: any) {
    this.db = db;
    this.log = logger;
  }

  // ── Documents ──────────────────────────────────────────

  createDocument(input: {
    title?: string;
    description?: string;
    owner_person_id: string;
    color_spec_id?: string;
    pipeline_version?: string;
    canvas_width_px?: number;
    canvas_height_px?: number;
    canvas_dpi?: number;
  }) {
    const doc_id = genId('cma');
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO cma_documents (doc_id, title, description, owner_person_id,
        color_spec_id, pipeline_version, canvas_width_px, canvas_height_px, canvas_dpi,
        status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `).run(
      doc_id,
      input.title ?? 'Untitled',
      input.description ?? null,
      input.owner_person_id,
      input.color_spec_id ?? null,
      input.pipeline_version ?? null,
      input.canvas_width_px ?? 3000,
      input.canvas_height_px ?? 3000,
      input.canvas_dpi ?? 300,
      now, now,
    );
    return this.getDocumentById(doc_id)!;
  }

  getDocumentById(doc_id: string) {
    return this.db.prepare('SELECT * FROM cma_documents WHERE doc_id = ?').get(doc_id) as any;
  }

  listDocuments(opts: { owner_person_id?: string; status?: string; limit?: number; offset?: number }) {
    const where: string[] = [];
    const params: any[] = [];
    if (opts.owner_person_id) { where.push('owner_person_id = ?'); params.push(opts.owner_person_id); }
    if (opts.status) { where.push('status = ?'); params.push(opts.status); }
    else { where.push("status != 'deleted'"); }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const limit = opts.limit ?? 50;
    const offset = opts.offset ?? 0;
    return this.db.prepare(`SELECT * FROM cma_documents ${clause} ORDER BY updated_at DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset) as any[];
  }

  updateDocument(doc_id: string, updates: { title?: string; description?: string; status?: string }) {
    const sets: string[] = [];
    const params: any[] = [];
    if (updates.title !== undefined) { sets.push('title = ?'); params.push(updates.title); }
    if (updates.description !== undefined) { sets.push('description = ?'); params.push(updates.description); }
    if (updates.status !== undefined) { sets.push('status = ?'); params.push(updates.status); }
    sets.push("updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')");
    params.push(doc_id);
    this.db.prepare(`UPDATE cma_documents SET ${sets.join(', ')} WHERE doc_id = ?`).run(...params);
    return this.getDocumentById(doc_id);
  }

  // ── Versions ───────────────────────────────────────────

  createVersion(input: {
    doc_id: string;
    doc_json: string;
    snapshot_label?: string;
    asset_bundle_hash?: string;
    font_manifest_hash?: string;
    created_by: string;
  }) {
    const version_id = genId('cmv');
    const doc_json_sha256 = sha256(input.doc_json);

    // Auto-increment version number
    const maxRow = this.db.prepare(
      'SELECT MAX(version_number) as mx FROM cma_document_versions WHERE doc_id = ?'
    ).get(input.doc_id) as any;
    const version_number = (maxRow?.mx ?? 0) + 1;

    this.db.prepare(`
      INSERT INTO cma_document_versions (version_id, doc_id, version_number,
        doc_json, doc_json_sha256, asset_bundle_hash, font_manifest_hash,
        snapshot_label, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      version_id, input.doc_id, version_number,
      input.doc_json, doc_json_sha256,
      input.asset_bundle_hash ?? null,
      input.font_manifest_hash ?? null,
      input.snapshot_label ?? null,
      input.created_by,
    );
    return this.getVersionById(version_id)!;
  }

  getVersionById(version_id: string) {
    return this.db.prepare('SELECT * FROM cma_document_versions WHERE version_id = ?').get(version_id) as any;
  }

  listVersions(doc_id: string) {
    return this.db.prepare(
      'SELECT * FROM cma_document_versions WHERE doc_id = ? ORDER BY version_number DESC'
    ).all(doc_id) as any[];
  }

  // ── Exports ────────────────────────────────────────────

  createExport(input: {
    doc_id: string;
    version_id: string;
    canvas_id: string;
    proof_graph_json?: string;
    color_spec_id?: string;
    pipeline_version?: string;
    params_json?: string;
    created_by: string;
  }) {
    const export_id = genId('cmx');
    this.db.prepare(`
      INSERT INTO cma_exports (export_id, doc_id, version_id, canvas_id,
        status, proof_graph_json, color_spec_id, pipeline_version, params_json, created_by)
      VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?)
    `).run(
      export_id, input.doc_id, input.version_id, input.canvas_id,
      input.proof_graph_json ?? null,
      input.color_spec_id ?? null,
      input.pipeline_version ?? null,
      input.params_json ?? null,
      input.created_by,
    );
    return this.getExportById(export_id)!;
  }

  getExportById(export_id: string) {
    return this.db.prepare('SELECT * FROM cma_exports WHERE export_id = ?').get(export_id) as any;
  }

  updateExportStatus(export_id: string, status: string, extra?: Record<string, any>) {
    const sets = ['status = ?'];
    const params: any[] = [status];
    if (extra) {
      for (const [k, v] of Object.entries(extra)) {
        sets.push(`${k} = ?`);
        params.push(v);
      }
    }
    if (status === 'completed') { sets.push("completed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')"); }
    params.push(export_id);
    this.db.prepare(`UPDATE cma_exports SET ${sets.join(', ')} WHERE export_id = ?`).run(...params);
    return this.getExportById(export_id);
  }

  listExports(doc_id: string) {
    return this.db.prepare(
      'SELECT * FROM cma_exports WHERE doc_id = ? ORDER BY created_at DESC'
    ).all(doc_id) as any[];
  }
}
```

- [ ] **Step 4: Run test — verify it passes**

Run: `NODE_ENV=test node --test tests/services/cmaDocumentService.test.ts`
Expected: 5/5 PASS

- [ ] **Step 5: Commit**

```bash
git add src/services/cmaDocumentService.ts tests/services/cmaDocumentService.test.ts
git commit -m "feat(cma): CmaDocumentService with documents, versions, exports"
```

---

### Task 1.4: Backend Routes — /v1/chroma-artist/*

**Files:**
- Create: `src/routes/chromaMasterArtist.ts`
- Modify: `src/server.ts`

- [ ] **Step 1: Create route file**

```typescript
// src/routes/chromaMasterArtist.ts
import type { FastifyInstance } from 'fastify';
import { CmaDocumentService } from '../services/cmaDocumentService.js';

export default async function chromaMasterArtistRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;
  const svc = new CmaDocumentService(db, fastify.log);

  // ── Documents ──────────────────────────────────────────

  fastify.post('/chroma-artist/documents', async (req, reply) => {
    const actor = (req as any).actor;
    const body = req.body as any;
    const doc = svc.createDocument({
      ...body,
      owner_person_id: actor.actor_person_id,
    });
    return reply.code(201).send({ ok: true, data: doc });
  });

  fastify.get('/chroma-artist/documents', async (req, reply) => {
    const actor = (req as any).actor;
    const query = req.query as any;
    const docs = svc.listDocuments({
      owner_person_id: query.all ? undefined : actor.actor_person_id,
      status: query.status,
      limit: Number(query.limit) || 50,
      offset: Number(query.offset) || 0,
    });
    return reply.send({ ok: true, data: docs });
  });

  fastify.get('/chroma-artist/documents/:docId', async (req, reply) => {
    const { docId } = req.params as any;
    const doc = svc.getDocumentById(docId);
    if (!doc) return reply.code(404).send({ ok: false, error: 'NOT_FOUND' });
    return reply.send({ ok: true, data: doc });
  });

  fastify.patch('/chroma-artist/documents/:docId', async (req, reply) => {
    const { docId } = req.params as any;
    const body = req.body as any;
    const doc = svc.updateDocument(docId, body);
    return reply.send({ ok: true, data: doc });
  });

  // ── Versions ───────────────────────────────────────────

  fastify.post('/chroma-artist/documents/:docId/versions', async (req, reply) => {
    const actor = (req as any).actor;
    const { docId } = req.params as any;
    const body = req.body as any;
    const ver = svc.createVersion({
      doc_id: docId,
      doc_json: typeof body.doc_json === 'string' ? body.doc_json : JSON.stringify(body.doc_json),
      snapshot_label: body.snapshot_label,
      asset_bundle_hash: body.asset_bundle_hash,
      font_manifest_hash: body.font_manifest_hash,
      created_by: actor.actor_person_id,
    });
    return reply.code(201).send({ ok: true, data: ver });
  });

  fastify.get('/chroma-artist/documents/:docId/versions', async (req, reply) => {
    const { docId } = req.params as any;
    const versions = svc.listVersions(docId);
    return reply.send({ ok: true, data: versions });
  });

  // ── Exports ────────────────────────────────────────────

  fastify.post('/chroma-artist/exports', async (req, reply) => {
    const actor = (req as any).actor;
    const body = req.body as any;
    const exp = svc.createExport({
      ...body,
      created_by: actor.actor_person_id,
    });
    // TODO: Task 5 — trigger compositor + CMS bridge async
    return reply.code(201).send({ ok: true, data: exp });
  });

  fastify.get('/chroma-artist/exports/:exportId', async (req, reply) => {
    const { exportId } = req.params as any;
    const exp = svc.getExportById(exportId);
    if (!exp) return reply.code(404).send({ ok: false, error: 'NOT_FOUND' });
    return reply.send({ ok: true, data: exp });
  });
}
```

- [ ] **Step 2: Register routes in server.ts**

Add import and registration after the existing CMS routes:

```typescript
import chromaMasterArtistRoutes from './routes/chromaMasterArtist.js';
// ... inside v1 registration block:
await v1.register(chromaMasterArtistRoutes);
```

- [ ] **Step 3: Add CMA routes to ROUTE_MAP**

Add the route entries to `src/routes/routeMap.ts` following existing CMS patterns.

- [ ] **Step 4: Build and verify server starts**

Run: `npm run build:app && PORT=3000 npx tsx dist-app/server.js`
Expected: Server starts, no errors

- [ ] **Step 5: Test endpoints with curl**

```bash
# Create document (requires valid JWT)
curl -s -X POST http://localhost:3000/v1/chroma-artist/documents \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"My First Artwork","canvas_width_px":4000,"canvas_height_px":3000}'
```

- [ ] **Step 6: Commit**

```bash
git add src/routes/chromaMasterArtist.ts src/server.ts src/routes/routeMap.ts
git commit -m "feat(cma): backend routes for documents, versions, exports"
```

---

### Task 1.5: Frontend Types — CMA Type Definitions

**Files:**
- Modify: `web/shared/lib/types.ts`

- [ ] **Step 1: Add CMA types**

Add after the existing CMS type block:

```typescript
// ── Chroma Master Artist (CMA) ────────────────────────────

export type CmaDocumentStatus = 'active' | 'archived' | 'deleted';
export type CmaExportStatus = 'pending' | 'compositing' | 'bridging' | 'completed' | 'failed';

export interface CmaDocument {
  doc_id: string;
  title: string;
  description: string | null;
  owner_person_id: string;
  color_spec_id: string | null;
  pipeline_version: string | null;
  canvas_width_px: number;
  canvas_height_px: number;
  canvas_dpi: number;
  status: CmaDocumentStatus;
  created_at: string;
  updated_at: string;
}

export interface CmaDocumentVersion {
  version_id: string;
  doc_id: string;
  version_number: number;
  doc_json: string;
  doc_json_sha256: string;
  asset_bundle_hash: string | null;
  font_manifest_hash: string | null;
  snapshot_label: string | null;
  created_by: string;
  created_at: string;
}

export interface CmaExport {
  export_id: string;
  doc_id: string;
  version_id: string;
  canvas_id: string;
  status: CmaExportStatus;
  master_object_key: string | null;
  master_sha256: string | null;
  master_width: number | null;
  master_height: number | null;
  master_dpi: number | null;
  cms_session_id: string | null;
  color_spec_id: string | null;
  pipeline_version: string | null;
  error_message: string | null;
  created_by: string;
  created_at: string;
  completed_at: string | null;
}

/** CMA Document JSON schema — the full document model */
export interface CmaDocJson {
  schema: 'cma.document.v1';
  canvases: CmaCanvas[];
  layers: CmaLayer[];
  resources: CmaResource[];
}

export interface CmaCanvas {
  canvas_id: string;
  width_px: number;
  height_px: number;
  dpi: number;
  background: { mode: 'transparent' | 'solid'; rgba?: [number, number, number, number] };
}

export type CmaLayerKind = 'image' | 'paint' | 'text' | 'adjustment' | 'group';
export type CmaBlendMode = 'normal' | 'multiply' | 'screen' | 'overlay';

export interface CmaLayer {
  layer_id: string;
  canvas_id: string;
  name: string;
  kind: CmaLayerKind;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blend_mode: CmaBlendMode;
  transform?: { tx: number; ty: number; sx: number; sy: number; rot: number };
  asset?: { object_key: string; width: number; height: number };
  mask?: { object_key?: string };
}

export interface CmaResource {
  resource_id: string;
  kind: 'image' | 'font' | 'brush';
  object_key: string;
  sha256: string;
  mime: string;
  width?: number;
  height?: number;
}
```

- [ ] **Step 2: Commit**

```bash
git add web/shared/lib/types.ts
git commit -m "feat(cma): add CMA document types to shared types"
```

---

### Task 1.6: API Client — CMA Methods

**Files:**
- Modify: `web/shared/lib/api-client.ts`

- [ ] **Step 1: Add CMA API methods**

Add a `cma` namespace to the api object, following the existing `cms` pattern:

```typescript
cma: {
  listDocuments: (opts?: { status?: string; limit?: number; offset?: number }) =>
    request('GET', '/v1/chroma-artist/documents', { query: opts }),
  getDocument: (docId: string) =>
    request('GET', `/v1/chroma-artist/documents/${docId}`),
  createDocument: (body: { title?: string; canvas_width_px?: number; canvas_height_px?: number; canvas_dpi?: number }) =>
    request('POST', '/v1/chroma-artist/documents', { body }),
  updateDocument: (docId: string, body: { title?: string; description?: string; status?: string }) =>
    request('PATCH', `/v1/chroma-artist/documents/${docId}`, { body }),
  listVersions: (docId: string) =>
    request('GET', `/v1/chroma-artist/documents/${docId}/versions`),
  createVersion: (docId: string, body: { doc_json: any; snapshot_label?: string }) =>
    request('POST', `/v1/chroma-artist/documents/${docId}/versions`, { body }),
  createExport: (body: { doc_id: string; version_id: string; canvas_id: string }) =>
    request('POST', '/v1/chroma-artist/exports', { body }),
  getExport: (exportId: string) =>
    request('GET', `/v1/chroma-artist/exports/${exportId}`),
},
```

- [ ] **Step 2: Commit**

```bash
git add web/shared/lib/api-client.ts
git commit -m "feat(cma): add CMA API client methods"
```

---

### Task 1.7: Portal Scaffold — web/chroma-artist-portal

**Files:**
- Create: `web/chroma-artist-portal/` (entire portal scaffold)

- [ ] **Step 1: Create package.json**

```json
{
  "name": "@arc/chroma-artist",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "dev": "next dev -p 3510",
    "build": "next build",
    "start": "node ../scripts/start-standalone.mjs chroma-artist 3510",
    "lint": "eslint app --ext .ts,.tsx --no-eslintrc --config ../.eslintrc.portals.cjs --max-warnings=0",
    "type-check": "tsc --noEmit"
  },
  "dependencies": {
    "@arc/shared": "workspace:*",
    "next": "15.3.1",
    "react": "19.1.0",
    "react-dom": "19.1.0"
  },
  "devDependencies": {
    "@types/react": "^19.0.0",
    "typescript": "^5.7.0"
  }
}
```

- [ ] **Step 2: Create next.config.ts**

```typescript
import type { NextConfig } from 'next';
import path from 'node:path';

const nextConfig: NextConfig = {
  transpilePackages: ['@arc/shared'],
  output: 'standalone',
  outputFileTracingRoot: path.join(__dirname, '..'),
  eslint: { ignoreDuringBuilds: true },
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000',
    NEXT_PUBLIC_PORTAL: 'chroma-artist',
  },
};

export default nextConfig;
```

- [ ] **Step 3: Create tsconfig.json** (copy from chroma-portal, adjust paths)

- [ ] **Step 4: Create postcss.config.mjs** (copy from chroma-portal)

- [ ] **Step 5: Create app/globals.css**

```css
@import "../../shared/theme/arc-theme.css";

html, body {
  overflow: hidden;
  height: 100%;
}
```

- [ ] **Step 6: Create app/layout.tsx**

```tsx
import '@arc/shared/lib/env';
import type { Metadata } from 'next';
import { Providers } from '@arc/shared/auth/Providers';
import { SkeletonStyles } from '@arc/shared/components/Skeleton';
import { ArtistShell } from '../components/ArtistShell';
import './globals.css';

export const metadata: Metadata = {
  title: 'Chroma Master Artist',
  description: 'Professional creation studio for fine art masterworks',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Inter+Tight:wght@600;700&family=JetBrains+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-arc-black text-arc-text-1 antialiased font-sans">
        <SkeletonStyles />
        <Providers>
          <ArtistShell>{children}</ArtistShell>
        </Providers>
      </body>
    </html>
  );
}
```

- [ ] **Step 7: Create components/ArtistShell.tsx**

Follow the pattern from `web/chroma-portal/components/ChShell.tsx` — auth guard, header bar, navigation.

- [ ] **Step 8: Create app/page.tsx** (document list / dashboard)

- [ ] **Step 9: Create app/login/page.tsx** (copy from chroma-portal login)

- [ ] **Step 10: Create app/artist/page.tsx** (document gallery)

- [ ] **Step 11: Create app/artist/[docId]/page.tsx** (editor entry — placeholder)

- [ ] **Step 12: Verify portal builds and runs**

Run: `cd web/chroma-artist-portal && npm install && npm run dev`
Expected: Portal runs on http://localhost:3510, shows login page

- [ ] **Step 13: Commit**

```bash
git add web/chroma-artist-portal/
git commit -m "feat(cma): scaffold chroma-artist-portal (Next.js 15)"
```

---

### Task 1.8: Add Portal to Dev Orchestrator

**Files:**
- Modify: `web/package.json` (add dev:chroma-artist script)
- Modify: `scripts/dev-all.mjs` or equivalent orchestrator

- [ ] **Step 1: Add workspace entry and dev script**

- [ ] **Step 2: Verify `npm run dev:all` includes the new portal**

- [ ] **Step 3: Commit**

```bash
git commit -m "feat(cma): add chroma-artist-portal to dev orchestrator"
```

---

## Sub-Plan 2: Document Kernel (Planned — not yet written)

Covers: Document model (CmaDocJson), command system, history/undo engine, version snapshots, autosave.

## Sub-Plan 3: Rendering Engine (Planned — not yet written)

Covers: WebGL2 canvas, viewport controller (pan/zoom), layer rendering, color-managed display, texture management.

## Sub-Plan 4: Tool System (Planned — not yet written)

Covers: Tool framework, input pipeline, hit testing, v1 tools (Move, Hand/Zoom, Place Image, Brush, Eraser, Text, Crop, Lasso, Layer Masks).

## Sub-Plan 5: Server Compositor + Export Bridge (Planned — not yet written)

Covers: CmaRasterCompositorService, deterministic 16-bit compositing, CMS session bridge, proof render integration.

## Sub-Plan 6: Edition System (Planned — not yet written)

Covers: Border/mat presets, title block templates, edition numbering, batch export per edition.

## Sub-Plan 7: Professional UI Shell (Planned — not yet written)

Covers: Studio-grade toolbar, properties panel, layer panel, keyboard shortcuts, workspace layouts, preferences.
