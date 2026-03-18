-- =============================================================================
-- Migration 051: Fix Views Referencing Non-Existent 'masters' Table
-- =============================================================================
-- Multiple migrations (041, 042, 044) created views that JOIN a 'masters' table
-- which does not exist. The correct table is 'master_assets'. Additionally,
-- 'masters.artist_name' does not exist — it must be resolved via a JOIN to
-- the 'people' table using master_assets.creator_person_id.
--
-- Also fixes v_time_state_distribution which omits display_order from SELECT
-- but the service queries ORDER BY display_order on the view output.
--
-- Views fixed:
--   From 041: v_unified_marketplace_catalog, v_digital_token_pricing, v_digital_token_revenue_analytics
--   From 042: v_token_hold_summary, v_token_utility_inventory, v_time_state_distribution
--   From 044: v_active_license_agreements, v_expiring_licenses
-- =============================================================================

-- ─────────────────────────────────────────────────────────────────────────────
-- 041 views: Digital Token Pricing
-- ─────────────────────────────────────────────────────────────────────────────

DROP VIEW IF EXISTS v_unified_marketplace_catalog;

CREATE VIEW IF NOT EXISTS v_unified_marketplace_catalog AS
SELECT
  ma.master_id,
  ma.title,
  p.full_name AS artist_name,

  -- Physical print availability
  ap.pricing_id as physical_pricing_id,
  ap.current_price_cents as physical_price_cents,
  ap.units_sold as physical_units_sold,
  ap.is_active as physical_available,

  -- Digital token availability
  dtp.pricing_id as digital_pricing_id,
  dtp.current_price_cents as digital_price_cents,
  dtp.tokens_sold as digital_tokens_sold,
  dtp.is_active as digital_available,

  -- Edition details
  ec.edition_code,
  ec.edition_name,
  ap.edition_size as edition_cap,

  -- Utility entitlements (shared across physical and digital)
  ec.access_tier,
  ec.viewing_tier,
  ec.licensing_eligible,
  ec.utility_multiplier,

  -- Value comparison
  CASE
    WHEN ap.current_price_cents IS NOT NULL AND dtp.current_price_cents IS NOT NULL
    THEN ROUND(CAST(dtp.current_price_cents AS REAL) / ap.current_price_cents * 100, 1)
    ELSE NULL
  END as digital_to_physical_ratio_pct,

  -- Scarcity indicators
  CASE
    WHEN ap.edition_size IS NOT NULL
    THEN ap.edition_size - COALESCE(ap.units_sold, 0) - COALESCE(dtp.tokens_sold, 0)
    ELSE NULL
  END as total_remaining_editions

FROM master_assets ma
LEFT JOIN people p ON ma.creator_person_id = p.person_id
LEFT JOIN artwork_pricing ap ON ma.master_id = ap.master_id
LEFT JOIN digital_token_pricing dtp ON ma.master_id = dtp.master_id
LEFT JOIN edition_classes ec ON ap.edition_class_id = ec.edition_class_id
WHERE ap.is_active = TRUE OR dtp.is_active = TRUE;


DROP VIEW IF EXISTS v_digital_token_pricing;

