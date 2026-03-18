PRAGMA foreign_keys = ON;

-- Extend master_assets with certification and capture metadata
ALTER TABLE master_assets ADD COLUMN asset_id TEXT; -- URI for the asset
ALTER TABLE master_assets ADD COLUMN asset_digest TEXT; -- SHA-256 content hash
ALTER TABLE master_assets ADD COLUMN asset_kind TEXT CHECK(asset_kind IN ('master_capture','standard_scan','digital_born','archival_restoration'));
ALTER TABLE master_assets ADD COLUMN resolution TEXT; -- e.g., "8192x5464"
ALTER TABLE master_assets ADD COLUMN capture_date TEXT;
ALTER TABLE master_assets ADD COLUMN certification_id TEXT;
ALTER TABLE master_assets ADD COLUMN color_managed BOOLEAN DEFAULT 0;
ALTER TABLE master_assets ADD COLUMN is_certified BOOLEAN DEFAULT 0;
ALTER TABLE master_assets ADD COLUMN optical_precision_level INTEGER; -- 1-5 for EFA certification levels

-- People/Identity management (artists, collectors, institutions)
CREATE TABLE IF NOT EXISTS people (
  person_id TEXT PRIMARY KEY,
  identity_type TEXT NOT NULL CHECK(identity_type IN ('artist','collector','institutional','lab_technician','curator')),
  full_name TEXT NOT NULL,
  email TEXT,
  verified BOOLEAN DEFAULT 0,
  tier TEXT CHECK(tier IN ('emerging','established','master','institutional','legendary')), -- Identity tiers from blueprint
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Tokens table (tokenization engine)
CREATE TABLE IF NOT EXISTS tokens (
  token_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  edition_type TEXT NOT NULL CHECK(edition_type IN ('open','limited','master')),
  edition_size INTEGER, -- NULL for open editions
  edition_number INTEGER, -- Specific copy number (1/100, etc.)
  scarcity_multiplier REAL DEFAULT 1.0, -- Pricing multiplier based on scarcity
  rights_tier TEXT CHECK(rights_tier IN ('personal','commercial','institutional','full_transfer')),
  status TEXT NOT NULL DEFAULT 'minted' CHECK(status IN ('minted','reserved','sold','burned','locked')),
  price_usd REAL, -- Base price in USD
  royalty_percentage REAL DEFAULT 10.0, -- Artist royalty on resale
  owner_person_id TEXT, -- Current owner
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY(owner_person_id) REFERENCES people(person_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_tokens_master ON tokens(master_id);
CREATE INDEX IF NOT EXISTS idx_tokens_owner ON tokens(owner_person_id);
CREATE INDEX IF NOT EXISTS idx_tokens_status ON tokens(status);
CREATE INDEX IF NOT EXISTS idx_tokens_edition_type ON tokens(edition_type);

-- Asset ownership history (for provenance tracking)
CREATE TABLE IF NOT EXISTS asset_ownership (
  ownership_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  owner_person_id TEXT NOT NULL,
  acquired_at TEXT NOT NULL,
  transferred_at TEXT,
  acquisition_type TEXT CHECK(acquisition_type IN ('created','purchased','gifted','inherited','institutional_acquisition')),
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY(owner_person_id) REFERENCES people(person_id) ON DELETE CASCADE
);

-- Print orders (foundation for print fulfillment network)
CREATE TABLE IF NOT EXISTS print_orders (
  order_id TEXT PRIMARY KEY,
  token_id TEXT,
  master_id TEXT,
  requester_person_id TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  print_size TEXT NOT NULL, -- e.g., "16x20", "24x36"
  paper_type TEXT NOT NULL, -- e.g., "fine_art_matte", "metallic", "canvas"
  finish TEXT CHECK(finish IN ('glossy','matte','satin')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','printed','shipped','delivered','cancelled')),
  cost_usd REAL,
  margin_usd REAL,
  fulfillment_node TEXT, -- Future: which print lab handles this
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(token_id) REFERENCES tokens(token_id) ON DELETE SET NULL,
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE SET NULL,
  FOREIGN KEY(requester_person_id) REFERENCES people(person_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_print_orders_requester ON print_orders(requester_person_id);
CREATE INDEX IF NOT EXISTS idx_print_orders_status ON print_orders(status);

-- Seed data for development
INSERT OR IGNORE INTO people(person_id, identity_type, full_name, verified, tier, created_at, updated_at)
VALUES 
  ('artist1', 'artist', 'Development Artist', 1, 'established', datetime('now'), datetime('now')),
  ('tech1', 'lab_technician', 'Lab Technician', 1, 'established', datetime('now'), datetime('now'));
