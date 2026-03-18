-- =============================================================================
-- 095 — Eagle Print Orchestrator Subsystem
--
-- Mirage-class print pipeline: batch job creation, MaxRects nesting/imposition,
-- deterministic layout plans, BigTIFF rendering, and print agent hot-folder
-- integration for Epson P9570 with 24/36/44 roll support.
--
-- Tables:
--   eagle_icc_profiles      – ICC profile registry (metadata only; files on print server)
--   eagle_print_presets     – Named presets (media + profile + DPI + quality combos)
--   eagle_print_jobs        – Main job table (11-status state machine)
--   eagle_print_job_items   – Individual items in a batch job
--   eagle_print_outputs     – Rendered output artifacts (versioned)
--   eagle_print_events      – Audit trail + agent event reducer inputs
--
-- Naming: all tables use eagle_* prefix to avoid collision with existing
-- print_orders/print_queue commerce-layer tables.
-- =============================================================================

PRAGMA foreign_keys = ON;

-- =========================
-- eagle_icc_profiles
-- =========================
CREATE TABLE IF NOT EXISTS eagle_icc_profiles (
  icc_profile_id   TEXT PRIMARY KEY,
  vendor           TEXT NOT NULL,
  paper_name       TEXT NOT NULL,
  printer_model    TEXT NOT NULL,         -- e.g. "Epson P9570"
  profile_version  TEXT NOT NULL,         -- e.g. "v3.2"
  file_sha256      TEXT NOT NULL,
  notes            TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_eagle_icc_unique
ON eagle_icc_profiles (vendor, paper_name, printer_model, profile_version);

CREATE INDEX IF NOT EXISTS idx_eagle_icc_model
ON eagle_icc_profiles (printer_model);

-- =========================
-- eagle_print_presets
-- =========================
CREATE TABLE IF NOT EXISTS eagle_print_presets (
  preset_id         TEXT PRIMARY KEY,     -- stable key
  printer_model     TEXT NOT NULL,         -- "Epson P9570"
  paper_vendor      TEXT NOT NULL,
  paper_name        TEXT NOT NULL,
  gsm               INTEGER,
  roll_widths_csv   TEXT NOT NULL,         -- "24,36,44"
  quality_mode      TEXT NOT NULL CHECK (quality_mode IN ('DRAFT','NORMAL','HQ','MAX')),
  resolution_dpi    INTEGER NOT NULL CHECK (resolution_dpi > 0),
  rendering_intent  TEXT NOT NULL CHECK (rendering_intent IN ('RELATIVE','PERCEPTUAL','ABSOLUTE','SATURATION')),
  black_point_comp  INTEGER NOT NULL DEFAULT 1 CHECK (black_point_comp IN (0,1)),
  icc_profile_id    TEXT NOT NULL REFERENCES eagle_icc_profiles(icc_profile_id),
  hotfolder_key     TEXT NOT NULL,         -- routes agent → print server preset queue
  is_active         INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_eagle_presets_active
ON eagle_print_presets (is_active, printer_model);

CREATE INDEX IF NOT EXISTS idx_eagle_presets_hotfolder
ON eagle_print_presets (hotfolder_key);

-- =========================
-- eagle_print_jobs
-- =========================
CREATE TABLE IF NOT EXISTS eagle_print_jobs (
  eagle_print_job_id   TEXT PRIMARY KEY,  -- UUID
  status               TEXT NOT NULL CHECK (
    status IN (
      'DRAFT','COMMITTED','IMPOSED','RENDERED','SUBMITTED',
      'SPOOLING','PRINTING','QC','CLOSED','FAILED','CANCELED'
    )
  ),
  priority             INTEGER NOT NULL DEFAULT 0,
  printer_id           TEXT NOT NULL,      -- e.g. "P9570-01"
  roll_width_in        INTEGER NOT NULL CHECK (roll_width_in IN (24,36,44)),
  preset_id            TEXT NOT NULL REFERENCES eagle_print_presets(preset_id),
  -- Layout policy
  allow_rotate_90      INTEGER NOT NULL DEFAULT 1 CHECK (allow_rotate_90 IN (0,1)),
  gutter_in            REAL NOT NULL DEFAULT 0.25 CHECK (gutter_in >= 0.0 AND gutter_in <= 2.0),
  edge_margin_in       REAL NOT NULL DEFAULT 0.5 CHECK (edge_margin_in >= 0.0 AND edge_margin_in <= 2.0),
  -- Marks/labels policy (always required)
  crop_marks_required  INTEGER NOT NULL DEFAULT 1 CHECK (crop_marks_required IN (1)),
  labels_required      INTEGER NOT NULL DEFAULT 1 CHECK (labels_required IN (1)),
  label_font           TEXT NOT NULL DEFAULT 'Helvetica',
  label_font_size_pt   REAL NOT NULL DEFAULT 10.0,
  label_zone_h_in      REAL NOT NULL DEFAULT 0.5 CHECK (label_zone_h_in >= 0.25 AND label_zone_h_in <= 2.0),
  -- Rendering (TIFF-first)
  output_format        TEXT NOT NULL DEFAULT 'TIFF' CHECK (output_format IN ('TIFF')),
  render_dpi           INTEGER NOT NULL DEFAULT 300 CHECK (render_dpi IN (200,240,300,360,400,600)),
  -- Optional header strip at roll start
  include_header_strip INTEGER NOT NULL DEFAULT 0 CHECK (include_header_strip IN (0,1)),
  header_strip_h_in    REAL NOT NULL DEFAULT 0.0 CHECK (header_strip_h_in >= 0.0 AND header_strip_h_in <= 6.0),
  -- Determinism / audit
  idempotency_key      TEXT NOT NULL,      -- sha256(commit inputs)
  layout_hash          TEXT,               -- sha256(canonical layout_plan.json)
  output_hash          TEXT,               -- sha256(output file)
  layout_plan_json     TEXT,               -- stored once IMPOSED (authoritative)
  created_by           TEXT,
  claimed_by           TEXT,
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  claimed_at           TEXT,
  updated_at           TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_eagle_print_jobs_idempotency
ON eagle_print_jobs (idempotency_key);

CREATE INDEX IF NOT EXISTS idx_eagle_print_jobs_status
ON eagle_print_jobs (status, priority, created_at);

CREATE INDEX IF NOT EXISTS idx_eagle_print_jobs_printer
ON eagle_print_jobs (printer_id, created_at);

-- =========================
-- eagle_print_job_items
-- =========================
CREATE TABLE IF NOT EXISTS eagle_print_job_items (
  eagle_print_job_item_id  TEXT PRIMARY KEY,
  eagle_print_job_id       TEXT NOT NULL REFERENCES eagle_print_jobs(eagle_print_job_id) ON DELETE CASCADE,
  artist_id                TEXT,
  artwork_id               TEXT,
  master_asset_id          TEXT,
  derivative_asset_id      TEXT NOT NULL,
  derivative_sha256        TEXT NOT NULL,
  qty                      INTEGER NOT NULL DEFAULT 1 CHECK (qty >= 1 AND qty <= 100),
  final_w_in               REAL NOT NULL CHECK (final_w_in > 0.0),
  final_h_in               REAL NOT NULL CHECK (final_h_in > 0.0),
  border_mode              TEXT NOT NULL DEFAULT 'NONE' CHECK (border_mode IN ('NONE','UNIFORM','CUSTOM')),
  border_l_in              REAL NOT NULL DEFAULT 0.0 CHECK (border_l_in >= 0.0),
  border_r_in              REAL NOT NULL DEFAULT 0.0 CHECK (border_r_in >= 0.0),
  border_t_in              REAL NOT NULL DEFAULT 0.0 CHECK (border_t_in >= 0.0),
  border_b_in              REAL NOT NULL DEFAULT 0.0 CHECK (border_b_in >= 0.0),
  border_color_hex         TEXT NOT NULL DEFAULT '#FFFFFF',
  sku                      TEXT,
  title                    TEXT,
  notes                    TEXT,
  created_at               TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_eagle_print_job_items_job
ON eagle_print_job_items (eagle_print_job_id);

-- =========================
-- eagle_print_outputs (render artifacts, versioned)
-- =========================
CREATE TABLE IF NOT EXISTS eagle_print_outputs (
  eagle_print_output_id  TEXT PRIMARY KEY,
  eagle_print_job_id     TEXT NOT NULL REFERENCES eagle_print_jobs(eagle_print_job_id) ON DELETE CASCADE,
  version                INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  output_path            TEXT NOT NULL,
  output_sha256          TEXT NOT NULL,
  roll_length_in         REAL NOT NULL,
  waste_percent          REAL NOT NULL,
  num_tiles              INTEGER NOT NULL,
  estimated_cuts         INTEGER NOT NULL,
  created_at             TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_eagle_print_outputs_job
ON eagle_print_outputs (eagle_print_job_id, version);

-- =========================
-- eagle_print_events (audit trail + reducer inputs)
-- =========================
CREATE TABLE IF NOT EXISTS eagle_print_events (
  eagle_print_event_id   TEXT PRIMARY KEY,
  eagle_print_job_id     TEXT NOT NULL REFERENCES eagle_print_jobs(eagle_print_job_id) ON DELETE CASCADE,
  event_type             TEXT NOT NULL,
  actor                  TEXT,
  event_payload_json     TEXT,
  created_at             TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_eagle_print_events_job
ON eagle_print_events (eagle_print_job_id, created_at);

-- =============================================================================
-- Seed data: ICC profiles + presets for Epson P9570
-- =============================================================================

-- ICC Profiles (metadata only; actual .icc files live on the print server)
INSERT OR IGNORE INTO eagle_icc_profiles
  (icc_profile_id, vendor, paper_name, printer_model, profile_version, file_sha256, notes)
VALUES
  ('HAHN_PR308_P9570_v1', 'Hahnemuhle', 'Photo Rag 308', 'Epson P9570', 'v1.0',
   'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
   'Hahnemuhle Photo Rag 308gsm — default profile for P9570'),
  ('SOMERSET_VEL_P9570_v1', 'Somerset', 'Velvet Enhanced', 'Epson P9570', 'v1.0',
   'b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3',
   'Somerset Velvet Enhanced 255gsm — fine art cotton'),
  ('MOAB_ENT_P9570_v1', 'Moab', 'Entrada Rag Bright', 'Epson P9570', 'v1.0',
   'c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
   'Moab Entrada Rag Bright 300gsm — dual-sided');

-- Print Presets (one per paper, HQ mode, relative intent)
INSERT OR IGNORE INTO eagle_print_presets
  (preset_id, printer_model, paper_vendor, paper_name, gsm, roll_widths_csv,
   quality_mode, resolution_dpi, rendering_intent, black_point_comp,
   icc_profile_id, hotfolder_key, is_active)
VALUES
  ('P9570|HAHN_PR308|HQ|REL', 'Epson P9570', 'Hahnemuhle', 'Photo Rag 308', 308,
   '24,36,44', 'HQ', 300, 'RELATIVE', 1,
   'HAHN_PR308_P9570_v1', 'P9570_HAHN_PR308_HQ_REL', 1),
  ('P9570|SOMERSET_VEL|HQ|REL', 'Epson P9570', 'Somerset', 'Velvet Enhanced', 255,
   '24,36,44', 'HQ', 300, 'RELATIVE', 1,
   'SOMERSET_VEL_P9570_v1', 'P9570_SOMERSET_VEL_HQ_REL', 1),
  ('P9570|MOAB_ENT|HQ|REL', 'Epson P9570', 'Moab', 'Entrada Rag Bright', 300,
   '24,36,44', 'HQ', 300, 'RELATIVE', 1,
   'MOAB_ENT_P9570_v1', 'P9570_MOAB_ENT_HQ_REL', 1);