CREATE VIEW IF NOT EXISTS v_digital_token_pricing AS
SELECT
  dtp.pricing_id,
  dtp.master_id,
  ma.title,
  p.full_name AS artist_name,

  -- Edition class
  ec.edition_code,
  ec.edition_name,
  dtp.edition_cap,

  -- Digital tier
  dtt.tier_code,
  dtt.tier_name,
  dtt.blockchain_network,
  dtt.cost_multiplier,

  -- COGS breakdown
  dtp.mint_cost_cents,
  dtp.storage_cost_cents,
  dtp.archive_cost_cents,
  dtp.overhead_cost_cents,
  dtp.total_digital_cogs_cents,
  ROUND(dtp.total_digital_cogs_cents / 100.0, 2) as total_digital_cogs_usd,

  -- Six-layer pricing
  dtp.network_price_cents,
  ROUND(dtp.network_price_cents / 100.0, 2) as network_price_usd,
  dtp.gallery_multiplier,
  dtp.base_gallery_price_cents,
  ROUND(dtp.base_gallery_price_cents / 100.0, 2) as base_gallery_price_usd,
  dtp.scarcity_multiplier,
  dtp.scarcity_adjusted_price_cents,
  ROUND(dtp.scarcity_adjusted_price_cents / 100.0, 2) as scarcity_adjusted_price_usd,
  dtp.utility_multiplier,
  dtp.utility_depth_score,
  dtp.utility_adjusted_price_cents,
  ROUND(dtp.utility_adjusted_price_cents / 100.0, 2) as utility_adjusted_price_usd,
  dtp.current_price_cents,
  ROUND(dtp.current_price_cents / 100.0, 2) as current_price_usd,
  dtp.demand_index,

  -- Sales tracking
  dtp.tokens_minted,
  dtp.tokens_sold,
  CASE
    WHEN dtp.tokens_minted > 0
    THEN ROUND(CAST(dtp.tokens_sold AS REAL) / dtp.tokens_minted * 100, 1)
    ELSE 0.0
  END as sell_through_rate_pct,

  -- Revenue
  dtp.total_revenue_cents,
  ROUND(dtp.total_revenue_cents / 100.0, 2) as total_revenue_usd,
  dtp.gross_margin_cents,
  ROUND(dtp.gross_margin_cents / 100.0, 2) as gross_margin_usd,
  dtp.gross_margin_pct,

  -- Utility entitlements
  ec.access_tier,
  ec.viewing_tier,
  ec.licensing_eligible,

  -- Availability
  CASE
    WHEN dtp.edition_cap IS NULL THEN 'unlimited'
    WHEN dtp.tokens_sold >= dtp.edition_cap THEN 'sold_out'
    WHEN CAST(dtp.tokens_sold AS REAL) / dtp.edition_cap >= 0.9 THEN 'nearly_sold_out'
    ELSE 'available'
  END as availability_status,

  dtp.is_active,
  dtp.created_at,
  dtp.updated_at

FROM digital_token_pricing dtp
JOIN master_assets ma ON dtp.master_id = ma.master_id
LEFT JOIN people p ON ma.creator_person_id = p.person_id
JOIN edition_classes ec ON dtp.edition_class_id = ec.edition_class_id
JOIN digital_token_tiers dtt ON dtp.tier_id = dtt.tier_id;


DROP VIEW IF EXISTS v_digital_token_revenue_analytics;

CREATE VIEW IF NOT EXISTS v_digital_token_revenue_analytics AS
SELECT
  dtp.pricing_id,
  ma.title,
  p.full_name AS artist_name,
  ec.edition_code,
  dtt.tier_code,

  -- Sales volume
  dtp.tokens_minted,
  dtp.tokens_sold,

  -- Revenue breakdown
  dtp.total_revenue_cents,
  ROUND(dtp.total_revenue_cents / 100.0, 2) as total_revenue_usd,
  dtp.artist_payout_cents,
  ROUND(dtp.artist_payout_cents / 100.0, 2) as artist_payout_usd,
  dtp.platform_fee_cents,
  ROUND(dtp.platform_fee_cents / 100.0, 2) as platform_fee_usd,

  -- Unit economics
  CASE
    WHEN dtp.tokens_sold > 0
    THEN ROUND(CAST(dtp.total_revenue_cents AS REAL) / dtp.tokens_sold, 2)
    ELSE 0
  END as avg_sale_price_cents,
  CASE
    WHEN dtp.tokens_sold > 0
    THEN ROUND(CAST(dtp.total_revenue_cents AS REAL) / dtp.tokens_sold / 100.0, 2)
    ELSE 0.0
  END as avg_sale_price_usd,

  -- Margins
  dtp.gross_margin_cents,
  ROUND(dtp.gross_margin_cents / 100.0, 2) as gross_margin_usd,
  dtp.gross_margin_pct,

  -- Pricing efficiency
  ROUND((dtp.current_price_cents - dtp.total_digital_cogs_cents) * 100.0 / dtp.total_digital_cogs_cents, 1) as markup_pct,
  ROUND((dtp.current_price_cents - dtp.network_price_cents) * 100.0 / dtp.network_price_cents, 1) as gallery_margin_pct,

  -- Demand indicators
  dtp.demand_index,
  CASE
    WHEN dtp.tokens_sold >= 500 THEN 'viral'
    WHEN dtp.tokens_sold >= 100 THEN 'high_momentum'
    WHEN dtp.tokens_sold >= 25 THEN 'established'
    ELSE 'emerging'
  END as momentum_tier,

  dtp.created_at,
  dtp.updated_at

