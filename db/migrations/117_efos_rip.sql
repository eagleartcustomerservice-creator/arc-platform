-- Migration 117: EFOS RIP Engine — Job Model + Transport Profiles
-- Adds the deterministic RIP pipeline tables for the Eagle Print OS.
-- These tables use the 'efos_' prefix, distinct from the 'eagle_' dispatch/packaging pipeline.

-- ── Transport Profiles (must be created BEFORE efos_print_jobs due to FK) ────
CREATE TABLE IF NOT EXISTS efos_transport_profiles (
  transport_profile_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  -- Printer identity
  printer_model       TEXT NOT NULL,
  driver              TEXT NOT NULL,
  connection          TEXT NOT NULL CHECK(connection IN ('usb','network','cups')),
  -- Media
  media_key           TEXT NOT NULL,
  -- Locked constants (Option A: EFOS owns color + scaling)
  color_management    TEXT NOT NULL DEFAULT 'off_no_color_adjustment'
    CHECK(color_management = 'off_no_color_adjustment'),
  scaling             TEXT NOT NULL DEFAULT 'none_1to1'
    CHECK(scaling = 'none_1to1'),
  -- DPI
  dpi_x               INTEGER NOT NULL CHECK(dpi_x IN (300, 360, 600)),
  dpi_y               INTEGER NOT NULL CHECK(dpi_y IN (300, 360, 600)),
  -- Raster format
  raster_format       TEXT NOT NULL DEFAULT 'rgb8',
  -- CUPS spooling config
  lp_options_json     TEXT,
  pdf_media_box_width_pt  REAL,
  pdf_media_box_height_pt REAL,
  -- Immutable hash (computed from all spec fields)
  profile_hash        TEXT NOT NULL UNIQUE,
  -- Lifecycle
  status              TEXT NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','active','deprecated','revoked')),
  description         TEXT,
  created_by          TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_transport_status ON efos_transport_profiles(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_transport_model_media
  ON efos_transport_profiles(printer_model, media_key) WHERE status = 'active';

-- ── RIP Jobs ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_print_jobs (
  job_id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  -- Input identity
  input_sha256      TEXT NOT NULL,
  job_spec_hash     TEXT NOT NULL,
  -- Geometry
  dpi_x             INTEGER NOT NULL CHECK(dpi_x IN (300, 360, 600)),
  dpi_y             INTEGER NOT NULL CHECK(dpi_y IN (300, 360, 600)),
  width_px          INTEGER NOT NULL CHECK(width_px > 0),
  height_px         INTEGER NOT NULL CHECK(height_px > 0),
  tile_size         INTEGER NOT NULL DEFAULT 512 CHECK(tile_size IN (512, 1024)),
  -- Determinism fields
  screening_version TEXT NOT NULL DEFAULT 'error_diffusion_v1',
  engine_build_id   TEXT NOT NULL,
  policy_hash       TEXT,
  preset_hash       TEXT,
  bundle_hash       TEXT,
  -- Output
  raster_sha256     TEXT,
  job_hash          TEXT,
  -- Lifecycle
  status            TEXT NOT NULL DEFAULT 'queued'
    CHECK(status IN ('queued','claimed','decoding','geometry','color','screening','packing','spooling','completed','failed','canceled')),
  error_code        TEXT,
  error_message     TEXT,
  -- Transport link
  transport_profile_id TEXT REFERENCES efos_transport_profiles(transport_profile_id),
  -- Metadata
  source_file_path  TEXT,
  output_dir        TEXT,
  created_by        TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  finished_at       TEXT
);
CREATE INDEX IF NOT EXISTS idx_efos_print_jobs_status ON efos_print_jobs(status);
CREATE INDEX IF NOT EXISTS idx_efos_print_jobs_created ON efos_print_jobs(created_at);

-- ── RIP Job Events (pipeline stage tracking) ────────────────────
CREATE TABLE IF NOT EXISTS efos_print_job_events (
  job_event_id    TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  job_id          TEXT NOT NULL REFERENCES efos_print_jobs(job_id),
  stage           TEXT NOT NULL CHECK(stage IN (
    'decode','normalize','geometry','pcs_transform','calibration',
    'ink_limit','screening','pack','spool','preflight','complete'
  )),
  status          TEXT NOT NULL CHECK(status IN ('started','completed','failed','skipped')),
  message         TEXT,
  sha256_before   TEXT,
  sha256_after    TEXT,
  duration_ms     INTEGER,
  metadata_json   TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_job_events_job ON efos_print_job_events(job_id);
CREATE INDEX IF NOT EXISTS idx_efos_job_events_stage ON efos_print_job_events(stage);

-- ── RIP Artifacts ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_artifacts (
  artifact_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  job_id          TEXT NOT NULL REFERENCES efos_print_jobs(job_id),
  artifact_type   TEXT NOT NULL CHECK(artifact_type IN (
    'source_image','decoded_buffer','normalized_buffer','color_transformed',
    'screened_buffer','raster_package','spool_file','rip_log','metadata'
  )),
  file_path       TEXT NOT NULL,
  sha256          TEXT,
  size_bytes      INTEGER,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_artifacts_job ON efos_artifacts(job_id);
CREATE INDEX IF NOT EXISTS idx_efos_artifacts_type ON efos_artifacts(artifact_type);

-- ── Seed: P9570 Enhanced Matte Transport Profile (FEP reference) ─
INSERT OR IGNORE INTO efos_transport_profiles (
  transport_profile_id, printer_model, driver, connection, media_key,
  color_management, scaling, dpi_x, dpi_y, raster_format,
  lp_options_json, pdf_media_box_width_pt, pdf_media_box_height_pt,
  profile_hash, status, description, created_by
) VALUES (
  'tp_p9570_enhanced_matte_360',
  'Epson P9570', 'epson-escpr', 'cups', 'enhanced_matte_44in',
  'off_no_color_adjustment', 'none_1to1', 360, 360, 'rgb8',
  '{"media-type":"enhanced-matte","print-quality":"5","fit-to-page":"false","print-scaling":"none","ColorModel":"RGB"}',
  3168.0, 4752.0,
  'sha256_placeholder_p9570_em_360',
  'active', 'Epson P9570 Enhanced Matte @ 360dpi - FEP reference profile', 'system'
);
