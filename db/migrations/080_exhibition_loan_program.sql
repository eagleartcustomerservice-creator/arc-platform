-- Migration: Exhibition Loan Program
-- Purpose: Museum and gallery loan management with insurance, shipping, and impact tracking
-- Created: 2026-02-16
-- Dependencies: Requires master_assets, people tables

-- ============================================================================
-- Exhibition Loans Table
-- ============================================================================

CREATE TABLE IF NOT EXISTS exhibition_loans (
  loan_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  borrower_institution TEXT NOT NULL, -- e.g., "MOMA", "Getty Museum"
  borrower_contact_name TEXT NOT NULL,
  borrower_contact_email TEXT NOT NULL,
  borrower_contact_phone TEXT,

  -- Exhibition details
  exhibition_name TEXT NOT NULL,
  exhibition_description TEXT,
  exhibition_venue TEXT NOT NULL, -- Physical address
  exhibition_start_date TEXT NOT NULL,
  exhibition_end_date TEXT NOT NULL,
  expected_visitors INTEGER, -- Projected attendance

  -- Loan terms
  exhibition_fee_usd REAL NOT NULL DEFAULT 0, -- Artist compensation
  insurance_value_usd REAL NOT NULL, -- Declared value for insurance
  insurance_policy_number TEXT,
  insurance_provider TEXT, -- e.g., "Lloyd's of London", "Chubb"
  insurance_premium_usd REAL,

  -- Shipping & logistics
  shipping_method TEXT CHECK(shipping_method IN ('white_glove', 'art_courier', 'museum_pickup', 'other')),
  shipping_carrier TEXT,
  shipping_tracking_outbound TEXT,
  shipping_tracking_return TEXT,
  shipping_cost_usd REAL,
  shipping_insured BOOLEAN NOT NULL DEFAULT 1,

  -- Loan status & workflow
  loan_status TEXT NOT NULL CHECK(loan_status IN (
    'pending_approval',       -- Artist/platform reviewing request
    'approved',               -- Approved, pending logistics
    'shipped_to_venue',       -- In transit to exhibition
    'on_display',            -- Currently exhibited
    'shipped_to_owner',      -- Returning from exhibition
    'returned',              -- Successfully returned
    'cancelled',             -- Loan cancelled
    'damaged',               -- Damage reported during loan
    'lost'                   -- Artwork lost/stolen during loan
  )) DEFAULT 'pending_approval',

  -- Condition reporting
  condition_report_outbound TEXT, -- Link to PDF or JSON condition report
  condition_report_return TEXT,
  condition_notes TEXT,

  -- Fractional ownership governance (if applicable)
  requires_shareholder_approval BOOLEAN NOT NULL DEFAULT 0,
  shareholder_vote_passed BOOLEAN,
  shareholder_vote_threshold REAL DEFAULT 0.50, -- 50% approval required

  -- Timestamps
  requested_at TEXT NOT NULL DEFAULT (datetime('now')),
  approved_at TEXT,
  approved_by_person_id TEXT,
  shipped_outbound_at TEXT,
  exhibition_actual_start TEXT, -- Actual start (may differ from planned)
  exhibition_actual_end TEXT,
  shipped_return_at TEXT,
  returned_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (approved_by_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_exhibition_loans_master
  ON exhibition_loans(master_id, loan_status);

CREATE INDEX IF NOT EXISTS idx_exhibition_loans_status
  ON exhibition_loans(loan_status, exhibition_start_date);

CREATE INDEX IF NOT EXISTS idx_exhibition_loans_institution
  ON exhibition_loans(borrower_institution, loan_status);

CREATE INDEX IF NOT EXISTS idx_exhibition_loans_active
  ON exhibition_loans(exhibition_start_date, exhibition_end_date)
  WHERE loan_status IN ('on_display', 'shipped_to_venue');

-- ============================================================================
-- Exhibition Impact Tracking Table
-- ============================================================================

-- Track the impact of museum exhibitions on artwork valuation and visibility
CREATE TABLE IF NOT EXISTS exhibition_impact (
  impact_id TEXT PRIMARY KEY,
  loan_id TEXT NOT NULL,
  master_id TEXT NOT NULL,

  -- Attendance & reach
  actual_visitors INTEGER, -- Actual exhibition attendance
  media_mentions INTEGER DEFAULT 0, -- Press/blog mentions
  social_media_impressions INTEGER DEFAULT 0, -- Instagram, Twitter, etc.
  catalog_included BOOLEAN DEFAULT 0, -- Included in exhibition catalog

  -- Valuation impact
  pre_exhibition_value_usd REAL, -- Artwork value before exhibition
  post_exhibition_value_usd REAL, -- Artwork value after exhibition
  valuation_increase_pct REAL, -- Percentage increase (typically 15-30%)

  -- Market impact
  secondary_sales_count INTEGER DEFAULT 0, -- Sales of related works post-exhibition
  artist_profile_boost BOOLEAN DEFAULT 0, -- Artist gained institutional recognition

  -- Press & publications
  press_mentions JSON, -- Array of {publication, date, url}
  catalog_entry_pdf TEXT, -- Link to catalog entry PDF

  -- Impact assessment
  impact_score REAL CHECK(impact_score >= 0 AND impact_score <= 10), -- 0-10 overall impact
  impact_notes TEXT,
  assessed_at TEXT,
  assessed_by_person_id TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (loan_id) REFERENCES exhibition_loans(loan_id),
  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (assessed_by_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_exhibition_impact_loan
  ON exhibition_impact(loan_id);

CREATE INDEX IF NOT EXISTS idx_exhibition_impact_master
  ON exhibition_impact(master_id);

-- ============================================================================
-- Insurance Claims Table
-- ============================================================================

CREATE TABLE IF NOT EXISTS exhibition_insurance_claims (
  claim_id TEXT PRIMARY KEY,
  loan_id TEXT NOT NULL,
  master_id TEXT NOT NULL,

  -- Claim details
  claim_type TEXT NOT NULL CHECK(claim_type IN ('damage', 'theft', 'loss', 'other')),
  claim_amount_usd REAL NOT NULL,
  claim_status TEXT NOT NULL CHECK(claim_status IN ('filed', 'under_review', 'approved', 'denied', 'settled')),

  -- Incident details
  incident_date TEXT NOT NULL,
  incident_location TEXT NOT NULL,
  incident_description TEXT NOT NULL,
  police_report_number TEXT,

  -- Evidence
  damage_photos JSON, -- Array of file_ids
  condition_report_before TEXT,
  condition_report_after TEXT,
  expert_assessment TEXT,

  -- Resolution
  settlement_amount_usd REAL,
  settlement_date TEXT,
  restoration_required BOOLEAN DEFAULT 0,
  restoration_cost_usd REAL,

  -- Timestamps
  filed_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (loan_id) REFERENCES exhibition_loans(loan_id),
  FOREIGN KEY (master_id) REFERENCES master_assets(master_id)
);

CREATE INDEX IF NOT EXISTS idx_insurance_claims_loan
  ON exhibition_insurance_claims(loan_id);

CREATE INDEX IF NOT EXISTS idx_insurance_claims_status
  ON exhibition_insurance_claims(claim_status, filed_at DESC);

-- ============================================================================
-- Institutions Table (Borrower registry)
-- ============================================================================

CREATE TABLE IF NOT EXISTS institutions (
  institution_id TEXT PRIMARY KEY,
  institution_name TEXT NOT NULL UNIQUE,
  institution_type TEXT NOT NULL CHECK(institution_type IN ('museum', 'gallery', 'university', 'cultural_center', 'private_foundation')),

  -- Contact information
  primary_contact_name TEXT,
  primary_contact_email TEXT,
  primary_contact_phone TEXT,
  mailing_address TEXT,
  city TEXT,
  state TEXT,
  country TEXT NOT NULL,
  postal_code TEXT,

  -- Institutional details
  website_url TEXT,
  accreditation TEXT, -- e.g., "AAM accredited", "ICOM member"
  annual_visitors INTEGER,
  founded_year INTEGER,

  -- Platform relationship
  verified BOOLEAN NOT NULL DEFAULT 0, -- Verified institution
  trust_score REAL CHECK(trust_score >= 0 AND trust_score <= 10), -- 0-10 trust rating
  total_loans_count INTEGER DEFAULT 0, -- Historical loan count
  successful_loans_count INTEGER DEFAULT 0,
  claims_count INTEGER DEFAULT 0, -- Insurance claims filed

  -- Timestamps
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_institutions_verified
  ON institutions(verified, trust_score DESC)
  WHERE verified = 1;

CREATE INDEX IF NOT EXISTS idx_institutions_type
  ON institutions(institution_type, country);

-- ============================================================================
-- Shareholder Votes Table (for fractional ownership DAO governance)
-- ============================================================================

CREATE TABLE IF NOT EXISTS exhibition_loan_votes (
  vote_id TEXT PRIMARY KEY,
  loan_id TEXT NOT NULL,
  master_id TEXT NOT NULL,

  -- Voting details
  shareholder_person_id TEXT NOT NULL,
  shares_owned INTEGER NOT NULL, -- Number of shares held at time of vote
  vote_decision TEXT NOT NULL CHECK(vote_decision IN ('approve', 'reject', 'abstain')),
  vote_weight REAL NOT NULL, -- Weighted vote (shares_owned / total_shares)
  vote_notes TEXT,

  -- Timestamps
  voted_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (loan_id) REFERENCES exhibition_loans(loan_id),
  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (shareholder_person_id) REFERENCES people(person_id),
  UNIQUE(loan_id, shareholder_person_id) -- One vote per shareholder per loan
);

CREATE INDEX IF NOT EXISTS idx_exhibition_votes_loan
  ON exhibition_loan_votes(loan_id, vote_decision);

CREATE INDEX IF NOT EXISTS idx_exhibition_votes_shareholder
  ON exhibition_loan_votes(shareholder_person_id, voted_at DESC);

-- ============================================================================
-- Exhibition Loan Fees & Payments
-- ============================================================================

CREATE TABLE IF NOT EXISTS exhibition_loan_payments (
  payment_id TEXT PRIMARY KEY,
  loan_id TEXT NOT NULL,

  -- Payment details
  payment_type TEXT NOT NULL CHECK(payment_type IN ('exhibition_fee', 'insurance_premium', 'shipping_cost', 'restoration', 'insurance_settlement')),
  amount_usd REAL NOT NULL,
  paid_by TEXT NOT NULL CHECK(paid_by IN ('borrower', 'platform', 'insurance', 'artist')),
  paid_to TEXT NOT NULL, -- person_id or institution_id

  -- Payment status
  payment_status TEXT NOT NULL CHECK(payment_status IN ('pending', 'processing', 'completed', 'failed', 'refunded')),
  payment_method TEXT, -- 'wire', 'ach', 'check', 'stripe'
  transaction_reference TEXT, -- External payment reference

  -- Revenue split (for exhibition fees)
  artist_share_pct REAL DEFAULT 100, -- Percentage going to artist (default 100%)
  platform_share_pct REAL DEFAULT 0,

  -- Timestamps
  due_date TEXT,
  paid_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (loan_id) REFERENCES exhibition_loans(loan_id)
);

CREATE INDEX IF NOT EXISTS idx_exhibition_payments_loan
  ON exhibition_loan_payments(loan_id);

CREATE INDEX IF NOT EXISTS idx_exhibition_payments_status
  ON exhibition_loan_payments(payment_status, due_date);

-- ============================================================================
-- Master Assets Exhibition History (denormalized)
-- ============================================================================

-- Add exhibition columns to master_assets for fast queries
ALTER TABLE master_assets ADD COLUMN exhibition_count INTEGER DEFAULT 0;
ALTER TABLE master_assets ADD COLUMN last_exhibition_at TEXT;
ALTER TABLE master_assets ADD COLUMN museum_exhibited BOOLEAN DEFAULT 0; -- Ever exhibited at museum
ALTER TABLE master_assets ADD COLUMN valuation_boost_from_exhibitions_pct REAL DEFAULT 0;

-- Index for filtering artworks by exhibition history
CREATE INDEX IF NOT EXISTS idx_master_assets_exhibited
  ON master_assets(museum_exhibited, exhibition_count DESC)
  WHERE museum_exhibited = 1;
