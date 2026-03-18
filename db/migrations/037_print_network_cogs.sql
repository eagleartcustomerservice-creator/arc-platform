PRAGMA foreign_keys = ON;

-- =============================================================================
-- GLOBAL PRINT NETWORK: Cost of Goods (COGS) Management
-- =============================================================================
--
-- This migration establishes the foundation for COGS tracking across the
-- global print network, enabling accurate cost calculation, profit margin
-- analysis, and financial reporting for physical print fulfillment.
--

-- =============================================================================
-- PRINTER TIERS: Equipment class and cost multipliers
-- =============================================================================

CREATE TABLE IF NOT EXISTS printer_tiers (
  tier_id TEXT PRIMARY KEY,
  tier_code TEXT NOT NULL UNIQUE, -- E1, E2, E3
  printer_class TEXT NOT NULL,
  use_case TEXT NOT NULL,
  cost_multiplier REAL NOT NULL CHECK(cost_multiplier > 0),
  description TEXT,

  -- Quality specs
  max_resolution_dpi INTEGER,
  color_gamut TEXT, -- sRGB, Adobe RGB, P3
  ink_type TEXT, -- Pigment, Dye

  -- Audit trail
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Default printer tiers
INSERT INTO printer_tiers (tier_id, tier_code, printer_class, use_case, cost_multiplier, description, max_resolution_dpi, color_gamut, ink_type)
VALUES
  ('tier-e1', 'E1', 'Epson SureColor P-Series', 'Open editions, volume', 1.0, 'Standard production tier for high-volume open editions', 2880, 'sRGB', 'Pigment'),
  ('tier-e2', 'E2', 'Epson SureColor Pro', 'Limited editions', 1.25, 'Professional tier for limited edition runs', 2880, 'Adobe RGB', 'Pigment'),
  ('tier-e3', 'E3', 'Epson Exhibition / Flagship', 'Museum / archival', 1.5, 'Museum-grade archival tier for gallery and institutional sales', 5760, 'Adobe RGB', 'Pigment');

CREATE INDEX IF NOT EXISTS idx_printer_tiers_code ON printer_tiers(tier_code);

-- =============================================================================
-- PAPER TYPES: Media specifications and base costs
-- =============================================================================

CREATE TABLE IF NOT EXISTS paper_types (
  paper_type_id TEXT PRIMARY KEY,
  paper_code TEXT NOT NULL UNIQUE,
  paper_name TEXT NOT NULL,
  manufacturer TEXT NOT NULL,

  -- Physical specifications
  finish TEXT NOT NULL, -- Matte, Glossy, Luster, Fine Art
  weight_gsm INTEGER NOT NULL CHECK(weight_gsm > 0),
  thickness_mil REAL CHECK(thickness_mil > 0),

  -- Base costs (per square foot)
  base_cost_per_sqft_cents INTEGER NOT NULL CHECK(base_cost_per_sqft_cents >= 0),

  -- Quality characteristics
  archival_rating TEXT, -- Museum, Gallery, Standard
  color_reproduction TEXT, -- Excellent, Good, Fair
  whiteness_rating INTEGER CHECK(whiteness_rating BETWEEN 1 AND 100),

  -- Use case recommendations
  recommended_for TEXT, -- Fine Art, Photography, Reproductions, Volume

  -- Audit trail
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Default paper types with realistic costs
INSERT INTO paper_types (paper_type_id, paper_code, paper_name, manufacturer, finish, weight_gsm, base_cost_per_sqft_cents, archival_rating, color_reproduction, recommended_for)
VALUES
  -- M1 Tier: Moab Entrada / Somerset ($1.80/sqft = 180 cents)
  ('paper-m1-entrada', 'M1-ENTRADA', 'Moab Entrada Rag Natural', 'Moab', 'Matte', 300, 180, 'Gallery', 'Excellent', 'Fine Art, Photography'),
  ('paper-m1-somerset', 'M1-SOMERSET', 'Somerset Velvet', 'Somerset', 'Matte', 255, 180, 'Gallery', 'Excellent', 'Fine Art, Reproductions'),

  -- C1 Tier: Canson Rag Photographique ($2.40/sqft = 240 cents)
  ('paper-c1-rag', 'C1-RAG', 'Canson Rag Photographique', 'Canson', 'Matte', 310, 240, 'Museum', 'Excellent', 'Fine Art, Museum Quality'),

  -- C2 Tier: Canson Platine / Baryta Prestige ($3.10/sqft = 310 cents)
  ('paper-c2-platine', 'C2-PLATINE', 'Canson Platine Fibre Rag', 'Canson', 'Glossy', 310, 310, 'Museum', 'Excellent', 'Gallery, Museum, High-End'),
  ('paper-c2-baryta', 'C2-BARYTA', 'Canson Baryta Prestige', 'Canson', 'Glossy', 340, 310, 'Museum', 'Excellent', 'Gallery, Photography');

CREATE INDEX IF NOT EXISTS idx_paper_types_code ON paper_types(paper_code);
CREATE INDEX IF NOT EXISTS idx_paper_types_manufacturer ON paper_types(manufacturer);

-- =============================================================================
-- STANDARD PRINT SIZES: Common dimensions and area calculations
-- =============================================================================

CREATE TABLE IF NOT EXISTS standard_print_sizes (
  size_id TEXT PRIMARY KEY,
  size_name TEXT NOT NULL UNIQUE, -- 8x10, 11x14, 16x20, etc.
  width_inches REAL NOT NULL CHECK(width_inches > 0),
  height_inches REAL NOT NULL CHECK(height_inches > 0),
  area_sqft REAL NOT NULL CHECK(area_sqft > 0),
  category TEXT NOT NULL, -- Small, Medium, Large, Oversized

  -- Display
  display_order INTEGER NOT NULL DEFAULT 0,
  is_standard BOOLEAN NOT NULL DEFAULT 1,

  -- Audit trail
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Common print sizes
INSERT INTO standard_print_sizes (size_id, size_name, width_inches, height_inches, area_sqft, category, display_order)
VALUES
  ('size-8x10', '8x10', 8, 10, 0.56, 'Small', 1),
  ('size-11x14', '11x14', 11, 14, 1.07, 'Small', 2),
  ('size-12x16', '12x16', 12, 16, 1.33, 'Medium', 3),
  ('size-16x20', '16x20', 16, 20, 2.22, 'Medium', 4),
  ('size-18x24', '18x24', 18, 24, 3.0, 'Medium', 5),
  ('size-20x30', '20x30', 20, 30, 4.17, 'Large', 6),
  ('size-24x36', '24x36', 24, 36, 6.0, 'Large', 7),
  ('size-30x40', '30x40', 30, 40, 8.33, 'Large', 8),
  ('size-36x48', '36x48', 36, 48, 12.0, 'Oversized', 9),
  ('size-40x60', '40x60', 40, 60, 16.67, 'Oversized', 10);

CREATE INDEX IF NOT EXISTS idx_standard_print_sizes_category ON standard_print_sizes(category);

-- =============================================================================
-- PRINT COST CONFIGURATIONS: Per-size, per-tier, per-paper COGS
-- =============================================================================

CREATE TABLE IF NOT EXISTS print_cost_configs (
  config_id TEXT PRIMARY KEY,

  -- Configuration keys
  size_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  paper_type_id TEXT NOT NULL,

  -- Calculated COGS
  paper_cost_cents INTEGER NOT NULL CHECK(paper_cost_cents >= 0),
  ink_cost_cents INTEGER NOT NULL CHECK(ink_cost_cents >= 0),
  labor_cost_cents INTEGER NOT NULL CHECK(labor_cost_cents >= 0),
  overhead_cost_cents INTEGER NOT NULL CHECK(overhead_cost_cents >= 0),
  total_cogs_cents INTEGER NOT NULL CHECK(total_cogs_cents >= 0),

  -- Margin calculations
  suggested_wholesale_cents INTEGER CHECK(suggested_wholesale_cents >= total_cogs_cents),
  suggested_retail_cents INTEGER CHECK(suggested_retail_cents >= suggested_wholesale_cents),

  -- Cost breakdown percentages
  paper_cost_percent REAL,
  ink_cost_percent REAL,
  labor_cost_percent REAL,
  overhead_cost_percent REAL,

  -- Effective dates
  effective_from TEXT NOT NULL DEFAULT (datetime('now')),
  effective_to TEXT, -- NULL = current

  -- Audit trail
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT NOT NULL DEFAULT 'system',

  FOREIGN KEY(size_id) REFERENCES standard_print_sizes(size_id),
  FOREIGN KEY(tier_id) REFERENCES printer_tiers(tier_id),
  FOREIGN KEY(paper_type_id) REFERENCES paper_types(paper_type_id),

  UNIQUE(size_id, tier_id, paper_type_id, effective_from)
);

CREATE INDEX IF NOT EXISTS idx_print_cost_configs_size ON print_cost_configs(size_id);
CREATE INDEX IF NOT EXISTS idx_print_cost_configs_tier ON print_cost_configs(tier_id);
CREATE INDEX IF NOT EXISTS idx_print_cost_configs_paper ON print_cost_configs(paper_type_id);
CREATE INDEX IF NOT EXISTS idx_print_cost_configs_effective ON print_cost_configs(effective_from, effective_to);

-- =============================================================================
-- PRINT FACILITIES: Regional print nodes in global network
-- =============================================================================

CREATE TABLE IF NOT EXISTS print_facilities (
  facility_id TEXT PRIMARY KEY,
  facility_name TEXT NOT NULL,
  facility_code TEXT NOT NULL UNIQUE,

  -- Location
  address TEXT,
  city TEXT NOT NULL,
  state_province TEXT,
  country TEXT NOT NULL,
  postal_code TEXT,
  timezone TEXT NOT NULL,

  -- Capabilities
  available_tiers_json TEXT, -- Array of tier_ids
  available_papers_json TEXT, -- Array of paper_type_ids
  max_print_width_inches INTEGER,
  max_print_height_inches INTEGER,

  -- Operational status
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'maintenance', 'inactive')),
  daily_capacity INTEGER, -- Prints per day

  -- Cost factors
  regional_cost_multiplier REAL NOT NULL DEFAULT 1.0,
  shipping_zone TEXT,

  -- Contact
  contact_person_id TEXT,
  contact_email TEXT,
  contact_phone TEXT,

  -- Audit trail
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(contact_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_print_facilities_country ON print_facilities(country);
CREATE INDEX IF NOT EXISTS idx_print_facilities_status ON print_facilities(status);

-- =============================================================================
-- ACTUAL PRINT JOBS: Tracking real production costs
-- =============================================================================

CREATE TABLE IF NOT EXISTS print_job_costs (
  cost_record_id TEXT PRIMARY KEY,
  print_job_id TEXT NOT NULL,

  -- Cost breakdown (actual)
  actual_paper_cost_cents INTEGER NOT NULL CHECK(actual_paper_cost_cents >= 0),
  actual_ink_cost_cents INTEGER NOT NULL CHECK(actual_ink_cost_cents >= 0),
  actual_labor_cost_cents INTEGER NOT NULL CHECK(actual_labor_cost_cents >= 0),
  actual_overhead_cost_cents INTEGER NOT NULL CHECK(actual_overhead_cost_cents >= 0),
  actual_total_cogs_cents INTEGER NOT NULL CHECK(actual_total_cogs_cents >= 0),

  -- Variance tracking
  estimated_cogs_cents INTEGER,
  variance_cents INTEGER, -- actual - estimated
  variance_percent REAL,

  -- Production details
  facility_id TEXT,
  tier_id TEXT,
  paper_type_id TEXT,
  size_id TEXT,
  quantity INTEGER NOT NULL DEFAULT 1,

  -- Waste tracking
  paper_waste_sheets INTEGER DEFAULT 0,
  ink_waste_ml REAL DEFAULT 0,

  -- Timestamps
  production_date TEXT,
  recorded_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(print_job_id) REFERENCES print_jobs(job_id),
  FOREIGN KEY(facility_id) REFERENCES print_facilities(facility_id),
  FOREIGN KEY(tier_id) REFERENCES printer_tiers(tier_id),
  FOREIGN KEY(paper_type_id) REFERENCES paper_types(paper_type_id),
  FOREIGN KEY(size_id) REFERENCES standard_print_sizes(size_id)
);

CREATE INDEX IF NOT EXISTS idx_print_job_costs_print_job ON print_job_costs(print_job_id);
CREATE INDEX IF NOT EXISTS idx_print_job_costs_facility ON print_job_costs(facility_id);
CREATE INDEX IF NOT EXISTS idx_print_job_costs_production_date ON print_job_costs(production_date);

-- =============================================================================
-- COGS REPORTING VIEW: Current effective costs
-- =============================================================================

CREATE VIEW IF NOT EXISTS v_current_print_cogs AS
SELECT
  pcc.config_id,
  sps.size_name,
  sps.width_inches,
  sps.height_inches,
  sps.area_sqft,
  pt.tier_code,
  pt.printer_class,
  pt.cost_multiplier,
  pap.paper_name,
  pap.manufacturer AS paper_manufacturer,
  pap.finish AS paper_finish,
  pcc.paper_cost_cents,
  pcc.ink_cost_cents,
  pcc.labor_cost_cents,
  pcc.overhead_cost_cents,
  pcc.total_cogs_cents,
  ROUND(pcc.total_cogs_cents / 100.0, 2) AS total_cogs_usd,
  pcc.suggested_wholesale_cents,
  pcc.suggested_retail_cents,
  ROUND(pcc.suggested_wholesale_cents / 100.0, 2) AS suggested_wholesale_usd,
  ROUND(pcc.suggested_retail_cents / 100.0, 2) AS suggested_retail_usd,
  ROUND(((pcc.suggested_retail_cents - pcc.total_cogs_cents) * 100.0) / pcc.suggested_retail_cents, 2) AS margin_percent,
  pcc.effective_from,
  pcc.effective_to
FROM print_cost_configs pcc
JOIN standard_print_sizes sps ON pcc.size_id = sps.size_id
JOIN printer_tiers pt ON pcc.tier_id = pt.tier_id
JOIN paper_types pap ON pcc.paper_type_id = pap.paper_type_id
WHERE pcc.effective_to IS NULL
ORDER BY sps.display_order, pt.tier_code, pap.paper_name;

-- =============================================================================
-- COST VARIANCE VIEW: Estimated vs Actual
-- =============================================================================

CREATE VIEW IF NOT EXISTS v_print_cost_variance AS
SELECT
  pjc.cost_record_id,
  pjc.print_job_id,
  pf.facility_name,
  pf.country AS facility_country,
  sps.size_name,
  pt.tier_code,
  pap.paper_name,
  pjc.quantity,
  pjc.estimated_cogs_cents,
  pjc.actual_total_cogs_cents,
  pjc.variance_cents,
  pjc.variance_percent,
  pjc.paper_waste_sheets,
  pjc.ink_waste_ml,
  pjc.production_date,
  pjc.recorded_at
FROM print_job_costs pjc
LEFT JOIN print_facilities pf ON pjc.facility_id = pf.facility_id
LEFT JOIN standard_print_sizes sps ON pjc.size_id = sps.size_id
LEFT JOIN printer_tiers pt ON pjc.tier_id = pt.tier_id
LEFT JOIN paper_types pap ON pjc.paper_type_id = pap.paper_type_id
WHERE pjc.variance_cents IS NOT NULL
ORDER BY ABS(pjc.variance_percent) DESC;

-- =============================================================================
-- FACILITY UTILIZATION VIEW: Capacity and throughput
-- =============================================================================

CREATE VIEW IF NOT EXISTS v_facility_utilization AS
SELECT
  pf.facility_id,
  pf.facility_name,
  pf.facility_code,
  pf.country,
  pf.status,
  pf.daily_capacity,
  COUNT(pjc.cost_record_id) AS jobs_completed,
  SUM(pjc.quantity) AS total_prints,
  SUM(pjc.actual_total_cogs_cents) AS total_production_cost_cents,
  ROUND(SUM(pjc.actual_total_cogs_cents) / 100.0, 2) AS total_production_cost_usd,
  AVG(pjc.actual_total_cogs_cents) AS avg_cost_per_job_cents,
  DATE('now') AS as_of_date
FROM print_facilities pf
LEFT JOIN print_job_costs pjc ON pf.facility_id = pjc.facility_id
  AND DATE(pjc.production_date) >= DATE('now', '-30 days')
GROUP BY pf.facility_id, pf.facility_name, pf.facility_code, pf.country, pf.status, pf.daily_capacity;
