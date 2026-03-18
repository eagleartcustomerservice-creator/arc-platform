-- Migration 085: Print SKU catalog + pricing policy
-- Implements the ARC Commerce Layer: 20 starter print SKUs with deterministic pricing.
-- SKU format: PRINT-{MEDIA}-{WxH}-{BORDER}-{TIER}

PRAGMA foreign_keys = ON;

-- ── 1. Print SKU catalog ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS print_skus (
  sku_id            TEXT PRIMARY KEY,
  sku_code          TEXT NOT NULL UNIQUE,   -- e.g. "PRINT-RAG-16X24-B1-STD"
  sku_type          TEXT NOT NULL DEFAULT 'PRINT' CHECK(sku_type IN ('PRINT', 'DIGITAL', 'NFT')),

  -- Media
  media_family      TEXT NOT NULL CHECK(media_family IN ('RAG', 'BARYTA', 'LUSTER', 'METALLIC', 'CANVAS')),

  -- Size
  width_in          REAL NOT NULL,          -- paper width in inches
  height_in         REAL NOT NULL,          -- paper height in inches
  area_sq_in        REAL NOT NULL,          -- computed: width * height

  -- Border
  border_preset     TEXT NOT NULL DEFAULT 'B1' CHECK(border_preset IN ('B0', 'B1', 'B2', 'CUSTOM')),
  border_in         REAL NOT NULL DEFAULT 1.0,

  -- Image area (computed from size + border)
  image_area_width_in  REAL NOT NULL,
  image_area_height_in REAL NOT NULL,

  -- Turnaround tier
  turnaround_tier   TEXT NOT NULL DEFAULT 'STD' CHECK(turnaround_tier IN ('STD', 'RUSH', 'ECONOMY')),

  -- Size class (for labor/overhead lookup)
  size_class        TEXT NOT NULL CHECK(size_class IN ('SMALL', 'MEDIUM', 'LARGE', 'XL')),

  -- Active/inactive
  is_active         INTEGER NOT NULL DEFAULT 1,
  sort_order        INTEGER NOT NULL DEFAULT 0,

  -- Pricing cache (computed + stored for fast reads; formula re-applied on policy change)
  cached_cogs_usd   REAL,
  cached_list_price_usd REAL,
  pricing_policy_id TEXT NOT NULL DEFAULT 'print_pricing_v1',
  pricing_computed_at TEXT,

  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_print_skus_code ON print_skus(sku_code);
CREATE INDEX IF NOT EXISTS idx_print_skus_active ON print_skus(is_active) WHERE is_active = 1;
CREATE INDEX IF NOT EXISTS idx_print_skus_media ON print_skus(media_family);

-- ── 2. Print pricing policy ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS print_pricing_policies (
  policy_id         TEXT PRIMARY KEY,
  policy_version    INTEGER NOT NULL DEFAULT 1,
  is_active         INTEGER NOT NULL DEFAULT 1,

  -- Media cost per square inch (USD)
  media_cost_rag    REAL NOT NULL DEFAULT 0.030,
  media_cost_baryta REAL NOT NULL DEFAULT 0.032,
  media_cost_luster REAL NOT NULL DEFAULT 0.020,
  media_cost_metallic REAL DEFAULT 0.038,
  media_cost_canvas REAL DEFAULT 0.025,

  -- Ink cost per square inch (USD)
  ink_cost_rag      REAL NOT NULL DEFAULT 0.010,
  ink_cost_baryta   REAL NOT NULL DEFAULT 0.011,
  ink_cost_luster   REAL NOT NULL DEFAULT 0.009,

  -- Waste multiplier
  waste_multiplier  REAL NOT NULL DEFAULT 1.12,

  -- Labor flat fee by size class (USD)
  labor_small_usd   REAL NOT NULL DEFAULT 8.00,
  labor_medium_usd  REAL NOT NULL DEFAULT 12.00,
  labor_large_usd   REAL NOT NULL DEFAULT 18.00,
  labor_xl_usd      REAL NOT NULL DEFAULT 28.00,

  -- Overhead flat fee by size class (USD)
  overhead_small_usd  REAL NOT NULL DEFAULT 6.00,
  overhead_medium_usd REAL NOT NULL DEFAULT 8.00,
  overhead_large_usd  REAL NOT NULL DEFAULT 12.00,
  overhead_xl_usd     REAL NOT NULL DEFAULT 18.00,

  -- Target gross margin by media
  gm_rag            REAL NOT NULL DEFAULT 0.70,
  gm_baryta         REAL NOT NULL DEFAULT 0.70,
  gm_luster         REAL NOT NULL DEFAULT 0.65,

  -- Tier modifiers
  tier_mod_std      REAL NOT NULL DEFAULT 1.00,
  tier_mod_rush     REAL NOT NULL DEFAULT 1.35,
  tier_mod_economy  REAL NOT NULL DEFAULT 0.85,

  -- Border risk modifier (B0 borderless adds production risk)
  border_mod_b0     REAL NOT NULL DEFAULT 1.12,
  border_mod_b1     REAL NOT NULL DEFAULT 1.00,
  border_mod_b2     REAL NOT NULL DEFAULT 1.00,

  -- Price rounding ladder (JSON: [{max_price, step}])
  rounding_ladder_json TEXT NOT NULL DEFAULT '[{"max_price":200,"step":5},{"max_price":1000,"step":10},{"max_price":999999,"step":25}]',

  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ── 3. Derivative render specs (deterministic record before rendering) ─────
CREATE TABLE IF NOT EXISTS derivative_render_specs (
  spec_id           TEXT PRIMARY KEY,
  master_id         TEXT NOT NULL,
  master_version    TEXT NOT NULL,          -- e.g. "v001"
  master_sha256     TEXT NOT NULL,
  sku_code          TEXT NOT NULL,
  order_id          TEXT,
  license_id        TEXT,

  -- Render geometry (computed from SKU + policy)
  paper_width_in    REAL NOT NULL,
  paper_height_in   REAL NOT NULL,
  image_area_width_in  REAL NOT NULL,
  image_area_height_in REAL NOT NULL,
  border_in         REAL NOT NULL,
  target_ppi        INTEGER NOT NULL,
  target_px_width   INTEGER NOT NULL,
  target_px_height  INTEGER NOT NULL,

  -- Color management
  output_icc        TEXT NOT NULL DEFAULT 'Adobe RGB (1998)',
  output_type       TEXT NOT NULL DEFAULT 'print' CHECK(output_type IN ('print', 'web', 'thumbnail', 'analysis')),

  -- Sharpening
  sharpen_profile_id TEXT,

  -- Status
  status            TEXT NOT NULL DEFAULT 'pending' CHECK(
    status IN ('pending', 'queued', 'rendering', 'complete', 'failed', 'cancelled')
  ),
  queued_at         TEXT,
  started_at        TEXT,
  completed_at      TEXT,
  failed_at         TEXT,
  error_message     TEXT,

  -- Output
  output_file_id    TEXT,                   -- asset_files.file_id of rendered derivative
  output_file_path  TEXT,
  output_sha256     TEXT,

  -- Audit
  policy_id         TEXT NOT NULL DEFAULT 'print_policy_v1',
  generator_version TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  created_by        TEXT,

  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_drs_master ON derivative_render_specs(master_id);
CREATE INDEX IF NOT EXISTS idx_drs_order ON derivative_render_specs(order_id);
CREATE INDEX IF NOT EXISTS idx_drs_status ON derivative_render_specs(status);
CREATE INDEX IF NOT EXISTS idx_drs_sku ON derivative_render_specs(sku_code);

-- ── 4. Seed: Print pricing policy (v1) ───────────────────────────────────
INSERT OR IGNORE INTO print_pricing_policies (policy_id, policy_version)
VALUES ('print_pricing_v1', 1);

-- ── 5. Seed: 20 starter print SKUs ───────────────────────────────────────
-- Helper: area_sq_in = w * h, image_area_width_in = w - 2*border, image_area_height_in = h - 2*border
-- Size classes: SMALL = ≤11x14, MEDIUM = ≤16x24, LARGE = ≤20x30, XL = ≥24x36

-- RAG SKUs (8)
INSERT OR IGNORE INTO print_skus (sku_id, sku_code, media_family, width_in, height_in, area_sq_in, border_preset, border_in, image_area_width_in, image_area_height_in, turnaround_tier, size_class, sort_order)
VALUES
  ('sku_rag_8x10_b1_std',   'PRINT-RAG-8X10-B1-STD',   'RAG', 8,  10, 80,  'B1', 1.0, 6.0,  8.0,  'STD', 'SMALL',  10),
  ('sku_rag_11x14_b1_std',  'PRINT-RAG-11X14-B1-STD',  'RAG', 11, 14, 154, 'B1', 1.0, 9.0,  12.0, 'STD', 'SMALL',  20),
  ('sku_rag_12x18_b1_std',  'PRINT-RAG-12X18-B1-STD',  'RAG', 12, 18, 216, 'B1', 1.0, 10.0, 16.0, 'STD', 'MEDIUM', 30),
  ('sku_rag_16x20_b1_std',  'PRINT-RAG-16X20-B1-STD',  'RAG', 16, 20, 320, 'B1', 1.0, 14.0, 18.0, 'STD', 'MEDIUM', 40),
  ('sku_rag_16x24_b1_std',  'PRINT-RAG-16X24-B1-STD',  'RAG', 16, 24, 384, 'B1', 1.0, 14.0, 22.0, 'STD', 'MEDIUM', 50),
  ('sku_rag_20x30_b1_std',  'PRINT-RAG-20X30-B1-STD',  'RAG', 20, 30, 600, 'B1', 1.0, 18.0, 28.0, 'STD', 'LARGE',  60),
  ('sku_rag_24x36_b1_std',  'PRINT-RAG-24X36-B1-STD',  'RAG', 24, 36, 864, 'B1', 1.0, 22.0, 34.0, 'STD', 'XL',     70),
  ('sku_rag_24x36_b0_std',  'PRINT-RAG-24X36-B0-STD',  'RAG', 24, 36, 864, 'B0', 0.0, 24.0, 36.0, 'STD', 'XL',     75);

-- BARYTA SKUs (7)
INSERT OR IGNORE INTO print_skus (sku_id, sku_code, media_family, width_in, height_in, area_sq_in, border_preset, border_in, image_area_width_in, image_area_height_in, turnaround_tier, size_class, sort_order)
VALUES
  ('sku_baryta_8x10_b1_std',   'PRINT-BARYTA-8X10-B1-STD',   'BARYTA', 8,  10, 80,  'B1', 1.0, 6.0,  8.0,  'STD', 'SMALL',  110),
  ('sku_baryta_11x14_b1_std',  'PRINT-BARYTA-11X14-B1-STD',  'BARYTA', 11, 14, 154, 'B1', 1.0, 9.0,  12.0, 'STD', 'SMALL',  120),
  ('sku_baryta_12x18_b1_std',  'PRINT-BARYTA-12X18-B1-STD',  'BARYTA', 12, 18, 216, 'B1', 1.0, 10.0, 16.0, 'STD', 'MEDIUM', 130),
  ('sku_baryta_16x20_b1_std',  'PRINT-BARYTA-16X20-B1-STD',  'BARYTA', 16, 20, 320, 'B1', 1.0, 14.0, 18.0, 'STD', 'MEDIUM', 140),
  ('sku_baryta_16x24_b1_std',  'PRINT-BARYTA-16X24-B1-STD',  'BARYTA', 16, 24, 384, 'B1', 1.0, 14.0, 22.0, 'STD', 'MEDIUM', 150),
  ('sku_baryta_20x30_b1_std',  'PRINT-BARYTA-20X30-B1-STD',  'BARYTA', 20, 30, 600, 'B1', 1.0, 18.0, 28.0, 'STD', 'LARGE',  160),
  ('sku_baryta_24x36_b0_std',  'PRINT-BARYTA-24X36-B0-STD',  'BARYTA', 24, 36, 864, 'B0', 0.0, 24.0, 36.0, 'STD', 'XL',     170);

-- LUSTER SKUs (5)
INSERT OR IGNORE INTO print_skus (sku_id, sku_code, media_family, width_in, height_in, area_sq_in, border_preset, border_in, image_area_width_in, image_area_height_in, turnaround_tier, size_class, sort_order)
VALUES
  ('sku_luster_8x10_b1_std',  'PRINT-LUSTER-8X10-B1-STD',  'LUSTER', 8,  10, 80,  'B1', 1.0, 6.0,  8.0,  'STD', 'SMALL',  210),
  ('sku_luster_11x14_b1_std', 'PRINT-LUSTER-11X14-B1-STD', 'LUSTER', 11, 14, 154, 'B1', 1.0, 9.0,  12.0, 'STD', 'SMALL',  220),
  ('sku_luster_12x18_b1_std', 'PRINT-LUSTER-12X18-B1-STD', 'LUSTER', 12, 18, 216, 'B1', 1.0, 10.0, 16.0, 'STD', 'MEDIUM', 230),
  ('sku_luster_16x20_b1_std', 'PRINT-LUSTER-16X20-B1-STD', 'LUSTER', 16, 20, 320, 'B1', 1.0, 14.0, 18.0, 'STD', 'MEDIUM', 240),
  ('sku_luster_20x30_b1_std', 'PRINT-LUSTER-20X30-B1-STD', 'LUSTER', 20, 30, 600, 'B1', 1.0, 18.0, 28.0, 'STD', 'LARGE',  250);
