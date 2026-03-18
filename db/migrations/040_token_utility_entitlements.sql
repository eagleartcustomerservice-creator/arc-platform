PRAGMA foreign_keys = ON;

-- =============================================================================
-- TOKEN UTILITY ENTITLEMENTS: Access, Viewing, and Licensing Rights
-- =============================================================================
--
-- Implements utility overlay that reinforces scarcity-based pricing.
-- Utility follows scarcity, never precedes it.
--
-- Core Principle: OE gets experience, LE gets capability, ME gets authority.
--

-- =============================================================================
-- EDITION CLASS UTILITY EXTENSIONS
-- =============================================================================

-- Add utility metadata to existing edition classes
ALTER TABLE edition_classes ADD COLUMN access_tier TEXT DEFAULT 'viewer'
  CHECK(access_tier IN ('viewer', 'member', 'steward'));

ALTER TABLE edition_classes ADD COLUMN viewing_tier TEXT DEFAULT 'standard'
  CHECK(viewing_tier IN ('standard', 'premium', 'canonical'));

ALTER TABLE edition_classes ADD COLUMN licensing_eligible BOOLEAN DEFAULT 0;

ALTER TABLE edition_classes ADD COLUMN utility_multiplier REAL DEFAULT 1.0
  CHECK(utility_multiplier >= 1.0);

-- Update existing edition classes with utility profiles
UPDATE edition_classes
SET
  access_tier = 'viewer',
  viewing_tier = 'standard',
  licensing_eligible = 0,
  utility_multiplier = 1.0
WHERE edition_code = 'OE';

UPDATE edition_classes
SET
  access_tier = 'member',
  viewing_tier = 'premium',
  licensing_eligible = 1,
  utility_multiplier = 1.1
WHERE edition_code = 'LE';

UPDATE edition_classes
SET
  access_tier = 'steward',
  viewing_tier = 'canonical',
  licensing_eligible = 1,
  utility_multiplier = 1.3
WHERE edition_code = 'ME';

-- =============================================================================
-- TOKEN UTILITY ENTITLEMENTS TABLE
-- =============================================================================

CREATE TABLE IF NOT EXISTS token_utility_entitlements (
  entitlement_id TEXT PRIMARY KEY,
  token_id TEXT NOT NULL,
  edition_code TEXT NOT NULL,

  -- Access Layer: Who can do what
  access_tier TEXT NOT NULL CHECK(access_tier IN ('viewer', 'member', 'steward')),
  platform_access BOOLEAN DEFAULT 1,
  early_access BOOLEAN DEFAULT 0,
  governance_weight INTEGER DEFAULT 0 CHECK(governance_weight >= 0),
  archive_access BOOLEAN DEFAULT 0,

  -- Viewing Layer: Where and how the work lives
  viewing_tier TEXT NOT NULL CHECK(viewing_tier IN ('standard', 'premium', 'canonical')),
  max_resolution TEXT DEFAULT '1080p' CHECK(max_resolution IN ('1080p', '4k', 'master')),
  display_platforms_json TEXT, -- ['web', 'mobile', 'tv', 'museum']
  collector_attribution BOOLEAN DEFAULT 0,
  featured_placement BOOLEAN DEFAULT 0,

  -- Licensing Layer: Monetization without dilution
  licensing_eligible BOOLEAN DEFAULT 0,
  licensing_scope TEXT CHECK(licensing_scope IN ('none', 'limited', 'commercial')),
  licensing_time_bound BOOLEAN DEFAULT 1,
  revenue_split_percent REAL DEFAULT 0.0 CHECK(revenue_split_percent >= 0 AND revenue_split_percent <= 100),

  -- Utility metrics
  utility_depth_score INTEGER DEFAULT 0 CHECK(utility_depth_score >= 0 AND utility_depth_score <= 100),
  engagement_count INTEGER DEFAULT 0,
  last_utility_use_at TEXT,

  -- Audit trail
  granted_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(token_id) REFERENCES tokens(token_id),
  FOREIGN KEY(edition_code) REFERENCES edition_classes(edition_code)
);