FROM digital_token_pricing dtp
JOIN master_assets ma ON dtp.master_id = ma.master_id
LEFT JOIN people p ON ma.creator_person_id = p.person_id
JOIN edition_classes ec ON dtp.edition_class_id = ec.edition_class_id
JOIN digital_token_tiers dtt ON dtp.tier_id = dtt.tier_id
WHERE dtp.is_active = TRUE;


-- ─────────────────────────────────────────────────────────────────────────────
-- 042 views: Time-Based Utility
-- ─────────────────────────────────────────────────────────────────────────────

DROP VIEW IF EXISTS v_token_hold_summary;

CREATE VIEW IF NOT EXISTS v_token_hold_summary AS
SELECT
  tht.tracking_id,
  tht.token_id,
  tht.token_type,
  ma.title,
  p.full_name AS artist_name,
  ec.edition_code,
  ec.edition_name,
  tht.current_holder_id,
  tht.wallet_address,

  -- Hold duration
  tht.hold_start_date,
  tht.total_hold_days,
  ts.state_code as current_time_state,
  ts.state_name as time_state_name,
  tht.time_multiplier,

  -- Transfer history
  tht.transfer_count,
  tht.last_transfer_date,

  -- Unlocked utilities
  tht.unlocked_utility_count,

  -- Days to next time state
  CASE
    WHEN ts.max_hold_days IS NOT NULL
    THEN ts.max_hold_days - tht.total_hold_days + 1
    ELSE NULL
  END as days_to_next_state,

  tht.is_active,
  tht.created_at

FROM token_hold_tracking tht
JOIN master_assets ma ON tht.master_id = ma.master_id
LEFT JOIN people p ON ma.creator_person_id = p.person_id
JOIN edition_classes ec ON tht.edition_class_id = ec.edition_class_id
LEFT JOIN time_states ts ON tht.current_time_state_id = ts.state_id;


DROP VIEW IF EXISTS v_token_utility_inventory;

CREATE VIEW IF NOT EXISTS v_token_utility_inventory AS
SELECT
  tht.tracking_id,
  tht.token_id,
  ma.title,
  ec.edition_code,
  ts.state_code as time_state,

  -- Count utilities by category
  SUM(CASE WHEN tuu.unlock_category = 'access' THEN 1 ELSE 0 END) as access_utilities,
  SUM(CASE WHEN tuu.unlock_category = 'viewing' THEN 1 ELSE 0 END) as viewing_utilities,
  SUM(CASE WHEN tuu.unlock_category = 'licensing' THEN 1 ELSE 0 END) as licensing_utilities,
  SUM(CASE WHEN tuu.unlock_category = 'governance' THEN 1 ELSE 0 END) as governance_utilities,
  SUM(CASE WHEN tuu.unlock_category = 'privilege' THEN 1 ELSE 0 END) as privilege_utilities,

  -- Total unlocked
  COUNT(tus.state_id) as total_unlocked,

  -- Voting weight
  SUM(tuu.grants_voting_weight) as total_voting_weight

