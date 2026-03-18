-- 0300_cortex_init.sql

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS cortex_prefs (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cortex_runs (
  id TEXT PRIMARY KEY,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT,
  mode TEXT NOT NULL, -- listen | draft | execute
  wake_source TEXT,   -- wakeword | api | manual
  transcript TEXT,
  intent_json TEXT,
  plan_json TEXT,
  status TEXT NOT NULL, -- running | succeeded | failed | blocked
  error TEXT
);

CREATE TABLE IF NOT EXISTS cortex_actions (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  action_name TEXT NOT NULL,
  args_json TEXT NOT NULL,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT,
  status TEXT NOT NULL, -- running | succeeded | failed | blocked
  error TEXT,
  FOREIGN KEY (run_id) REFERENCES cortex_runs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS cortex_receipts (
  id TEXT PRIMARY KEY,
  action_id TEXT NOT NULL,
  output_json TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (action_id) REFERENCES cortex_actions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS cortex_email_items (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL, -- gmail | apple_mail
  thread_id TEXT,
  provider_message_id TEXT NOT NULL,
  from_name TEXT,
  from_email TEXT,
  subject TEXT,
  date_iso TEXT,
  snippet TEXT,
  labels_json TEXT,
  unread INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cortex_email_provider_message
  ON cortex_email_items(provider, provider_message_id);

CREATE TABLE IF NOT EXISTS cortex_drafts (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL, -- gmail | apple_mail
  thread_id TEXT,
  provider_message_id TEXT,
  draft_id TEXT,          -- gmail draft id if available
  subject TEXT,
  body TEXT NOT NULL,
  status TEXT NOT NULL,   -- staged | updated | sent | abandoned
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cortex_drafts_provider
  ON cortex_drafts(provider, status);
