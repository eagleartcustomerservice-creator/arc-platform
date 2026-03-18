-- Migration 086: ML Model Weights Storage
--
-- Stores trained model weights for all 4 ML modules.
-- Enables cold-start safety: if no weights in DB, services fall back to rules-v1.
-- Only one active model per module enforced at DB level via partial unique index.

CREATE TABLE IF NOT EXISTS ml_model_weights (
  weight_id       TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  module          TEXT NOT NULL CHECK(module IN (
    'defect_detection', 'preflight_risk',
    'turnaround_prediction', 'recommendation_engine'
  )),
  model_version   TEXT NOT NULL,
  weights_json    TEXT NOT NULL CHECK(json_valid(weights_json)),
  training_rows   INTEGER NOT NULL CHECK(training_rows >= 0),
  accuracy_metric REAL,
  metric_name     TEXT,   -- 'mae_hours' | 'f1_score' | 'hit_rate' | 'accuracy'
  trained_at      TEXT NOT NULL DEFAULT (datetime('now')),
  is_active       INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
  notes           TEXT
);

-- Enforce: only one active model per module at DB level
CREATE UNIQUE INDEX IF NOT EXISTS idx_ml_weights_active_module
  ON ml_model_weights(module) WHERE is_active = 1;

CREATE INDEX IF NOT EXISTS idx_ml_weights_module_history
  ON ml_model_weights(module, trained_at DESC);
