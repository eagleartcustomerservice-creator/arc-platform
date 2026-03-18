PRAGMA foreign_keys = ON;

-- =============================================================================
-- REAL PRODUCTION PRICING: Canvas Per-Size + Paper Tiered Per-Square-Inch
-- =============================================================================
--
-- Integrates EFA's actual vendor pricing schedules:
--
-- CANVAS: Per-size exact COGS for 55 sizes × 2 canvas types (110 price points)
--   - Giclee (Epson Exhibition Canvas Matte) — pigment inkjet, premium
--   - Solvent (Reflections Everglades & Laguna) — solvent ink, economy
--
-- PAPER: Tiered per-square-inch pricing with 14 area breakpoints × 3 tiers
--   - Tier 1: Photo R/C Single Weight Matte (budget)
--   - Tier 2: Epson, Moab, Fineline (mid)
--   - Tier 3: Canson, Hahnemühle (premium fine art)
--
-- Tables:
--   media_types              — Media classes (canvas, paper, metal, fabric)
--   media_size_pricing       — Per-size vendor COGS (canvas)
--   paper_tier_pricing       — Tiered per-sq-in pricing with breakpoints (paper)
--

-- =============================================================================
-- MEDIA TYPES: Classes beyond the original paper_types model
-- =============================================================================

