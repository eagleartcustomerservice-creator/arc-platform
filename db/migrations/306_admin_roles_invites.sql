-- Migration 306: Admin Roles & Invites
-- admin_invites, credit_limits

CREATE TABLE IF NOT EXISTS admin_invites (
  invite_id    TEXT PRIMARY KEY,
  email        TEXT NOT NULL,
  role         TEXT NOT NULL DEFAULT 'operator',
  invited_by   TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','expired','revoked')),
  token_hash   TEXT NOT NULL,
  expires_at   TEXT NOT NULL,
  accepted_at  TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_invites_email_pending
  ON admin_invites(email) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS credit_limits (
  credit_limit_id TEXT PRIMARY KEY,
  account_id      TEXT NOT NULL,
  limit_cents     INTEGER NOT NULL,
  used_cents      INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','closed')),
  approved_by     TEXT NOT NULL,
  notes           TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_credit_limits_account
  ON credit_limits(account_id) WHERE status = 'active';
