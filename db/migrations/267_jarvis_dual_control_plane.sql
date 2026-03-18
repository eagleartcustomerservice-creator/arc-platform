-- Cortex v0.1 dual control plane:
-- - Gmail API adapter actions
-- - Apple Mail automation actions
-- - execution mode controls (listen/draft/execute)
-- - dual-confirmation challenge records for Tier 2 actions

ALTER TABLE agent_runs ADD COLUMN mode TEXT NOT NULL DEFAULT 'draft';
ALTER TABLE agent_runs ADD COLUMN command_window_ms INTEGER NOT NULL DEFAULT 10000;

CREATE TABLE IF NOT EXISTS agent_mode_transitions (
  transition_id TEXT PRIMARY KEY,
  actor_person_id TEXT,
  previous_mode TEXT NOT NULL,
  next_mode TEXT NOT NULL,
  reason TEXT,
  execute_expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS agent_confirmation_challenges (
  challenge_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(run_id) ON DELETE CASCADE,
  action_run_id TEXT REFERENCES agent_actions(action_run_id) ON DELETE CASCADE,
  action_id TEXT NOT NULL,
  challenge_type TEXT NOT NULL CHECK (challenge_type IN ('voice', 'visual')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'expired', 'cancelled')),
  confirmed_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  confirmed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_agent_mode_transitions_created
  ON agent_mode_transitions(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agent_confirmation_challenges_run
  ON agent_confirmation_challenges(run_id, created_at DESC);

INSERT OR IGNORE INTO agent_preferences (preference_id, scope, scope_id, key, value_json) VALUES
  ('pref_agent_mode_global', 'global', '', 'agent_mode', '{"value":"draft"}'),
  ('pref_agent_execute_timeout_global', 'global', '', 'execute_mode_timeout_minutes', '{"value":10}'),
  ('pref_agent_execute_expires_global', 'global', '', 'execute_mode_expires_at', '{"value":null}'),
  ('pref_wake_word_enabled_global', 'global', '', 'wake_word_enabled', '{"value":true}'),
  ('pref_wake_word_window_ms_global', 'global', '', 'wake_word_command_window_ms', '{"value":10000}'),
  ('pref_require_dual_send_confirm_global', 'global', '', 'require_dual_confirmation_send', '{"value":true}');

-- Replace initial generic catalog with explicit dual-email + system + safety command families.
UPDATE agent_command_catalog
SET enabled = 0
WHERE action_id IN (
  'email.inbox_scan',
  'email.thread_summarize',
  'email.draft_reply',
  'email.create_followup_task',
  'email.send_reply',
  'system.open_app',
  'system.run_shortcut',
  'system.search_files',
  'system.create_note',
  'system.ui_click',
  'dev.open_repo',
  'dev.run_terminal_command',
  'dev.create_github_commit_message'
);

INSERT OR IGNORE INTO agent_command_catalog (
  action_id, category, adapter, description, risk_tier, destructive,
  requires_approval, requires_second_confirmation, enabled, config_json
) VALUES
  ('gmail.list_unread', 'email', 'api', 'List unread Gmail threads with optional query filters', 'low', 0, 0, 0, 1, '{}'),
  ('gmail.get_thread', 'email', 'api', 'Fetch Gmail thread by id', 'low', 0, 0, 0, 1, '{}'),
  ('gmail.summarize_thread', 'email', 'api', 'Fetch Gmail thread content for planner summarization', 'low', 0, 0, 0, 1, '{}'),
  ('gmail.create_draft_reply', 'email', 'api', 'Create Gmail draft reply', 'medium', 0, 0, 0, 1, '{}'),
  ('gmail.update_draft', 'email', 'api', 'Update existing Gmail draft', 'medium', 0, 0, 0, 1, '{}'),
  ('gmail.apply_label', 'email', 'api', 'Apply a Gmail label to thread', 'medium', 0, 0, 0, 1, '{}'),
  ('gmail.archive', 'email', 'api', 'Archive Gmail thread', 'medium', 0, 0, 0, 1, '{}'),
  (
    'gmail.send_draft',
    'email',
    'api',
    'Send Gmail draft (Tier 2 dual-confirmation action)',
    'high',
    0,
    1,
    1,
    1,
    '{"requires_dual_confirmation":true}'
  ),
  ('mail.get_selected_message', 'email', 'applescript', 'Read selected Apple Mail message metadata', 'low', 0, 0, 0, 1, '{}'),
  ('mail.get_inbox_messages', 'email', 'applescript', 'List Apple Mail inbox messages with limit/filter', 'low', 0, 0, 0, 1, '{}'),
  ('mail.create_draft_reply', 'email', 'applescript', 'Create Apple Mail draft reply', 'medium', 0, 0, 0, 1, '{}'),
  ('mail.move_message', 'email', 'applescript', 'Move Apple Mail message to mailbox', 'medium', 0, 0, 0, 1, '{}'),
  ('mail.flag_message', 'email', 'applescript', 'Flag/unflag Apple Mail message', 'low', 0, 0, 0, 1, '{}'),
  ('mail.mark_read', 'email', 'applescript', 'Mark Apple Mail message read/unread', 'low', 0, 0, 0, 1, '{}'),
  ('sys.open_app', 'system', 'shortcut', 'Open app by name', 'low', 0, 0, 0, 1, '{}'),
  ('sys.run_shortcut', 'system', 'shortcut', 'Run named Shortcut with JSON input', 'medium', 0, 0, 0, 1, '{}'),
  ('sys.get_frontmost_app', 'system', 'local', 'Get frontmost app identifier', 'low', 0, 0, 0, 1, '{}'),
  ('sys.get_clipboard_text', 'system', 'local', 'Read clipboard text', 'low', 0, 0, 0, 1, '{}'),
  ('sys.notify', 'system', 'shortcut', 'Show local user notification', 'low', 0, 0, 0, 1, '{}'),
  ('safety.require_confirmation', 'system', 'local', 'Create explicit confirmation challenge', 'low', 0, 0, 0, 1, '{}'),
  ('safety.lockdown', 'system', 'local', 'Immediately switch agent to listen mode', 'medium', 0, 0, 0, 1, '{}');
