-- Migration 412: AVE Authorship Verification + GAR Global Artwork Registry

-- ── Authorship Certificates ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ave_authorship_certificates (
  certificate_id    TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  artwork_id        TEXT NOT NULL,
  artist_id         TEXT NOT NULL,
  fingerprint_hash  TEXT NOT NULL,
  file_checksum     TEXT,
  signature         TEXT NOT NULL,
  signing_key_id    TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','revoked','superseded')),
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_ave_certs_artwork ON ave_authorship_certificates(artwork_id);
CREATE INDEX IF NOT EXISTS idx_ave_certs_artist ON ave_authorship_certificates(artist_id);
CREATE INDEX IF NOT EXISTS idx_ave_certs_status ON ave_authorship_certificates(status);

-- ── Provenance Ledger (append-only) ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS ave_provenance_ledger (
  ledger_id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  artwork_id        TEXT NOT NULL,
  event_type        TEXT NOT NULL
    CHECK(event_type IN ('creation','transfer','license_grant','license_revoke','certificate_issue','verification')),
  from_entity       TEXT,
  to_entity         TEXT,
  transaction_hash  TEXT,
  metadata_json     TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_ave_ledger_artwork ON ave_provenance_ledger(artwork_id);
CREATE INDEX IF NOT EXISTS idx_ave_ledger_type ON ave_provenance_ledger(event_type);
CREATE INDEX IF NOT EXISTS idx_ave_ledger_created ON ave_provenance_ledger(created_at);

-- ── Global Artwork Registry ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gar_artwork_registry (
  registry_id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  artwork_id            TEXT NOT NULL UNIQUE,
  artist_id             TEXT NOT NULL,
  certificate_id        TEXT,
  fingerprint_hash      TEXT,
  title                 TEXT,
  medium                TEXT,
  current_owner_id      TEXT,
  registration_status   TEXT NOT NULL DEFAULT 'registered'
    CHECK(registration_status IN ('registered','verified','disputed','revoked')),
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gar_artist ON gar_artwork_registry(artist_id);
CREATE INDEX IF NOT EXISTS idx_gar_owner ON gar_artwork_registry(current_owner_id);
CREATE INDEX IF NOT EXISTS idx_gar_status ON gar_artwork_registry(registration_status);
CREATE INDEX IF NOT EXISTS idx_gar_fingerprint ON gar_artwork_registry(fingerprint_hash);
