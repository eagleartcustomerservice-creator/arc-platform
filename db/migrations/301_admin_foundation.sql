-- Migration 301: Admin Foundation Tables
-- system_config, admin_notifications, scheduled_reports

CREATE TABLE IF NOT EXISTS system_config (
  config_key   TEXT PRIMARY KEY,
  config_value TEXT NOT NULL,
  description  TEXT,
  updated_by   TEXT NOT NULL DEFAULT 'system',
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Seed default settings
INSERT OR IGNORE INTO system_config (config_key, config_value, description) VALUES
  ('platform_name',     'ARC Platform',  'Display name of the platform'),
  ('maintenance_mode',  'false',         'Whether the platform is in maintenance mode'),
  ('signup_enabled',    'true',          'Whether new user signups are enabled'),
  ('minting_enabled',   'true',          'Whether blockchain minting is enabled'),
  ('max_upload_size_mb','100',           'Maximum upload file size in MB');

CREATE TABLE IF NOT EXISTS admin_notifications (
  notification_id TEXT PRIMARY KEY,
  recipient_id    TEXT NOT NULL,
  title           TEXT NOT NULL,
  body            TEXT NOT NULL,
  severity        TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info','warning','critical')),
  category        TEXT NOT NULL DEFAULT 'system',
  read_at         TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_admin_notifications_recipient
  ON admin_notifications(recipient_id, read_at);

CREATE TABLE IF NOT EXISTS scheduled_reports (
  schedule_id  TEXT PRIMARY KEY,
  report_type  TEXT NOT NULL,
  frequency    TEXT NOT NULL CHECK (frequency IN ('daily','weekly','monthly')),
  recipients   TEXT NOT NULL DEFAULT '[]',
  parameters   TEXT NOT NULL DEFAULT '{}',
  enabled      INTEGER NOT NULL DEFAULT 1,
  last_run_at  TEXT,
  next_run_at  TEXT,
  created_by   TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
