PRAGMA foreign_keys = ON;

-- =============================================================================
-- GALLERY PRICING ARCHITECTURE: Edition-based marketplace pricing
-- =============================================================================
--
-- This migration implements the demand-driven pricing model that separates
-- a print shop from a marketplace. Price the artwork, not the paper.
--

-- =============================================================================
-- EDITION CLASSES: Scarcity-based market positioning
-- =============================================================================

CREATE TABLE IF NOT EXISTS edition_classes (
  edition_class_id TEXT PRIMARY KEY,
  edition_code TEXT NOT NULL UNIQUE, -- OE, LE, ME
  edition_name TEXT NOT NULL,

  -- Scarcity parameters
  min_edition_size INTEGER, -- NULL for unlimited (OE)
  max_edition_size INTEGER, -- NULL for unlimited (OE)

  -- Market positioning
  market_position TEXT NOT NULL, -- Entry/Volume, Collector, Institutional

  -- Gallery markup (applied to Network Price)
  gallery_multiplier REAL NOT NULL CHECK(gallery_multiplier >= 1.0),

  -- Scarcity multiplier (applied to base gallery price)
  scarcity_multiplier REAL NOT NULL DEFAULT 1.0 CHECK(scarcity_multiplier >= 1.0),

  -- Description
  description TEXT,

  -- Audit trail
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Default edition classes
INSERT INTO edition_classes
  (edition_class_id, edition_code, edition_name, min_edition_size, max_edition_size,
   market_position, gallery_multiplier, scarcity_multiplier, description)
VALUES
  ('edition-oe', 'OE', 'Open Edition', NULL, NULL, 'Entry/Volume',
   3.0, 1.0, 'Unlimited editions for entry-level collectors and volume sales'),

  ('edition-le', 'LE', 'Limited Edition', 25, 250, 'Collector',
   4.0, 1.4, 'Limited runs for serious collectors, typical size 25-250'),

  ('edition-me', 'ME', 'Master Edition', 1, 10, 'Institutional',
   6.0, 3.0, 'Ultra-rare museum quality, maximum 10 prints');

CREATE INDEX IF NOT EXISTS idx_edition_classes_code ON edition_classes(edition_code);

-- =============================================================================
-- SCARCITY MULTIPLIER TABLE: Edition size → Price multiplier
-- =============================================================================

CREATE TABLE IF NOT EXISTS scarcity_tiers (
  tier_id TEXT PRIMARY KEY,
  max_edition_size INTEGER, -- NULL for unlimited
  scarcity_multiplier REAL NOT NULL CHECK(scarcity_multiplier >= 1.0),
  tier_name TEXT NOT NULL,

  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Scarcity multiplier schedule
INSERT INTO scarcity_tiers (tier_id, max_edition_size, scarcity_multiplier, tier_name)
VALUES
  ('scarcity-open', NULL, 1.0, 'Open Edition'),
  ('scarcity-250', 250, 1.2, 'Limited 250'),
  ('scarcity-100', 100, 1.4, 'Limited 100'),
  ('scarcity-50', 50, 1.7, 'Limited 50'),
  ('scarcity-25', 25, 2.1, 'Limited 25'),
  ('scarcity-10', 10, 3.0, 'Master Edition');

CREATE INDEX IF NOT EXISTS idx_scarcity_tiers_size ON scarcity_tiers(max_edition_size);

-- =============================================================================
-- DEMAND ESCALATION RULES: Sales velocity → Price increases
-- =============================================================================

CREATE TABLE IF NOT EXISTS demand_escalation_rules (
  rule_id TEXT PRIMARY KEY,
  units_sold_threshold INTEGER NOT NULL CHECK(units_sold_threshold > 0),
  price_increase_percent REAL NOT NULL CHECK(price_increase_percent >= 0),

  -- Rule metadata
  rule_name TEXT NOT NULL,
  description TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Default escalation schedule
INSERT INTO demand_escalation_rules (rule_id, units_sold_threshold, price_increase_percent, rule_name, description)
VALUES
  ('escalation-10', 10, 5.0, '10 Sales', 'First milestone: +5% price increase'),
  ('escalation-25', 25, 10.0, '25 Sales', 'Growing demand: +10% increase'),
  ('escalation-50', 50, 20.0, '50 Sales', 'Strong demand: +20% increase'),
  ('escalation-100', 100, 35.0, '100 Sales', 'High demand: +35% increase'),
  ('escalation-250', 250, 60.0, '250 Sales', 'Exceptional demand: +60% increase'),
  ('escalation-500', 500, 100.0, '500 Sales', 'Viral success: +100% increase');

CREATE INDEX IF NOT EXISTS idx_demand_escalation_threshold
  ON demand_escalation_rules(units_sold_threshold);

-- =============================================================================
-- ARTWORK PRICING CONFIGS: Base pricing for master assets
-- =============================================================================

CREATE TABLE IF NOT EXISTS artwork_pricing (
  pricing_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,

  -- Edition configuration
  edition_class_id TEXT NOT NULL,
  edition_size INTEGER, -- Actual edition size (NULL for open)

  -- Print configuration (determines COGS + Network Price)
  size_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  paper_type_id TEXT NOT NULL,

  -- Calculated base prices
  cogs_cents INTEGER NOT NULL CHECK(cogs_cents >= 0),
  network_price_cents INTEGER NOT NULL CHECK(network_price_cents >= 0),
  base_gallery_price_cents INTEGER NOT NULL CHECK(base_gallery_price_cents >= 0),

  -- Scarcity adjustment
  scarcity_multiplier REAL NOT NULL DEFAULT 1.0,
  final_base_price_cents INTEGER NOT NULL CHECK(final_base_price_cents >= 0),

  -- Current pricing (includes demand escalation)
  current_price_cents INTEGER NOT NULL CHECK(current_price_cents >= 0),
  units_sold INTEGER NOT NULL DEFAULT 0,
  current_demand_index REAL NOT NULL DEFAULT 0.0,

  -- Demand escalation settings
  elasticity_factor REAL NOT NULL DEFAULT 0.6 CHECK(elasticity_factor BETWEEN 0 AND 1.0),
  auto_escalation_enabled BOOLEAN NOT NULL DEFAULT 1,

  -- Price history tracking
  last_price_update_at TEXT,
  last_sale_at TEXT,

  -- Status
  is_active BOOLEAN NOT NULL DEFAULT 1,

  -- Audit trail
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT NOT NULL DEFAULT 'system',

  FOREIGN KEY(master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY(edition_class_id) REFERENCES edition_classes(edition_class_id),
  FOREIGN KEY(size_id) REFERENCES standard_print_sizes(size_id),
  FOREIGN KEY(tier_id) REFERENCES printer_tiers(tier_id),
  FOREIGN KEY(paper_type_id) REFERENCES paper_types(paper_type_id),

  UNIQUE(master_id, edition_class_id, size_id, tier_id, paper_type_id)
);

CREATE INDEX IF NOT EXISTS idx_artwork_pricing_master ON artwork_pricing(master_id);
CREATE INDEX IF NOT EXISTS idx_artwork_pricing_edition ON artwork_pricing(edition_class_id);
CREATE INDEX IF NOT EXISTS idx_artwork_pricing_active ON artwork_pricing(is_active);
CREATE INDEX IF NOT EXISTS idx_artwork_pricing_current_price ON artwork_pricing(current_price_cents);

-- =============================================================================
-- PRICE HISTORY: Track all price changes
-- =============================================================================

CREATE TABLE IF NOT EXISTS price_history (
  history_id TEXT PRIMARY KEY,
  pricing_id TEXT NOT NULL,

  -- Price change details
  old_price_cents INTEGER NOT NULL,
  new_price_cents INTEGER NOT NULL,
  price_change_cents INTEGER NOT NULL,
  price_change_percent REAL NOT NULL,

  -- Trigger
  change_reason TEXT NOT NULL, -- 'demand_escalation', 'manual_adjustment', 'scarcity_update'
  units_sold_at_change INTEGER NOT NULL,
  demand_index_at_change REAL,

  -- Audit trail
  changed_at TEXT NOT NULL DEFAULT (datetime('now')),
  changed_by TEXT NOT NULL DEFAULT 'system',

  FOREIGN KEY(pricing_id) REFERENCES artwork_pricing(pricing_id)
);

CREATE INDEX IF NOT EXISTS idx_price_history_pricing ON price_history(pricing_id);
CREATE INDEX IF NOT EXISTS idx_price_history_changed_at ON price_history(changed_at);

-- =============================================================================
-- ARTIST MOMENTUM FACTORS: Artist-specific elasticity overrides
-- =============================================================================

CREATE TABLE IF NOT EXISTS artist_momentum (
  momentum_id TEXT PRIMARY KEY,
  artist_person_id TEXT NOT NULL,

  -- Momentum metrics
  elasticity_factor REAL NOT NULL DEFAULT 0.6 CHECK(elasticity_factor BETWEEN 0 AND 1.0),
  momentum_score REAL NOT NULL DEFAULT 0.0 CHECK(momentum_score BETWEEN 0 AND 1.0),

  -- Performance indicators
  total_sales INTEGER NOT NULL DEFAULT 0,
  total_revenue_cents INTEGER NOT NULL DEFAULT 0,
  avg_sale_velocity REAL, -- Sales per day

  -- Momentum tier
  momentum_tier TEXT CHECK(momentum_tier IN ('emerging', 'established', 'high_momentum', 'viral')),

  -- Auto-calculation settings
  auto_calculate BOOLEAN NOT NULL DEFAULT 1,

  -- Audit trail
  calculated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(artist_person_id) REFERENCES people(person_id),
  UNIQUE(artist_person_id)
);

CREATE INDEX IF NOT EXISTS idx_artist_momentum_person ON artist_momentum(artist_person_id);
CREATE INDEX IF NOT EXISTS idx_artist_momentum_tier ON artist_momentum(momentum_tier);

-- =============================================================================
-- PRICING VIEWS
-- =============================================================================

-- Current marketplace pricing with all calculations
CREATE VIEW IF NOT EXISTS v_marketplace_pricing AS
SELECT
  ap.pricing_id,
  ma.master_id,
  ma.title AS artwork_title,
  p.full_name AS artist_name,

  -- Edition details
  ec.edition_code,
  ec.edition_name,
  ap.edition_size,
  ec.market_position,

  -- Print configuration
  sps.size_name,
  pt.tier_code,
  pap.paper_name,

  -- Cost structure
  ROUND(ap.cogs_cents / 100.0, 2) AS cogs_usd,
  ROUND(ap.network_price_cents / 100.0, 2) AS network_price_usd,
  ROUND(ap.base_gallery_price_cents / 100.0, 2) AS base_gallery_price_usd,

  -- Scarcity adjustment
  ap.scarcity_multiplier,
  ROUND(ap.final_base_price_cents / 100.0, 2) AS final_base_price_usd,

  -- Current market price
  ROUND(ap.current_price_cents / 100.0, 2) AS current_price_usd,
  ap.units_sold,
  ap.current_demand_index,
  ap.elasticity_factor,

  -- Margins
  ROUND(((ap.current_price_cents - ap.network_price_cents) * 100.0) / ap.current_price_cents, 2) AS gallery_margin_percent,
  ROUND(((ap.current_price_cents - ap.cogs_cents) * 100.0) / ap.current_price_cents, 2) AS total_margin_percent,

  -- Status
  ap.is_active,
  ap.auto_escalation_enabled,
  ap.last_sale_at,
  ap.last_price_update_at

FROM artwork_pricing ap
JOIN master_assets ma ON ap.master_id = ma.master_id
JOIN people p ON ma.creator_person_id = p.person_id
JOIN edition_classes ec ON ap.edition_class_id = ec.edition_class_id
JOIN standard_print_sizes sps ON ap.size_id = sps.size_id
JOIN printer_tiers pt ON ap.tier_id = pt.tier_id
JOIN paper_types pap ON ap.paper_type_id = pap.paper_type_id
WHERE ap.is_active = 1
ORDER BY ap.current_price_cents DESC;

-- Price escalation opportunities
CREATE VIEW IF NOT EXISTS v_price_escalation_candidates AS
SELECT
  ap.pricing_id,
  ma.title AS artwork_title,
  ap.units_sold,
  der.units_sold_threshold AS next_threshold,
  der.price_increase_percent,
  ROUND(ap.current_price_cents / 100.0, 2) AS current_price_usd,
  ROUND((ap.current_price_cents * (1 + der.price_increase_percent / 100.0)) / 100.0, 2) AS new_price_usd,
  ap.units_sold - der.units_sold_threshold AS units_until_escalation
FROM artwork_pricing ap
JOIN master_assets ma ON ap.master_id = ma.master_id
JOIN demand_escalation_rules der
  ON ap.units_sold >= der.units_sold_threshold
WHERE ap.auto_escalation_enabled = 1
  AND ap.is_active = 1
  AND ap.units_sold >= der.units_sold_threshold
  AND ap.current_price_cents < (ap.final_base_price_cents * (1 + der.price_increase_percent / 100.0))
ORDER BY units_until_escalation ASC;

-- Artist performance leaderboard
CREATE VIEW IF NOT EXISTS v_artist_performance AS
SELECT
  p.person_id AS artist_person_id,
  p.full_name AS artist_name,
  am.momentum_tier,
  am.elasticity_factor,
  COUNT(DISTINCT ap.pricing_id) AS total_products,
  SUM(ap.units_sold) AS total_units_sold,
  ROUND(SUM(ap.units_sold * ap.current_price_cents) / 100.0, 2) AS total_revenue_usd,
  ROUND(AVG(ap.current_price_cents) / 100.0, 2) AS avg_price_usd,
  MAX(ap.last_sale_at) AS last_sale_at
FROM people p
LEFT JOIN master_assets ma ON p.person_id = ma.creator_person_id
LEFT JOIN artwork_pricing ap ON ma.master_id = ap.master_id AND ap.is_active = 1
LEFT JOIN artist_momentum am ON p.person_id = am.artist_person_id
GROUP BY p.person_id, p.full_name, am.momentum_tier, am.elasticity_factor
HAVING total_units_sold > 0
ORDER BY total_revenue_usd DESC;
