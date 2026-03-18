PRAGMA foreign_keys = ON;

-- =============================================================================
-- PROVIDER FACILITY MODEL: Printful-Class Provider Infrastructure
-- =============================================================================
--
-- Sprint P1: Establishes the facility-level capability model that powers
-- rich quotes, job tickets, and provider API v1.
--
-- 6 new tables:
--   facility_printers    — Per-partner printer inventory
--   facility_media_skus  — Media catalog with display names, GSM, finish
--   facility_finishes    — Available finish options per partner
--   facility_packing_options — Packing types with surcharges
--   facility_lead_times  — Service level rules (standard/rush/overnight)
--   provider_job_tickets — Structured job tickets with variant + instructions
--

-- =============================================================================
-- FACILITY PRINTERS: Per-partner printer inventory
-- =============================================================================

CREATE TABLE IF NOT EXISTS facility_printers (
  printer_id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,
  printer_name TEXT NOT NULL,
  printer_model TEXT NOT NULL,

  -- Link to tier for cost calculation
  tier_id TEXT NOT NULL,

  -- Physical capabilities
  max_width_inches REAL NOT NULL CHECK(max_width_inches > 0),
  max_height_inches REAL NOT NULL CHECK(max_height_inches > 0),
  max_resolution_dpi INTEGER NOT NULL DEFAULT 2880,

  -- Color management
  color_gamut TEXT NOT NULL DEFAULT 'Adobe RGB',  -- sRGB, Adobe RGB, P3
  ink_type TEXT NOT NULL DEFAULT 'Pigment',        -- Pigment, Dye, Latex

  -- Calibration tracking
  last_calibration_date TEXT,
  calibration_delta_e REAL,  -- Latest delta-E measurement
  calibration_status TEXT NOT NULL DEFAULT 'pending'
    CHECK(calibration_status IN ('pending', 'calibrated', 'due', 'failed')),

  -- Operational
  is_active BOOLEAN NOT NULL DEFAULT 1,
  daily_capacity INTEGER NOT NULL DEFAULT 20,
  notes TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(partner_id) REFERENCES print_partners(partner_id) ON DELETE CASCADE,
  FOREIGN KEY(tier_id) REFERENCES printer_tiers(tier_id)
);

CREATE INDEX IF NOT EXISTS idx_facility_printers_partner ON facility_printers(partner_id);
CREATE INDEX IF NOT EXISTS idx_facility_printers_tier ON facility_printers(tier_id);
CREATE INDEX IF NOT EXISTS idx_facility_printers_active ON facility_printers(is_active);

-- =============================================================================
-- FACILITY MEDIA SKUS: Media catalog per partner
-- =============================================================================

CREATE TABLE IF NOT EXISTS facility_media_skus (
  media_sku_id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,
  sku_code TEXT NOT NULL,          -- e.g., 'HAH-PHOTO-RAG-308'
  display_name TEXT NOT NULL,      -- e.g., 'Hahnemühle Photo Rag 308gsm'

  -- Link to paper_types for cost calculation
  paper_type_id TEXT,

  -- Physical specs
  weight_gsm INTEGER NOT NULL CHECK(weight_gsm > 0),
  finish TEXT NOT NULL,            -- Matte, Glossy, Luster, Satin, Canvas, Metallic
  texture TEXT,                    -- Smooth, Textured, Canvas-weave, Baryta
  base_material TEXT NOT NULL DEFAULT 'cotton',  -- cotton, alpha-cellulose, polyester, poly-cotton

  -- Compatibility
  compatible_printer_ids_json TEXT,  -- JSON array of printer_ids this media works with

  -- Stock / availability
  in_stock BOOLEAN NOT NULL DEFAULT 1,
  max_width_inches REAL,
  available_in_rolls BOOLEAN NOT NULL DEFAULT 1,
  available_in_sheets BOOLEAN NOT NULL DEFAULT 0,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(partner_id) REFERENCES print_partners(partner_id) ON DELETE CASCADE,
  FOREIGN KEY(paper_type_id) REFERENCES paper_types(paper_type_id),

  UNIQUE(partner_id, sku_code)
);

CREATE INDEX IF NOT EXISTS idx_facility_media_skus_partner ON facility_media_skus(partner_id);
CREATE INDEX IF NOT EXISTS idx_facility_media_skus_paper ON facility_media_skus(paper_type_id);
CREATE INDEX IF NOT EXISTS idx_facility_media_skus_stock ON facility_media_skus(in_stock);

-- =============================================================================
-- FACILITY FINISHES: Post-print finish options
-- =============================================================================

CREATE TABLE IF NOT EXISTS facility_finishes (
  finish_id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,
  finish_code TEXT NOT NULL,       -- e.g., 'UV_COAT', 'LAMIN_MATTE', 'SPRAY_VARNISH'
  display_name TEXT NOT NULL,      -- e.g., 'Museum-Grade UV Protective Coating'
  description TEXT,

  -- Pricing
  surcharge_cents INTEGER NOT NULL DEFAULT 0 CHECK(surcharge_cents >= 0),
  surcharge_per_sqft_cents INTEGER NOT NULL DEFAULT 0 CHECK(surcharge_per_sqft_cents >= 0),

  -- Availability
  is_active BOOLEAN NOT NULL DEFAULT 1,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(partner_id) REFERENCES print_partners(partner_id) ON DELETE CASCADE,

  UNIQUE(partner_id, finish_code)
);

