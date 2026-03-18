-- Migration 144: Eagle Customer Portal — Two-lane customer experience
-- Individual POD + Commercial/Institutional, shared core primitives
-- Customer → Asset → Order/Quote → Proof → PrintJob → Shipment → Invoice

-- ══════════════════════════════════════════════════════════════════════
-- CUSTOMERS & ORGANIZATIONS
-- ══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS eagle_customers (
  id                TEXT PRIMARY KEY DEFAULT ('ecust_' || lower(hex(randomblob(8)))),
  user_id           TEXT,                                -- links to auth user (nullable for guest checkout)
  email             TEXT NOT NULL,
  full_name         TEXT NOT NULL,
  phone             TEXT,
  lane              TEXT NOT NULL DEFAULT 'individual' CHECK (lane IN ('individual', 'commercial')),
  org_id            TEXT,                                -- FK to eagle_customer_orgs (null for individual)
  avatar_url        TEXT,
  stripe_customer_id TEXT,
  default_shipping_address_json TEXT,                    -- JSON: {line1, line2, city, state, zip, country}
  metadata_json     TEXT DEFAULT '{}',
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'closed')),
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eagle_customers_email ON eagle_customers(email);
CREATE INDEX IF NOT EXISTS idx_eagle_customers_user_id ON eagle_customers(user_id);
CREATE INDEX IF NOT EXISTS idx_eagle_customers_org_id ON eagle_customers(org_id);
CREATE INDEX IF NOT EXISTS idx_eagle_customers_lane ON eagle_customers(lane);

CREATE TABLE IF NOT EXISTS eagle_customer_orgs (
  id                TEXT PRIMARY KEY DEFAULT ('eorg_' || lower(hex(randomblob(8)))),
  name              TEXT NOT NULL,
  org_type          TEXT NOT NULL DEFAULT 'commercial' CHECK (org_type IN ('commercial', 'institution', 'museum', 'gallery', 'university', 'publisher', 'agency', 'other')),
  billing_email     TEXT,
  billing_address_json TEXT,
  tax_id            TEXT,
  payment_terms     TEXT DEFAULT 'card' CHECK (payment_terms IN ('card', 'net_15', 'net_30', 'net_45', 'net_60', 'net_90')),
  credit_limit_usd  REAL DEFAULT 0,
  website           TEXT,
  logo_url          TEXT,
  metadata_json     TEXT DEFAULT '{}',
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'closed')),
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS eagle_org_members (
  id                TEXT PRIMARY KEY DEFAULT ('emem_' || lower(hex(randomblob(8)))),
  org_id            TEXT NOT NULL REFERENCES eagle_customer_orgs(id),
  customer_id       TEXT NOT NULL REFERENCES eagle_customers(id),
  role              TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'manager', 'member', 'viewer')),
  can_approve_proofs INTEGER NOT NULL DEFAULT 0,
  can_place_orders   INTEGER NOT NULL DEFAULT 0,
  can_manage_billing INTEGER NOT NULL DEFAULT 0,
  added_at          TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eagle_org_members_org ON eagle_org_members(org_id);
CREATE INDEX IF NOT EXISTS idx_eagle_org_members_cust ON eagle_org_members(customer_id);

