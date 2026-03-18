-- Migration 057: ML Modules — Preflight Risk, Defect Detection, Turnaround Prediction, Recommendations
--
-- Implements the four ML starter-set modules as defined in the ARC ML Architecture:
--   [Event] -> [Feature Builder] -> [Model] -> [Recommendation] -> [Policy Gate] -> [State Change]
--
-- Key principle: "ML suggests; ARC policy enforces."
-- All ML outputs land in recommendation tables. The policy/state machine decides acceptance.

-- ═══════════════════════════════════════════════════════════════
-- 1. ML RECOMMENDATIONS (shared output table for all ML modules)
-- ═══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS ml_recommendations (
  recommendation_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  module          TEXT NOT NULL CHECK(module IN ('preflight_risk', 'defect_detection', 'turnaround_prediction', 'recommendation_engine')),
  entity_type     TEXT NOT NULL,            -- 'print_queue', 'print_order', 'master_asset', 'person'
  entity_id       TEXT NOT NULL,
  recommendation  TEXT NOT NULL CHECK(json_valid(recommendation)),  -- JSON payload from model
  confidence      REAL NOT NULL CHECK(confidence >= 0 AND confidence <= 1),
  accepted        BOOLEAN,                  -- NULL = pending, TRUE = policy accepted, FALSE = rejected
  accepted_by     TEXT,                     -- 'policy_gate', 'operator', NULL
  accepted_at     TEXT,
  model_version   TEXT NOT NULL DEFAULT 'rules-v1',
  processing_ms   INTEGER,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ml_rec_module      ON ml_recommendations(module);
CREATE INDEX IF NOT EXISTS idx_ml_rec_entity      ON ml_recommendations(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_ml_rec_created     ON ml_recommendations(created_at);
CREATE INDEX IF NOT EXISTS idx_ml_rec_pending     ON ml_recommendations(module, accepted) WHERE accepted IS NULL;

-- ═══════════════════════════════════════════════════════════════
-- 2. PREFLIGHT RISK SCORING
-- ═══════════════════════════════════════════════════════════════
-- Predicts print failures (banding, clipping, low-res, gamut issues) before they happen.
-- Features: image resolution, color depth, gamut analysis, file size, historical defect rates.

CREATE TABLE IF NOT EXISTS preflight_risk_scores (
  score_id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  queue_id        TEXT NOT NULL,
  order_id        TEXT NOT NULL,
  master_id       TEXT,
  risk_level      TEXT NOT NULL CHECK(risk_level IN ('low', 'medium', 'high', 'critical')),
  risk_score      REAL NOT NULL CHECK(risk_score >= 0 AND risk_score <= 1),
  risk_factors    TEXT NOT NULL CHECK(json_valid(risk_factors)),  -- JSON array of identified risks
  recommendation  TEXT,                     -- e.g. 'proceed', 'review', 'reject', 'upscale'
  model_version   TEXT NOT NULL DEFAULT 'rules-v1',
  processing_ms   INTEGER,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(queue_id) REFERENCES print_queue(queue_id) ON DELETE CASCADE,
  FOREIGN KEY(order_id) REFERENCES print_orders(order_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_preflight_queue    ON preflight_risk_scores(queue_id);
CREATE INDEX IF NOT EXISTS idx_preflight_order    ON preflight_risk_scores(order_id);
CREATE INDEX IF NOT EXISTS idx_preflight_risk     ON preflight_risk_scores(risk_level);
CREATE INDEX IF NOT EXISTS idx_preflight_created  ON preflight_risk_scores(created_at);

-- ═══════════════════════════════════════════════════════════════
-- 3. DEFECT DETECTION LIGHT
-- ═══════════════════════════════════════════════════════════════
-- Classifies QC failure reasons from defect codes and notes.
-- Builds defect patterns per printer, paper, size for predictive maintenance.

CREATE TABLE IF NOT EXISTS defect_classifications (
  classification_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  qc_id             TEXT NOT NULL,
  queue_id           TEXT NOT NULL,
  order_id           TEXT NOT NULL,
  defect_category    TEXT NOT NULL CHECK(defect_category IN (
    'banding', 'color_shift', 'misalignment', 'media_jam',
    'head_strike', 'nozzle_clog', 'substrate_defect', 'handling_damage',
    'resolution_artifact', 'ink_bleed', 'other'
  )),
  severity           TEXT NOT NULL CHECK(severity IN ('minor', 'moderate', 'severe')),
  root_cause         TEXT,                   -- e.g. 'printer_maintenance', 'media_mismatch', 'file_quality'
  corrective_action  TEXT,                   -- e.g. 'reprint', 'clean_heads', 'replace_media', 'escalate'
  confidence         REAL NOT NULL CHECK(confidence >= 0 AND confidence <= 1),
  model_version      TEXT NOT NULL DEFAULT 'rules-v1',
  processing_ms      INTEGER,
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(qc_id) REFERENCES print_qc_reports(qc_id) ON DELETE CASCADE,
  FOREIGN KEY(queue_id) REFERENCES print_queue(queue_id) ON DELETE CASCADE,
  FOREIGN KEY(order_id) REFERENCES print_orders(order_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_defect_qc         ON defect_classifications(qc_id);
CREATE INDEX IF NOT EXISTS idx_defect_category   ON defect_classifications(defect_category);
CREATE INDEX IF NOT EXISTS idx_defect_severity   ON defect_classifications(severity);
CREATE INDEX IF NOT EXISTS idx_defect_created    ON defect_classifications(created_at);

-- Aggregate view: defect rates by category for dashboards
CREATE VIEW IF NOT EXISTS v_defect_rate_summary AS
SELECT
  defect_category,
  severity,
  COUNT(*) as total,
  AVG(confidence) as avg_confidence,
  MIN(created_at) as first_seen,
  MAX(created_at) as last_seen
FROM defect_classifications
GROUP BY defect_category, severity
ORDER BY total DESC;

-- ═══════════════════════════════════════════════════════════════
-- 4. TURNAROUND TIME PREDICTION
-- ═══════════════════════════════════════════════════════════════
-- Simple regression from print queue timestamps to predict order ETA.
-- Features: print type, size, partner capacity, historical durations.

CREATE TABLE IF NOT EXISTS turnaround_predictions (
  prediction_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  queue_id          TEXT NOT NULL,
  order_id          TEXT NOT NULL,
  predicted_hours   REAL NOT NULL,
  actual_hours      REAL,                    -- Filled in after completion
  prediction_error  REAL,                    -- abs(predicted - actual), filled post-completion
  features_used     TEXT NOT NULL CHECK(json_valid(features_used)),  -- JSON of input features
  model_version     TEXT NOT NULL DEFAULT 'rules-v1',
  processing_ms     INTEGER,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at      TEXT,                    -- When actual_hours was recorded
  FOREIGN KEY(queue_id) REFERENCES print_queue(queue_id) ON DELETE CASCADE,
  FOREIGN KEY(order_id) REFERENCES print_orders(order_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_tat_queue         ON turnaround_predictions(queue_id);
CREATE INDEX IF NOT EXISTS idx_tat_order         ON turnaround_predictions(order_id);
CREATE INDEX IF NOT EXISTS idx_tat_created       ON turnaround_predictions(created_at);

-- Aggregate view: prediction accuracy for model tuning
CREATE VIEW IF NOT EXISTS v_turnaround_accuracy AS
SELECT
  model_version,
  COUNT(*) as total_predictions,
  COUNT(actual_hours) as completed,
  AVG(prediction_error) as avg_error_hours,
  AVG(CASE WHEN prediction_error IS NOT NULL
    THEN ABS(prediction_error) / NULLIF(actual_hours, 0) * 100
    ELSE NULL END) as avg_pct_error,
  AVG(predicted_hours) as avg_predicted,
  AVG(actual_hours) as avg_actual
FROM turnaround_predictions
GROUP BY model_version;

-- ═══════════════════════════════════════════════════════════════
-- 5. RECOMMENDATION ENGINE
-- ═══════════════════════════════════════════════════════════════
-- "People like you also viewed" + personalized feed using session embeddings.
-- Stores user interaction signals and computed recommendations.

CREATE TABLE IF NOT EXISTS user_interactions (
  interaction_id    TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  person_id         TEXT NOT NULL,
  master_id         TEXT NOT NULL,
  interaction_type  TEXT NOT NULL CHECK(interaction_type IN (
    'view', 'favorite', 'cart_add', 'purchase', 'share', 'print_order'
  )),
  weight            REAL NOT NULL DEFAULT 1.0,  -- Implicit signal weight
  session_id        TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(person_id) REFERENCES people(person_id) ON DELETE CASCADE,
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_interactions_person  ON user_interactions(person_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_interactions_master  ON user_interactions(master_id);
CREATE INDEX IF NOT EXISTS idx_interactions_type    ON user_interactions(interaction_type);
CREATE INDEX IF NOT EXISTS idx_interactions_session ON user_interactions(session_id);

CREATE TABLE IF NOT EXISTS personalized_recommendations (
  id                TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  person_id         TEXT NOT NULL,
  master_id         TEXT NOT NULL,
  score             REAL NOT NULL,
  reason            TEXT NOT NULL CHECK(reason IN (
    'similar_taste', 'trending', 'same_artist', 'same_medium',
    'collaborative_filter', 'content_based', 'new_arrival'
  )),
  model_version     TEXT NOT NULL DEFAULT 'rules-v1',
  expires_at        TEXT NOT NULL,           -- Recommendations are ephemeral
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(person_id) REFERENCES people(person_id) ON DELETE CASCADE,
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_prec_person       ON personalized_recommendations(person_id, score DESC);
CREATE INDEX IF NOT EXISTS idx_prec_expires      ON personalized_recommendations(expires_at);
CREATE INDEX IF NOT EXISTS idx_prec_reason       ON personalized_recommendations(reason);