CREATE INDEX IF NOT EXISTS idx_token_utility_token_id ON token_utility_entitlements(token_id);
CREATE INDEX IF NOT EXISTS idx_token_utility_edition_code ON token_utility_entitlements(edition_code);
CREATE INDEX IF NOT EXISTS idx_token_utility_access_tier ON token_utility_entitlements(access_tier);
CREATE INDEX IF NOT EXISTS idx_token_utility_licensing ON token_utility_entitlements(licensing_eligible);

-- =============================================================================
-- UTILITY ENGAGEMENT TRACKING
-- =============================================================================

CREATE TABLE IF NOT EXISTS utility_engagement_events (
  event_id TEXT PRIMARY KEY,
  entitlement_id TEXT NOT NULL,
  token_id TEXT NOT NULL,
  edition_code TEXT NOT NULL,

  -- Event details
  event_type TEXT NOT NULL CHECK(event_type IN (
    'early_access_used',
    'governance_vote',
    'licensing_request',
    'archive_access',
    'display_viewed',
    'attribution_shown',
    'platform_feature_used'
  )),
  event_metadata_json TEXT, -- Additional context

  -- Value impact
  demand_signal_strength REAL DEFAULT 1.0, -- How much this signals demand
  utility_value_score INTEGER DEFAULT 1, -- Contribution to utility depth

  -- Audit
  occurred_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(entitlement_id) REFERENCES token_utility_entitlements(entitlement_id),
  FOREIGN KEY(token_id) REFERENCES tokens(token_id),
  FOREIGN KEY(edition_code) REFERENCES edition_classes(edition_code)
);

CREATE INDEX IF NOT EXISTS idx_utility_events_token ON utility_engagement_events(token_id);
CREATE INDEX IF NOT EXISTS idx_utility_events_type ON utility_engagement_events(event_type);
CREATE INDEX IF NOT EXISTS idx_utility_events_occurred ON utility_engagement_events(occurred_at);

-- =============================================================================
-- LICENSING REQUESTS AND APPROVALS
-- =============================================================================

