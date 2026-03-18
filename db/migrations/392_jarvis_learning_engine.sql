-- 392_cortex_learning_engine.sql
-- Adaptive learning engine: execution experience tracking + strategy performance metrics.
-- Records every autonomous execution outcome and aggregates performance
-- by strategy variant and intent category for feedback-driven planning.

CREATE TABLE IF NOT EXISTS cortex_execution_experiences (
  experience_id   TEXT PRIMARY KEY,
  execution_id    TEXT NOT NULL,
  strategy_variant TEXT,            -- 'standard', 'minimal', 'cautious', or NULL for non-strategic
  strategy_score  REAL,
  intent_category TEXT NOT NULL,
  intent_sub      TEXT,
  task_count      INTEGER NOT NULL DEFAULT 0,
  completed_count INTEGER NOT NULL DEFAULT 0,
  failed_count    INTEGER NOT NULL DEFAULT 0,
  skipped_count   INTEGER NOT NULL DEFAULT 0,
  success         INTEGER NOT NULL DEFAULT 0,  -- 1 = success, 0 = failure
  feedback_score  REAL NOT NULL DEFAULT 0,     -- 0-100 performance score
  duration_ms     REAL,
  error_summary   TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_jee_intent ON cortex_execution_experiences(intent_category);
CREATE INDEX IF NOT EXISTS idx_jee_variant ON cortex_execution_experiences(strategy_variant);
CREATE INDEX IF NOT EXISTS idx_jee_created ON cortex_execution_experiences(created_at);

-- Rolling aggregate view for quick lookups
CREATE TABLE IF NOT EXISTS cortex_strategy_performance (
  key             TEXT PRIMARY KEY,   -- 'variant:<name>' or 'category:<name>'
  total_executions INTEGER NOT NULL DEFAULT 0,
  success_count   INTEGER NOT NULL DEFAULT 0,
  avg_score       REAL NOT NULL DEFAULT 0,
  avg_duration_ms REAL,
  last_updated    TEXT NOT NULL DEFAULT (datetime('now'))
);
