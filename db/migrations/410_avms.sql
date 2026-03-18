-- Migration 410: ARC Visual Moderation System (AVMS)
-- Content moderation, IP detection, DMCA handling.

CREATE TABLE IF NOT EXISTS avms_scan_results (
  scan_id               TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  asset_id              TEXT,
  upload_path           TEXT NOT NULL,
  uploader_id           TEXT,
  nsfw_score            REAL,
  logo_score            REAL,
  character_score       REAL,
  detected_entities_json TEXT,
  perceptual_hash       TEXT,
  decision              TEXT NOT NULL DEFAULT 'pending_scan'
    CHECK(decision IN ('approved','blocked','pending_review','pending_scan')),
  decision_reason       TEXT,
  reviewed_by           TEXT,
  reviewed_at           TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_avms_scans_decision ON avms_scan_results(decision);
CREATE INDEX IF NOT EXISTS idx_avms_scans_hash ON avms_scan_results(perceptual_hash);
CREATE INDEX IF NOT EXISTS idx_avms_scans_uploader ON avms_scan_results(uploader_id);

CREATE TABLE IF NOT EXISTS avms_moderation_queue (
  queue_id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  scan_id               TEXT NOT NULL REFERENCES avms_scan_results(scan_id),
  priority              TEXT NOT NULL DEFAULT 'medium'
    CHECK(priority IN ('low','medium','high','critical')),
  status                TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','in_review','resolved')),
  moderator_decision    TEXT
    CHECK(moderator_decision IN ('approve','reject','escalate')),
  moderator_notes       TEXT,
  resolved_at           TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_avms_queue_status ON avms_moderation_queue(status);
CREATE INDEX IF NOT EXISTS idx_avms_queue_priority ON avms_moderation_queue(priority);

CREATE TABLE IF NOT EXISTS avms_ip_reference (
  reference_id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  entity_name           TEXT NOT NULL,
  entity_type           TEXT NOT NULL
    CHECK(entity_type IN ('character','logo','brand')),
  rights_holder         TEXT,
  embedding_vector      TEXT,
  status                TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','disabled')),
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_avms_ip_type ON avms_ip_reference(entity_type);
CREATE INDEX IF NOT EXISTS idx_avms_ip_status ON avms_ip_reference(status);

CREATE TABLE IF NOT EXISTS avms_dmca_complaints (
  complaint_id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  complainant_name      TEXT NOT NULL,
  complainant_email     TEXT,
  asset_id              TEXT,
  scan_id               TEXT,
  description           TEXT NOT NULL,
  status                TEXT NOT NULL DEFAULT 'received'
    CHECK(status IN ('received','investigating','upheld','dismissed')),
  resolved_at           TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_avms_dmca_status ON avms_dmca_complaints(status);

-- Seed: Known IP references
INSERT OR IGNORE INTO avms_ip_reference (reference_id, entity_name, entity_type, rights_holder, status) VALUES
  ('ip_mickey_mouse', 'Mickey Mouse', 'character', 'Disney', 'active'),
  ('ip_batman', 'Batman', 'character', 'DC Comics', 'active'),
  ('ip_spiderman', 'Spider-Man', 'character', 'Marvel/Disney', 'active'),
  ('ip_pikachu', 'Pikachu', 'character', 'Nintendo/Pokemon Company', 'active'),
  ('ip_darth_vader', 'Darth Vader', 'character', 'Lucasfilm/Disney', 'active'),
  ('ip_nike_swoosh', 'Nike Swoosh', 'logo', 'Nike', 'active'),
  ('ip_apple_logo', 'Apple Logo', 'logo', 'Apple Inc', 'active'),
  ('ip_mcdonalds', 'Golden Arches', 'logo', 'McDonalds', 'active'),
  ('ip_marvel', 'Marvel Logo', 'brand', 'Marvel/Disney', 'active'),
  ('ip_star_wars', 'Star Wars Logo', 'brand', 'Lucasfilm/Disney', 'active');
