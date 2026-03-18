-- ================================================================
-- 054 AI Cost Controls
-- Budget enforcement and usage tracking for AI services
-- (vision analysis, embeddings, OCR, metadata generation).
-- ================================================================

-- Granular AI usage log (append-only)
CREATE TABLE IF NOT EXISTS ai_usage_log (
  usage_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  service TEXT NOT NULL CHECK(service IN ('vision','embedding','ocr','metadata')),
  model TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  cost_usd REAL DEFAULT 0,
  master_id TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_person ON ai_usage_log(person_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_usage_service ON ai_usage_log(service);

-- Per-user monthly AI budgets
CREATE TABLE IF NOT EXISTS ai_budgets (
  person_id TEXT PRIMARY KEY,
  monthly_budget_usd REAL DEFAULT 5.00,
  current_month_spend_usd REAL DEFAULT 0,
  budget_reset_at TEXT
);
