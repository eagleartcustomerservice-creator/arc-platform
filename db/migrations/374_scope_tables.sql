-- Scope tables: operational scope registry for printers, media, and queues.
-- `is_production` flag drives auto-incident logic on decommission.

CREATE TABLE IF NOT EXISTS scope_printers (
  id              TEXT PRIMARY KEY,
  code            TEXT NOT NULL,
  name            TEXT NOT NULL DEFAULT '',
  state           TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'disabled', 'archived')),
  is_production   INTEGER NOT NULL DEFAULT 0,
  metadata_json   TEXT NOT NULL DEFAULT '{}',
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_scope_printers_state ON scope_printers(state);

CREATE TABLE IF NOT EXISTS scope_media (
  id              TEXT PRIMARY KEY,
  code            TEXT NOT NULL,
  name            TEXT NOT NULL DEFAULT '',
  state           TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'disabled', 'archived')),
  is_production   INTEGER NOT NULL DEFAULT 0,
  metadata_json   TEXT NOT NULL DEFAULT '{}',
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_scope_media_state ON scope_media(state);

CREATE TABLE IF NOT EXISTS scope_queues (
  id              TEXT PRIMARY KEY,
  code            TEXT NOT NULL,
  name            TEXT NOT NULL DEFAULT '',
  state           TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'disabled', 'archived')),
  is_production   INTEGER NOT NULL DEFAULT 0,
  bound_printer_id TEXT,
  metadata_json   TEXT NOT NULL DEFAULT '{}',
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_scope_queues_state ON scope_queues(state);

-- Compact audit log of every scope state transition
CREATE TABLE IF NOT EXISTS scope_state_changes (
  id              TEXT PRIMARY KEY,
  action_id       TEXT NOT NULL,
  scope_table     TEXT NOT NULL CHECK (scope_table IN ('printers', 'media', 'queues')),
  scope_id        TEXT NOT NULL,
  from_state      TEXT NOT NULL,
  to_state        TEXT NOT NULL,
  ticket_id       TEXT NOT NULL,
  reason          TEXT NOT NULL,
  actor_user_id   TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_scope_state_changes_scope ON scope_state_changes(scope_table, scope_id, created_at);

-- Rollback bundles: before/after snapshots for reversible state changes
CREATE TABLE IF NOT EXISTS ops_rollback_bundles (
  id              TEXT PRIMARY KEY,
  action_id       TEXT NOT NULL,
  kind            TEXT NOT NULL,
  bundle_json     TEXT NOT NULL,
  bundle_sha256   TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ops_rollback_bundles_action ON ops_rollback_bundles(action_id);
