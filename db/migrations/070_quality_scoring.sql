-- Quality Scoring Migration
-- Adds quality_score column to master_assets and related tables for composite quality metrics

-- ============================================================================
-- Master Assets Quality Score
-- ============================================================================

ALTER TABLE master_assets ADD COLUMN quality_score REAL;
-- Composite quality score: 0.0-1.0 (higher is better)
-- Formula: 0.4*sharpness + 0.3*(1-glare_severity) + 0.2*dynamic_range_normalized + 0.1*calibration_delta_e

-- ============================================================================
-- Quality Score History
-- ============================================================================

CREATE TABLE IF NOT EXISTS quality_score_history (
  score_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  quality_score REAL NOT NULL,
  sharpness REAL,
  glare_severity REAL,
  dynamic_range REAL,
  calibration_delta_e REAL,
  metadata_revision_id TEXT,
  vision_analysis_id TEXT,
  calculated_at TEXT NOT NULL DEFAULT (datetime('now')),
  calculated_by TEXT NOT NULL,

  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (metadata_revision_id) REFERENCES metadata_revisions(revision_id),
  FOREIGN KEY (vision_analysis_id) REFERENCES vision_analysis(analysis_id),

  CHECK (quality_score >= 0.0 AND quality_score <= 1.0),
  CHECK (sharpness IS NULL OR (sharpness >= 0.0 AND sharpness <= 1.0)),
  CHECK (glare_severity IS NULL OR (glare_severity >= 0.0 AND glare_severity <= 1.0)),
  CHECK (dynamic_range IS NULL OR (dynamic_range >= 0.0 AND dynamic_range <= 1.0)),
  CHECK (calibration_delta_e IS NULL OR (calibration_delta_e >= 0.0 AND calibration_delta_e <= 1.0))
);

CREATE INDEX IF NOT EXISTS idx_quality_score_history_master
  ON quality_score_history(master_id, calculated_at DESC);

CREATE INDEX IF NOT EXISTS idx_quality_score_history_score
  ON quality_score_history(quality_score DESC);

-- ============================================================================
-- Quality Thresholds Configuration
-- ============================================================================

CREATE TABLE IF NOT EXISTS quality_thresholds (
  threshold_id TEXT PRIMARY KEY,
  tier TEXT NOT NULL UNIQUE,
  min_quality_score REAL NOT NULL,
  min_sharpness REAL,
  max_glare_severity REAL,
  min_dynamic_range REAL,
  max_calibration_delta_e REAL,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  CHECK (tier IN ('museum', 'gallery', 'professional', 'standard', 'basic')),
  CHECK (min_quality_score >= 0.0 AND min_quality_score <= 1.0)
);

-- Seed initial quality thresholds
INSERT OR IGNORE INTO quality_thresholds (threshold_id, tier, min_quality_score, min_sharpness, max_glare_severity, min_dynamic_range, max_calibration_delta_e, description)
VALUES
  ('threshold_museum', 'museum', 0.90, 0.95, 0.05, 0.90, 0.05, 'Museum-grade: Exceptional sharpness, no glare, excellent dynamic range, perfect calibration'),
  ('threshold_gallery', 'gallery', 0.80, 0.85, 0.10, 0.80, 0.10, 'Gallery-grade: High sharpness, minimal glare, very good dynamic range, near-perfect calibration'),
  ('threshold_professional', 'professional', 0.70, 0.75, 0.20, 0.70, 0.20, 'Professional: Good sharpness, low glare, good dynamic range, good calibration'),
  ('threshold_standard', 'standard', 0.60, 0.65, 0.30, 0.60, 0.30, 'Standard: Acceptable sharpness, moderate glare, acceptable dynamic range, standard calibration'),
  ('threshold_basic', 'basic', 0.50, 0.50, 0.40, 0.50, 0.40, 'Basic: Minimal sharpness, noticeable glare, limited dynamic range, basic calibration');

-- ============================================================================
-- Quality Alerts
-- ============================================================================

CREATE TABLE IF NOT EXISTS quality_alerts (
  alert_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  alert_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  quality_score REAL NOT NULL,
  threshold_tier TEXT NOT NULL,
  threshold_min_score REAL NOT NULL,
  message TEXT NOT NULL,
  acknowledged INTEGER NOT NULL DEFAULT 0,
  acknowledged_at TEXT,
  acknowledged_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),

  CHECK (alert_type IN ('score_below_threshold', 'score_regression', 'component_failure')),
  CHECK (severity IN ('critical', 'warning', 'info')),
  CHECK (acknowledged IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_quality_alerts_master
  ON quality_alerts(master_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_quality_alerts_unacknowledged
  ON quality_alerts(acknowledged, severity, created_at DESC);
