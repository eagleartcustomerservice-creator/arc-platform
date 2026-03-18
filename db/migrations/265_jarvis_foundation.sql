-- Cortex foundation layer (Phase 0):
-- command catalog, policy decisions, execution receipts, and audit trail.

CREATE TABLE IF NOT EXISTS agent_command_catalog (
  action_id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('email', 'system', 'dev')),
  adapter TEXT NOT NULL CHECK (adapter IN ('api', 'shortcut', 'applescript', 'ui_automation', 'local')),
  description TEXT NOT NULL,
  risk_tier TEXT NOT NULL CHECK (risk_tier IN ('low', 'medium', 'high', 'critical')),
  destructive INTEGER NOT NULL DEFAULT 0 CHECK (destructive IN (0, 1)),
  requires_approval INTEGER NOT NULL DEFAULT 1 CHECK (requires_approval IN (0, 1)),
  requires_second_confirmation INTEGER NOT NULL DEFAULT 0 CHECK (requires_second_confirmation IN (0, 1)),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  config_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS agent_runs (
  run_id TEXT PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('hotkey', 'voice', 'api')),
  raw_intent TEXT NOT NULL,
  parsed_intent_json TEXT,
  plan_json TEXT,
  status TEXT NOT NULL CHECK (
    status IN ('planned', 'awaiting_approval', 'executing', 'completed', 'failed', 'cancelled')
  ),
  risk_tier TEXT NOT NULL CHECK (risk_tier IN ('low', 'medium', 'high', 'critical')),
  actor_person_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS agent_actions (
  action_run_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(run_id) ON DELETE CASCADE,
  action_id TEXT NOT NULL REFERENCES agent_command_catalog(action_id),
  status TEXT NOT NULL CHECK (
    status IN ('planned', 'blocked', 'pending_approval', 'simulated', 'executed', 'failed')
  ),
  policy_outcome TEXT NOT NULL CHECK (policy_outcome IN ('allow', 'deny', 'needs_approval')),
  policy_reason TEXT,
  dry_run INTEGER NOT NULL DEFAULT 1 CHECK (dry_run IN (0, 1)),
  input_json TEXT,
  output_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  executed_at TEXT
);

CREATE TABLE IF NOT EXISTS agent_policy_decisions (
  decision_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(run_id) ON DELETE CASCADE,
  action_run_id TEXT NOT NULL REFERENCES agent_actions(action_run_id) ON DELETE CASCADE,
  action_id TEXT NOT NULL REFERENCES agent_command_catalog(action_id),
  outcome TEXT NOT NULL CHECK (outcome IN ('allow', 'deny', 'needs_approval')),
  reason TEXT NOT NULL,
  risk_tier TEXT NOT NULL CHECK (risk_tier IN ('low', 'medium', 'high', 'critical')),
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS agent_receipts (
  receipt_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(run_id) ON DELETE CASCADE,
  action_run_id TEXT NOT NULL REFERENCES agent_actions(action_run_id) ON DELETE CASCADE,
  action_id TEXT NOT NULL REFERENCES agent_command_catalog(action_id),
  status TEXT NOT NULL CHECK (status IN ('blocked', 'pending_approval', 'simulated', 'executed', 'failed')),
  input_json TEXT,
  output_json TEXT,
  checksum_sha256 TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS agent_preferences (
  preference_id TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK (scope IN ('global', 'actor')),
  scope_id TEXT NOT NULL DEFAULT '',
  key TEXT NOT NULL,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(scope, scope_id, key)
);

CREATE TABLE IF NOT EXISTS agent_templates (
  template_id TEXT PRIMARY KEY,
  template_name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL CHECK (category IN ('email', 'system', 'dev')),
  body TEXT NOT NULL,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS agent_audit_log (
  audit_id TEXT PRIMARY KEY,
  run_id TEXT REFERENCES agent_runs(run_id) ON DELETE SET NULL,
  action_run_id TEXT REFERENCES agent_actions(action_run_id) ON DELETE SET NULL,
  actor_person_id TEXT,
  event_type TEXT NOT NULL,
  details_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_agent_command_catalog_category
  ON agent_command_catalog(category, enabled);

CREATE INDEX IF NOT EXISTS idx_agent_runs_status
  ON agent_runs(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agent_actions_run
  ON agent_actions(run_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agent_policy_decisions_run
  ON agent_policy_decisions(run_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agent_receipts_run
  ON agent_receipts(run_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agent_audit_log_run
  ON agent_audit_log(run_id, created_at DESC);

INSERT OR IGNORE INTO agent_preferences (
  preference_id, scope, scope_id, key, value_json
) VALUES
  ('pref_email_auto_send_enabled_global', 'global', '', 'email_auto_send_enabled', '{"value":false}'),
  ('pref_allow_ui_automation_beta_global', 'global', '', 'allow_ui_automation_beta', '{"value":false}'),
  ('pref_default_execution_mode_global', 'global', '', 'default_execution_mode', '{"value":"dry_run"}');

INSERT OR IGNORE INTO agent_command_catalog (
  action_id,
  category,
  adapter,
  description,
  risk_tier,
  destructive,
  requires_approval,
  requires_second_confirmation,
  enabled,
  config_json
) VALUES
  ('email.inbox_scan', 'email', 'api', 'Scan inbox threads with filters', 'low', 0, 0, 0, 1, '{}'),
  ('email.thread_summarize', 'email', 'api', 'Summarize a thread in concise bullets', 'low', 0, 0, 0, 1, '{}'),
  ('email.draft_reply', 'email', 'api', 'Draft a reply in a selected tone profile', 'medium', 0, 0, 0, 1, '{}'),
  ('email.create_followup_task', 'email', 'api', 'Create a follow-up task from a thread', 'low', 0, 0, 0, 1, '{}'),
  ('system.open_app', 'system', 'shortcut', 'Open a local app by name', 'low', 0, 0, 0, 1, '{}'),
  ('system.run_shortcut', 'system', 'shortcut', 'Run a named, approved Shortcut automation', 'medium', 0, 0, 0, 1, '{}'),
  ('system.search_files', 'system', 'local', 'Search local files by query', 'low', 0, 0, 0, 1, '{}'),
  ('system.create_note', 'system', 'shortcut', 'Create a note from a template', 'low', 0, 0, 0, 1, '{}'),
  ('dev.open_repo', 'dev', 'local', 'Open a repository path in the local environment', 'low', 0, 0, 0, 1, '{}'),
  (
    'dev.run_terminal_command',
    'dev',
    'local',
    'Execute a whitelisted command id only',
    'high',
    0,
    1,
    0,
    1,
    '{"allowed_cmd_ids":["status_check","lint_safe","test_subset"]}'
  ),
  ('dev.create_github_commit_message', 'dev', 'local', 'Generate a commit message from a diff summary', 'low', 0, 0, 0, 1, '{}'),
  ('email.send_reply', 'email', 'api', 'Send an email reply from a prepared draft', 'high', 0, 1, 0, 0, '{}'),
  ('system.delete_file', 'system', 'local', 'Delete a local file path', 'critical', 1, 1, 1, 0, '{}'),
  ('system.ui_click', 'system', 'ui_automation', 'Accessibility UI click automation', 'high', 0, 1, 0, 0, '{}');
