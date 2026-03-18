-- Add 'calibration' status to efos_print_jobs CHECK constraint.
-- The RIP pipeline Stage 3 transitions through a calibration LUT phase
-- between color transform and screening. Without this status value,
-- the pipeline fails with SQLITE_CONSTRAINT_CHECK.

-- SQLite requires table recreation to alter CHECK constraints.
-- Strategy: create new table → copy data → drop old → rename.

PRAGMA foreign_keys = OFF;

CREATE TABLE efos_print_jobs_new (
  job_id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  input_sha256      TEXT NOT NULL,
  job_spec_hash     TEXT NOT NULL,
  dpi_x             INTEGER NOT NULL CHECK(dpi_x IN (300, 360, 600)),
  dpi_y             INTEGER NOT NULL CHECK(dpi_y IN (300, 360, 600)),
  width_px          INTEGER NOT NULL CHECK(width_px > 0),
  height_px         INTEGER NOT NULL CHECK(height_px > 0),
  tile_size         INTEGER NOT NULL DEFAULT 512 CHECK(tile_size IN (512, 1024)),
  screening_version TEXT NOT NULL DEFAULT 'error_diffusion_v1',
  engine_build_id   TEXT NOT NULL,
  policy_hash       TEXT,
  preset_hash       TEXT,
  bundle_hash       TEXT,
  raster_sha256     TEXT,
  job_hash          TEXT,
  status            TEXT NOT NULL DEFAULT 'queued'
    CHECK(status IN ('queued','claimed','decoding','geometry','color','calibration','screening','packing','spooling','completed','failed','canceled')),
  error_code        TEXT,
  error_message     TEXT,
  transport_profile_id TEXT REFERENCES efos_transport_profiles(transport_profile_id),
  source_file_path  TEXT,
  output_dir        TEXT,
  created_by        TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  finished_at       TEXT,
  raster_manifest_json TEXT,
  pdf_path TEXT,
  transport_job_id TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  cache_dir TEXT,
  render_snapshot_json TEXT,
  render_snapshot_hash TEXT,
  render_sealed_at TEXT,
  manifest_id TEXT,
  merkle_root_sha256 TEXT,
  pdf_sha256 TEXT,
  transport_options_hash TEXT,
  lp_args_json TEXT,
  transport_plan_json TEXT,
  transport_plan_hash TEXT,
  engine_git_sha TEXT,
  engine_build_time TEXT,
  rip_version TEXT,
  color_pipeline_version TEXT,
  transport_pipeline_version TEXT,
  attestation_id TEXT,
  width_in REAL DEFAULT NULL,
  height_in REAL DEFAULT NULL,
  fit_mode TEXT DEFAULT NULL CHECK (fit_mode IS NULL OR fit_mode IN ('exact', 'fit', 'fill')),
  input_color_profile_status TEXT DEFAULT NULL,
  color_lane TEXT DEFAULT NULL,
  calibration_lut_version TEXT DEFAULT NULL,
  working_space_profile_id TEXT REFERENCES efos_icc_profiles(profile_id),
  media_icc_profile_id TEXT REFERENCES efos_icc_profiles(profile_id),
  input_profile_mismatch INTEGER DEFAULT 0,
  normalization_intent TEXT DEFAULT 'relative_colorimetric',
  output_intent TEXT DEFAULT 'relative_colorimetric',
  gray_profile_id TEXT REFERENCES efos_icc_profiles(profile_id),
  source_color_space TEXT DEFAULT 'rgb',
  raster_width_px  INTEGER,
  raster_height_px INTEGER,
  tile_w           INTEGER,
  tile_h           INTEGER,
  tiles_x          INTEGER,
  tiles_y          INTEGER,
  rip_started_at        TEXT,
  rip_finished_at       TEXT,
  transport_started_at  TEXT,
  transport_finished_at TEXT,
  transform_spec_id      TEXT REFERENCES efos_transform_specs(spec_id),
  color_manifest_sha256  TEXT,
  color_policy_id        TEXT REFERENCES efos_color_policies(policy_id),
  title                    TEXT,
  input_asset_id           TEXT,
  printer_family           TEXT,
  media_sku                TEXT,
  mode_key                 TEXT,
  dest_icc_profile_id      TEXT,
  transform_spec_v1_sha256 TEXT,
  channelset_id     TEXT NULL,
  channelset_sha256 TEXT NULL,
  transform_spec_sha256       TEXT,
  color_transform_inputs_json TEXT,
  out_channels                INTEGER,
  channel_keys_json           TEXT,
  cpc_id     TEXT,
  cpc_sha256 TEXT,
  cal_id     TEXT,
  cal_sha256 TEXT,
  border_size_in  REAL,
  border_color    TEXT CHECK(border_color IN ('white','black')),
  crop_marks      INTEGER DEFAULT 0,
  roll_width_in   REAL,
  cut_mode        TEXT CHECK(cut_mode IN ('cut','roll'))
);

INSERT INTO efos_print_jobs_new SELECT * FROM efos_print_jobs;

DROP TABLE efos_print_jobs;

ALTER TABLE efos_print_jobs_new RENAME TO efos_print_jobs;

-- Recreate indexes
CREATE INDEX idx_efos_print_jobs_status ON efos_print_jobs(status);
CREATE INDEX idx_efos_print_jobs_created ON efos_print_jobs(created_at);
CREATE INDEX idx_jobs_render_snapshot_hash ON efos_print_jobs(render_snapshot_hash);
CREATE INDEX idx_epj_manifest ON efos_print_jobs(manifest_id);
CREATE INDEX idx_epj_transport_hash ON efos_print_jobs(transport_options_hash);
CREATE INDEX idx_epj_plan_hash ON efos_print_jobs(transport_plan_hash);
CREATE INDEX idx_epj_engine ON efos_print_jobs(engine_build_id);
CREATE INDEX idx_jobs_attestation_id ON efos_print_jobs(attestation_id);

PRAGMA foreign_keys = ON;
