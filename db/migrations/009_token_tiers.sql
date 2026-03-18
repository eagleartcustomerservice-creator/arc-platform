-- Migration 008b: Token Tier Economics and Utility System
-- Sprint 2.5: OE-D, LE-D, ME-D tiers with scarcity pricing and time-based unlocks

-- Add tier-specific fields to tokens table
ALTER TABLE tokens ADD COLUMN tier TEXT CHECK(tier IN ('OE-D','LE-D','ME-D'));
ALTER TABLE tokens ADD COLUMN base_price_usd REAL; -- Base price before multipliers
ALTER TABLE tokens ADD COLUMN demand_multiplier REAL DEFAULT 1.0;
ALTER TABLE tokens ADD COLUMN time_held_days INTEGER DEFAULT 0;
ALTER TABLE tokens ADD COLUMN holder_since TEXT; -- When current owner acquired
ALTER TABLE tokens ADD COLUMN utility_level TEXT CHECK(utility_level IN ('viewer','member','steward'));

-- Scarcity pricing configuration by tier
CREATE TABLE IF NOT EXISTS token_scarcity_config (
  config_id TEXT PRIMARY KEY,
  tier TEXT NOT NULL CHECK(tier IN ('OE-D','LE-D','ME-D')),
  base_multiplier REAL NOT NULL, -- Base scarcity multiplier
  elasticity_factor REAL NOT NULL, -- How responsive to demand
  demand_curve_type TEXT NOT NULL CHECK(demand_curve_type IN ('linear','exponential','logarithmic')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_scarcity_config_tier ON token_scarcity_config(tier);

-- Utility entitlements by tier
CREATE TABLE IF NOT EXISTS token_utility_grants (
  grant_id TEXT PRIMARY KEY,
  tier TEXT NOT NULL CHECK(tier IN ('OE-D','LE-D','ME-D')),
  utility_type TEXT NOT NULL CHECK(utility_type IN ('access','viewing','licensing')),
  privilege_level TEXT NOT NULL, -- e.g., 'viewer', 'early_drop_access', 'governance_vote'
  time_unlock_days INTEGER DEFAULT 0, -- Days held required to unlock (0 = immediate)
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_utility_grants_tier ON token_utility_grants(tier);
CREATE INDEX IF NOT EXISTS idx_utility_grants_unlock ON token_utility_grants(time_unlock_days);

-- Time-based holder rewards tracking (append-only)
CREATE TABLE IF NOT EXISTS holder_rewards (
  reward_id TEXT PRIMARY KEY,
  token_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  days_held INTEGER NOT NULL,
  reward_type TEXT NOT NULL CHECK(reward_type IN ('early_access','governance_vote','artist_update','priority_drop','editorial_license','commercial_license')),
  unlocked_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(token_id) REFERENCES tokens(token_id) ON DELETE CASCADE,
  FOREIGN KEY(person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_holder_rewards_token ON holder_rewards(token_id);
CREATE INDEX IF NOT EXISTS idx_holder_rewards_person ON holder_rewards(person_id);
CREATE INDEX IF NOT EXISTS idx_holder_rewards_type ON holder_rewards(reward_type);

-- Seed scarcity configuration for each tier
INSERT INTO token_scarcity_config (config_id, tier, base_multiplier, elasticity_factor, demand_curve_type, created_at)
VALUES
  ('oe-d-config', 'OE-D', 0.6, 0.6, 'linear', datetime('now')),
  ('le-d-config', 'LE-D', 0.8, 0.8, 'exponential', datetime('now')),
  ('me-d-config', 'ME-D', 1.0, 1.0, 'exponential', datetime('now'));

-- Seed utility grants for each tier
INSERT INTO token_utility_grants (grant_id, tier, utility_type, privilege_level, time_unlock_days, created_at)
VALUES
  -- OE-D utilities (Open Edition Digital - high supply, entry-level)
  ('oe-d-access-viewer', 'OE-D', 'access', 'viewer', 0, datetime('now')),
  ('oe-d-viewing-standard', 'OE-D', 'viewing', 'standard', 0, datetime('now')),
  ('oe-d-early-30', 'OE-D', 'access', 'early_drop_access', 30, datetime('now')),
  ('oe-d-gov-60', 'OE-D', 'access', 'poll_participation', 60, datetime('now')),

  -- LE-D utilities (Limited Edition Digital - fixed supply, member-level)
  ('le-d-access-member', 'LE-D', 'access', 'member', 0, datetime('now')),
  ('le-d-viewing-premium', 'LE-D', 'viewing', 'premium', 0, datetime('now')),
  ('le-d-license-30', 'LE-D', 'licensing', 'editorial', 30, datetime('now')),
  ('le-d-gov-60', 'LE-D', 'access', 'governance_vote', 60, datetime('now')),

  -- ME-D utilities (Master Edition Digital - scarce, steward-level)
  ('me-d-access-steward', 'ME-D', 'access', 'steward', 0, datetime('now')),
  ('me-d-viewing-canonical', 'ME-D', 'viewing', 'canonical', 0, datetime('now')),
  ('me-d-license-commercial', 'ME-D', 'licensing', 'commercial', 0, datetime('now')),
  ('me-d-gov-curated', 'ME-D', 'access', 'curated_vote', 0, datetime('now'));