CREATE INDEX IF NOT EXISTS idx_facility_finishes_partner ON facility_finishes(partner_id);

-- =============================================================================
-- FACILITY PACKING OPTIONS: Shipping packaging types
-- =============================================================================

CREATE TABLE IF NOT EXISTS facility_packing_options (
  packing_id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,
  packing_code TEXT NOT NULL,      -- e.g., 'TUBE', 'FLAT_BOX', 'CRATE'
  display_name TEXT NOT NULL,

  -- Sizing
  max_width_inches REAL,
  max_height_inches REAL,

  -- Pricing
  surcharge_cents INTEGER NOT NULL DEFAULT 0 CHECK(surcharge_cents >= 0),

  -- Protection level
  protection_level TEXT NOT NULL DEFAULT 'standard'
    CHECK(protection_level IN ('basic', 'standard', 'premium', 'museum')),

  -- Availability
  is_active BOOLEAN NOT NULL DEFAULT 1,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(partner_id) REFERENCES print_partners(partner_id) ON DELETE CASCADE,

  UNIQUE(partner_id, packing_code)
);

CREATE INDEX IF NOT EXISTS idx_facility_packing_partner ON facility_packing_options(partner_id);

-- =============================================================================
-- FACILITY LEAD TIMES: Service level rules
-- =============================================================================

CREATE TABLE IF NOT EXISTS facility_lead_times (
  lead_time_id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,
  service_level TEXT NOT NULL,     -- 'standard', 'rush', 'overnight'

  -- Lead time range (business days)
  min_days INTEGER NOT NULL CHECK(min_days >= 0),
  max_days INTEGER NOT NULL CHECK(max_days >= min_days),

  -- Pricing
  surcharge_percent REAL NOT NULL DEFAULT 0 CHECK(surcharge_percent >= 0),
  flat_surcharge_cents INTEGER NOT NULL DEFAULT 0 CHECK(flat_surcharge_cents >= 0),

  -- Availability
  is_active BOOLEAN NOT NULL DEFAULT 1,
  cutoff_time TEXT,               -- e.g., '14:00' — order must be placed before this time

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(partner_id) REFERENCES print_partners(partner_id) ON DELETE CASCADE,

  UNIQUE(partner_id, service_level)
);

CREATE INDEX IF NOT EXISTS idx_facility_lead_times_partner ON facility_lead_times(partner_id);

-- =============================================================================
-- PROVIDER JOB TICKETS: Structured print job instructions
-- =============================================================================

CREATE TABLE IF NOT EXISTS provider_job_tickets (
  ticket_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  partner_id TEXT NOT NULL,

  -- Print variant specification
  media_sku_id TEXT,
  printer_id TEXT,
  finish_id TEXT,
  packing_id TEXT,

  -- Dimensions
  width_inches REAL NOT NULL CHECK(width_inches > 0),
  height_inches REAL NOT NULL CHECK(height_inches > 0),
  border_inches REAL NOT NULL DEFAULT 0 CHECK(border_inches >= 0),

  -- Print instructions (JSON)
  instructions_json TEXT,          -- { icc_profile, rendering_intent, color_space, dpi, ... }

  -- Shipping destination (JSON)
  ship_to_json TEXT,               -- { name, street, city, state, zip, country }

  -- Quote reference
  quote_id TEXT,
  quote_snapshot_json TEXT,        -- Frozen copy of the quote at ticket creation

  -- Service level
  service_level TEXT NOT NULL DEFAULT 'standard',

  -- Status
  status TEXT NOT NULL DEFAULT 'created'
    CHECK(status IN ('created', 'validated', 'queued', 'in_production', 'completed', 'cancelled', 'failed')),

  -- Asset access
  asset_access_token TEXT,
  asset_fetched_at TEXT,

  -- Proof hash (SHA-256 of assembled job package)
  proof_hash TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(order_id) REFERENCES print_orders(order_id),
  FOREIGN KEY(partner_id) REFERENCES print_partners(partner_id),
  FOREIGN KEY(media_sku_id) REFERENCES facility_media_skus(media_sku_id),
  FOREIGN KEY(printer_id) REFERENCES facility_printers(printer_id),
  FOREIGN KEY(finish_id) REFERENCES facility_finishes(finish_id),
  FOREIGN KEY(packing_id) REFERENCES facility_packing_options(packing_id)
);

CREATE INDEX IF NOT EXISTS idx_job_tickets_order ON provider_job_tickets(order_id);
CREATE INDEX IF NOT EXISTS idx_job_tickets_partner ON provider_job_tickets(partner_id);
CREATE INDEX IF NOT EXISTS idx_job_tickets_status ON provider_job_tickets(status);
CREATE INDEX IF NOT EXISTS idx_job_tickets_created ON provider_job_tickets(created_at);

