-- Pricing Papers Migration
-- Stores versioned pricing documentation with SKU definitions

CREATE TABLE IF NOT EXISTS pricing_papers (
  paper_id TEXT PRIMARY KEY,
  version TEXT NOT NULL UNIQUE,
  effective_date TEXT NOT NULL,
  deprecated_date TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  sku_definitions TEXT NOT NULL, -- JSON array of ProductSKU objects
  tier_multipliers TEXT NOT NULL, -- JSON object with tier multipliers
  certification_fees TEXT NOT NULL, -- JSON object with certification fees
  shipping_rates TEXT NOT NULL, -- JSON object with shipping rates
  terms_and_conditions TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT NOT NULL,
  approved_by TEXT,
  approved_at TEXT,
  CHECK (json_valid(sku_definitions) = 1),
  CHECK (json_valid(tier_multipliers) = 1),
  CHECK (json_valid(certification_fees) = 1),
  CHECK (json_valid(shipping_rates) = 1)
);

-- Index for querying active pricing papers
CREATE INDEX IF NOT EXISTS idx_pricing_papers_effective
  ON pricing_papers(effective_date, deprecated_date);

-- Index for version lookups
CREATE INDEX IF NOT EXISTS idx_pricing_papers_version
  ON pricing_papers(version);

-- ============================================================================
-- Quote Requests
-- ============================================================================

CREATE TABLE IF NOT EXISTS quote_requests (
  request_id TEXT PRIMARY KEY,
  customer_person_id TEXT NOT NULL,
  artwork_id TEXT,
  sku TEXT NOT NULL, -- JSON object of ProductSKU
  quantity INTEGER NOT NULL DEFAULT 1,
  modifiers TEXT, -- JSON object of PricingModifiers
  shipping_region TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (customer_person_id) REFERENCES people(person_id),
  FOREIGN KEY (artwork_id) REFERENCES master_assets(master_asset_id),
  CHECK (json_valid(sku) = 1),
  CHECK (modifiers IS NULL OR json_valid(modifiers) = 1),
  CHECK (quantity > 0)
);

CREATE INDEX IF NOT EXISTS idx_quote_requests_customer
  ON quote_requests(customer_person_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_quote_requests_artwork
  ON quote_requests(artwork_id, created_at DESC);

-- ============================================================================
-- Quotes
-- ============================================================================

CREATE TABLE IF NOT EXISTS quotes (
  quote_id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  pricing_paper_version TEXT NOT NULL,
  calculated_price TEXT NOT NULL, -- JSON object of CalculatedPrice
  quantity INTEGER NOT NULL DEFAULT 1,
  line_total_usd REAL NOT NULL,
  shipping_usd REAL NOT NULL DEFAULT 0,
  tax_usd REAL NOT NULL DEFAULT 0,
  grand_total_usd REAL NOT NULL,
  valid_until TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT NOT NULL,
  accepted INTEGER NOT NULL DEFAULT 0,
  accepted_at TEXT,
  FOREIGN KEY (request_id) REFERENCES quote_requests(request_id),
  FOREIGN KEY (pricing_paper_version) REFERENCES pricing_papers(version),
  CHECK (json_valid(calculated_price) = 1),
  CHECK (quantity > 0),
  CHECK (line_total_usd >= 0),
  CHECK (shipping_usd >= 0),
  CHECK (tax_usd >= 0),
  CHECK (grand_total_usd >= 0),
  CHECK (accepted IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_quotes_request
  ON quotes(request_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_quotes_version
  ON quotes(pricing_paper_version);

CREATE INDEX IF NOT EXISTS idx_quotes_accepted
  ON quotes(accepted, created_at DESC);

-- ============================================================================
-- Seed Initial Pricing Paper (v1.0.0)
-- ============================================================================

INSERT OR IGNORE INTO pricing_papers (
  paper_id,
  version,
  effective_date,
  deprecated_date,
  title,
  description,
  sku_definitions,
  tier_multipliers,
  certification_fees,
  shipping_rates,
  terms_and_conditions,
  created_by,
  approved_by,
  approved_at
) VALUES (
  'pricing_paper_v1',
  '1.0.0',
  '2026-01-01T00:00:00Z',
  NULL,
  'Eagle Fine Arts Standard Pricing - 2026',
  'Comprehensive pricing for all product categories including canvas prints, metal prints, framed prints, paper prints, digital tokens, and licensing.',
  json('[
    {
      "category": "canvas_print",
      "size": "16x20",
      "finish": "satin",
      "wrap": "gallery_wrap",
      "depth": "1.5_inch",
      "mounting": "wire_hanger",
      "base_price_usd": 299.00,
      "production_cost_usd": 75.00
    },
    {
      "category": "metal_print",
      "size": "16x20",
      "finish": "glossy",
      "mounting": "float_mount",
      "base_price_usd": 349.00,
      "production_cost_usd": 85.00
    },
    {
      "category": "framed_print",
      "size": "16x20",
      "paper_type": "fine_art_paper",
      "frame_material": "wood",
      "frame_color": "black",
      "mat_included": true,
      "mat_color": "white",
      "glazing": "museum_glass",
      "base_price_usd": 399.00,
      "production_cost_usd": 95.00
    },
    {
      "category": "paper_print",
      "size": "16x20",
      "paper_type": "fine_art_matte",
      "border": "white_border",
      "signature": "artist_signed",
      "base_price_usd": 149.00,
      "production_cost_usd": 25.00
    },
    {
      "category": "digital_token",
      "edition_type": "limited",
      "edition_size": 100,
      "resolution": "8k",
      "file_format": "png",
      "blockchain": "ethereum",
      "royalty_percentage": 10,
      "base_price_usd": 500.00,
      "minting_cost_usd": 50.00
    },
    {
      "category": "licensing",
      "license_type": "commercial_digital",
      "usage_scope": "unlimited_projects",
      "duration": "1_year",
      "exclusivity": "non_exclusive",
      "territory": "worldwide",
      "base_price_usd": 1200.00
    }
  ]'),
  json('{
    "emerging": 1.0,
    "established": 1.3,
    "renowned": 1.7,
    "master": 2.5
  }'),
  json('{
    "none": 0,
    "basic": 25,
    "premium": 75,
    "museum_grade": 200
  }'),
  json('{
    "regions": [
      {
        "region": "usa_domestic",
        "canvas_print": 15.00,
        "metal_print": 20.00,
        "framed_print": 25.00,
        "paper_print": 8.00
      },
      {
        "region": "canada",
        "canvas_print": 25.00,
        "metal_print": 30.00,
        "framed_print": 35.00,
        "paper_print": 12.00
      },
      {
        "region": "international_standard",
        "canvas_print": 45.00,
        "metal_print": 55.00,
        "framed_print": 65.00,
        "paper_print": 18.00
      },
      {
        "region": "international_express",
        "canvas_print": 85.00,
        "metal_print": 95.00,
        "framed_print": 105.00,
        "paper_print": 28.00
      }
    ]
  }'),
  'All prices are in USD. Prices include production and handling but exclude shipping, taxes, and duties. Custom work and rush orders subject to additional fees. Bulk discounts available for quantities of 5+. Artist tier pricing adjustments applied automatically. Quotes valid for 30 days unless otherwise specified. Payment due upon order acceptance. See full terms at eaglefineart.com/terms.',
  'system',
  'system',
  datetime('now')
);
