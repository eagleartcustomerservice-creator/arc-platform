-- Migration 118: EFOS RIP Stage 2 — Streaming PDF + CUPS Transport + Tile Pipeline
-- Adds columns for PDF path, transport job ID, and raster manifest.
-- Extends CHECK constraints on events and artifacts tables for new stage/type values.

-- ── New columns on efos_print_jobs ────────────────────────────────
ALTER TABLE efos_print_jobs ADD COLUMN raster_manifest_json TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN pdf_path TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN transport_job_id TEXT;

-- ── Extend efos_print_job_events stage CHECK ──────────────────────
-- SQLite cannot ALTER CHECK constraints, so we recreate the table.
CREATE TABLE efos_print_job_events_v2 (
  job_event_id    TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  job_id          TEXT NOT NULL REFERENCES efos_print_jobs(job_id),
  stage           TEXT NOT NULL CHECK(stage IN (
    'decode','normalize','geometry','pcs_transform','calibration',
    'ink_limit','screening','pack','spool','preflight','complete',
    'pdf_generate','transport_poll'
  )),
  status          TEXT NOT NULL CHECK(status IN ('started','completed','failed','skipped')),
  message         TEXT,
  sha256_before   TEXT,
  sha256_after    TEXT,
  duration_ms     INTEGER,
  metadata_json   TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT INTO efos_print_job_events_v2 SELECT * FROM efos_print_job_events;
DROP TABLE efos_print_job_events;
ALTER TABLE efos_print_job_events_v2 RENAME TO efos_print_job_events;

CREATE INDEX IF NOT EXISTS idx_efos_job_events_job ON efos_print_job_events(job_id);
CREATE INDEX IF NOT EXISTS idx_efos_job_events_stage ON efos_print_job_events(stage);

-- ── Extend efos_artifacts artifact_type CHECK ─────────────────────
CREATE TABLE efos_artifacts_v2 (
  artifact_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  job_id          TEXT NOT NULL REFERENCES efos_print_jobs(job_id),
  artifact_type   TEXT NOT NULL CHECK(artifact_type IN (
    'source_image','decoded_buffer','normalized_buffer','color_transformed',
    'screened_buffer','raster_package','spool_file','rip_log','metadata',
    'pdf_wrapper','raster_manifest'
  )),
  file_path       TEXT NOT NULL,
  sha256          TEXT,
  size_bytes      INTEGER,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT INTO efos_artifacts_v2 SELECT * FROM efos_artifacts;
DROP TABLE efos_artifacts;
ALTER TABLE efos_artifacts_v2 RENAME TO efos_artifacts;

CREATE INDEX IF NOT EXISTS idx_efos_artifacts_job ON efos_artifacts(job_id);
CREATE INDEX IF NOT EXISTS idx_efos_artifacts_type ON efos_artifacts(artifact_type);
