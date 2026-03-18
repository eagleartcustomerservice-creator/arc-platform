-- Comprehensive Print Pricing Migration
-- Complete size matrix, paper types, and production costs for all print products
-- Note: Uses print_pricing_* tables to avoid conflicts with migration 037's paper_types

-- ============================================================================
-- Print Sizes Master Table (for pricing configurator)
-- ============================================================================

CREATE TABLE IF NOT EXISTS print_pricing_sizes (
  size_id TEXT PRIMARY KEY,
  size_code TEXT NOT NULL UNIQUE,
  width_inches REAL NOT NULL,
  height_inches REAL NOT NULL,
  aspect_ratio TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('small', 'medium', 'large', 'xl', 'panoramic', 'square')),
  display_order INTEGER NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_print_pricing_sizes_category ON print_pricing_sizes(category);
CREATE INDEX idx_print_pricing_sizes_active ON print_pricing_sizes(is_active) WHERE is_active = 1;

-- ============================================================================
-- Paper Types Master Table (for pricing configurator)
-- ============================================================================

CREATE TABLE IF NOT EXISTS print_pricing_papers (
  paper_id TEXT PRIMARY KEY,
  paper_code TEXT NOT NULL UNIQUE,
  paper_name TEXT NOT NULL,
  manufacturer TEXT NOT NULL,
  weight_gsm INTEGER NOT NULL,
  finish TEXT NOT NULL CHECK(finish IN ('matte', 'satin', 'glossy', 'luster', 'pearl', 'metallic')),
  texture TEXT NOT NULL CHECK(texture IN ('smooth', 'textured', 'rag', 'canvas')),
  archival_rating TEXT NOT NULL CHECK(archival_rating IN ('consumer', 'professional', 'museum_grade')),
  cost_multiplier REAL NOT NULL DEFAULT 1.0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_print_pricing_papers_active ON print_pricing_papers(is_active) WHERE is_active = 1;
CREATE INDEX idx_print_pricing_papers_rating ON print_pricing_papers(archival_rating);

-- ============================================================================
-- Print Product Pricing (Size × Paper × Product Type)
-- ============================================================================

CREATE TABLE IF NOT EXISTS print_product_pricing (
  pricing_id TEXT PRIMARY KEY,
  size_code TEXT NOT NULL,
  paper_code TEXT NOT NULL,
  product_type TEXT NOT NULL CHECK(product_type IN ('paper_print', 'canvas_print', 'metal_print', 'framed_print', 'acrylic_print')),

  -- Production costs
  material_cost_usd REAL NOT NULL,
  labor_cost_usd REAL NOT NULL,
  overhead_cost_usd REAL NOT NULL,
  total_cogs_usd REAL NOT NULL,

  -- Pricing
  network_multiplier REAL NOT NULL DEFAULT 2.5,
  base_price_usd REAL NOT NULL,

  -- Print-specific options
  mounting_available INTEGER NOT NULL DEFAULT 0,
  mounting_cost_usd REAL,
  framing_available INTEGER NOT NULL DEFAULT 0,
  framing_cost_usd REAL,

  -- Metadata
  effective_date TEXT NOT NULL,
  deprecated_date TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (size_code) REFERENCES print_pricing_sizes(size_code),
  FOREIGN KEY (paper_code) REFERENCES print_pricing_papers(paper_code),
  UNIQUE(size_code, paper_code, product_type, effective_date)
);

CREATE INDEX idx_print_product_pricing_active ON print_product_pricing(is_active, effective_date, deprecated_date);
CREATE INDEX idx_print_product_pricing_type ON print_product_pricing(product_type);
CREATE INDEX idx_print_product_pricing_size ON print_product_pricing(size_code);

-- ============================================================================
-- SEED DATA: Print Sizes
-- ============================================================================

INSERT INTO print_pricing_sizes (size_id, size_code, width_inches, height_inches, aspect_ratio, category, display_order) VALUES
-- Small (8-12")
('size_5x7', '5x7', 5, 7, '5:7', 'small', 1),
('size_8x10', '8x10', 8, 10, '4:5', 'small', 2),
('size_8x12', '8x12', 8, 12, '2:3', 'small', 3),

-- Medium (12-18")
('size_11x14', '11x14', 11, 14, '11:14', 'medium', 4),
('size_12x16', '12x16', 12, 16, '3:4', 'medium', 5),
('size_12x18', '12x18', 12, 18, '2:3', 'medium', 6),

-- Large (16-24")
('size_16x20', '16x20', 16, 20, '4:5', 'large', 7),
('size_16x24', '16x24', 16, 24, '2:3', 'large', 8),
('size_18x24', '18x24', 18, 24, '3:4', 'large', 9),
('size_20x24', '20x24', 20, 24, '5:6', 'large', 10),
('size_20x30', '20x30', 20, 30, '2:3', 'large', 11),

-- XL (24"+)
('size_24x30', '24x30', 24, 30, '4:5', 'xl', 12),
('size_24x36', '24x36', 24, 36, '2:3', 'xl', 13),
('size_30x40', '30x40', 30, 40, '3:4', 'xl', 14),
('size_36x48', '36x48', 36, 48, '3:4', 'xl', 15),
('size_40x60', '40x60', 40, 60, '2:3', 'xl', 16),

-- Panoramic
('size_12x36', '12x36', 12, 36, '1:3', 'panoramic', 17),
('size_16x48', '16x48', 16, 48, '1:3', 'panoramic', 18),
('size_20x60', '20x60', 20, 60, '1:3', 'panoramic', 19),

-- Square
('size_8x8', '8x8', 8, 8, '1:1', 'square', 20),
('size_12x12', '12x12', 12, 12, '1:1', 'square', 21),
('size_16x16', '16x16', 16, 16, '1:1', 'square', 22),
('size_20x20', '20x20', 20, 20, '1:1', 'square', 23),
('size_24x24', '24x24', 24, 24, '1:1', 'square', 24),
('size_30x30', '30x30', 30, 30, '1:1', 'square', 25);

-- ============================================================================
-- SEED DATA: Paper Types
-- ============================================================================

INSERT INTO print_pricing_papers (paper_id, paper_code, paper_name, manufacturer, weight_gsm, finish, texture, archival_rating, cost_multiplier) VALUES
-- Fine Art Matte
('paper_fam_smooth', 'FAM-SMOOTH', 'Fine Art Matte (Smooth)', 'Hahnemühle', 188, 'matte', 'smooth', 'museum_grade', 1.0),
('paper_fam_textured', 'FAM-TEXTURED', 'Fine Art Matte (Textured)', 'Hahnemühle', 200, 'matte', 'textured', 'museum_grade', 1.1),

-- Fine Art Rag
('paper_rag_bright', 'RAG-BRIGHT', 'Bright White Rag', 'Canson', 310, 'matte', 'rag', 'museum_grade', 1.3),
('paper_rag_natural', 'RAG-NATURAL', 'Natural Rag', 'Hahnemühle', 308, 'matte', 'rag', 'museum_grade', 1.25),

-- Baryta / Pearl
('paper_baryta', 'BARYTA', 'Baryta Satin', 'Hahnemühle', 315, 'satin', 'smooth', 'museum_grade', 1.4),
('paper_pearl', 'PEARL', 'Pearl Photo', 'Epson', 300, 'pearl', 'smooth', 'professional', 1.2),

-- Glossy / Luster
('paper_glossy', 'GLOSSY', 'Premium Glossy Photo', 'Epson', 260, 'glossy', 'smooth', 'professional', 0.9),
('paper_luster', 'LUSTER', 'Premium Luster Photo', 'Epson', 260, 'luster', 'smooth', 'professional', 0.95),

-- Metallic
('paper_metallic', 'METALLIC', 'Metallic Photo', 'Epson', 270, 'metallic', 'smooth', 'professional', 1.5),

-- Canvas
('paper_canvas_matte', 'CANVAS-MATTE', 'Fine Art Canvas (Matte)', 'Breathing Color', 400, 'matte', 'canvas', 'museum_grade', 1.6),
('paper_canvas_satin', 'CANVAS-SATIN', 'Fine Art Canvas (Satin)', 'Hahnemühle', 340, 'satin', 'canvas', 'museum_grade', 1.5);

-- ============================================================================
-- SEED DATA: Print Product Pricing (Popular Configurations)
-- ============================================================================

-- 16x20 Paper Prints on Fine Art Matte (most common size)
INSERT INTO print_product_pricing (
  pricing_id, size_code, paper_code, product_type,
  material_cost_usd, labor_cost_usd, overhead_cost_usd, total_cogs_usd,
  base_price_usd, mounting_available, framing_available, effective_date
) VALUES
('pricing_16x20_fam_paper', '16x20', 'FAM-SMOOTH', 'paper_print',
  12.00, 8.00, 5.00, 25.00,
  62.50, 1, 1, '2026-01-01T00:00:00Z'),

('pricing_16x20_rag_paper', '16x20', 'RAG-BRIGHT', 'paper_print',
  15.60, 8.00, 5.00, 28.60,
  71.50, 1, 1, '2026-01-01T00:00:00Z'),

('pricing_16x20_baryta_paper', '16x20', 'BARYTA', 'paper_print',
  16.80, 8.00, 5.00, 29.80,
  74.50, 1, 1, '2026-01-01T00:00:00Z'),

('pricing_16x20_metallic_paper', '16x20', 'METALLIC', 'paper_print',
  18.00, 8.00, 5.00, 31.00,
  77.50, 1, 1, '2026-01-01T00:00:00Z');

-- 16x20 Canvas Prints
INSERT INTO print_product_pricing (
  pricing_id, size_code, paper_code, product_type,
  material_cost_usd, labor_cost_usd, overhead_cost_usd, total_cogs_usd,
  base_price_usd, mounting_available, effective_date
) VALUES
('pricing_16x20_canvas_matte', '16x20', 'CANVAS-MATTE', 'canvas_print',
  25.00, 15.00, 10.00, 50.00,
  125.00, 1, '2026-01-01T00:00:00Z'),

('pricing_16x20_canvas_satin', '16x20', 'CANVAS-SATIN', 'canvas_print',
  23.50, 15.00, 10.00, 48.50,
  121.25, 1, '2026-01-01T00:00:00Z');

-- 16x20 Metal Prints
INSERT INTO print_product_pricing (
  pricing_id, size_code, paper_code, product_type,
  material_cost_usd, labor_cost_usd, overhead_cost_usd, total_cogs_usd,
  base_price_usd, mounting_available, effective_date
) VALUES
('pricing_16x20_metal', '16x20', 'GLOSSY', 'metal_print',
  35.00, 12.00, 8.00, 55.00,
  137.50, 1, '2026-01-01T00:00:00Z');

-- 16x20 Framed Prints (paper + frame)
INSERT INTO print_product_pricing (
  pricing_id, size_code, paper_code, product_type,
  material_cost_usd, labor_cost_usd, overhead_cost_usd, total_cogs_usd,
  base_price_usd, framing_cost_usd, effective_date
) VALUES
('pricing_16x20_framed_fam', '16x20', 'FAM-SMOOTH', 'framed_print',
  12.00 + 45.00, 8.00 + 15.00, 5.00 + 8.00, 93.00,
  232.50, 112.50, '2026-01-01T00:00:00Z');

-- 16x20 Acrylic Prints
INSERT INTO print_product_pricing (
  pricing_id, size_code, paper_code, product_type,
  material_cost_usd, labor_cost_usd, overhead_cost_usd, total_cogs_usd,
  base_price_usd, mounting_available, effective_date
) VALUES
('pricing_16x20_acrylic', '16x20', 'GLOSSY', 'acrylic_print',
  50.00, 18.00, 12.00, 80.00,
  200.00, 1, '2026-01-01T00:00:00Z');

-- ============================================================================
-- VIEWS: Pricing Queries
-- ============================================================================

-- View: Active Print Products with Full Details
CREATE VIEW IF NOT EXISTS v_print_products_active AS
SELECT
  ppp.pricing_id,
  ps.size_code,
  ps.width_inches || 'x' || ps.height_inches AS size_display,
  ps.category AS size_category,
  pt.paper_code,
  pt.paper_name,
  pt.finish,
  pt.archival_rating,
  ppp.product_type,
  ppp.total_cogs_usd,
  ppp.base_price_usd,
  ppp.network_multiplier,
  ppp.base_price_usd * ppp.network_multiplier AS network_price_usd,
  ppp.mounting_available,
  ppp.mounting_cost_usd,
  ppp.framing_available,
  ppp.framing_cost_usd,
  ppp.effective_date
FROM print_product_pricing ppp
JOIN print_pricing_sizes ps ON ppp.size_code = ps.size_code
JOIN print_pricing_papers pt ON ppp.paper_code = pt.paper_code
WHERE ppp.is_active = 1
  AND ppp.deprecated_date IS NULL
  AND ps.is_active = 1
  AND pt.is_active = 1
ORDER BY ps.display_order, pt.paper_code, ppp.product_type;

-- View: Price Range by Size
CREATE VIEW IF NOT EXISTS v_price_range_by_size AS
SELECT
  ps.size_code,
  ps.width_inches || 'x' || ps.height_inches AS size_display,
  ps.category,
  COUNT(DISTINCT ppp.pricing_id) AS product_count,
  MIN(ppp.base_price_usd) AS min_price_usd,
  MAX(ppp.base_price_usd) AS max_price_usd,
  AVG(ppp.base_price_usd) AS avg_price_usd,
  MIN(ppp.total_cogs_usd) AS min_cogs_usd,
  AVG(ppp.total_cogs_usd) AS avg_cogs_usd
FROM print_pricing_sizes ps
LEFT JOIN print_product_pricing ppp ON ps.size_code = ppp.size_code
  AND ppp.is_active = 1
  AND ppp.deprecated_date IS NULL
WHERE ps.is_active = 1
GROUP BY ps.size_code, size_display, ps.category
ORDER BY ps.display_order;

-- Migration complete
SELECT 'Migration 077: Comprehensive Print Pricing - COMPLETE' as status;
