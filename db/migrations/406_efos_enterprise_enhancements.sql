-- Migration 406: EFOS Enterprise Enhancements
-- Batch job controller tables + AIPO parameter optimization tables + seed data.

-- ── Batch Job Controller ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_batch_jobs (
  batch_id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  batch_name      TEXT,
  total_jobs      INTEGER NOT NULL,
  completed_jobs  INTEGER NOT NULL DEFAULT 0,
  failed_jobs     INTEGER NOT NULL DEFAULT 0,
  avg_delta_e     REAL,
  status          TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','running','completed','failed')),
  created_by      TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS efos_batch_job_items (
  item_id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  batch_id             TEXT NOT NULL
    REFERENCES efos_batch_jobs(batch_id),
  sublimation_job_id   TEXT NOT NULL
    REFERENCES efos_sublimation_jobs(sublimation_job_id),
  sequence_number      INTEGER NOT NULL,
  status               TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','running','completed','failed')),
  delta_e              REAL,
  duration_ms          INTEGER,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_efos_batch_items_batch
  ON efos_batch_job_items(batch_id);
CREATE INDEX IF NOT EXISTS idx_efos_batch_status
  ON efos_batch_jobs(status);

-- ── AIPO Parameter Optimization ───────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_aipo_parameters (
  param_id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  material_id         TEXT NOT NULL,
  device_profile_id   TEXT,
  gamma_correction    REAL NOT NULL DEFAULT 2.2,
  halftone_contrast   REAL NOT NULL DEFAULT 1.0,
  diffusion_strength  REAL NOT NULL DEFAULT 0.02,
  shadow_bias         REAL NOT NULL DEFAULT 0.95,
  midtone_bias        REAL NOT NULL DEFAULT 1.02,
  highlight_bias      REAL NOT NULL DEFAULT 1.08,
  version             INTEGER NOT NULL DEFAULT 1,
  avg_delta_e         REAL,
  job_count           INTEGER NOT NULL DEFAULT 0,
  status              TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','deprecated')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_aipo_params_active
  ON efos_aipo_parameters(material_id, device_profile_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_efos_aipo_params_material
  ON efos_aipo_parameters(material_id);

CREATE TABLE IF NOT EXISTS efos_aipo_outcomes (
  outcome_id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  sublimation_job_id   TEXT NOT NULL,
  param_id             TEXT NOT NULL
    REFERENCES efos_aipo_parameters(param_id),
  delta_e              REAL NOT NULL,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_efos_aipo_outcomes_param
  ON efos_aipo_outcomes(param_id);

-- ── Seed: AIPO Default Parameters (one per ChromaLuxe material) ───────────

INSERT INTO efos_aipo_parameters
  (param_id, material_id, device_profile_id,
   gamma_correction, halftone_contrast, diffusion_strength,
   shadow_bias, midtone_bias, highlight_bias,
   version, avg_delta_e, job_count, status)
VALUES
  ('aipo_gloss_default', 'sub_mat_gloss_white', NULL,
   2.2, 1.0, 0.02, 0.95, 1.02, 1.08,
   1, NULL, 0, 'active'),
  ('aipo_matte_default', 'sub_mat_matte_white', NULL,
   2.15, 1.05, 0.025, 0.93, 1.0, 1.06,
   1, NULL, 0, 'active'),
  ('aipo_clear_default', 'sub_mat_clear_alum', NULL,
   2.3, 0.95, 0.018, 0.97, 1.04, 1.12,
   1, NULL, 0, 'active'),
  ('aipo_brushed_default', 'sub_mat_brushed_alum', NULL,
   2.25, 0.98, 0.02, 0.96, 1.03, 1.10,
   1, NULL, 0, 'active');
