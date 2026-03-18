-- Rebuild cms_renders to replace legacy uniqueness
-- UNIQUE(session_id, kind, graph_sha256)
-- with fingerprint-based idempotency uniqueness.

CREATE TABLE cms_renders_new (
  id                        TEXT PRIMARY KEY,  -- cmr_<uuid>
  session_id                TEXT NOT NULL,
  graph_sha256              TEXT NOT NULL,
  kind                      TEXT NOT NULL CHECK (kind IN ('preview', 'master')),
  status                    TEXT NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  out_object_key            TEXT DEFAULT NULL,
  out_sha256                TEXT DEFAULT NULL,
  out_bytes                 INTEGER DEFAULT NULL,
  out_width                 INTEGER DEFAULT NULL,
  out_height                INTEGER DEFAULT NULL,
  out_dpi_x                 REAL DEFAULT NULL,
  out_dpi_y                 REAL DEFAULT NULL,
  out_icc_profile_sha256    TEXT DEFAULT NULL,
  error_code                TEXT DEFAULT NULL,
  error_message             TEXT DEFAULT NULL,
  created_at                TEXT NOT NULL,
  started_at                TEXT DEFAULT NULL,
  finished_at               TEXT DEFAULT NULL,

  render_fingerprint_sha256 TEXT DEFAULT NULL,
  export_spec_json          TEXT DEFAULT NULL,
  export_spec_sha256        TEXT DEFAULT NULL,
  preview_size              INTEGER DEFAULT NULL,
  engine_build_id           TEXT DEFAULT NULL,
  worker_version            TEXT DEFAULT NULL,

  FOREIGN KEY (session_id) REFERENCES cms_sessions(id) ON DELETE CASCADE
);

INSERT INTO cms_renders_new (
  id,
  session_id,
  graph_sha256,
  kind,
  status,
  out_object_key,
  out_sha256,
  out_bytes,
  out_width,
  out_height,
  out_dpi_x,
  out_dpi_y,
  out_icc_profile_sha256,
  error_code,
  error_message,
  created_at,
  started_at,
  finished_at
)
SELECT
  id,
  session_id,
  graph_sha256,
  kind,
  status,
  out_object_key,
  out_sha256,
  out_bytes,
  out_width,
  out_height,
  out_dpi_x,
  out_dpi_y,
  out_icc_profile_sha256,
  error_code,
  error_message,
  created_at,
  started_at,
  finished_at
FROM cms_renders;

DROP TABLE cms_renders;

ALTER TABLE cms_renders_new RENAME TO cms_renders;

CREATE INDEX IF NOT EXISTS idx_cms_renders_session_created
  ON cms_renders(session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cms_renders_status
  ON cms_renders(status, kind, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cms_renders_fp
  ON cms_renders(render_fingerprint_sha256, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cms_renders_fp_unique
  ON cms_renders(session_id, kind, render_fingerprint_sha256);