-- ══════════════════════════════════════════════════════════════════════
-- ASSET LIBRARY (shared across both lanes)
-- ══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS eagle_customer_assets (
  id                TEXT PRIMARY KEY DEFAULT ('east_' || lower(hex(randomblob(8)))),
  customer_id       TEXT NOT NULL REFERENCES eagle_customers(id),
  org_id            TEXT,                                -- if uploaded on behalf of org
  filename          TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  file_size_bytes   INTEGER NOT NULL DEFAULT 0,
  mime_type         TEXT NOT NULL DEFAULT 'image/tiff',
  storage_path      TEXT NOT NULL,                       -- S3/local path
  sha256            TEXT,                                -- content hash
  width_px          INTEGER,
  height_px         INTEGER,
  dpi               REAL,
  bit_depth         INTEGER,
  color_space       TEXT,                                -- sRGB, AdobeRGB, ProPhoto, etc.
  has_embedded_profile INTEGER DEFAULT 0,
  profile_name      TEXT,
  preflight_status  TEXT NOT NULL DEFAULT 'pending' CHECK (preflight_status IN ('pending', 'processing', 'passed', 'warnings', 'failed')),
  preflight_json    TEXT,                                -- detailed preflight results
  thumbnail_url     TEXT,
  metadata_json     TEXT DEFAULT '{}',
  archived          INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eagle_customer_assets_customer ON eagle_customer_assets(customer_id);
CREATE INDEX IF NOT EXISTS idx_eagle_customer_assets_org ON eagle_customer_assets(org_id);
CREATE INDEX IF NOT EXISTS idx_eagle_customer_assets_sha256 ON eagle_customer_assets(sha256);
CREATE INDEX IF NOT EXISTS idx_eagle_customer_assets_preflight ON eagle_customer_assets(preflight_status);

-- ══════════════════════════════════════════════════════════════════════
-- PREFLIGHT EVENTS (immutable audit trail per asset)
-- ══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS eagle_preflight_events (
  id                TEXT PRIMARY KEY DEFAULT ('epf_' || lower(hex(randomblob(8)))),
  asset_id          TEXT NOT NULL REFERENCES eagle_customer_assets(id),
  event_type        TEXT NOT NULL CHECK (event_type IN (
    'upload_received', 'profile_check', 'dpi_check', 'dimension_check',
    'bit_depth_check', 'aspect_ratio_check', 'color_space_check',
    'preflight_passed', 'preflight_warning', 'preflight_failed'
  )),
  severity          TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'error', 'critical')),
  message           TEXT NOT NULL,
  details_json      TEXT DEFAULT '{}',
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eagle_preflight_events_asset ON eagle_preflight_events(asset_id);