CREATE TABLE IF NOT EXISTS licensing_requests (
  request_id TEXT PRIMARY KEY,
  entitlement_id TEXT NOT NULL,
  token_id TEXT NOT NULL,
  owner_person_id TEXT NOT NULL,

  -- Request details
  request_type TEXT NOT NULL CHECK(request_type IN ('editorial', 'commercial', 'derivative', 'ai_training')),
  scope_description TEXT NOT NULL,
  intended_use TEXT NOT NULL,
  time_bound_months INTEGER, -- NULL = perpetual
  requested_revenue_split REAL DEFAULT 50.0,

  -- Status tracking
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected', 'active', 'expired')),
  approval_notes TEXT,
  approved_by_person_id TEXT,
  approved_at TEXT,

  -- Financial terms
  final_revenue_split REAL,
  minimum_payment_cents INTEGER,
  total_revenue_generated_cents INTEGER DEFAULT 0,

  -- Audit
  requested_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(entitlement_id) REFERENCES token_utility_entitlements(entitlement_id),
  FOREIGN KEY(token_id) REFERENCES tokens(token_id),
  FOREIGN KEY(owner_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_licensing_requests_token ON licensing_requests(token_id);
CREATE INDEX IF NOT EXISTS idx_licensing_requests_owner ON licensing_requests(owner_person_id);
CREATE INDEX IF NOT EXISTS idx_licensing_requests_status ON licensing_requests(status);

-- =============================================================================
-- UTILITY-ADJUSTED PRICING TRACKING
-- =============================================================================

-- Add utility multiplier to artwork_pricing table
ALTER TABLE artwork_pricing ADD COLUMN utility_multiplier REAL DEFAULT 1.0
  CHECK(utility_multiplier >= 1.0);

ALTER TABLE artwork_pricing ADD COLUMN utility_depth_score INTEGER DEFAULT 0
  CHECK(utility_depth_score >= 0 AND utility_depth_score <= 100);

ALTER TABLE artwork_pricing ADD COLUMN utility_engagement_count INTEGER DEFAULT 0;

-- Update existing pricing configs with utility multipliers from edition classes
UPDATE artwork_pricing
SET utility_multiplier = (
  SELECT utility_multiplier
  FROM edition_classes
  WHERE edition_classes.edition_class_id = artwork_pricing.edition_class_id
);

-- =============================================================================
-- UTILITY FEEDBACK LOOP VIEWS
-- =============================================================================

-- View: Token utility summary
CREATE VIEW IF NOT EXISTS v_token_utility_summary AS
SELECT
  tue.entitlement_id,
  tue.token_id,
  t.master_id,
  t.edition_type,
  tue.edition_code,

  -- Access layer
  tue.access_tier,
  tue.platform_access,
  tue.early_access,
  tue.governance_weight,

  -- Viewing layer
  tue.viewing_tier,
  tue.max_resolution,
  tue.collector_attribution,

  -- Licensing layer
  tue.licensing_eligible,
  tue.licensing_scope,

  -- Utility metrics
  tue.utility_depth_score,
  tue.engagement_count,
  tue.last_utility_use_at,

  -- Token details
  t.owner_person_id,
  t.status AS token_status,

  tue.granted_at,
  tue.updated_at

FROM token_utility_entitlements tue
JOIN tokens t ON tue.token_id = t.token_id;

-- View: Utility engagement analytics
CREATE VIEW IF NOT EXISTS v_utility_engagement_analytics AS
SELECT
  tue.edition_code,
  tue.access_tier,
  COUNT(DISTINCT tue.token_id) AS total_tokens,
  SUM(tue.engagement_count) AS total_engagements,
  AVG(tue.utility_depth_score) AS avg_utility_depth,

  -- Engagement by type
  SUM(CASE WHEN uee.event_type = 'governance_vote' THEN 1 ELSE 0 END) AS governance_votes,
  SUM(CASE WHEN uee.event_type = 'early_access_used' THEN 1 ELSE 0 END) AS early_access_uses,
  SUM(CASE WHEN uee.event_type = 'licensing_request' THEN 1 ELSE 0 END) AS licensing_requests,

  -- Value signals
  AVG(uee.demand_signal_strength) AS avg_demand_signal,
  SUM(uee.utility_value_score) AS total_utility_value

FROM token_utility_entitlements tue
LEFT JOIN utility_engagement_events uee ON tue.entitlement_id = uee.entitlement_id
GROUP BY tue.edition_code, tue.access_tier;

-- View: Licensing revenue tracking
CREATE VIEW IF NOT EXISTS v_licensing_revenue AS
SELECT
  lr.request_id,
  lr.token_id,
  t.master_id,
  tue.edition_code,

  lr.request_type,
  lr.status,
  lr.final_revenue_split,
  lr.total_revenue_generated_cents,

  -- Split calculations
  (lr.total_revenue_generated_cents * lr.final_revenue_split / 100.0) AS owner_revenue_cents,
  (lr.total_revenue_generated_cents * (1 - lr.final_revenue_split / 100.0)) AS platform_revenue_cents,

  lr.requested_at,
  lr.approved_at

FROM licensing_requests lr
JOIN tokens t ON lr.token_id = t.token_id
JOIN token_utility_entitlements tue ON lr.entitlement_id = tue.entitlement_id
WHERE lr.status IN ('approved', 'active');

-- View: Utility-adjusted pricing catalog
CREATE VIEW IF NOT EXISTS v_utility_adjusted_pricing AS
SELECT
  ap.pricing_id,
  ap.master_id,
  ma.title,

  ec.edition_code,
  ec.edition_name,
  ec.gallery_multiplier,
  ec.access_tier,
  ec.viewing_tier,
  ec.licensing_eligible,

  -- Pricing layers
  ap.cogs_cents,
  ap.network_price_cents,
  ap.base_gallery_price_cents,
  ap.scarcity_multiplier,
  ap.final_base_price_cents,
  ap.utility_multiplier,

  -- Utility-adjusted calculation
  CAST(ap.final_base_price_cents * ap.utility_multiplier AS INTEGER) AS utility_adjusted_price_cents,

  -- Demand escalation applied to utility-adjusted price
  ap.current_price_cents,
  ap.units_sold,

  -- Metrics
  ap.utility_depth_score,
  ap.utility_engagement_count,

  -- Display
  ROUND(ap.current_price_cents / 100.0, 2) AS current_price_usd,
  ROUND(ap.cogs_cents / 100.0, 2) AS cogs_usd,
  ROUND((ap.current_price_cents - ap.cogs_cents) * 100.0 / ap.current_price_cents, 2) AS total_margin_percent

FROM artwork_pricing ap
JOIN edition_classes ec ON ap.edition_class_id = ec.edition_class_id
JOIN master_assets ma ON ap.master_id = ma.master_id
WHERE ap.is_active = 1;

-- =============================================================================
-- UTILITY DEPTH SCORING FUNCTION (via trigger)
-- =============================================================================

-- Trigger to auto-calculate utility_depth_score when entitlement is created/updated
CREATE TRIGGER IF NOT EXISTS trg_calculate_utility_depth_score
AFTER INSERT ON token_utility_entitlements
BEGIN
  UPDATE token_utility_entitlements
  SET utility_depth_score = (
    -- Access layer scoring
    CASE NEW.access_tier
      WHEN 'viewer' THEN 10
      WHEN 'member' THEN 30
      WHEN 'steward' THEN 60
    END +

    -- Viewing layer scoring
    CASE NEW.viewing_tier
      WHEN 'standard' THEN 5
      WHEN 'premium' THEN 15
      WHEN 'canonical' THEN 25
    END +

    -- Licensing layer scoring
    CASE
      WHEN NEW.licensing_eligible = 0 THEN 0
      WHEN NEW.licensing_scope = 'limited' THEN 10
      WHEN NEW.licensing_scope = 'commercial' THEN 15
      ELSE 0
    END
  )
  WHERE entitlement_id = NEW.entitlement_id;
END;

-- =============================================================================
-- SEED DATA: Auto-grant entitlements for existing tokens
-- =============================================================================

-- This will be run manually or via migration script to backfill existing tokens
-- Example for OE tokens (if any exist):
/*
INSERT INTO token_utility_entitlements
  (entitlement_id, token_id, edition_code, access_tier, viewing_tier,
   licensing_eligible, licensing_scope, platform_access, governance_weight,
   max_resolution, display_platforms_json)
SELECT
  'entitlement-' || token_id,
  token_id,
  'OE',
  'viewer',
  'standard',
  0,
  'none',
  1,
  0,
  '1080p',
  '["web", "mobile"]'
FROM tokens
WHERE edition_type = 'open'
  AND NOT EXISTS (
    SELECT 1 FROM token_utility_entitlements
    WHERE token_utility_entitlements.token_id = tokens.token_id
  );
*/

-- =============================================================================
-- COMMENTS AND DOCUMENTATION
-- =============================================================================

-- edition_classes.utility_multiplier: Applied to final_base_price_cents
--   OE: 1.0 (baseline, access only)
--   LE: 1.1 (+10% for member benefits + conditional licensing)
--   ME: 1.3 (+30% for steward authority + commercial licensing)

-- token_utility_entitlements.utility_depth_score: Auto-calculated 0-100
--   Viewer + Standard + No Licensing = 15 points (OE)
--   Member + Premium + Limited Licensing = 55 points (LE)
--   Steward + Canonical + Commercial Licensing = 100 points (ME)

-- utility_engagement_events: Track utility usage to feed demand signals
--   Each engagement increases demand_index calculation
--   High engagement → faster price escalation

-- licensing_requests: Platform-mediated licensing workflow
--   LE: Can request limited-scope licensing (editorial, display)
--   ME: Can request commercial licensing (derivative, AI training)
--   All requests require platform approval