CREATE TABLE IF NOT EXISTS media_types (
  media_type_id TEXT PRIMARY KEY,
  media_code TEXT NOT NULL UNIQUE,
  media_name TEXT NOT NULL,
  media_class TEXT NOT NULL
    CHECK(media_class IN ('canvas', 'paper', 'metal', 'fabric', 'other')),
  manufacturer TEXT,
  product_name TEXT,

  -- Physical specs
  finish TEXT,
  weight_gsm INTEGER,

  -- Pricing model
  pricing_model TEXT NOT NULL DEFAULT 'per_size'
    CHECK(pricing_model IN ('per_size', 'per_sqft', 'per_sqin_tiered', 'hybrid')),
  base_cost_per_sqft_cents INTEGER,

  -- Print technology
  print_technology TEXT,
  recommended_tier TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_media_types_code ON media_types(media_code);
CREATE INDEX IF NOT EXISTS idx_media_types_class ON media_types(media_class);

-- =============================================================================
-- MEDIA SIZE PRICING: Per-size vendor COGS lookup (canvas, etc.)
-- =============================================================================

CREATE TABLE IF NOT EXISTS media_size_pricing (
  pricing_id TEXT PRIMARY KEY,
  media_type_id TEXT NOT NULL,
  width_inches REAL NOT NULL CHECK(width_inches > 0),
  height_inches REAL NOT NULL CHECK(height_inches > 0),
  area_sqft REAL NOT NULL CHECK(area_sqft > 0),

  -- The vendor-quoted COGS in cents
  cogs_cents INTEGER NOT NULL CHECK(cogs_cents > 0),

  -- Source tracking
  source TEXT NOT NULL DEFAULT 'vendor_schedule',
  vendor_name TEXT,

  -- Effective dating (matches print_cost_configs pattern)
  effective_from TEXT NOT NULL DEFAULT (datetime('now')),
  effective_to TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT NOT NULL DEFAULT 'system',

  FOREIGN KEY(media_type_id) REFERENCES media_types(media_type_id),
  UNIQUE(media_type_id, width_inches, height_inches, effective_from)
);

CREATE INDEX IF NOT EXISTS idx_media_size_pricing_type ON media_size_pricing(media_type_id);
CREATE INDEX IF NOT EXISTS idx_media_size_pricing_dims ON media_size_pricing(width_inches, height_inches);
CREATE INDEX IF NOT EXISTS idx_media_size_pricing_effective ON media_size_pricing(effective_from, effective_to);

-- =============================================================================
-- PAPER TIER PRICING: Per-square-inch with area breakpoints
-- =============================================================================
--
-- EFA's real paper pricing uses tiered rates that decrease as print area increases.
-- Each row defines a breakpoint: prints with area ≥ min_sqin AND < max_sqin
-- use the rate_per_sqin_cents for that bracket.
--

CREATE TABLE IF NOT EXISTS paper_tier_pricing (
  bracket_id TEXT PRIMARY KEY,
  paper_tier TEXT NOT NULL,             -- 'T1', 'T2', 'T3'
  paper_tier_name TEXT NOT NULL,        -- 'Photo R/C Matte', 'Epson/Moab/Fineline', 'Canson/Hahnemühle'

  -- Area breakpoint range (square inches)
  min_sqin INTEGER NOT NULL CHECK(min_sqin >= 0),
  max_sqin INTEGER,                     -- NULL = unlimited (1201+)

  -- Rate
  rate_per_sqin_cents REAL NOT NULL CHECK(rate_per_sqin_cents > 0),

  -- Effective dating
  effective_from TEXT NOT NULL DEFAULT (datetime('now')),
  effective_to TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_paper_tier_pricing_tier ON paper_tier_pricing(paper_tier);
CREATE INDEX IF NOT EXISTS idx_paper_tier_pricing_range ON paper_tier_pricing(min_sqin, max_sqin);

-- =============================================================================
-- ADD media_type_id TO facility_media_skus
-- =============================================================================

ALTER TABLE facility_media_skus ADD COLUMN media_type_id TEXT
  REFERENCES media_types(media_type_id);

-- =============================================================================
-- SEED: Media Types
-- =============================================================================

INSERT OR IGNORE INTO media_types
  (media_type_id, media_code, media_name, media_class, manufacturer, product_name,
   finish, weight_gsm, pricing_model, print_technology, recommended_tier)
VALUES
  ('mtype-canvas-giclee', 'CANVAS-GICLEE',
   'Epson Exhibition Canvas Matte', 'canvas', 'Epson', 'Exhibition Canvas Matte',
   'Matte', 390, 'per_size', 'inkjet_pigment', 'E2'),
  ('mtype-canvas-solvent', 'CANVAS-SOLVENT',
   'Reflections Everglades/Laguna Canvas', 'canvas', 'Breathing Color', 'Reflections Everglades & Laguna',
   'Matte', 350, 'per_size', 'solvent', NULL);

-- =============================================================================
-- SEED: Canvas Pricing — Giclee (Epson Exhibition Canvas Matte)
-- =============================================================================
-- 55 sizes from EFA's vendor pricing schedule
-- cogs_cents = dollar amount × 100

INSERT OR IGNORE INTO media_size_pricing
  (pricing_id, media_type_id, width_inches, height_inches, area_sqft, cogs_cents, source, vendor_name)
VALUES
  ('msp-g-4x5',    'mtype-canvas-giclee',  4,  5,  0.14, 1000, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-4x6',    'mtype-canvas-giclee',  4,  6,  0.17, 1200, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-5x7',    'mtype-canvas-giclee',  5,  7,  0.24, 1575, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-6x8',    'mtype-canvas-giclee',  6,  8,  0.33, 1440, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-6x9',    'mtype-canvas-giclee',  6,  9,  0.38, 1620, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-8x10',   'mtype-canvas-giclee',  8, 10,  0.56, 2400, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-8.5x11', 'mtype-canvas-giclee',  8.5, 11, 0.65, 2805, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-8x12',   'mtype-canvas-giclee',  8, 12,  0.67, 2256, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-9x12',   'mtype-canvas-giclee',  9, 12,  0.75, 2538, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-10x10',  'mtype-canvas-giclee', 10, 10,  0.69, 2350, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-10x12',  'mtype-canvas-giclee', 10, 12,  0.83, 2820, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-10x15',  'mtype-canvas-giclee', 10, 15,  1.04, 3525, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-11x14',  'mtype-canvas-giclee', 11, 14,  1.07, 3619, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-12x12',  'mtype-canvas-giclee', 12, 12,  1.00, 3384, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-12x15',  'mtype-canvas-giclee', 12, 15,  1.25, 4140, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-12x16',  'mtype-canvas-giclee', 12, 16,  1.33, 4032, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-12x18',  'mtype-canvas-giclee', 12, 18,  1.50, 4536, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-12x24',  'mtype-canvas-giclee', 12, 24,  2.00, 6048, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-15x20',  'mtype-canvas-giclee', 15, 20,  2.08, 6000, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-15x21',  'mtype-canvas-giclee', 15, 21,  2.19, 6300, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-15x22',  'mtype-canvas-giclee', 15, 22,  2.29, 6270, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-16x20',  'mtype-canvas-giclee', 16, 20,  2.22, 6400, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-16x24',  'mtype-canvas-giclee', 16, 24,  2.67, 7296, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-18x24',  'mtype-canvas-giclee', 18, 24,  3.00, 8208, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-20x20',  'mtype-canvas-giclee', 20, 20,  2.78, 7600, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-20x24',  'mtype-canvas-giclee', 20, 24,  3.33, 8624, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-20x25',  'mtype-canvas-giclee', 20, 25,  3.47, 8750, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-20x30',  'mtype-canvas-giclee', 20, 30,  4.17, 10500, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-21x30',  'mtype-canvas-giclee', 21, 30,  4.38, 10710, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-22x30',  'mtype-canvas-giclee', 22, 30,  4.58, 11220, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-24x24',  'mtype-canvas-giclee', 24, 24,  4.00, 10080, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-24x30',  'mtype-canvas-giclee', 24, 30,  5.00, 12240, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-24x32',  'mtype-canvas-giclee', 24, 32,  5.33, 12288, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-24x36',  'mtype-canvas-giclee', 24, 36,  6.00, 13824, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-25x38',  'mtype-canvas-giclee', 25, 38,  6.60, 15200, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-28x35',  'mtype-canvas-giclee', 28, 35,  6.81, 15680, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-30x30',  'mtype-canvas-giclee', 30, 30,  6.25, 14400, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-30x38',  'mtype-canvas-giclee', 30, 38,  7.92, 18240, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-30x40',  'mtype-canvas-giclee', 30, 40,  8.33, 19200, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-30x42',  'mtype-canvas-giclee', 30, 42,  8.75, 20160, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-30x45',  'mtype-canvas-giclee', 30, 45,  9.38, 21600, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-36x36',  'mtype-canvas-giclee', 36, 36,  9.00, 17496, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-36x48',  'mtype-canvas-giclee', 36, 48, 12.00, 23328, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-38x50',  'mtype-canvas-giclee', 38, 50, 13.19, 30400, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-40x50',  'mtype-canvas-giclee', 40, 50, 13.89, 27000, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-40x60',  'mtype-canvas-giclee', 40, 60, 16.67, 31200, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-42x60',  'mtype-canvas-giclee', 42, 60, 17.50, 40320, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-45x60',  'mtype-canvas-giclee', 45, 60, 18.75, 43200, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-50x60',  'mtype-canvas-giclee', 50, 60, 20.83, 36000, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-50x64',  'mtype-canvas-giclee', 50, 64, 22.22, 51200, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-50x76',  'mtype-canvas-giclee', 50, 76, 26.39, 60800, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-60x72',  'mtype-canvas-giclee', 60, 72, 30.00, 43200, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-60x76',  'mtype-canvas-giclee', 60, 76, 31.67, 72960, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-60x81',  'mtype-canvas-giclee', 60, 81, 33.75, 77760, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-g-60x84',  'mtype-canvas-giclee', 60, 84, 35.00, 80640, 'vendor_schedule', 'EFA Master Lab');

-- =============================================================================
-- SEED: Canvas Pricing — Solvent (Reflections Everglades & Laguna)
-- =============================================================================

INSERT OR IGNORE INTO media_size_pricing
  (pricing_id, media_type_id, width_inches, height_inches, area_sqft, cogs_cents, source, vendor_name)
VALUES
  ('msp-s-4x5',    'mtype-canvas-solvent',  4,  5,  0.14,  600, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-4x6',    'mtype-canvas-solvent',  4,  6,  0.17,  720, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-5x7',    'mtype-canvas-solvent',  5,  7,  0.24,  875, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-6x8',    'mtype-canvas-solvent',  6,  8,  0.33,  960, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-6x9',    'mtype-canvas-solvent',  6,  9,  0.38, 1080, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-8x10',   'mtype-canvas-solvent',  8, 10,  0.56, 1600, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-8.5x11', 'mtype-canvas-solvent',  8.5, 11, 0.65, 1870, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-8x12',   'mtype-canvas-solvent',  8, 12,  0.67, 1776, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-9x12',   'mtype-canvas-solvent',  9, 12,  0.75, 1998, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-10x10',  'mtype-canvas-solvent', 10, 10,  0.69, 1850, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-10x12',  'mtype-canvas-solvent', 10, 12,  0.83, 2220, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-10x15',  'mtype-canvas-solvent', 10, 15,  1.04, 2775, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-11x14',  'mtype-canvas-solvent', 11, 14,  1.07, 2849, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-12x12',  'mtype-canvas-solvent', 12, 12,  1.00, 2664, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-12x15',  'mtype-canvas-solvent', 12, 15,  1.25, 3240, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-12x16',  'mtype-canvas-solvent', 12, 16,  1.33, 3456, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-12x18',  'mtype-canvas-solvent', 12, 18,  1.50, 3888, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-12x24',  'mtype-canvas-solvent', 12, 24,  2.00, 4896, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-15x20',  'mtype-canvas-solvent', 15, 20,  2.08, 4800, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-15x21',  'mtype-canvas-solvent', 15, 21,  2.19, 5040, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-15x22',  'mtype-canvas-solvent', 15, 22,  2.29, 4950, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-16x20',  'mtype-canvas-solvent', 16, 20,  2.22, 5120, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-16x24',  'mtype-canvas-solvent', 16, 24,  2.67, 5760, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-18x24',  'mtype-canvas-solvent', 18, 24,  3.00, 6480, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-20x20',  'mtype-canvas-solvent', 20, 20,  2.78, 6000, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-20x24',  'mtype-canvas-solvent', 20, 24,  3.33, 6720, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-20x25',  'mtype-canvas-solvent', 20, 25,  3.47, 6750, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-20x30',  'mtype-canvas-solvent', 20, 30,  4.17, 8100, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-21x30',  'mtype-canvas-solvent', 21, 30,  4.38, 8190, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-22x30',  'mtype-canvas-solvent', 22, 30,  4.58, 8580, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-24x24',  'mtype-canvas-solvent', 24, 24,  4.00, 7776, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-24x30',  'mtype-canvas-solvent', 24, 30,  5.00, 9360, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-24x32',  'mtype-canvas-solvent', 24, 32,  5.33, 9216, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-24x36',  'mtype-canvas-solvent', 24, 36,  6.00, 10368, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-25x38',  'mtype-canvas-solvent', 25, 38,  6.60,  9500, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-28x35',  'mtype-canvas-solvent', 28, 35,  6.81,  9800, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-30x30',  'mtype-canvas-solvent', 30, 30,  6.25, 10800, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-30x38',  'mtype-canvas-solvent', 30, 38,  7.92, 11400, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-30x40',  'mtype-canvas-solvent', 30, 40,  8.33, 12000, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-30x42',  'mtype-canvas-solvent', 30, 42,  8.75, 12600, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-30x45',  'mtype-canvas-solvent', 30, 45,  9.38, 10800, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-36x36',  'mtype-canvas-solvent', 36, 36,  9.00, 12960, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-36x48',  'mtype-canvas-solvent', 36, 48, 12.00, 13824, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-38x50',  'mtype-canvas-solvent', 38, 50, 13.19, 15200, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-40x50',  'mtype-canvas-solvent', 40, 50, 13.89, 16000, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-40x60',  'mtype-canvas-solvent', 40, 60, 16.67, 19200, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-42x60',  'mtype-canvas-solvent', 42, 60, 17.50, 20160, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-45x60',  'mtype-canvas-solvent', 45, 60, 18.75, 21600, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-50x60',  'mtype-canvas-solvent', 50, 60, 20.83, 24000, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-50x64',  'mtype-canvas-solvent', 50, 64, 22.22, 25600, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-50x76',  'mtype-canvas-solvent', 50, 76, 26.39, 30400, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-60x72',  'mtype-canvas-solvent', 60, 72, 30.00, 34560, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-60x76',  'mtype-canvas-solvent', 60, 76, 31.67, 36480, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-60x81',  'mtype-canvas-solvent', 60, 81, 33.75, 38880, 'vendor_schedule', 'EFA Master Lab'),
  ('msp-s-60x84',  'mtype-canvas-solvent', 60, 84, 35.00, 40320, 'vendor_schedule', 'EFA Master Lab');

-- =============================================================================
-- SEED: Paper Tier Pricing — Per-Square-Inch with Area Breakpoints
-- =============================================================================
-- EFA's real paper pricing: 14 area brackets × 3 quality tiers
-- Rates are in cents per square inch (e.g., 13.0 = $0.13/sq.in.)
-- T1 = Photo R/C Single Weight Matte (budget)
-- T2 = Epson, Moab, Fineline (mid)
-- T3 = Canson, Hahnemühle (premium fine art)

INSERT OR IGNORE INTO paper_tier_pricing
  (bracket_id, paper_tier, paper_tier_name, min_sqin, max_sqin, rate_per_sqin_cents)
VALUES
  -- Tier 1: Photo R/C Single Weight Matte
  ('ptp-t1-001', 'T1', 'Photo R/C Single Weight Matte',    0,   24, 13.0),
  ('ptp-t1-002', 'T1', 'Photo R/C Single Weight Matte',   25,   35, 12.5),
  ('ptp-t1-003', 'T1', 'Photo R/C Single Weight Matte',   36,   94, 12.0),
  ('ptp-t1-004', 'T1', 'Photo R/C Single Weight Matte',   95,  154, 11.0),
  ('ptp-t1-005', 'T1', 'Photo R/C Single Weight Matte',  155,  216, 10.5),
  ('ptp-t1-006', 'T1', 'Photo R/C Single Weight Matte',  217,  288,  8.5),
  ('ptp-t1-007', 'T1', 'Photo R/C Single Weight Matte',  289,  320,  8.0),
  ('ptp-t1-008', 'T1', 'Photo R/C Single Weight Matte',  321,  432,  7.0),
  ('ptp-t1-009', 'T1', 'Photo R/C Single Weight Matte',  433,  480,  6.5),
  ('ptp-t1-010', 'T1', 'Photo R/C Single Weight Matte',  481,  600,  6.0),
  ('ptp-t1-011', 'T1', 'Photo R/C Single Weight Matte',  601,  720,  5.5),
  ('ptp-t1-012', 'T1', 'Photo R/C Single Weight Matte',  721,  900,  5.5),
  ('ptp-t1-013', 'T1', 'Photo R/C Single Weight Matte',  901, 1200,  5.0),
  ('ptp-t1-014', 'T1', 'Photo R/C Single Weight Matte', 1201, NULL,  4.5),

  -- Tier 2: Epson, Moab, Fineline
  ('ptp-t2-001', 'T2', 'Epson/Moab/Fineline',    0,   24, 14.5),
  ('ptp-t2-002', 'T2', 'Epson/Moab/Fineline',   25,   35, 14.0),
  ('ptp-t2-003', 'T2', 'Epson/Moab/Fineline',   36,   94, 13.5),
  ('ptp-t2-004', 'T2', 'Epson/Moab/Fineline',   95,  154, 13.0),
  ('ptp-t2-005', 'T2', 'Epson/Moab/Fineline',  155,  216, 12.5),
  ('ptp-t2-006', 'T2', 'Epson/Moab/Fineline',  217,  288, 10.5),
  ('ptp-t2-007', 'T2', 'Epson/Moab/Fineline',  289,  320, 10.0),
  ('ptp-t2-008', 'T2', 'Epson/Moab/Fineline',  321,  432,  9.5),
  ('ptp-t2-009', 'T2', 'Epson/Moab/Fineline',  433,  480,  9.0),
  ('ptp-t2-010', 'T2', 'Epson/Moab/Fineline',  481,  600,  8.5),
  ('ptp-t2-011', 'T2', 'Epson/Moab/Fineline',  601,  720,  8.5),
  ('ptp-t2-012', 'T2', 'Epson/Moab/Fineline',  721,  900,  8.0),
  ('ptp-t2-013', 'T2', 'Epson/Moab/Fineline',  901, 1200,  7.5),
  ('ptp-t2-014', 'T2', 'Epson/Moab/Fineline', 1201, NULL,  7.0),

  -- Tier 3: Canson, Hahnemühle
  ('ptp-t3-001', 'T3', 'Canson/Hahnemühle',    0,   24, 18.0),
  ('ptp-t3-002', 'T3', 'Canson/Hahnemühle',   25,   35, 17.5),
  ('ptp-t3-003', 'T3', 'Canson/Hahnemühle',   36,   94, 17.0),
  ('ptp-t3-004', 'T3', 'Canson/Hahnemühle',   95,  154, 16.5),
  ('ptp-t3-005', 'T3', 'Canson/Hahnemühle',  155,  216, 16.0),
  ('ptp-t3-006', 'T3', 'Canson/Hahnemühle',  217,  288, 15.5),
  ('ptp-t3-007', 'T3', 'Canson/Hahnemühle',  289,  320, 15.0),
  ('ptp-t3-008', 'T3', 'Canson/Hahnemühle',  321,  432, 14.5),
  ('ptp-t3-009', 'T3', 'Canson/Hahnemühle',  433,  480, 14.0),
  ('ptp-t3-010', 'T3', 'Canson/Hahnemühle',  481,  600, 13.5),
  ('ptp-t3-011', 'T3', 'Canson/Hahnemühle',  601,  720, 13.5),
  ('ptp-t3-012', 'T3', 'Canson/Hahnemühle',  721,  900, 13.0),
  ('ptp-t3-013', 'T3', 'Canson/Hahnemühle',  901, 1200, 12.5),
  ('ptp-t3-014', 'T3', 'Canson/Hahnemühle', 1201, NULL, 12.0);

-- =============================================================================
-- Link existing canvas SKU to giclee media type
-- =============================================================================

UPDATE facility_media_skus
SET media_type_id = 'mtype-canvas-giclee'
WHERE media_sku_id = 'msku_canvas_poly';

-- Insert solvent canvas SKU
INSERT OR IGNORE INTO facility_media_skus
  (media_sku_id, partner_id, sku_code, display_name, paper_type_id, media_type_id,
   weight_gsm, finish, texture, base_material,
   compatible_printer_ids_json, in_stock, max_width_inches,
   available_in_rolls, available_in_sheets)
VALUES
  ('msku_canvas_solvent', 'partner_efa_master', 'CAN-SOLVENT-350',
   'Reflections Canvas (Solvent)', NULL, 'mtype-canvas-solvent',
   350, 'Canvas', 'Canvas-weave', 'poly-cotton',
   '[]', 1, 60, 1, 0);

-- =============================================================================
-- REPORTING VIEW: Canvas pricing with three-tier markups
-- =============================================================================

CREATE VIEW IF NOT EXISTS v_canvas_pricing AS
SELECT
  mt.media_code,
  mt.media_name,
  CAST(msp.width_inches AS INTEGER) || 'x' || CAST(msp.height_inches AS INTEGER) AS size_name,
  msp.width_inches,
  msp.height_inches,
  msp.area_sqft,
  msp.cogs_cents,
  ROUND(msp.cogs_cents / 100.0, 2) AS cogs_usd,
  ROUND(msp.cogs_cents * 2.5 / 100.0, 2) AS network_price_usd,
  ROUND(msp.cogs_cents * 6.25 / 100.0, 2) AS gallery_retail_usd,
  msp.effective_from,
  msp.effective_to
FROM media_size_pricing msp
JOIN media_types mt ON msp.media_type_id = mt.media_type_id
WHERE msp.effective_to IS NULL
ORDER BY mt.media_code, msp.area_sqft;

-- =============================================================================
-- REPORTING VIEW: Paper tiered pricing summary
-- =============================================================================

CREATE VIEW IF NOT EXISTS v_paper_tier_pricing AS
SELECT
  paper_tier,
  paper_tier_name,
  CASE WHEN max_sqin IS NULL
    THEN CAST(min_sqin AS TEXT) || '+'
    ELSE CAST(min_sqin AS TEXT) || '-' || CAST(max_sqin AS TEXT)
  END AS sqin_range,
  min_sqin,
  max_sqin,
  rate_per_sqin_cents,
  ROUND(rate_per_sqin_cents, 2) AS rate_cents,
  effective_from,
  effective_to
FROM paper_tier_pricing
WHERE effective_to IS NULL
ORDER BY paper_tier, min_sqin;