-- =============================================================================
-- SEED DATA: EFA Master Lab facility inventory
-- =============================================================================

-- Printers: P9570 (E2) and P20000 (E3)
INSERT OR IGNORE INTO facility_printers
  (printer_id, partner_id, printer_name, printer_model, tier_id,
   max_width_inches, max_height_inches, max_resolution_dpi,
   color_gamut, ink_type, calibration_status, is_active, daily_capacity)
VALUES
  ('printer_efa_p9570', 'partner_efa_master', 'Epson P9570 Wide-Format', 'Epson SC-P9570',
   'tier-e2', 44, 200, 2880, 'Adobe RGB', 'Pigment', 'calibrated', 1, 30),
  ('printer_efa_p20000', 'partner_efa_master', 'Epson P20000 Exhibition', 'Epson SC-P20000',
   'tier-e3', 64, 200, 5760, 'Adobe RGB', 'Pigment', 'calibrated', 1, 15);

-- Media SKUs: 5 media types
INSERT OR IGNORE INTO facility_media_skus
  (media_sku_id, partner_id, sku_code, display_name, paper_type_id,
   weight_gsm, finish, texture, base_material,
   compatible_printer_ids_json, in_stock, max_width_inches,
   available_in_rolls, available_in_sheets)
VALUES
  ('msku_hah_photo_rag', 'partner_efa_master', 'HAH-PHOTO-RAG-308',
   'Hahnemühle Photo Rag 308gsm', 'paper-m1-entrada',
   308, 'Matte', 'Smooth', 'cotton',
   '["printer_efa_p9570","printer_efa_p20000"]', 1, 44, 1, 1),

  ('msku_somerset_velvet', 'partner_efa_master', 'SOM-VELVET-255',
   'Somerset Velvet 255gsm', 'paper-m1-somerset',
   255, 'Matte', 'Textured', 'cotton',
   '["printer_efa_p9570","printer_efa_p20000"]', 1, 44, 1, 0),

  ('msku_canvas_poly', 'partner_efa_master', 'CAN-POLY-350',
   'Canvas Poly-Cotton Blend 350gsm', NULL,
   350, 'Canvas', 'Canvas-weave', 'poly-cotton',
   '["printer_efa_p9570","printer_efa_p20000"]', 1, 60, 1, 0),

  ('msku_baryta', 'partner_efa_master', 'CAN-BARYTA-310',
   'Canson Baryta Prestige 310gsm', 'paper-c2-baryta',
   310, 'Glossy', 'Baryta', 'alpha-cellulose',
   '["printer_efa_p9570","printer_efa_p20000"]', 1, 44, 1, 1),

  ('msku_metallic_luster', 'partner_efa_master', 'EPS-METAL-260',
   'Epson Metallic Luster 260gsm', NULL,
   260, 'Metallic', 'Smooth', 'alpha-cellulose',
   '["printer_efa_p9570"]', 1, 44, 1, 0);

-- Finishes: 3 options
INSERT OR IGNORE INTO facility_finishes
  (finish_id, partner_id, finish_code, display_name, description,
   surcharge_cents, surcharge_per_sqft_cents, is_active)
VALUES
  ('fin_efa_none', 'partner_efa_master', 'NONE',
   'No Finish (Raw Print)', 'Uncoated print — natural paper surface', 0, 0, 1),
  ('fin_efa_uv_coat', 'partner_efa_master', 'UV_COAT',
   'UV Protective Coating', 'Museum-grade UV protective spray coating', 500, 25, 1),
  ('fin_efa_lamin_matte', 'partner_efa_master', 'LAMIN_MATTE',
   'Matte Lamination', 'Full-surface matte lamination for handling protection', 800, 40, 1);

-- Packing: 3 options
INSERT OR IGNORE INTO facility_packing_options
  (packing_id, partner_id, packing_code, display_name,
   max_width_inches, max_height_inches,
   surcharge_cents, protection_level, is_active)
VALUES
  ('pack_efa_tube', 'partner_efa_master', 'TUBE',
   'Reinforced Shipping Tube', 60, NULL, 0, 'standard', 1),
  ('pack_efa_flat', 'partner_efa_master', 'FLAT_BOX',
   'Flat Box with Corner Protectors', 40, 60, 500, 'premium', 1),
  ('pack_efa_crate', 'partner_efa_master', 'CRATE',
   'Wooden Crate (Museum Shipping)', 60, 80, 2500, 'museum', 1);

-- Lead Times: standard and rush
INSERT OR IGNORE INTO facility_lead_times
  (lead_time_id, partner_id, service_level,
   min_days, max_days, surcharge_percent, flat_surcharge_cents,
   is_active, cutoff_time)
VALUES
  ('lt_efa_standard', 'partner_efa_master', 'standard',
   5, 7, 0, 0, 1, '16:00'),
  ('lt_efa_rush', 'partner_efa_master', 'rush',
   2, 3, 50, 0, 1, '12:00');
