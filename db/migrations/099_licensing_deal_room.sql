-- =============================================================================
-- 099 — Licensing Deal Room
--
-- CRM-lite pipeline for licensing: accounts → deals → terms → contracts
-- Reuses enterprise_clients (migration 044) as the account entity.
--
-- Tables:
--   1. license_contacts      — contact CRM per enterprise account
--   2. license_deals         — deal/opportunity pipeline tracking
--   3. license_deal_assets   — assets attached to a deal
--   4. license_terms         — structured operational terms per deal
--   5. contract_events       — audit trail per deal
-- =============================================================================

-- ── 1. license_contacts ───────────────────────────────────────────
-- Contact CRM per enterprise account. Multiple contacts per account.

CREATE TABLE IF NOT EXISTS license_contacts (
  contact_id    TEXT PRIMARY KEY,
  client_id     TEXT NOT NULL,
  name          TEXT NOT NULL,
  email         TEXT,
  phone         TEXT,
  role          TEXT,
  is_primary    INTEGER NOT NULL DEFAULT 0 CHECK(is_primary IN (0, 1)),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (client_id) REFERENCES enterprise_clients(client_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_license_contacts_client_primary
  ON license_contacts(client_id, is_primary);

-- ── 2. license_deals ──────────────────────────────────────────────
-- Pipeline/opportunity tracking. 9-stage pipeline.

CREATE TABLE IF NOT EXISTS license_deals (
  deal_id              TEXT PRIMARY KEY,
  client_id            TEXT NOT NULL,
  stage                TEXT NOT NULL CHECK(stage IN (
    'LEAD', 'QUALIFIED', 'NEGOTIATION', 'LEGAL', 'SIGNING',
    'ACTIVE', 'RENEWAL', 'CLOSED_WON', 'CLOSED_LOST'
  )),
  owner_user_id        TEXT NOT NULL,
  title                TEXT NOT NULL,
  estimated_value_cents INTEGER NOT NULL DEFAULT 0,
  currency             TEXT NOT NULL DEFAULT 'USD',
  close_target_date    TEXT,
  probability          INTEGER NOT NULL DEFAULT 0 CHECK(probability >= 0 AND probability <= 100),
  notes                TEXT,
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at           TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (client_id) REFERENCES enterprise_clients(client_id)
);

CREATE INDEX IF NOT EXISTS idx_license_deals_stage_close
  ON license_deals(stage, close_target_date);

CREATE INDEX IF NOT EXISTS idx_license_deals_client
  ON license_deals(client_id, created_at);

CREATE INDEX IF NOT EXISTS idx_license_deals_owner
  ON license_deals(owner_user_id);

-- ── 3. license_deal_assets ────────────────────────────────────────
-- Which master assets are attached to a deal.

CREATE TABLE IF NOT EXISTS license_deal_assets (
  deal_id     TEXT NOT NULL,
  asset_id    TEXT NOT NULL,
  role        TEXT NOT NULL DEFAULT 'PRIMARY' CHECK(role IN ('PRIMARY', 'OPTIONAL')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (deal_id, asset_id),
  FOREIGN KEY (deal_id) REFERENCES license_deals(deal_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_license_deal_assets_asset
  ON license_deal_assets(asset_id);

-- ── 4. license_terms ──────────────────────────────────────────────
-- Structured operational terms per deal. One terms row per deal.

CREATE TABLE IF NOT EXISTS license_terms (
  deal_id              TEXT PRIMARY KEY,
  scope                TEXT NOT NULL CHECK(scope IN ('PRINT', 'DISPLAY', 'COMMERCIAL', 'EDITORIAL', 'DIGITAL')),
  territory            TEXT,
  start_at             TEXT,
  end_at               TEXT,
  fee_model            TEXT NOT NULL CHECK(fee_model IN ('FLAT', 'SUBSCRIPTION', 'REVENUE_SHARE', 'PER_LOCATION')),
  fee_cents            INTEGER NOT NULL DEFAULT 0,
  revshare_bps         INTEGER,
  per_location_cents   INTEGER,
  edition_cap          INTEGER,
  usage_limits_json    TEXT,
  renewal_terms_json   TEXT,
  special_terms_json   TEXT,
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at           TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (deal_id) REFERENCES license_deals(deal_id) ON DELETE CASCADE
);

-- ── 5. contract_events ────────────────────────────────────────────
-- Audit trail per deal. Every significant action is logged.

CREATE TABLE IF NOT EXISTS contract_events (
  event_id       TEXT PRIMARY KEY,
  deal_id        TEXT NOT NULL,
  event_type     TEXT NOT NULL,
  payload_json   TEXT,
  actor_user_id  TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (deal_id) REFERENCES license_deals(deal_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_contract_events_deal_created
  ON contract_events(deal_id, created_at);
