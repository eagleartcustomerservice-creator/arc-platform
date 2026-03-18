PRAGMA foreign_keys = ON;

-- Migration 024: Global Print Fulfillment Network (Facility Model + Partner Routing Foundations)
--
-- Purpose:
-- - Introduce a facility/partner model for distributed print fulfillment
-- - Add partner routing fields to print_orders (without changing the existing shop-floor state machine)
-- - Provide tables for capacity, pricing, webhook ingest logs, and physical print certificates
--
-- Notes:
-- - This migration is intentionally additive. It does not change existing order/job state enums.
-- - Partner integration and routing logic is implemented at the service layer and may be enabled incrementally.

-- Print partners (global fulfillment nodes)
CREATE TABLE IF NOT EXISTS print_partners (
  partner_id TEXT PRIMARY KEY,
  partner_code TEXT NOT NULL UNIQUE, -- 'efa_master', 'partner_nyc', 'partner_ldn', etc.
  partner_name TEXT NOT NULL,
  partner_type TEXT NOT NULL CHECK(partner_type IN (
    'master_lab',        -- EFA Master Lab (truth hub)
    'certified_partner', -- External certified partner
    'trial_partner'      -- Partner in certification trial period
  )),

  -- Location
  country TEXT NOT NULL,
  city TEXT,
  address_line1 TEXT,
  address_line2 TEXT,
  postal_code TEXT,
  timezone TEXT DEFAULT 'UTC',
  latitude REAL, -- For geographic routing (future)
  longitude REAL,

  -- Capabilities
  capabilities_json TEXT NOT NULL, -- JSON: supported sizes, papers, finishes
  max_daily_capacity INTEGER DEFAULT 50,
  current_capacity INTEGER DEFAULT 50, -- Updates in real-time
  supports_rush_orders BOOLEAN DEFAULT 0,
  supports_custom_sizes BOOLEAN DEFAULT 0,

  -- Quality certification
  certification_status TEXT NOT NULL DEFAULT 'pending' CHECK(certification_status IN (
    'pending',
    'trial',
    'certified',
    'suspended',
    'revoked'
  )),
  certified_at TEXT,
  certified_by_person_id TEXT,
  certification_expires_at TEXT,

  -- Quality metrics
  color_accuracy_delta_e REAL, -- Must be <2ΔE to maintain certification
  qc_pass_rate REAL DEFAULT 0, -- Historical QC pass rate (0-1)
  on_time_delivery_rate REAL DEFAULT 0, -- % of orders shipped on time
  defect_rate REAL DEFAULT 0, -- % of orders with defects

  -- API integration
  api_endpoint TEXT, -- https://partner-api.example.com/v1/orders
  api_key_encrypted TEXT, -- Encrypted API key for partner submissions
  webhook_url TEXT, -- EFA webhook endpoint for partner to send status updates
  webhook_secret TEXT, -- HMAC secret for webhook verification

  -- Pricing
  base_cost_multiplier REAL DEFAULT 1.0, -- Partner pricing vs EFA Master Lab
  pricing_json TEXT, -- JSON: cost per size/paper combination (optional cache)

  -- Operational status
  is_active BOOLEAN DEFAULT 1,
  is_accepting_orders BOOLEAN DEFAULT 1,
  maintenance_mode BOOLEAN DEFAULT 0,

  -- Contact
  contact_email TEXT NOT NULL,
  contact_phone TEXT,
  primary_contact_person TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by_person_id TEXT NOT NULL,

  FOREIGN KEY(certified_by_person_id) REFERENCES people(person_id),
  FOREIGN KEY(created_by_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_partners_status ON print_partners(certification_status);
CREATE INDEX IF NOT EXISTS idx_partners_country ON print_partners(country);
CREATE INDEX IF NOT EXISTS idx_partners_active ON print_partners(is_active, is_accepting_orders);

-- Partner certifications (quality audits)
CREATE TABLE IF NOT EXISTS partner_certifications (
  certification_id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,

  -- Certification process
  audit_type TEXT NOT NULL CHECK(audit_type IN (
    'initial',      -- First-time certification
    'renewal',      -- Annual renewal
    'spot_check',   -- Random quality audit
    'complaint'     -- Audit triggered by customer complaint
  )),
  audit_date TEXT NOT NULL,
  audited_by_person_id TEXT NOT NULL,

  -- Test print results
  test_print_order_ids TEXT, -- JSON array of order_ids used for testing
  color_accuracy_delta_e REAL NOT NULL,
  texture_match_score REAL CHECK(texture_match_score BETWEEN 0 AND 1),
  paper_quality_score REAL CHECK(paper_quality_score BETWEEN 0 AND 1),
  packaging_quality_score REAL CHECK(packaging_quality_score BETWEEN 0 AND 1),

  -- Overall result
  overall_score REAL NOT NULL CHECK(overall_score BETWEEN 0 AND 1),
  pass_threshold REAL DEFAULT 0.85,
  passed BOOLEAN NOT NULL,

  -- Notes & recommendations
  defects_found TEXT, -- JSON array of defect descriptions
  recommendations TEXT,
  auditor_notes TEXT,

  -- Decision
  decision TEXT NOT NULL CHECK(decision IN (
    'certified',
    'certified_with_conditions',
    'failed',
    'requires_recertification'
  )),
  next_audit_date TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(partner_id) REFERENCES print_partners(partner_id) ON DELETE CASCADE,
  FOREIGN KEY(audited_by_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_certifications_partner ON partner_certifications(partner_id);
CREATE INDEX IF NOT EXISTS idx_certifications_date ON partner_certifications(audit_date);
CREATE INDEX IF NOT EXISTS idx_certifications_passed ON partner_certifications(passed);

-- Extend print_orders to support partner routing
ALTER TABLE print_orders ADD COLUMN partner_id TEXT;
ALTER TABLE print_orders ADD COLUMN routing_decision_json TEXT; -- JSON: why this partner was chosen
ALTER TABLE print_orders ADD COLUMN partner_order_id TEXT; -- Partner's internal order ID
ALTER TABLE print_orders ADD COLUMN partner_status TEXT; -- Partner's reported status
ALTER TABLE print_orders ADD COLUMN partner_tracking_number TEXT; -- Carrier tracking from partner

CREATE INDEX IF NOT EXISTS idx_orders_partner ON print_orders(partner_id);

-- Partner capacity tracking (real-time)
CREATE TABLE IF NOT EXISTS partner_capacity_log (
  log_id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,

  -- Capacity snapshot
  max_capacity INTEGER NOT NULL,
  current_capacity INTEGER NOT NULL,
  orders_in_queue INTEGER NOT NULL,
  orders_in_production INTEGER NOT NULL,

  -- Timestamp
  snapshot_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(partner_id) REFERENCES print_partners(partner_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_capacity_partner ON partner_capacity_log(partner_id);
CREATE INDEX IF NOT EXISTS idx_capacity_time ON partner_capacity_log(snapshot_at);

-- Partner pricing (cached)
CREATE TABLE IF NOT EXISTS partner_pricing (
  pricing_id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,

  -- Print specification
  print_size TEXT NOT NULL, -- 'letter', 'poster', '24x36', etc.
  paper_type TEXT NOT NULL, -- 'glossy', 'matte', 'canvas', etc.
  finish TEXT, -- 'standard', 'museum_grade', etc.

  -- Pricing
  base_cost_usd REAL NOT NULL,
  cost_per_unit_usd REAL NOT NULL, -- Bulk discount tier 1
  cost_per_10_units_usd REAL, -- Bulk discount tier 2
  cost_per_50_units_usd REAL, -- Bulk discount tier 3

  -- Timing
  standard_turnaround_days INTEGER DEFAULT 5,
  rush_turnaround_days INTEGER, -- If rush available
  rush_surcharge_percentage REAL, -- e.g., 0.50 = 50% extra

  -- Validity
  effective_date TEXT NOT NULL,
  expires_at TEXT,
  is_active BOOLEAN DEFAULT 1,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(partner_id) REFERENCES print_partners(partner_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pricing_partner ON partner_pricing(partner_id);
CREATE INDEX IF NOT EXISTS idx_pricing_spec ON partner_pricing(print_size, paper_type);
CREATE INDEX IF NOT EXISTS idx_pricing_active ON partner_pricing(is_active, effective_date);

-- Partner webhooks (incoming status updates)
CREATE TABLE IF NOT EXISTS partner_webhook_log (
  webhook_id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,

  -- Webhook payload
  event_type TEXT NOT NULL, -- 'order.received', 'order.printing', 'order.shipped', etc.
  payload_json TEXT NOT NULL, -- Full webhook payload (for debugging)
  signature TEXT, -- HMAC signature for verification

  -- Mapped to ARC
  print_order_id TEXT, -- Mapped to our order_id
  partner_order_id TEXT, -- Partner's order ID
  status_mapped TEXT, -- Mapped to our print_orders.status

  -- Processing
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  processed BOOLEAN DEFAULT 0,
  processed_at TEXT,
  error_message TEXT,

  FOREIGN KEY(partner_id) REFERENCES print_partners(partner_id) ON DELETE CASCADE,
  FOREIGN KEY(print_order_id) REFERENCES print_orders(order_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_webhooks_partner ON partner_webhook_log(partner_id);
CREATE INDEX IF NOT EXISTS idx_webhooks_processed ON partner_webhook_log(processed);
CREATE INDEX IF NOT EXISTS idx_webhooks_order ON partner_webhook_log(print_order_id);

-- Print certificates (physical print authenticity)
CREATE TABLE IF NOT EXISTS print_certificates (
  certificate_id TEXT PRIMARY KEY,
  certificate_number TEXT NOT NULL UNIQUE, -- EFA-PRT-2024-00123
  print_order_id TEXT NOT NULL UNIQUE,

  -- What was printed
  master_id TEXT NOT NULL,
  token_id TEXT, -- If token-linked physical
  edition_number INTEGER, -- e.g., 5/100
  edition_size INTEGER,

  -- Print details
  print_size TEXT NOT NULL,
  paper_type TEXT NOT NULL,
  finish TEXT,
  produced_by_partner_id TEXT NOT NULL,
  produced_at TEXT NOT NULL,
  produced_at_location TEXT, -- Partner's city/country

  -- Quality verification
  qc_passed BOOLEAN NOT NULL,
  qc_inspector_person_id TEXT,
  qc_notes TEXT,

  -- Blockchain linkage
  blockchain_tx_hash TEXT, -- On-chain certificate log
  ipfs_metadata_uri TEXT, -- IPFS-stored certificate metadata

  -- Certificate file
  certificate_pdf_path TEXT, -- Path to generated PDF certificate
  qr_code_data TEXT, -- QR code content for verification
  nfc_tag_id TEXT, -- NFC tag ID (if embedded)

  -- Ownership
  owner_person_id TEXT NOT NULL,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(print_order_id) REFERENCES print_orders(order_id) ON DELETE RESTRICT,
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE RESTRICT,
  FOREIGN KEY(token_id) REFERENCES tokens(token_id) ON DELETE SET NULL,
  FOREIGN KEY(produced_by_partner_id) REFERENCES print_partners(partner_id),
  FOREIGN KEY(qc_inspector_person_id) REFERENCES people(person_id),
  FOREIGN KEY(owner_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_certificates_order ON print_certificates(print_order_id);
CREATE INDEX IF NOT EXISTS idx_certificates_master ON print_certificates(master_id);
CREATE INDEX IF NOT EXISTS idx_certificates_owner ON print_certificates(owner_person_id);
CREATE INDEX IF NOT EXISTS idx_certificates_blockchain ON print_certificates(blockchain_tx_hash);

-- Seed EFA Master Lab as first partner
INSERT OR IGNORE INTO print_partners (
  partner_id, partner_code, partner_name, partner_type,
  country, city, timezone,
  capabilities_json, max_daily_capacity, current_capacity,
  certification_status, certified_at,
  is_active, is_accepting_orders,
  contact_email, created_by_person_id
) VALUES (
  'partner_efa_master',
  'efa_master',
  'EFA Optical Precision Lab (Master Hub)',
  'master_lab',
  'US',
  'Florida',
  'America/New_York',
  '{"sizes":["letter","poster","24x36","40x60"],"papers":["matte","glossy","canvas","metallic"],"finishes":["standard","museum_grade"]}',
  100,
  100,
  'certified',
  datetime('now'),
  1,
  1,
  'lab@efa-arc.com',
  'platform'
);

