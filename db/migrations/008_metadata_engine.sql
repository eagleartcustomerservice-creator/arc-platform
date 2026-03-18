-- Migration 008: Metadata engine and ARC-META integration
-- Sprint 2: Rich metadata management with provenance tracking

-- Extended metadata beyond core master_assets fields
CREATE TABLE IF NOT EXISTS asset_metadata (
  metadata_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  metadata_type TEXT NOT NULL CHECK(metadata_type IN ('descriptive','technical','rights','provenance')),
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  value_type TEXT NOT NULL CHECK(value_type IN ('string','number','date','json')),
  source TEXT, -- Who/what added this metadata (person_id, 'ai', 'import', etc.)
  confidence REAL, -- 0-1 for AI-derived metadata
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_asset_metadata_master ON asset_metadata(master_id);
CREATE INDEX IF NOT EXISTS idx_asset_metadata_type ON asset_metadata(metadata_type);
CREATE INDEX IF NOT EXISTS idx_asset_metadata_key ON asset_metadata(key);

-- ARC-META document storage (canonical metadata envelopes)
CREATE TABLE IF NOT EXISTS arc_meta_documents (
  document_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT 'v1',
  content_json TEXT NOT NULL, -- Full ARC-META envelope
  content_digest TEXT NOT NULL, -- SHA-256 canonical hash
  payload_digest TEXT, -- SHA-256 of payload subtree
  signature TEXT, -- Cryptographic signature (optional)
  signed BOOLEAN DEFAULT 0,
  published_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_arc_meta_master ON arc_meta_documents(master_id);
CREATE INDEX IF NOT EXISTS idx_arc_meta_digest ON arc_meta_documents(content_digest);
CREATE INDEX IF NOT EXISTS idx_arc_meta_version ON arc_meta_documents(version);

-- Provenance chain (event history aligned with event spine)
CREATE TABLE IF NOT EXISTS provenance_events (
  event_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('creation','transfer','exhibition','publication','restoration','sale','acquisition','loan')),
  event_date TEXT NOT NULL, -- When the event occurred in real world
  location TEXT, -- Physical location (museum, gallery, studio)
  parties_involved TEXT, -- JSON array of person_ids
  documentation TEXT, -- Supporting evidence, references
  recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
  recorded_by TEXT, -- person_id who recorded this event
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_provenance_master ON provenance_events(master_id);
CREATE INDEX IF NOT EXISTS idx_provenance_type ON provenance_events(event_type);
CREATE INDEX IF NOT EXISTS idx_provenance_date ON provenance_events(event_date);
