import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';

describe('CmaDocumentService', () => {
  let db: InstanceType<typeof Database>;
  let svc: any;

  before(async () => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');

    // Create tables from migration 440_cma_documents.sql
    db.exec(`
      CREATE TABLE IF NOT EXISTS cma_documents (
        doc_id             TEXT    PRIMARY KEY,
        title              TEXT    NOT NULL DEFAULT 'Untitled',
        description        TEXT,
        owner_person_id    TEXT    NOT NULL,
        color_spec_id      TEXT,
        pipeline_version   TEXT,
        canvas_width_px    INTEGER NOT NULL DEFAULT 3000,
        canvas_height_px   INTEGER NOT NULL DEFAULT 3000,
        canvas_dpi         INTEGER NOT NULL DEFAULT 300,
        status             TEXT    NOT NULL DEFAULT 'active'
          CHECK (status IN ('active', 'archived', 'deleted')),
        color_profile      TEXT    NOT NULL DEFAULT 'sRGB',
        color_profile_icc_path TEXT DEFAULT NULL,
        created_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );

      CREATE INDEX IF NOT EXISTS idx_cma_documents_owner_status_updated
        ON cma_documents (owner_person_id, status, updated_at DESC);

      CREATE TABLE IF NOT EXISTS cma_document_versions (
        version_id          TEXT    PRIMARY KEY,
        doc_id              TEXT    NOT NULL REFERENCES cma_documents (doc_id) ON DELETE CASCADE,
        version_number      INTEGER NOT NULL,
        doc_json            TEXT    NOT NULL,
        doc_json_sha256     TEXT    NOT NULL,
        asset_bundle_hash   TEXT,
        font_manifest_hash  TEXT,
        snapshot_label      TEXT,
        created_by          TEXT    NOT NULL,
        created_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        UNIQUE (doc_id, version_number),
        UNIQUE (doc_id, doc_json_sha256)
      );

      CREATE INDEX IF NOT EXISTS idx_cma_document_versions_doc_version
        ON cma_document_versions (doc_id, version_number DESC);

      CREATE TABLE IF NOT EXISTS cma_exports (
        export_id          TEXT    PRIMARY KEY,
        doc_id             TEXT    NOT NULL REFERENCES cma_documents (doc_id) ON DELETE CASCADE,
        version_id         TEXT    NOT NULL REFERENCES cma_document_versions (version_id) ON DELETE CASCADE,
        canvas_id          TEXT    NOT NULL,
        status             TEXT    NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'compositing', 'bridging', 'completed', 'failed')),
        master_object_key  TEXT,
        master_sha256      TEXT,
        master_width       INTEGER,
        master_height      INTEGER,
        master_dpi         INTEGER,
        cms_session_id     TEXT,
        proof_graph_json   TEXT,
        color_spec_id      TEXT,
        pipeline_version   TEXT,
        error_message      TEXT,
        params_json        TEXT,
        created_by         TEXT    NOT NULL,
        created_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        completed_at       TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_cma_exports_doc_created
        ON cma_exports (doc_id, created_at DESC);

      CREATE INDEX IF NOT EXISTS idx_cma_exports_status_created
        ON cma_exports (status, created_at DESC);
    `);

    const { CmaDocumentService } = await import('../../dist-app/services/cmaDocumentService.js');
    svc = new CmaDocumentService(db, { info: () => {}, error: () => {} });
  });

  after(() => {
    db.close();
  });

  it('creates a document', () => {
    const doc = svc.createDocument({
      title: 'My Canvas',
      owner_person_id: 'person_001',
    });
    assert.ok(doc.doc_id.startsWith('cma_'), `doc_id should start with 'cma_', got: ${doc.doc_id}`);
    assert.equal(doc.title, 'My Canvas');
    assert.equal(doc.status, 'active');
    assert.equal(doc.owner_person_id, 'person_001');
    assert.equal(doc.canvas_width_px, 3000);
    assert.equal(doc.canvas_dpi, 300);
  });

  it('creates a version snapshot', () => {
    const doc = svc.createDocument({ owner_person_id: 'person_001' });
    const ver = svc.createVersion({
      doc_id: doc.doc_id,
      doc_json: JSON.stringify({ layers: [] }),
      snapshot_label: 'v1 initial',
      created_by: 'person_001',
    });
    assert.ok(ver.version_id.startsWith('cmv_'), `version_id should start with 'cmv_', got: ${ver.version_id}`);
    assert.equal(ver.version_number, 1);
    assert.equal(ver.doc_id, doc.doc_id);
    assert.equal(ver.snapshot_label, 'v1 initial');
    assert.equal(ver.created_by, 'person_001');
    assert.ok(typeof ver.doc_json_sha256 === 'string' && ver.doc_json_sha256.length === 64);
  });

  it('auto-increments version number', () => {
    const doc = svc.createDocument({ owner_person_id: 'person_002' });
    svc.createVersion({
      doc_id: doc.doc_id,
      doc_json: JSON.stringify({ layers: ['layer1'] }),
      created_by: 'person_002',
    });
    const ver2 = svc.createVersion({
      doc_id: doc.doc_id,
      doc_json: JSON.stringify({ layers: ['layer1', 'layer2'] }),
      created_by: 'person_002',
    });
    assert.equal(ver2.version_number, 2);
  });

  it('lists documents for owner', () => {
    const ownerId = 'person_list_test';
    svc.createDocument({ title: 'Doc A', owner_person_id: ownerId });
    svc.createDocument({ title: 'Doc B', owner_person_id: ownerId });
    const docs = svc.listDocuments({ owner_person_id: ownerId });
    assert.equal(docs.length, 2);
    const titles = docs.map((d: any) => d.title).sort();
    assert.deepEqual(titles, ['Doc A', 'Doc B']);
  });

  it('gets document by id', () => {
    const created = svc.createDocument({
      title: 'Lookup Test',
      owner_person_id: 'person_003',
      canvas_width_px: 4000,
      canvas_height_px: 5000,
      canvas_dpi: 600,
    });
    const fetched = svc.getDocumentById(created.doc_id);
    assert.equal(fetched.doc_id, created.doc_id);
    assert.equal(fetched.title, 'Lookup Test');
    assert.equal(fetched.canvas_width_px, 4000);
    assert.equal(fetched.canvas_height_px, 5000);
    assert.equal(fetched.canvas_dpi, 600);
  });

  it('updates a document', () => {
    const doc = svc.createDocument({ title: 'Original Title', owner_person_id: 'person_004' });
    const updated = svc.updateDocument(doc.doc_id, { title: 'Revised Title' });
    assert.equal(updated.title, 'Revised Title');
    assert.equal(updated.doc_id, doc.doc_id);
    // updated_at should have changed or be present
    assert.ok(typeof updated.updated_at === 'string');
  });

  it('creates an export job', () => {
    const doc = svc.createDocument({ owner_person_id: 'person_005' });
    const ver = svc.createVersion({
      doc_id: doc.doc_id,
      doc_json: JSON.stringify({ layers: [] }),
      created_by: 'person_005',
    });
    const exp = svc.createExport({
      doc_id: doc.doc_id,
      version_id: ver.version_id,
      canvas_id: 'canvas_abc123',
      created_by: 'person_005',
    });
    assert.ok(exp.export_id.startsWith('cmx_'), `export_id should start with 'cmx_', got: ${exp.export_id}`);
    assert.equal(exp.status, 'pending');
    assert.equal(exp.doc_id, doc.doc_id);
    assert.equal(exp.version_id, ver.version_id);
    assert.equal(exp.canvas_id, 'canvas_abc123');
    assert.equal(exp.completed_at, null);
  });

  it('updates export status', () => {
    const doc = svc.createDocument({ owner_person_id: 'person_006' });
    const ver = svc.createVersion({
      doc_id: doc.doc_id,
      doc_json: JSON.stringify({ layers: [] }),
      created_by: 'person_006',
    });
    const exp = svc.createExport({
      doc_id: doc.doc_id,
      version_id: ver.version_id,
      canvas_id: 'canvas_xyz789',
      created_by: 'person_006',
    });
    const updated = svc.updateExportStatus(exp.export_id, 'completed', {
      master_object_key: 's3://bucket/master.tif',
      master_sha256: 'abc123def456',
    });
    assert.equal(updated.status, 'completed');
    assert.ok(updated.completed_at !== null, 'completed_at should be set');
    assert.equal(updated.master_object_key, 's3://bucket/master.tif');
    assert.equal(updated.master_sha256, 'abc123def456');
  });

  it('lists exports for doc', () => {
    const doc = svc.createDocument({ owner_person_id: 'person_007' });
    const ver = svc.createVersion({
      doc_id: doc.doc_id,
      doc_json: JSON.stringify({ layers: [] }),
      created_by: 'person_007',
    });
    svc.createExport({
      doc_id: doc.doc_id,
      version_id: ver.version_id,
      canvas_id: 'canvas_export_1',
      created_by: 'person_007',
    });
    svc.createExport({
      doc_id: doc.doc_id,
      version_id: ver.version_id,
      canvas_id: 'canvas_export_2',
      created_by: 'person_007',
    });
    const exports = svc.listExports(doc.doc_id);
    assert.equal(exports.length, 2);
    const canvasIds = exports.map((e: any) => e.canvas_id).sort();
    assert.deepEqual(canvasIds, ['canvas_export_1', 'canvas_export_2']);
  });
});
