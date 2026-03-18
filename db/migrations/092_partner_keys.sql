-- Migration 092: Partner Keys
-- Sprint 3 — API keys for external partners calling the public verification surface.
-- Partners send `x-partner-key: <raw_key>` header; ARC hashes it and looks up partner_keys.
-- Tracked in verification_logs.partner_key_id.
--
-- Also adds passport_webhook_subscriptions: partners subscribe to passport state-change events.
-- Dispatch is handled by WebhookDispatchService via the existing webhook_endpoints + webhook_deliveries tables.

-- ── Partner Keys ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS partner_keys (
  key_id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  org_name        TEXT NOT NULL,
  contact_email   TEXT NOT NULL,
  key_hash        TEXT NOT NULL UNIQUE,   -- sha256(raw_key) hex — raw key is never stored
  key_prefix      TEXT NOT NULL,          -- first 8 chars of raw key (for display only)
  status          TEXT NOT NULL DEFAULT 'active'
                    CHECK(status IN ('active','suspended','revoked')),
  rate_limit_tier TEXT NOT NULL DEFAULT 'partner'
                    CHECK(rate_limit_tier IN ('partner','premium_partner')),
  allowed_actions TEXT NOT NULL DEFAULT '["verify","rights_now","lineage","fingerprint_match"]',
                                          -- JSON array of allowed verification actions
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  last_used_at    TEXT,
  revoked_at      TEXT,
  notes           TEXT
);
CREATE INDEX IF NOT EXISTS idx_partner_keys_hash   ON partner_keys(key_hash);
CREATE INDEX IF NOT EXISTS idx_partner_keys_status ON partner_keys(status);

-- ── Passport Webhook Subscriptions ────────────────────────────────────────
-- Partners subscribe to state-change events for specific passports or all passports
-- belonging to a master_asset_id. Delivery uses existing webhook_endpoints + webhook_deliveries.
CREATE TABLE IF NOT EXISTS passport_webhook_subscriptions (
  subscription_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  key_id          TEXT NOT NULL REFERENCES partner_keys(key_id),
  webhook_url     TEXT NOT NULL,
  webhook_secret  TEXT NOT NULL,          -- HMAC-SHA256 secret for payload signing
  event_types     TEXT NOT NULL DEFAULT '["passport.verified","passport.revoked","passport.disputed","passport.superseded","rights.snapshot.updated"]',
                                          -- JSON array of subscribed event types
  passport_filter TEXT,                   -- JSON array of passport_ids to filter, NULL = all
  is_active       INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_pwh_key    ON passport_webhook_subscriptions(key_id);
CREATE INDEX IF NOT EXISTS idx_pwh_active ON passport_webhook_subscriptions(is_active);

-- ── Rights Snapshot Log ────────────────────────────────────────────────────
-- Tracks when the snapshotter last ran and which assets were processed.
-- Lightweight audit trail for the scheduled rights snapshotter job.
CREATE TABLE IF NOT EXISTS rights_snapshotter_runs (
  run_id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  started_at    TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at  TEXT,
  passports_processed INTEGER NOT NULL DEFAULT 0,
  snapshots_written   INTEGER NOT NULL DEFAULT 0,
  errors        INTEGER NOT NULL DEFAULT 0,
  trigger       TEXT NOT NULL DEFAULT 'scheduled' CHECK(trigger IN ('scheduled','manual','startup'))
);
CREATE INDEX IF NOT EXISTS idx_snapshotter_runs ON rights_snapshotter_runs(started_at DESC);
