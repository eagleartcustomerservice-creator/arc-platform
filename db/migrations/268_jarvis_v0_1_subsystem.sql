-- Cortex v0.1 native subsystem (ARC-Core bounded runtime)

CREATE TABLE IF NOT EXISTS cortex_runs (
  run_id TEXT PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('api', 'voice', 'wakeword')),
  transcript TEXT NOT NULL,
  intent_json TEXT,
  plan_json TEXT,
  mode TEXT NOT NULL CHECK (mode IN ('listen', 'draft', 'execute')),
  status TEXT NOT NULL CHECK (status IN ('planned', 'awaiting_confirmation', 'executing', 'completed', 'failed')),
  risk_tier INTEGER NOT NULL CHECK (risk_tier IN (0, 1, 2)),
  error_text TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  finished_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_cortex_runs_status
  ON cortex_runs(status, created_at DESC);

CREATE TABLE IF NOT EXISTS cortex_actions (
  action_run_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES cortex_runs(run_id) ON DELETE CASCADE,
  action_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('gmail', 'mail', 'system', 'unknown')),
  risk_tier INTEGER NOT NULL CHECK (risk_tier IN (0, 1, 2)),
  status TEXT NOT NULL CHECK (status IN ('planned', 'blocked', 'pending_confirmation', 'simulated', 'executed', 'failed')),
  policy_outcome TEXT NOT NULL CHECK (policy_outcome IN ('allow', 'deny', 'needs_confirmation')),
  policy_reason TEXT NOT NULL,
  input_json TEXT,
  output_json TEXT,
  error_text TEXT,
  created_at TEXT NOT NULL,
  executed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_cortex_actions_run
  ON cortex_actions(run_id, created_at DESC);

CREATE TABLE IF NOT EXISTS cortex_receipts (
  receipt_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES cortex_runs(run_id) ON DELETE CASCADE,
  action_run_id TEXT NOT NULL REFERENCES cortex_actions(action_run_id) ON DELETE CASCADE,
  action_id TEXT NOT NULL,
  ok INTEGER NOT NULL CHECK (ok IN (0, 1)),
  summary TEXT NOT NULL,
  output_json TEXT,
  error_text TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cortex_receipts_run
  ON cortex_receipts(run_id, created_at DESC);

CREATE TABLE IF NOT EXISTS cortex_email_items (
  item_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('gmail', 'mail')),
  provider_message_id TEXT NOT NULL,
  provider_thread_id TEXT,
  sender TEXT,
  subject TEXT,
  sent_at TEXT,
  snippet TEXT,
  risk_hint TEXT,
  labels_json TEXT,
  last_seen_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(provider, provider_message_id)
);

CREATE INDEX IF NOT EXISTS idx_cortex_email_items_sent
  ON cortex_email_items(provider, sent_at DESC);

CREATE TABLE IF NOT EXISTS cortex_drafts (
  draft_id TEXT PRIMARY KEY,
  run_id TEXT REFERENCES cortex_runs(run_id) ON DELETE SET NULL,
  provider TEXT NOT NULL CHECK (provider IN ('gmail', 'mail')),
  provider_draft_id TEXT NOT NULL,
  provider_thread_id TEXT,
  provider_message_id TEXT,
  subject TEXT,
  body TEXT,
  status TEXT NOT NULL CHECK (status IN ('draft', 'queued_send', 'sent', 'cancelled')),
  tone_profile TEXT,
  constraints_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(provider, provider_draft_id)
);

CREATE INDEX IF NOT EXISTS idx_cortex_drafts_provider
  ON cortex_drafts(provider, created_at DESC);

CREATE TABLE IF NOT EXISTS cortex_prefs (
  pref_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO cortex_prefs (pref_key, value_json, updated_at) VALUES
  ('mode', '{"value":"draft"}', datetime('now')),
  ('execute_expires_at', '{"value":null}', datetime('now')),
  ('execute_default_minutes', '{"value":10}', datetime('now')),
  ('wake_word_enabled', '{"value":false}', datetime('now')),
  ('command_window_seconds', '{"value":10}', datetime('now')),
  ('allow_send', '{"value":false}', datetime('now')),
  ('require_dual_confirmation_send', '{"value":true}', datetime('now'));
