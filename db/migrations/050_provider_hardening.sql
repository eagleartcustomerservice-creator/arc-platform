-- Migration 050: Provider Hardening
-- Purpose: Idempotency keys, quote persistence, webhook replay protection, partner_order_id uniqueness
-- Dependencies: 029 (partner_webhook_log), 045 (webhook_endpoints/deliveries), 046 (provider_job_tickets)

-- =============================================================================
-- 1. PROVIDER IDEMPOTENCY KEYS
-- Caches POST /provider/orders responses keyed by Idempotency-Key header.
-- Same pattern as Stripe: first request wins, subsequent requests return cached.
-- =============================================================================

CREATE TABLE IF NOT EXISTS provider_idempotency_keys (
  idempotency_key TEXT PRIMARY KEY,
  order_id        TEXT NOT NULL,
  http_status     INTEGER NOT NULL DEFAULT 201,
  response_json   TEXT NOT NULL,
  expires_at      TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_idempotency_expires
  ON provider_idempotency_keys (expires_at);

-- =============================================================================
-- 2. UNIQUE partner_order_id
-- Prevents duplicate orders when the same partner_order_id is submitted twice.
-- Partial index: only enforced when partner_order_id IS NOT NULL.
-- Pattern from migration 018 (settlement idempotency).
-- =============================================================================

CREATE UNIQUE INDEX IF NOT EXISTS idx_print_orders_partner_order_id_unique
  ON print_orders (partner_order_id)
  WHERE partner_order_id IS NOT NULL;

-- =============================================================================
-- 3. PROVIDER QUOTES
-- Persists generated quotes so we can validate quote_id + TTL at order time.
-- Both rich quotes and basic quotes write here.
-- =============================================================================

CREATE TABLE IF NOT EXISTS provider_quotes (
  quote_id        TEXT PRIMARY KEY,
  partner_id      TEXT NOT NULL,
  order_id        TEXT,
  quote_type      TEXT NOT NULL DEFAULT 'rich',   -- 'basic' | 'rich'
  total_cents     INTEGER,
  valid_until     TEXT NOT NULL,
  snapshot_json   TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_provider_quotes_order
  ON provider_quotes (order_id);

CREATE INDEX IF NOT EXISTS idx_provider_quotes_valid_until
  ON provider_quotes (valid_until);

-- =============================================================================
-- 4. WEBHOOK REPLAY PROTECTION
-- Add provider_event_id column to partner_webhook_log for nonce-based dedup.
-- Unique index on (partner_id, provider_event_id) prevents replay attacks.
-- =============================================================================

ALTER TABLE partner_webhook_log ADD COLUMN provider_event_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_webhook_log_replay
  ON partner_webhook_log (partner_id, provider_event_id)
  WHERE provider_event_id IS NOT NULL;
