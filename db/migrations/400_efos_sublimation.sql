-- Migration 400: EFOS Sublimation Device Layer
-- Adds sublimation device profiles, materials, press profiles, and job tracking.
-- These tables extend the EFOS RIP pipeline for thermal sublimation workflows.

-- ── Sublimation Device Profiles ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_sublimation_device_profiles (
  device_profile_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  printer_model     TEXT NOT NULL,
  device_type       TEXT NOT NULL DEFAULT 'sublimation'
    CHECK(device_type IN ('sublimation')),
  ink_channels      TEXT NOT NULL DEFAULT 'CMYK',
  transfer_mode     TEXT NOT NULL DEFAULT 'thermal_sublimation'
    CHECK(transfer_mode IN ('thermal_sublimation')),
  mirror_required   INTEGER NOT NULL DEFAULT 1
    CHECK(mirror_required IN (0, 1)),
  max_width_inches  REAL,
  max_height_inches REAL,
  supported_dpi     TEXT,
  driver_config_json TEXT,
  profile_hash      TEXT NOT NULL UNIQUE,
  status            TEXT NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','active','deprecated','revoked')),
  description       TEXT,
  created_by        TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_sub_devices_status
  ON efos_sublimation_device_profiles(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_sub_devices_model_active
  ON efos_sublimation_device_profiles(printer_model) WHERE status = 'active';

-- ── Sublimation Materials ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_sublimation_materials (
  material_id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  material_name         TEXT NOT NULL,
  material_mode         TEXT NOT NULL DEFAULT 'transfer_print'
    CHECK(material_mode IN ('transfer_print')),
  transfer_paper        TEXT NOT NULL,
  final_substrate       TEXT NOT NULL,
  substrate_surface     TEXT
    CHECK(substrate_surface IN ('gloss_white','matte_white','clear_aluminum','brushed_aluminum')),
  transfer_icc_profile_id TEXT,
  substrate_icc_profile_id TEXT,
  dot_gain_factor       REAL DEFAULT 1.0,
  thermal_absorption    TEXT
    CHECK(thermal_absorption IN ('low','medium','high')),
  release_rate          REAL DEFAULT 1.0,
  status                TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','deprecated')),
  description           TEXT,
  created_by            TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_sub_materials_status
  ON efos_sublimation_materials(status);

-- ── Sublimation Press Profiles ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_sublimation_press_profiles (
  press_profile_id      TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  profile_name          TEXT NOT NULL,
  material_id           TEXT NOT NULL
    REFERENCES efos_sublimation_materials(material_id),
  press_temp_f          INTEGER NOT NULL,
  press_time_seconds    INTEGER NOT NULL,
  press_pressure        TEXT NOT NULL
    CHECK(press_pressure IN ('light','medium','heavy')),
  cooling_time_seconds  INTEGER DEFAULT 120,
  thermal_shift_r       REAL DEFAULT 0,
  thermal_shift_g       REAL DEFAULT 0,
  thermal_shift_b       REAL DEFAULT 0,
  gamma_correction      REAL DEFAULT 1.0,
  saturation_boost      REAL DEFAULT 0,
  thermal_profile_version INTEGER DEFAULT 1,
  status                TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','calibrating','deprecated')),
  description           TEXT,
  created_by            TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_sub_press_status
  ON efos_sublimation_press_profiles(status);

-- ── Sublimation Jobs ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_sublimation_jobs (
  sublimation_job_id    TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  print_job_id          TEXT NOT NULL
    REFERENCES efos_print_jobs(job_id),
  device_profile_id     TEXT NOT NULL
    REFERENCES efos_sublimation_device_profiles(device_profile_id),
  material_id           TEXT NOT NULL
    REFERENCES efos_sublimation_materials(material_id),
  press_profile_id      TEXT NOT NULL
    REFERENCES efos_sublimation_press_profiles(press_profile_id),
  mirror_applied        INTEGER NOT NULL DEFAULT 1
    CHECK(mirror_applied IN (0, 1)),
  thermal_compensation_applied INTEGER NOT NULL DEFAULT 0
    CHECK(thermal_compensation_applied IN (0, 1)),
  thermal_profile_version_used INTEGER,
  production_state      TEXT NOT NULL DEFAULT 'queued'
    CHECK(production_state IN (
      'queued','transfer_printing','heat_press','cooling',
      'inspection','authentication','completed','failed'
    )),
  press_temp_actual_f   INTEGER,
  press_time_actual_seconds INTEGER,
  delta_e_measured      REAL,
  ink_batch_id          TEXT,
  substrate_batch_id    TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_sub_jobs_state
  ON efos_sublimation_jobs(production_state);
CREATE INDEX IF NOT EXISTS idx_efos_sub_jobs_print_job
  ON efos_sublimation_jobs(print_job_id);
CREATE INDEX IF NOT EXISTS idx_efos_sub_jobs_created
  ON efos_sublimation_jobs(created_at);

-- ── Seed: Epson Sublimation Printer Profiles ────────────────────────────
INSERT OR IGNORE INTO efos_sublimation_device_profiles (
  device_profile_id, printer_model, device_type, ink_channels, transfer_mode,
  mirror_required, max_width_inches, max_height_inches, supported_dpi,
  driver_config_json, profile_hash, status, description, created_by
) VALUES
  ('sub_dev_f570', 'Epson SureColor F570', 'sublimation', 'CMYK', 'thermal_sublimation',
   1, 24.0, NULL, '[300, 360]',
   '{"ink_limit_pct":240,"drying_enabled":false,"media_type":"SublimationTransfer","paper_feed":"roll"}',
   'sha256_epson_f570_sub_v1', 'active',
   'Epson SureColor F570 — 24" desktop sublimation printer', 'system'),
  ('sub_dev_f9470', 'Epson SureColor F9470', 'sublimation', 'CMYK', 'thermal_sublimation',
   1, 64.0, NULL, '[300, 360, 600]',
   '{"ink_limit_pct":240,"drying_enabled":false,"media_type":"SublimationTransfer","paper_feed":"roll","high_speed":true}',
   'sha256_epson_f9470_sub_v1', 'active',
   'Epson SureColor F9470 — 64" production sublimation printer', 'system');

-- ── Seed: ChromaLuxe Materials ──────────────────────────────────────────
INSERT OR IGNORE INTO efos_sublimation_materials (
  material_id, material_name, material_mode, transfer_paper, final_substrate,
  substrate_surface, dot_gain_factor, thermal_absorption, release_rate,
  status, description, created_by
) VALUES
  ('sub_mat_gloss_white', 'ChromaLuxe Gloss White', 'transfer_print', 'TexPrintXP',
   'ChromaLuxe Aluminum', 'gloss_white', 1.05, 'high', 0.98,
   'active', 'ChromaLuxe gloss white aluminum panel — highest reflectivity', 'system'),
  ('sub_mat_matte_white', 'ChromaLuxe Matte White', 'transfer_print', 'TexPrintXP',
   'ChromaLuxe Aluminum', 'matte_white', 1.03, 'high', 0.97,
   'active', 'ChromaLuxe matte white aluminum panel — diffused surface', 'system'),
  ('sub_mat_clear_alum', 'ChromaLuxe Clear Aluminum', 'transfer_print', 'TexPrintXP',
   'ChromaLuxe Aluminum', 'clear_aluminum', 1.02, 'medium', 0.95,
   'active', 'ChromaLuxe clear aluminum — metallic show-through effect', 'system'),
  ('sub_mat_brushed_alum', 'ChromaLuxe Brushed Aluminum', 'transfer_print', 'TexPrintXP',
   'ChromaLuxe Aluminum', 'brushed_aluminum', 1.04, 'medium', 0.94,
   'active', 'ChromaLuxe brushed aluminum — directional texture', 'system');

-- ── Seed: Press Profiles (one per material) ─────────────────────────────
INSERT OR IGNORE INTO efos_sublimation_press_profiles (
  press_profile_id, profile_name, material_id,
  press_temp_f, press_time_seconds, press_pressure, cooling_time_seconds,
  thermal_shift_r, thermal_shift_g, thermal_shift_b,
  gamma_correction, saturation_boost, thermal_profile_version,
  status, description, created_by
) VALUES
  ('sub_press_gloss', 'ChromaLuxe Gloss White — Standard', 'sub_mat_gloss_white',
   400, 70, 'medium', 120, 0, 0, 0, 1.0, 0, 1,
   'active', 'Standard press profile for ChromaLuxe Gloss White', 'system'),
  ('sub_press_matte', 'ChromaLuxe Matte White — Standard', 'sub_mat_matte_white',
   400, 70, 'medium', 120, 0, 0, 0, 1.0, 0, 1,
   'active', 'Standard press profile for ChromaLuxe Matte White', 'system'),
  ('sub_press_clear', 'ChromaLuxe Clear Aluminum — Standard', 'sub_mat_clear_alum',
   400, 75, 'medium', 120, 0, 0, 0, 1.0, 0, 1,
   'active', 'Standard press profile for ChromaLuxe Clear Aluminum', 'system'),
  ('sub_press_brushed', 'ChromaLuxe Brushed Aluminum — Standard', 'sub_mat_brushed_alum',
   400, 75, 'medium', 120, 0, 0, 0, 1.0, 0, 1,
   'active', 'Standard press profile for ChromaLuxe Brushed Aluminum', 'system');