FROM token_hold_tracking tht
JOIN master_assets ma ON tht.master_id = ma.master_id
JOIN edition_classes ec ON tht.edition_class_id = ec.edition_class_id
LEFT JOIN time_states ts ON tht.current_time_state_id = ts.state_id
LEFT JOIN token_utility_state tus ON tht.tracking_id = tus.tracking_id AND tus.is_active = TRUE
LEFT JOIN time_utility_unlocks tuu ON tus.unlock_id = tuu.unlock_id
WHERE tht.is_active = TRUE
GROUP BY tht.tracking_id, tht.token_id, ma.title, ec.edition_code, ts.state_code;


DROP VIEW IF EXISTS v_time_state_distribution;

CREATE VIEW IF NOT EXISTS v_time_state_distribution AS
SELECT
  ec.edition_code,
  ts.state_code,
  ts.state_name,
  ts.display_order,
  COUNT(tht.tracking_id) as token_count,
  AVG(tht.total_hold_days) as avg_hold_days,
  AVG(tht.time_multiplier) as avg_time_multiplier,
  SUM(CASE WHEN tht.transfer_count = 0 THEN 1 ELSE 0 END) as original_holders,
  ROUND(SUM(CASE WHEN tht.transfer_count = 0 THEN 1 ELSE 0 END) * 100.0 / COUNT(tht.tracking_id), 2) as original_holder_pct

FROM token_hold_tracking tht
JOIN edition_classes ec ON tht.edition_class_id = ec.edition_class_id
JOIN time_states ts ON tht.current_time_state_id = ts.state_id
WHERE tht.is_active = TRUE
GROUP BY ec.edition_code, ts.state_code, ts.state_name, ts.display_order
ORDER BY ec.edition_code, ts.display_order;


-- ─────────────────────────────────────────────────────────────────────────────
-- 044 views: Enterprise Licensing
-- ─────────────────────────────────────────────────────────────────────────────

DROP VIEW IF EXISTS v_active_license_agreements;

CREATE VIEW IF NOT EXISTS v_active_license_agreements AS
SELECT
  la.agreement_id,
  la.agreement_name,
  la.agreement_number,
  ma.title as masterwork_title,
  p.full_name AS artist_name,
  ec.organization_name as client_name,
  ec.organization_type as client_type,
  lt.type_name as license_type,

  -- Terms
  la.is_exclusive,
  la.territory,
  la.duration_days,
  la.effective_date,
  la.expiration_date,

  -- Pricing
  la.license_fee_cents,
  ROUND(la.license_fee_cents / 100.0, 2) as license_fee_usd,
  la.payment_status,

  -- Status
  la.status,
  CASE
    WHEN la.expiration_date IS NULL THEN 'perpetual'
    WHEN date(la.expiration_date) > date('now') THEN 'active'
    WHEN date(la.expiration_date) <= date('now') THEN 'expired'
  END as validity_status,

  la.created_at,
  la.signed_date

FROM license_agreements la
JOIN master_assets ma ON la.master_id = ma.master_id
LEFT JOIN people p ON ma.creator_person_id = p.person_id
JOIN enterprise_clients ec ON la.client_id = ec.client_id
JOIN license_types lt ON la.license_type_id = lt.type_id
WHERE la.status IN ('active', 'pending_approval');


DROP VIEW IF EXISTS v_expiring_licenses;

CREATE VIEW IF NOT EXISTS v_expiring_licenses AS
SELECT
  la.agreement_id,
  la.agreement_name,
  ma.title as masterwork_title,
  ec.organization_name as client_name,
  la.expiration_date,
  julianday(la.expiration_date) - julianday('now') as days_until_expiration,
  la.renewal_fee_cents,
  la.status

FROM license_agreements la
JOIN master_assets ma ON la.master_id = ma.master_id
JOIN enterprise_clients ec ON la.client_id = ec.client_id
WHERE la.expiration_date IS NOT NULL
  AND la.status = 'active'
  AND julianday(la.expiration_date) - julianday('now') <= 90
  AND julianday(la.expiration_date) - julianday('now') > 0
ORDER BY la.expiration_date;
