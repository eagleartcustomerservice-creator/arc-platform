-- Canonical Cortex v0.1 schema reference.
-- Runtime migrations are executed from db/migrations/*.sql.

CREATE TABLE IF NOT EXISTS cortex_runs (
  run_id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  transcript TEXT NOT NULL,
  intent_json TEXT,
  plan_json TEXT,
  mode TEXT NOT NULL,
  status TEXT NOT NULL,
  risk_tier INTEGER NOT NULL,
  error_text TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  finished_at TEXT
);

CREATE TABLE IF NOT EXISTS cortex_actions (
  action_run_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES cortex_runs(run_id) ON DELETE CASCADE,
  action_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  risk_tier INTEGER NOT NULL,
  status TEXT NOT NULL,
  policy_outcome TEXT NOT NULL,
  policy_reason TEXT NOT NULL,
  input_json TEXT,
  output_json TEXT,
  error_text TEXT,
  created_at TEXT NOT NULL,
  executed_at TEXT
);

CREATE TABLE IF NOT EXISTS cortex_receipts (
  receipt_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES cortex_runs(run_id) ON DELETE CASCADE,
  action_run_id TEXT NOT NULL REFERENCES cortex_actions(action_run_id) ON DELETE CASCADE,
  action_id TEXT NOT NULL,
  ok INTEGER NOT NULL,
  summary TEXT NOT NULL,
  output_json TEXT,
  error_text TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cortex_email_items (
  item_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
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

CREATE TABLE IF NOT EXISTS cortex_drafts (
  draft_id TEXT PRIMARY KEY,
  run_id TEXT REFERENCES cortex_runs(run_id) ON DELETE SET NULL,
  provider TEXT NOT NULL,
  provider_draft_id TEXT NOT NULL,
  provider_thread_id TEXT,
  provider_message_id TEXT,
  subject TEXT,
  body TEXT,
  status TEXT NOT NULL,
  tone_profile TEXT,
  constraints_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(provider, provider_draft_id)
);

CREATE TABLE IF NOT EXISTS cortex_prefs (
  pref_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