-- ══════════════════════════════════════════════════════════════════════
-- PRODUCT SPECS (paper / size / border / finish — reusable)
-- ══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS eagle_product_specs (
  id                TEXT PRIMARY KEY DEFAULT ('espc_' || lower(hex(randomblob(8)))),
  name              TEXT NOT NULL,
  paper_type        TEXT NOT NULL,                       -- e.g. 'Hahnemühle Photo Rag', 'Canson Platine'
  paper_sku         TEXT,                                -- FK to eagle_media_catalog
  size_name         TEXT NOT NULL,                       -- e.g. '16x20', '24x36', 'A2'
  width_inches      REAL NOT NULL,
  height_inches     REAL NOT NULL,
  border_type       TEXT NOT NULL DEFAULT 'none' CHECK (border_type IN ('none', 'white', 'gallery_wrap', 'float')),
  border_inches     REAL NOT NULL DEFAULT 0,
  finish            TEXT NOT NULL DEFAULT 'matte' CHECK (finish IN ('matte', 'semi_gloss', 'gloss', 'lustre', 'metallic', 'baryta')),
  coating           TEXT,
  min_dpi           REAL NOT NULL DEFAULT 150,
  base_price_usd    REAL NOT NULL DEFAULT 0,
  weight_oz         REAL,
  active            INTEGER NOT NULL DEFAULT 1,
  sort_order        INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eagle_product_specs_active ON eagle_product_specs(active);

-- ══════════════════════════════════════════════════════════════════════
-- LANE A: ORDERS (Individual POD — card checkout)
-- ══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS eagle_customer_orders (
  id                TEXT PRIMARY KEY DEFAULT ('eord_' || lower(hex(randomblob(8)))),
  customer_id       TEXT NOT NULL REFERENCES eagle_customers(id),
  org_id            TEXT,
  lane              TEXT NOT NULL DEFAULT 'individual' CHECK (lane IN ('individual', 'commercial')),
  status            TEXT NOT NULL DEFAULT 'draft' CHECK (status IN (
    'draft', 'pending_proof', 'proof_approved', 'payment_pending',
    'paid', 'queued', 'printing', 'qc', 'shipped', 'delivered',
    'cancelled', 'refunded', 'on_hold'
  )),
  subtotal_usd      REAL NOT NULL DEFAULT 0,
  shipping_usd      REAL NOT NULL DEFAULT 0,
  tax_usd           REAL NOT NULL DEFAULT 0,
  total_usd         REAL NOT NULL DEFAULT 0,
  discount_usd      REAL NOT NULL DEFAULT 0,
  currency          TEXT NOT NULL DEFAULT 'USD',
  shipping_address_json TEXT,                            -- JSON: full address
  shipping_method   TEXT DEFAULT 'standard',
  payment_method    TEXT DEFAULT 'card' CHECK (payment_method IN ('card', 'po', 'net_terms', 'wire', 'free')),
  payment_intent_id TEXT,                                -- Stripe PI
  po_number         TEXT,                                -- for commercial
  po_document_url   TEXT,                                -- uploaded PO file
  notes             TEXT,
  quote_id          TEXT,                                -- if originated from a quote
  reorder_from_id   TEXT,                                -- cloned from order
  efos_job_id       TEXT,                                -- linked EFOS job package
  print_job_id      TEXT,                                -- linked eagle_print_jobs
  estimated_ship_date TEXT,
  actual_ship_date  TEXT,
  sla_target_date   TEXT,
  sla_status        TEXT DEFAULT 'on_track' CHECK (sla_status IN ('on_track', 'at_risk', 'breached')),
  metadata_json     TEXT DEFAULT '{}',
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eagle_customer_orders_customer ON eagle_customer_orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_eagle_customer_orders_org ON eagle_customer_orders(org_id);
CREATE INDEX IF NOT EXISTS idx_eagle_customer_orders_status ON eagle_customer_orders(status);
CREATE INDEX IF NOT EXISTS idx_eagle_customer_orders_lane ON eagle_customer_orders(lane);
CREATE INDEX IF NOT EXISTS idx_eagle_customer_orders_quote ON eagle_customer_orders(quote_id);

CREATE TABLE IF NOT EXISTS eagle_order_items (
  id                TEXT PRIMARY KEY DEFAULT ('eoit_' || lower(hex(randomblob(8)))),
  order_id          TEXT NOT NULL REFERENCES eagle_customer_orders(id),
  asset_id          TEXT NOT NULL REFERENCES eagle_customer_assets(id),
  spec_id           TEXT NOT NULL REFERENCES eagle_product_specs(id),
  quantity          INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price_usd    REAL NOT NULL DEFAULT 0,
  line_total_usd    REAL NOT NULL DEFAULT 0,
  crop_mode         TEXT NOT NULL DEFAULT 'fit' CHECK (crop_mode IN ('fit', 'fill')),
  proof_id          TEXT,                                -- linked proof
  proof_status      TEXT DEFAULT 'pending' CHECK (proof_status IN ('pending', 'generated', 'approved', 'rejected', 'revision_requested')),
  color_pipeline_id TEXT,                                -- EFOS color pipeline ref
  special_instructions TEXT,
  metadata_json     TEXT DEFAULT '{}',
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eagle_order_items_order ON eagle_order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_eagle_order_items_asset ON eagle_order_items(asset_id);

-- ══════════════════════════════════════════════════════════════════════
-- ORDER STATUS EVENTS (immutable audit trail)
-- ══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS eagle_order_events (
  id                TEXT PRIMARY KEY DEFAULT ('eoev_' || lower(hex(randomblob(8)))),
  order_id          TEXT NOT NULL REFERENCES eagle_customer_orders(id),
  from_status       TEXT,
  to_status         TEXT NOT NULL,
  actor_type        TEXT NOT NULL DEFAULT 'system' CHECK (actor_type IN ('system', 'customer', 'admin', 'worker')),
  actor_id          TEXT,
  reason            TEXT,
  metadata_json     TEXT DEFAULT '{}',
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eagle_order_events_order ON eagle_order_events(order_id);

-- ══════════════════════════════════════════════════════════════════════
-- LANE B: QUOTES (Commercial / Institutional — quote-first)
-- ══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS eagle_quotes (
  id                TEXT PRIMARY KEY DEFAULT ('equo_' || lower(hex(randomblob(8)))),
  customer_id       TEXT NOT NULL REFERENCES eagle_customers(id),
  org_id            TEXT REFERENCES eagle_customer_orgs(id),
  project_name      TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'draft' CHECK (status IN (
    'draft', 'submitted', 'reviewing', 'quoted', 'revision_requested',
    'accepted', 'rejected', 'expired', 'converted'
  )),
  contact_name      TEXT,
  contact_email     TEXT,
  contact_phone     TEXT,
  deadline          TEXT,                                -- requested delivery date
  shipping_type     TEXT DEFAULT 'single' CHECK (shipping_type IN ('single', 'multi_ship', 'pickup')),
  shipping_addresses_json TEXT,                          -- JSON array for multi-ship
  special_requirements TEXT,                             -- color match, packaging, labeling
  subtotal_usd      REAL NOT NULL DEFAULT 0,
  shipping_usd      REAL NOT NULL DEFAULT 0,
  tax_usd           REAL NOT NULL DEFAULT 0,
  total_usd         REAL NOT NULL DEFAULT 0,
  discount_usd      REAL NOT NULL DEFAULT 0,
  currency          TEXT NOT NULL DEFAULT 'USD',
  valid_until       TEXT,                                -- quote expiration
  lead_time_days    INTEGER,
  accepted_at       TEXT,
  converted_order_id TEXT,                               -- when quote → order
  reorder_from_id   TEXT,                                -- cloned from previous quote
  metadata_json     TEXT DEFAULT '{}',
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eagle_quotes_customer ON eagle_quotes(customer_id);
CREATE INDEX IF NOT EXISTS idx_eagle_quotes_org ON eagle_quotes(org_id);
CREATE INDEX IF NOT EXISTS idx_eagle_quotes_status ON eagle_quotes(status);

CREATE TABLE IF NOT EXISTS eagle_quote_items (
  id                TEXT PRIMARY KEY DEFAULT ('eqi_' || lower(hex(randomblob(8)))),
  quote_id          TEXT NOT NULL REFERENCES eagle_quotes(id),
  asset_id          TEXT,                                -- optional at quote time
  spec_id           TEXT REFERENCES eagle_product_specs(id),
  description       TEXT NOT NULL,                       -- e.g. "24x36 Rag on Photo Rag 308"
  paper_type        TEXT,
  size_name         TEXT,
  width_inches      REAL,
  height_inches     REAL,
  finish            TEXT,
  quantity          INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price_usd    REAL NOT NULL DEFAULT 0,
  line_total_usd    REAL NOT NULL DEFAULT 0,
  special_instructions TEXT,
  metadata_json     TEXT DEFAULT '{}',
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eagle_quote_items_quote ON eagle_quote_items(quote_id);

-- Quote conversation thread
CREATE TABLE IF NOT EXISTS eagle_quote_messages (
  id                TEXT PRIMARY KEY DEFAULT ('eqm_' || lower(hex(randomblob(8)))),
  quote_id          TEXT NOT NULL REFERENCES eagle_quotes(id),
  sender_type       TEXT NOT NULL CHECK (sender_type IN ('customer', 'eagle')),
  sender_id         TEXT,
  sender_name       TEXT,
  content           TEXT NOT NULL,
  attachment_url    TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eagle_quote_messages_quote ON eagle_quote_messages(quote_id);

-- ══════════════════════════════════════════════════════════════════════
-- PROOFS (shared across both lanes)
-- ══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS eagle_proofs (
  id                TEXT PRIMARY KEY DEFAULT ('eprf_' || lower(hex(randomblob(8)))),
  order_item_id     TEXT REFERENCES eagle_order_items(id),
  quote_item_id     TEXT REFERENCES eagle_quote_items(id),
  asset_id          TEXT NOT NULL REFERENCES eagle_customer_assets(id),
  spec_id           TEXT REFERENCES eagle_product_specs(id),
  version           INTEGER NOT NULL DEFAULT 1,
  render_url        TEXT,                                -- proof render image URL
  render_hash       TEXT,                                -- SHA-256 of render
  crop_mode         TEXT NOT NULL DEFAULT 'fit' CHECK (crop_mode IN ('fit', 'fill')),
  crop_params_json  TEXT,                                -- {x, y, width, height, scale}
  dpi_effective     REAL,
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
    'pending', 'rendering', 'ready', 'approved', 'rejected', 'revision_requested'
  )),
  approved_by       TEXT,
  approved_at       TEXT,
  rejection_reason  TEXT,
  metadata_json     TEXT DEFAULT '{}',
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eagle_proofs_order_item ON eagle_proofs(order_item_id);
CREATE INDEX IF NOT EXISTS idx_eagle_proofs_quote_item ON eagle_proofs(quote_item_id);
CREATE INDEX IF NOT EXISTS idx_eagle_proofs_asset ON eagle_proofs(asset_id);
CREATE INDEX IF NOT EXISTS idx_eagle_proofs_status ON eagle_proofs(status);

-- Proof approval audit trail
CREATE TABLE IF NOT EXISTS eagle_proof_approvals (
  id                TEXT PRIMARY KEY DEFAULT ('epa_' || lower(hex(randomblob(8)))),
  proof_id          TEXT NOT NULL REFERENCES eagle_proofs(id),
  actor_id          TEXT NOT NULL,
  actor_name        TEXT,
  action            TEXT NOT NULL CHECK (action IN ('approved', 'rejected', 'revision_requested')),
  reason            TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eagle_proof_approvals_proof ON eagle_proof_approvals(proof_id);

-- ══════════════════════════════════════════════════════════════════════
-- SHIPMENTS
-- ══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS eagle_customer_shipments (
  id                TEXT PRIMARY KEY DEFAULT ('eshp_' || lower(hex(randomblob(8)))),
  order_id          TEXT NOT NULL REFERENCES eagle_customer_orders(id),
  batch_label       TEXT,                                -- for multi-ship: "Batch 1 of 3"
  carrier           TEXT,                                -- UPS, FedEx, USPS, etc.
  service_level     TEXT,                                -- Ground, 2-Day, Next Day
  tracking_number   TEXT,
  tracking_url      TEXT,
  label_url         TEXT,
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
    'pending', 'label_created', 'picked_up', 'in_transit', 'out_for_delivery',
    'delivered', 'exception', 'returned'
  )),
  weight_oz         REAL,
  dimensions_json   TEXT,                                -- {length, width, height}
  ship_from_json    TEXT,                                -- facility address
  ship_to_json      TEXT,                                -- delivery address
  shipped_at        TEXT,
  estimated_delivery TEXT,
  delivered_at      TEXT,
  metadata_json     TEXT DEFAULT '{}',
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eagle_customer_shipments_order ON eagle_customer_shipments(order_id);
CREATE INDEX IF NOT EXISTS idx_eagle_customer_shipments_tracking ON eagle_customer_shipments(tracking_number);
CREATE INDEX IF NOT EXISTS idx_eagle_customer_shipments_status ON eagle_customer_shipments(status);

-- ══════════════════════════════════════════════════════════════════════
-- INVOICES (Commercial) + RECEIPTS (Individual)
-- ══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS eagle_customer_invoices (
  id                TEXT PRIMARY KEY DEFAULT ('einv_' || lower(hex(randomblob(8)))),
  order_id          TEXT REFERENCES eagle_customer_orders(id),
  quote_id          TEXT REFERENCES eagle_quotes(id),
  customer_id       TEXT NOT NULL REFERENCES eagle_customers(id),
  org_id            TEXT REFERENCES eagle_customer_orgs(id),
  invoice_type      TEXT NOT NULL DEFAULT 'receipt' CHECK (invoice_type IN ('receipt', 'invoice', 'credit_memo')),
  invoice_number    TEXT UNIQUE,
  po_number         TEXT,
  subtotal_usd      REAL NOT NULL DEFAULT 0,
  shipping_usd      REAL NOT NULL DEFAULT 0,
  tax_usd           REAL NOT NULL DEFAULT 0,
  total_usd         REAL NOT NULL DEFAULT 0,
  discount_usd      REAL NOT NULL DEFAULT 0,
  currency          TEXT NOT NULL DEFAULT 'USD',
  status            TEXT NOT NULL DEFAULT 'draft' CHECK (status IN (
    'draft', 'sent', 'paid', 'partially_paid', 'overdue', 'void', 'refunded'
  )),
  payment_terms     TEXT DEFAULT 'due_on_receipt',
  due_date          TEXT,
  paid_at           TEXT,
  paid_amount_usd   REAL DEFAULT 0,
  document_url      TEXT,                                -- PDF download
  notes             TEXT,
  metadata_json     TEXT DEFAULT '{}',
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eagle_customer_invoices_order ON eagle_customer_invoices(order_id);
CREATE INDEX IF NOT EXISTS idx_eagle_customer_invoices_customer ON eagle_customer_invoices(customer_id);
CREATE INDEX IF NOT EXISTS idx_eagle_customer_invoices_org ON eagle_customer_invoices(org_id);
CREATE INDEX IF NOT EXISTS idx_eagle_customer_invoices_status ON eagle_customer_invoices(status);
CREATE INDEX IF NOT EXISTS idx_eagle_customer_invoices_number ON eagle_customer_invoices(invoice_number);

-- ══════════════════════════════════════════════════════════════════════
-- SLA EVENTS (surfaced to commercial customers)
-- ══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS eagle_sla_events (
  id                TEXT PRIMARY KEY DEFAULT ('esla_' || lower(hex(randomblob(8)))),
  order_id          TEXT NOT NULL REFERENCES eagle_customer_orders(id),
  event_type        TEXT NOT NULL CHECK (event_type IN (
    'sla_set', 'at_risk', 'breached', 'resolved', 'deadline_extended', 'customer_notified'
  )),
  severity          TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
  message           TEXT NOT NULL,
  details_json      TEXT DEFAULT '{}',
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eagle_sla_events_order ON eagle_sla_events(order_id);

-- ══════════════════════════════════════════════════════════════════════
-- REORDER TEMPLATES (clone project for institutions)
-- ══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS eagle_reorder_templates (
  id                TEXT PRIMARY KEY DEFAULT ('etpl_' || lower(hex(randomblob(8)))),
  customer_id       TEXT NOT NULL REFERENCES eagle_customers(id),
  org_id            TEXT REFERENCES eagle_customer_orgs(id),
  name              TEXT NOT NULL,
  source_order_id   TEXT REFERENCES eagle_customer_orders(id),
  source_quote_id   TEXT REFERENCES eagle_quotes(id),
  items_json        TEXT NOT NULL,                       -- snapshot of line items
  shipping_address_json TEXT,
  notes             TEXT,
  use_count         INTEGER NOT NULL DEFAULT 0,
  last_used_at      TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eagle_reorder_templates_customer ON eagle_reorder_templates(customer_id);
CREATE INDEX IF NOT EXISTS idx_eagle_reorder_templates_org ON eagle_reorder_templates(org_id);
