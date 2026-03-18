-- Migration 401: EFOS STCC Engine — Calibration + Ink Density Profiles
-- Adds calibration session tracking, patch measurements, and ink density profiles.

-- ── Calibration Sessions ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_calibration_sessions (
  session_id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  device_profile_id   TEXT NOT NULL
    REFERENCES efos_sublimation_device_profiles(device_profile_id),
  material_id         TEXT NOT NULL
    REFERENCES efos_sublimation_materials(material_id),
  press_profile_id    TEXT NOT NULL
    REFERENCES efos_sublimation_press_profiles(press_profile_id),
  grid_size           INTEGER NOT NULL
    CHECK(grid_size IN (5, 7, 9)),
  patch_count         INTEGER NOT NULL,
  avg_delta_e         REAL,
  max_delta_e         REAL,
  profile_version_before INTEGER,
  profile_version_after  INTEGER,
  status              TEXT NOT NULL DEFAULT 'pending_print'
    CHECK(status IN ('pending_print','pending_scan','analyzing','completed','failed')),
  error_message       TEXT,
  description         TEXT,
  created_by          TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_cal_sessions_status
  ON efos_calibration_sessions(status);
CREATE INDEX IF NOT EXISTS idx_efos_cal_sessions_material
  ON efos_calibration_sessions(material_id);

-- ── Calibration Patches ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_calibration_patches (
  patch_id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  session_id          TEXT NOT NULL
    REFERENCES efos_calibration_sessions(session_id),
  patch_index         INTEGER NOT NULL,
  target_L            REAL NOT NULL,
  target_a            REAL NOT NULL,
  target_b            REAL NOT NULL,
  measured_L          REAL,
  measured_a          REAL,
  measured_b          REAL,
  delta_e             REAL,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_cal_patches_session
  ON efos_calibration_patches(session_id);
CREATE INDEX IF NOT EXISTS idx_efos_cal_patches_delta
  ON efos_calibration_patches(delta_e);
CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_cal_patches_session_idx
  ON efos_calibration_patches(session_id, patch_index);

-- ── Ink Density Profiles ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_ink_density_profiles (
  ink_profile_id      TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  material_id         TEXT NOT NULL
    REFERENCES efos_sublimation_materials(material_id),
  device_profile_id   TEXT
    REFERENCES efos_sublimation_device_profiles(device_profile_id),
  cyan_limit          REAL NOT NULL DEFAULT 0.92,
  magenta_limit       REAL NOT NULL DEFAULT 0.94,
  yellow_limit        REAL NOT NULL DEFAULT 0.90,
  black_limit         REAL NOT NULL DEFAULT 0.88,
  total_ink_limit     REAL NOT NULL DEFAULT 2.60,
  shadow_threshold    REAL NOT NULL DEFAULT 0.70,
  shadow_compression  REAL NOT NULL DEFAULT 0.85,
  status              TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','deprecated')),
  description         TEXT,
  created_by          TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_ink_density_status
  ON efos_ink_density_profiles(status);
CREATE INDEX IF NOT EXISTS idx_efos_ink_density_material
  ON efos_ink_density_profiles(material_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_ink_density_material_device_active
  ON efos_ink_density_profiles(material_id, device_profile_id) WHERE status = 'active';

-- ── Seed: Ink Density Profiles (one per ChromaLuxe material) ────────────
INSERT OR IGNORE INTO efos_ink_density_profiles (
  ink_profile_id, material_id, device_profile_id,
  cyan_limit, magenta_limit, yellow_limit, black_limit,
  total_ink_limit, shadow_threshold, shadow_compression,
  status, description, created_by
) VALUES
  ('sub_ink_gloss_white', 'sub_mat_gloss_white', NULL,
   0.92, 0.94, 0.90, 0.88, 2.60, 0.70, 0.85,
   'active', 'ChromaLuxe Gloss White — standard ink density limits', 'system'),
  ('sub_ink_matte_white', 'sub_mat_matte_white', NULL,
   0.92, 0.94, 0.90, 0.88, 2.60, 0.70, 0.85,
   'active', 'ChromaLuxe Matte White — standard ink density limits', 'system'),
  ('sub_ink_clear_alum', 'sub_mat_clear_alum', NULL,
   0.88, 0.90, 0.86, 0.84, 2.40, 0.70, 0.80,
   'active', 'ChromaLuxe Clear Aluminum — reduced limits for metal show-through', 'system'),
  ('sub_ink_brushed_alum', 'sub_mat_brushed_alum', NULL,
   0.88, 0.90, 0.86, 0.84, 2.40, 0.70, 0.80,
   'active', 'ChromaLuxe Brushed Aluminum — reduced limits for metal show-through', 'system');
