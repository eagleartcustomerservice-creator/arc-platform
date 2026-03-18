-- Migration 038: Enterprise & Museum Licensing Program
-- Purpose: Enable scalable institutional licensing with automated rights management
-- Dependencies: 033_gallery_pricing_architecture.sql, 037_revenue_sharing.sql
-- Author: EFA-ARC Platform Team
-- Date: 2024

-- =============================================================================
-- LICENSE TYPES
-- Define standard license categories with rights and restrictions
-- =============================================================================

CREATE TABLE IF NOT EXISTS license_types (
  type_id TEXT PRIMARY KEY DEFAULT ('lt_' || lower(hex(randomblob(16)))),
  type_code TEXT NOT NULL UNIQUE,
  type_name TEXT NOT NULL,
  type_description TEXT,

  -- License characteristics
  is_commercial BOOLEAN DEFAULT FALSE,
  is_exclusive_available BOOLEAN DEFAULT FALSE,
  is_derivative_allowed BOOLEAN DEFAULT FALSE,
  requires_approval BOOLEAN DEFAULT FALSE,

  -- Default terms
  default_duration_days INTEGER, -- NULL = perpetual
  default_territory TEXT DEFAULT 'worldwide',
  default_resolution_max TEXT, -- '4K', '8K', 'unlimited'

  -- Pricing
  base_price_cents INTEGER NOT NULL,
  exclusivity_premium_pct REAL DEFAULT 100.0, -- +100% for exclusivity
  territory_multiplier_map TEXT, -- JSON map of territory multipliers

  -- Display order
  display_order INTEGER NOT NULL,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_license_types_code ON license_types(type_code);
CREATE INDEX idx_license_types_order ON license_types(display_order);

-- =============================================================================
-- CLIENT TYPES
-- Institutional and enterprise client categories
-- =============================================================================

CREATE TABLE IF NOT EXISTS client_types (
  client_type_id TEXT PRIMARY KEY DEFAULT ('ct_' || lower(hex(randomblob(16)))),
  type_code TEXT NOT NULL UNIQUE,
  type_name TEXT NOT NULL,
  type_description TEXT,

  -- Pricing multipliers
  price_multiplier REAL DEFAULT 1.0,

  -- Features
  requires_contract BOOLEAN DEFAULT FALSE,
  allows_subscription BOOLEAN DEFAULT TRUE,
  allows_bulk_licensing BOOLEAN DEFAULT FALSE,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_client_types_code ON client_types(type_code);

-- =============================================================================
-- ENTERPRISE CLIENTS
-- Museums, hotels, corporations, institutions
-- =============================================================================

CREATE TABLE IF NOT EXISTS enterprise_clients (
  client_id TEXT PRIMARY KEY DEFAULT ('ec_' || lower(hex(randomblob(16)))),
  client_type_id TEXT NOT NULL,

  -- Organization details
  organization_name TEXT NOT NULL,
  organization_type TEXT, -- museum, hotel, corporation, educational, retail
  legal_entity_name TEXT,
  tax_id TEXT,

  -- Contact information
  primary_contact_name TEXT,
  primary_contact_email TEXT,
  primary_contact_phone TEXT,

  -- Address
  address_line1 TEXT,
  address_line2 TEXT,
  city TEXT,
  state TEXT,
  postal_code TEXT,
  country TEXT DEFAULT 'US',

  -- Billing
  billing_email TEXT,
  billing_address TEXT,
  payment_terms_days INTEGER DEFAULT 30,

  -- Account status
  is_active BOOLEAN DEFAULT TRUE,
  is_verified BOOLEAN DEFAULT FALSE,
  verification_date TEXT,

  -- Contract
  master_agreement_url TEXT,
  master_agreement_signed_date TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (client_type_id) REFERENCES client_types(client_type_id)
);

CREATE INDEX idx_enterprise_clients_type ON enterprise_clients(client_type_id);
CREATE INDEX idx_enterprise_clients_active ON enterprise_clients(is_active) WHERE is_active = TRUE;
CREATE INDEX idx_enterprise_clients_org ON enterprise_clients(organization_name);

-- =============================================================================
-- LICENSE AGREEMENTS
-- Individual licensing agreements for specific masterworks
-- =============================================================================

CREATE TABLE IF NOT EXISTS license_agreements (
  agreement_id TEXT PRIMARY KEY DEFAULT ('la_' || lower(hex(randomblob(16)))),

  -- References
  master_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  license_type_id TEXT NOT NULL,

  -- Agreement terms
  agreement_name TEXT NOT NULL,
  agreement_number TEXT UNIQUE,

  -- Rights granted
  is_exclusive BOOLEAN DEFAULT FALSE,
  territory TEXT DEFAULT 'worldwide',
  duration_days INTEGER, -- NULL = perpetual
  resolution_max TEXT, -- '4K', '8K', 'unlimited'

  -- Usage restrictions
  modifications_allowed BOOLEAN DEFAULT FALSE,
  sublicensing_allowed BOOLEAN DEFAULT FALSE,
  ai_training_allowed BOOLEAN DEFAULT FALSE,
  derivative_allowed BOOLEAN DEFAULT FALSE,

  -- Print rights (if applicable)
  print_rights_included BOOLEAN DEFAULT FALSE,
  print_edition_cap INTEGER,
  print_sizes_allowed TEXT, -- JSON array

  -- Dates
  effective_date TEXT NOT NULL,
  expiration_date TEXT,
  renewal_date TEXT,

  -- Pricing
  license_fee_cents INTEGER NOT NULL,
  renewal_fee_cents INTEGER,
  royalty_rate_pct REAL DEFAULT 0.0,

  -- Payment
  payment_status TEXT DEFAULT 'pending', -- pending, partial, paid, overdue
  payment_due_date TEXT,
  amount_paid_cents INTEGER DEFAULT 0,

  -- Contract documents
  contract_url TEXT,
  signed_contract_url TEXT,
  signed_date TEXT,
  signed_by TEXT,

  -- Status
  status TEXT DEFAULT 'draft', -- draft, pending_approval, active, expired, terminated
  approval_required BOOLEAN DEFAULT TRUE,
  approved_by TEXT,
  approved_at TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (client_id) REFERENCES enterprise_clients(client_id),
  FOREIGN KEY (license_type_id) REFERENCES license_types(type_id)
);

CREATE INDEX idx_license_agreements_master ON license_agreements(master_id);
CREATE INDEX idx_license_agreements_client ON license_agreements(client_id);
CREATE INDEX idx_license_agreements_status ON license_agreements(status);
CREATE INDEX idx_license_agreements_expiration ON license_agreements(expiration_date);
CREATE INDEX idx_license_agreements_number ON license_agreements(agreement_number);

-- =============================================================================
-- LICENSE USAGE TRACKING
-- Track actual usage of licensed content
-- =============================================================================

CREATE TABLE IF NOT EXISTS license_usage_events (
  event_id TEXT PRIMARY KEY DEFAULT ('lue_' || lower(hex(randomblob(16)))),
  agreement_id TEXT NOT NULL,

  -- Event details
  event_type TEXT NOT NULL, -- display, print, download, stream
  event_date TEXT NOT NULL DEFAULT (datetime('now')),
  event_location TEXT, -- venue, city, installation ID

  -- Technical details
  resolution_used TEXT,
  format_used TEXT,
  device_type TEXT,
  ip_address TEXT,

  -- Usage metadata
  usage_notes TEXT,
  reported_by TEXT,

  -- Audit
  recorded_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (agreement_id) REFERENCES license_agreements(agreement_id)
);

CREATE INDEX idx_license_usage_events_agreement ON license_usage_events(agreement_id);
CREATE INDEX idx_license_usage_events_date ON license_usage_events(event_date);
CREATE INDEX idx_license_usage_events_type ON license_usage_events(event_type);

-- =============================================================================
-- SUBSCRIPTION PLANS
-- Recurring licensing subscriptions for rotating content
-- =============================================================================

CREATE TABLE IF NOT EXISTS subscription_plans (
  plan_id TEXT PRIMARY KEY DEFAULT ('sp_' || lower(hex(randomblob(16)))),
  plan_code TEXT NOT NULL UNIQUE,
  plan_name TEXT NOT NULL,
  plan_description TEXT,

  -- Plan characteristics
  client_type_id TEXT,
  billing_period TEXT NOT NULL, -- monthly, quarterly, annual
  billing_amount_cents INTEGER NOT NULL,

  -- Content access
  content_library_size INTEGER, -- number of works accessible
  rotation_frequency_days INTEGER, -- how often content rotates
  resolution_max TEXT DEFAULT '4K',

  -- Features
  includes_arc_tv_content BOOLEAN DEFAULT FALSE,
  includes_arc_universe_content BOOLEAN DEFAULT FALSE,
  allows_print_licensing BOOLEAN DEFAULT FALSE,

  -- Active status
  is_active BOOLEAN DEFAULT TRUE,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (client_type_id) REFERENCES client_types(client_type_id)
);

CREATE INDEX idx_subscription_plans_code ON subscription_plans(plan_code);
CREATE INDEX idx_subscription_plans_active ON subscription_plans(is_active) WHERE is_active = TRUE;

-- =============================================================================
-- CLIENT SUBSCRIPTIONS
-- Active subscriptions for enterprise clients
-- =============================================================================

CREATE TABLE IF NOT EXISTS client_subscriptions (
  subscription_id TEXT PRIMARY KEY DEFAULT ('cs_' || lower(hex(randomblob(16)))),
  client_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,

  -- Subscription dates
  start_date TEXT NOT NULL,
  current_period_start TEXT NOT NULL,
  current_period_end TEXT NOT NULL,
  cancel_at_period_end BOOLEAN DEFAULT FALSE,
  canceled_at TEXT,
  ended_at TEXT,

  -- Billing
  billing_amount_cents INTEGER NOT NULL,
  next_billing_date TEXT,
  last_billing_date TEXT,

  -- Payment
  payment_method TEXT,
  payment_status TEXT DEFAULT 'active', -- active, past_due, canceled, unpaid

  -- Status
  status TEXT DEFAULT 'active', -- trialing, active, past_due, canceled, unpaid
  trial_end TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (client_id) REFERENCES enterprise_clients(client_id),
  FOREIGN KEY (plan_id) REFERENCES subscription_plans(plan_id)
);

CREATE INDEX idx_client_subscriptions_client ON client_subscriptions(client_id);
CREATE INDEX idx_client_subscriptions_plan ON client_subscriptions(plan_id);
CREATE INDEX idx_client_subscriptions_status ON client_subscriptions(status);
CREATE INDEX idx_client_subscriptions_next_billing ON client_subscriptions(next_billing_date);

-- =============================================================================
-- LICENSE REVENUE INTEGRATION
-- Extends revenue_transactions for licensing revenue
-- =============================================================================

-- Note: Uses existing revenue_transactions table from migration 037
-- Add new category codes for licensing revenue

INSERT INTO revenue_categories (category_code, category_name, category_description, default_artist_pct, default_platform_pct, requires_cost_recovery)
VALUES
  ('license_personal', 'Personal Use License', 'Artist or private collector personal promotion', 80.0, 20.0, FALSE),
  ('license_print', 'Print & Edition License', 'Controlled physical reproduction rights', 50.0, 50.0, FALSE),
  ('license_digital_display', 'Digital Display License', 'Web, social, screens, digital frames', 50.0, 50.0, FALSE),
  ('license_commercial', 'Commercial/Marketing License', 'Advertising, product packaging, campaigns', 40.0, 60.0, FALSE),
  ('license_editorial', 'Editorial/Publishing License', 'Books, magazines, academic publications', 50.0, 50.0, FALSE),
  ('license_tokenization', 'Tokenization/Blockchain License', 'NFT minting and blockchain use', 50.0, 50.0, FALSE),
  ('license_derivative', 'Derivative/AI/Media License', 'AI training, cinematic, generative derivatives', 30.0, 70.0, FALSE),
  ('subscription_enterprise', 'Enterprise Subscription', 'Recurring institutional access', 45.0, 55.0, FALSE);

-- =============================================================================
-- VIEWS
-- =============================================================================

-- View: Active License Agreements
CREATE VIEW IF NOT EXISTS v_active_license_agreements AS
SELECT
  la.agreement_id,
  la.agreement_name,
  la.agreement_number,
  m.title as masterwork_title,
  m.artist_name,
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
JOIN masters m ON la.master_id = m.master_id
JOIN enterprise_clients ec ON la.client_id = ec.client_id
JOIN license_types lt ON la.license_type_id = lt.type_id
WHERE la.status IN ('active', 'pending_approval');

-- View: Enterprise Client Summary
CREATE VIEW IF NOT EXISTS v_enterprise_client_summary AS
SELECT
  ec.client_id,
  ec.organization_name,
  ec.organization_type,
  ct.type_name as client_type_name,

  -- License counts
  COUNT(DISTINCT la.agreement_id) as total_licenses,
  SUM(CASE WHEN la.status = 'active' THEN 1 ELSE 0 END) as active_licenses,
  SUM(CASE WHEN la.is_exclusive = TRUE THEN 1 ELSE 0 END) as exclusive_licenses,

  -- Revenue
  SUM(la.license_fee_cents) as total_license_fees_cents,
  SUM(la.amount_paid_cents) as total_paid_cents,
  SUM(la.license_fee_cents - la.amount_paid_cents) as outstanding_cents,

  -- Subscriptions
  COUNT(DISTINCT cs.subscription_id) as active_subscriptions,

  -- Status
  ec.is_active,
  ec.is_verified,
  ec.created_at

FROM enterprise_clients ec
JOIN client_types ct ON ec.client_type_id = ct.client_type_id
LEFT JOIN license_agreements la ON ec.client_id = la.client_id
LEFT JOIN client_subscriptions cs ON ec.client_id = cs.client_id AND cs.status = 'active'
GROUP BY ec.client_id, ec.organization_name, ec.organization_type, ct.type_name;

-- View: Licensing Revenue Summary
CREATE VIEW IF NOT EXISTS v_licensing_revenue_summary AS
SELECT
  lt.type_code,
  lt.type_name,

  -- Agreement counts
  COUNT(la.agreement_id) as total_agreements,
  SUM(CASE WHEN la.status = 'active' THEN 1 ELSE 0 END) as active_agreements,

  -- Revenue
  SUM(la.license_fee_cents) as total_fees_cents,
  ROUND(SUM(la.license_fee_cents) / 100.0, 2) as total_fees_usd,
  ROUND(AVG(la.license_fee_cents) / 100.0, 2) as avg_fee_usd,

  -- Usage
  COUNT(DISTINCT lue.event_id) as total_usage_events

FROM license_types lt
LEFT JOIN license_agreements la ON lt.type_id = la.license_type_id
LEFT JOIN license_usage_events lue ON la.agreement_id = lue.agreement_id
GROUP BY lt.type_code, lt.type_name
ORDER BY total_fees_cents DESC;

-- View: Expiring Licenses (Next 90 Days)
CREATE VIEW IF NOT EXISTS v_expiring_licenses AS
SELECT
  la.agreement_id,
  la.agreement_name,
  m.title as masterwork_title,
  ec.organization_name as client_name,
  la.expiration_date,
  julianday(la.expiration_date) - julianday('now') as days_until_expiration,
  la.renewal_fee_cents,
  la.status

FROM license_agreements la
JOIN masters m ON la.master_id = m.master_id
JOIN enterprise_clients ec ON la.client_id = ec.client_id
WHERE la.expiration_date IS NOT NULL
  AND la.status = 'active'
  AND julianday(la.expiration_date) - julianday('now') <= 90
  AND julianday(la.expiration_date) - julianday('now') > 0
ORDER BY la.expiration_date;

-- =============================================================================
-- SEED DATA: LICENSE TYPES
-- =============================================================================

INSERT INTO license_types (type_code, type_name, type_description, is_commercial, is_exclusive_available, is_derivative_allowed, requires_approval, default_duration_days, base_price_cents, display_order)
VALUES
  -- Personal Use
  ('personal', 'Personal/Artist Use', 'Personal promotion, portfolios, non-commercial display', FALSE, FALSE, FALSE, FALSE, NULL, 50000, 1),

  -- Print Rights
  ('print_edition', 'Print & Edition License', 'Controlled physical reproduction', FALSE, TRUE, FALSE, TRUE, 1825, 250000, 2),

  -- Digital Display
  ('digital_display', 'Digital Display License', 'Web, social, screens, digital frames', FALSE, FALSE, FALSE, FALSE, 365, 150000, 3),

  -- Commercial
  ('commercial_local', 'Commercial License - Local', 'Local/regional advertising campaigns', TRUE, TRUE, TRUE, TRUE, 365, 800000, 4),
  ('commercial_national', 'Commercial License - National', 'National advertising campaigns', TRUE, TRUE, TRUE, TRUE, 1095, 2500000, 5),
  ('commercial_global', 'Commercial License - Global', 'Global advertising campaigns', TRUE, TRUE, TRUE, TRUE, 1095, 5000000, 6),

  -- Editorial
  ('editorial', 'Editorial/Publishing License', 'Books, magazines, academic publications', FALSE, FALSE, FALSE, FALSE, NULL, 200000, 7),

  -- Tokenization
  ('tokenization', 'Tokenization/Blockchain License', 'NFT minting and blockchain use', TRUE, TRUE, FALSE, TRUE, NULL, 500000, 8),

  -- Derivative (High Value)
  ('derivative', 'Derivative/AI/Media License', 'AI training, cinematic, generative derivatives', TRUE, TRUE, TRUE, TRUE, 1095, 2500000, 9);

-- =============================================================================
-- SEED DATA: CLIENT TYPES
-- =============================================================================

INSERT INTO client_types (type_code, type_name, type_description, price_multiplier, requires_contract, allows_subscription, allows_bulk_licensing)
VALUES
  ('museum', 'Museum & Cultural Institution', 'Museums, galleries, cultural organizations', 0.8, TRUE, TRUE, TRUE),
  ('hotel', 'Hotel & Resort', 'Hotels, resorts, luxury hospitality', 1.0, TRUE, TRUE, TRUE),
  ('corporate', 'Corporate Office', 'Businesses, workspaces, innovation hubs', 1.2, TRUE, TRUE, TRUE),
  ('retail', 'Retail & Commercial Space', 'Stores, airports, trade shows', 1.5, FALSE, TRUE, FALSE),
  ('educational', 'Educational Institution', 'Universities, academies, training centers', 0.6, TRUE, TRUE, TRUE),
  ('real_estate', 'Luxury Real Estate', 'High-end residential, developments', 2.0, TRUE, FALSE, FALSE);

-- =============================================================================
-- SEED DATA: SUBSCRIPTION PLANS
-- =============================================================================

INSERT INTO subscription_plans (plan_code, plan_name, plan_description, billing_period, billing_amount_cents, content_library_size, rotation_frequency_days, includes_arc_tv_content, includes_arc_universe_content)
VALUES
  ('museum_basic', 'Museum Basic', 'Small museums and galleries - rotating digital exhibition content', 'monthly', 99900, 25, 30, FALSE, FALSE),
  ('museum_pro', 'Museum Professional', 'Major museums - comprehensive digital collection access', 'monthly', 299900, 100, 30, TRUE, TRUE),
  ('hotel_luxury', 'Hotel & Resort Premium', 'Luxury hotels - rotating suite and lobby art', 'monthly', 199900, 50, 14, TRUE, FALSE),
  ('corporate_standard', 'Corporate Standard', 'Office spaces - boardroom and workspace art', 'monthly', 149900, 30, 30, FALSE, FALSE),
  ('corporate_enterprise', 'Corporate Enterprise', 'Large corporations - multi-location art program', 'annual', 1499900, 200, 30, TRUE, TRUE);

-- =============================================================================
-- TRIGGERS
-- =============================================================================

-- Auto-update timestamps
CREATE TRIGGER IF NOT EXISTS trg_license_types_updated_at
AFTER UPDATE ON license_types
FOR EACH ROW
BEGIN
  UPDATE license_types
  SET updated_at = datetime('now')
  WHERE type_id = NEW.type_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_enterprise_clients_updated_at
AFTER UPDATE ON enterprise_clients
FOR EACH ROW
BEGIN
  UPDATE enterprise_clients
  SET updated_at = datetime('now')
  WHERE client_id = NEW.client_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_license_agreements_updated_at
AFTER UPDATE ON license_agreements
FOR EACH ROW
BEGIN
  UPDATE license_agreements
  SET updated_at = datetime('now')
  WHERE agreement_id = NEW.agreement_id;
END;

-- Auto-generate agreement number
CREATE TRIGGER IF NOT EXISTS trg_license_agreements_generate_number
AFTER INSERT ON license_agreements
FOR EACH ROW
WHEN NEW.agreement_number IS NULL
BEGIN
  UPDATE license_agreements
  SET agreement_number = 'LA-' || strftime('%Y%m%d', 'now') || '-' || substr(NEW.agreement_id, -8)
  WHERE agreement_id = NEW.agreement_id;
END;

-- =============================================================================
-- VALIDATION QUERIES
-- =============================================================================

-- Verify license types
SELECT
  type_code,
  type_name,
  is_commercial,
  base_price_cents / 100.0 as base_price_usd,
  default_duration_days
FROM license_types
ORDER BY display_order;

-- Verify client types
SELECT
  type_code,
  type_name,
  price_multiplier,
  requires_contract
FROM client_types
ORDER BY type_code;

-- Migration complete
SELECT 'Migration 038: Enterprise & Museum Licensing Program - COMPLETE' as status;
