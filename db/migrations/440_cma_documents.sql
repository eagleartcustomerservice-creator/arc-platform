-- ─────────────────────────────────────────────────────────────────────────────
-- 440  Chroma Master Artist (CMA) — Document, Version & Export Tables
--
-- Purpose:
--   Establish persistent storage for the Chroma Master Artist build system,
--   enabling document authoring, immutable version history, and export job
--   lifecycle tracking for the Eagle customer portal.
--
-- Scope in this migration:
--   - cma_documents         (authored documents with canvas metadata)
--   - cma_document_versions (immutable, content-addressed version snapshots)
--   - cma_exports           (export job state from version → master object)
--
-- Notes:
--   - Foreign key enforcement is handled globally by the application layer.
--   - No PRAGMA foreign_keys or transaction wrappers — the migrate runner
--     wraps each file in its own transaction.
-- ─────────────────────────────────────────────────────────────────────────────

-- ─────────────────────────────────────────────────────────────────────────────
-- cma_documents
-- ─────────────────────────────────────────────────────────────────────────────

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
  created_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_cma_documents_owner_status_updated
  ON cma_documents (owner_person_id, status, updated_at DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- cma_document_versions
-- ─────────────────────────────────────────────────────────────────────────────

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

-- ─────────────────────────────────────────────────────────────────────────────
-- cma_exports
-- ─────────────────────────────────────────────────────────────────────────────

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
