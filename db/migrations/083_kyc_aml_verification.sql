-- Migration 083: KYC/AML Verification System
-- Implements identity verification, sanctions screening, and compliance tracking
-- for regulatory compliance and fraud prevention

PRAGMA foreign_keys = ON;

-- ============================================================================
-- KYC Verification Records
-- ============================================================================

-- Tracks identity verification attempts and results
CREATE TABLE IF NOT EXISTS kyc_verifications (
  verification_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,

  -- Verification provider (Persona, Stripe Identity, Jumio, etc.)
  provider TEXT NOT NULL CHECK(provider IN ('persona', 'stripe_identity', 'jumio', 'onfido', 'manual')),
  provider_inquiry_id TEXT, -- External provider's inquiry/session ID
  provider_reference TEXT, -- Additional provider reference data

  -- Verification type and level
  verification_type TEXT NOT NULL CHECK(verification_type IN ('identity', 'address', 'document', 'selfie', 'full_kyc')),
  verification_level TEXT NOT NULL CHECK(verification_level IN ('basic', 'standard', 'enhanced')) DEFAULT 'standard',

  -- Status tracking
  status TEXT NOT NULL CHECK(status IN ('pending', 'in_progress', 'requires_retry', 'approved', 'rejected', 'expired', 'cancelled')) DEFAULT 'pending',
  status_reason TEXT, -- Reason for rejection or additional context

  -- Verification results
  identity_verified BOOLEAN NOT NULL DEFAULT 0,
  address_verified BOOLEAN NOT NULL DEFAULT 0,
  document_verified BOOLEAN NOT NULL DEFAULT 0,
  selfie_verified BOOLEAN NOT NULL DEFAULT 0,

  -- Risk assessment
  risk_score INTEGER CHECK(risk_score >= 0 AND risk_score <= 100), -- 0 = low risk, 100 = high risk
  risk_level TEXT CHECK(risk_level IN ('low', 'medium', 'high', 'critical')),
  risk_flags TEXT, -- JSON array of risk indicators

  -- Sanctions and watchlist screening
  sanctions_check_status TEXT CHECK(sanctions_check_status IN ('not_checked', 'clear', 'match_found', 'manual_review')),
  sanctions_match_details TEXT, -- JSON object with match details
  pep_check_status TEXT CHECK(pep_check_status IN ('not_checked', 'clear', 'match_found')),

  -- Extracted identity information (encrypted in production)
  extracted_full_name TEXT,
  extracted_date_of_birth TEXT,
  extracted_nationality TEXT,
  extracted_document_number TEXT,
  extracted_document_type TEXT CHECK(extracted_document_type IN ('passport', 'drivers_license', 'national_id', 'residence_permit')),
  extracted_document_country TEXT, -- ISO 3166-1 alpha-2 country code

  -- Address information
  extracted_address_line1 TEXT,
  extracted_address_line2 TEXT,
  extracted_city TEXT,
  extracted_state TEXT,
  extracted_postal_code TEXT,
  extracted_country TEXT, -- ISO 3166-1 alpha-2 country code

  -- Document storage references
  document_front_url TEXT, -- S3/storage URL for front of document
  document_back_url TEXT, -- S3/storage URL for back of document
  selfie_url TEXT, -- S3/storage URL for selfie photo

  -- Reviewer information (if manual review required)
  reviewed_by TEXT, -- person_id of admin who reviewed
  reviewed_at TEXT,
  reviewer_notes TEXT,

  -- Timestamps
  initiated_at TEXT NOT NULL DEFAULT (datetime('now')),
  submitted_at TEXT, -- When user submitted all required documents
  completed_at TEXT, -- When verification reached final status
  expires_at TEXT, -- When verification expires (typically 1-2 years)

  -- Metadata
  ip_address TEXT,
  user_agent TEXT,
  geo_country TEXT, -- Country detected from IP

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (person_id) REFERENCES people(person_id),
  FOREIGN KEY (reviewed_by) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_kyc_person ON kyc_verifications(person_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_kyc_status ON kyc_verifications(status, verification_level);
CREATE INDEX IF NOT EXISTS idx_kyc_provider ON kyc_verifications(provider, provider_inquiry_id);
CREATE INDEX IF NOT EXISTS idx_kyc_expires ON kyc_verifications(expires_at) WHERE status = 'approved';

-- ============================================================================
-- KYC Transaction Limits
-- ============================================================================

-- Defines transaction limits based on KYC verification level
CREATE TABLE IF NOT EXISTS kyc_transaction_limits (
  limit_id TEXT PRIMARY KEY,
  verification_level TEXT NOT NULL CHECK(verification_level IN ('none', 'basic', 'standard', 'enhanced')),

  -- Purchase limits
  max_single_purchase_usd REAL NOT NULL, -- Maximum per transaction
  max_daily_purchase_usd REAL NOT NULL, -- Maximum per 24 hours
  max_monthly_purchase_usd REAL NOT NULL, -- Maximum per 30 days

  -- Selling limits
  max_single_sale_usd REAL NOT NULL,
  max_daily_sale_usd REAL NOT NULL,
  max_monthly_sale_usd REAL NOT NULL,

  -- Withdrawal limits
  max_single_withdrawal_usd REAL NOT NULL,
  max_daily_withdrawal_usd REAL NOT NULL,
  max_monthly_withdrawal_usd REAL NOT NULL,

  -- Special features
  can_trade_marketplace BOOLEAN NOT NULL DEFAULT 0, -- Can use secondary marketplace
  can_purchase_fractional BOOLEAN NOT NULL DEFAULT 0, -- Can buy fractional shares
  can_withdraw_funds BOOLEAN NOT NULL DEFAULT 0, -- Can withdraw to external account
  requires_manual_approval BOOLEAN NOT NULL DEFAULT 0, -- Large transactions need admin approval

  -- Metadata
  description TEXT,
  active BOOLEAN NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  UNIQUE(verification_level)
);

-- ============================================================================
-- KYC Audit Log
-- ============================================================================

-- Tracks all KYC-related events for compliance audit trail
CREATE TABLE IF NOT EXISTS kyc_audit_log (
  audit_id TEXT PRIMARY KEY,
  verification_id TEXT NOT NULL,
  person_id TEXT NOT NULL,

  -- Event details
  event_type TEXT NOT NULL CHECK(event_type IN (
    'verification_initiated', 'verification_submitted', 'verification_approved', 'verification_rejected',
    'verification_expired', 'verification_cancelled', 'document_uploaded', 'manual_review_requested',
    'sanctions_check_performed', 'risk_assessment_updated', 'limit_enforced', 'limit_exceeded'
  )),
  event_category TEXT NOT NULL CHECK(event_category IN ('lifecycle', 'review', 'compliance', 'limit_enforcement')),

  -- Event data
  old_status TEXT,
  new_status TEXT,
  change_reason TEXT,
  metadata TEXT, -- JSON object with additional event data

  -- Actor (who triggered the event)
  triggered_by TEXT, -- person_id if manual action, 'system' for automated
  triggered_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (verification_id) REFERENCES kyc_verifications(verification_id),
  FOREIGN KEY (person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_kyc_audit_verification ON kyc_audit_log(verification_id, triggered_at DESC);
CREATE INDEX IF NOT EXISTS idx_kyc_audit_person ON kyc_audit_log(person_id, triggered_at DESC);
CREATE INDEX IF NOT EXISTS idx_kyc_audit_event ON kyc_audit_log(event_type, triggered_at DESC);

-- ============================================================================
-- KYC Provider Webhooks
-- ============================================================================

-- Stores raw webhook payloads from KYC providers for debugging and replay
CREATE TABLE IF NOT EXISTS kyc_provider_webhooks (
  webhook_id TEXT PRIMARY KEY,
  verification_id TEXT, -- May be NULL if we can't match to a verification yet

  -- Provider info
  provider TEXT NOT NULL,
  provider_event_type TEXT NOT NULL,
  provider_event_id TEXT, -- Provider's unique event ID

  -- Webhook data
  raw_payload TEXT NOT NULL, -- Full JSON payload
  signature TEXT, -- Webhook signature for verification
  signature_verified BOOLEAN NOT NULL DEFAULT 0,

  -- Processing status
  processing_status TEXT NOT NULL CHECK(processing_status IN ('pending', 'processed', 'failed', 'ignored')) DEFAULT 'pending',
  processing_error TEXT,
  processed_at TEXT,

  -- Request metadata
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  ip_address TEXT,
  user_agent TEXT,

  FOREIGN KEY (verification_id) REFERENCES kyc_verifications(verification_id)
);

CREATE INDEX IF NOT EXISTS idx_kyc_webhooks_provider ON kyc_provider_webhooks(provider, provider_event_id);
CREATE INDEX IF NOT EXISTS idx_kyc_webhooks_status ON kyc_provider_webhooks(processing_status, received_at);

-- ============================================================================
-- Platform Configuration
-- ============================================================================

-- Default KYC transaction limits (can be overridden per user)
INSERT OR IGNORE INTO kyc_transaction_limits (limit_id, verification_level, max_single_purchase_usd, max_daily_purchase_usd, max_monthly_purchase_usd, max_single_sale_usd, max_daily_sale_usd, max_monthly_sale_usd, max_single_withdrawal_usd, max_daily_withdrawal_usd, max_monthly_withdrawal_usd, can_trade_marketplace, can_purchase_fractional, can_withdraw_funds, requires_manual_approval, description) VALUES
  ('limit_none', 'none', 500, 1000, 2000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 'Unverified users - browsing only, small test purchases'),
  ('limit_basic', 'basic', 2000, 5000, 10000, 1000, 2500, 5000, 500, 1000, 2000, 0, 1, 0, 0, 'Basic verification - email + phone verified'),
  ('limit_standard', 'standard', 10000, 25000, 100000, 10000, 25000, 100000, 5000, 10000, 50000, 1, 1, 1, 0, 'Standard KYC - government ID verified'),
  ('limit_enhanced', 'enhanced', 100000, 250000, 1000000, 100000, 250000, 1000000, 50000, 100000, 500000, 1, 1, 1, 0, 'Enhanced KYC - full identity + address verification');

-- KYC configuration
INSERT OR IGNORE INTO platform_config (config_key, config_value, value_type, description, updated_at) VALUES
  ('kyc_provider', 'persona', 'string', 'Primary KYC verification provider', datetime('now')),
  ('kyc_persona_api_key', '', 'string', 'Persona API key (set via environment variable)', datetime('now')),
  ('kyc_persona_template_id', '', 'string', 'Persona inquiry template ID', datetime('now')),
  ('kyc_verification_expiry_days', '730', 'number', 'Days until KYC verification expires (2 years)', datetime('now')),
  ('kyc_required_for_marketplace', '1', 'boolean', 'Require standard KYC for marketplace trading', datetime('now')),
  ('kyc_required_for_fractional', '1', 'boolean', 'Require at least basic KYC for fractional purchases', datetime('now')),
  ('kyc_sanctions_screening_enabled', '1', 'boolean', 'Enable sanctions/watchlist screening', datetime('now')),
  ('kyc_manual_review_threshold', '10000', 'number', 'USD amount requiring manual KYC review', datetime('now'));

-- ============================================================================
-- Views for Reporting
-- ============================================================================

-- Current KYC status per person (latest verification only)
CREATE VIEW IF NOT EXISTS v_person_kyc_status AS
SELECT
  p.person_id,
  p.full_name,
  p.email,
  kv.verification_id,
  kv.verification_level,
  kv.status,
  kv.risk_level,
  kv.completed_at,
  kv.expires_at,
  CASE
    WHEN kv.expires_at IS NOT NULL AND datetime(kv.expires_at) < datetime('now') THEN 1
    ELSE 0
  END AS is_expired,
  kv.identity_verified,
  kv.address_verified,
  kv.sanctions_check_status,
  ktl.max_single_purchase_usd,
  ktl.max_daily_purchase_usd,
  ktl.can_trade_marketplace,
  ktl.can_purchase_fractional
FROM people p
LEFT JOIN (
  -- Get most recent verification per person
  SELECT person_id, MAX(created_at) as latest_created
  FROM kyc_verifications
  GROUP BY person_id
) latest ON p.person_id = latest.person_id
LEFT JOIN kyc_verifications kv ON latest.person_id = kv.person_id AND latest.latest_created = kv.created_at
LEFT JOIN kyc_transaction_limits ktl ON COALESCE(kv.verification_level, 'none') = ktl.verification_level;

-- Pending KYC reviews (requires manual review)
CREATE VIEW IF NOT EXISTS v_pending_kyc_reviews AS
SELECT
  kv.verification_id,
  kv.person_id,
  p.full_name,
  p.email,
  kv.status,
  kv.verification_level,
  kv.risk_level,
  kv.risk_score,
  kv.submitted_at,
  kv.provider,
  kv.extracted_full_name,
  kv.extracted_document_type,
  kv.extracted_document_country,
  julianday('now') - julianday(kv.submitted_at) AS days_pending
FROM kyc_verifications kv
JOIN people p ON kv.person_id = p.person_id
WHERE kv.status IN ('in_progress', 'requires_retry')
  AND kv.reviewed_by IS NULL
ORDER BY kv.submitted_at ASC;
