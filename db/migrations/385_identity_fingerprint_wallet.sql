-- Migration 385: Multi-Layer Fingerprint Stack + Artist Identity + Ownership Wallet
-- Phase 6 of ARC platform evolution

-- ═══════════════════════════════════════════════════════════════════════════════
-- 1. FINGERPRINT STACK — extend asset_fingerprints + multi-layer storage
-- ═══════════════════════════════════════════════════════════════════════════════

ALTER TABLE asset_fingerprints ADD COLUMN spectral_hash TEXT;
ALTER TABLE asset_fingerprints ADD COLUMN texture_hash TEXT;
ALTER TABLE asset_fingerprints ADD COLUMN composite_sig TEXT;

CREATE TABLE IF NOT EXISTS fingerprint_layers (
  layer_id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  fingerprint_id  TEXT NOT NULL REFERENCES asset_fingerprints(fingerprint_id),
  layer_type      TEXT NOT NULL CHECK (layer_type IN (
    'pixel_hash','spectral_signature','texture_topology','ai_embedding','composite')),
  model_name      TEXT,
  model_version   TEXT,
  hash_value      TEXT,
  vector_json     TEXT,
  vector_dim      INTEGER,
  confidence      REAL CHECK (confidence >= 0 AND confidence <= 1),
  metadata_json   TEXT DEFAULT '{}',
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(fingerprint_id, layer_type, model_name)
);

CREATE INDEX IF NOT EXISTS idx_fingerprint_layers_fp ON fingerprint_layers(fingerprint_id);
CREATE INDEX IF NOT EXISTS idx_fingerprint_layers_type ON fingerprint_layers(layer_type);
CREATE INDEX IF NOT EXISTS idx_fingerprint_layers_hash ON fingerprint_layers(hash_value);

-- ═══════════════════════════════════════════════════════════════════════════════
-- 2. ARTIST IDENTITY — verification, credentials, endorsements
-- ═══════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS artist_identity_verifications (
  verification_id    TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  person_id          TEXT NOT NULL REFERENCES people(person_id),
  verification_method TEXT NOT NULL CHECK (verification_method IN (
    'portfolio_review','institutional_endorsement','exhibition_history',
    'gallery_representation','peer_attestation','document_verification')),
  status             TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
    'pending','in_review','approved','rejected','expired','revoked')),
  confidence_score   INTEGER CHECK (confidence_score >= 0 AND confidence_score <= 100),
  verifier_person_id TEXT,
  verifier_notes     TEXT,
  evidence_json      TEXT DEFAULT '{}',
  expires_at         TEXT,
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_artist_identity_verifications_person ON artist_identity_verifications(person_id);
CREATE INDEX IF NOT EXISTS idx_artist_identity_verifications_status ON artist_identity_verifications(status);

CREATE TABLE IF NOT EXISTS artist_credentials (
  credential_id      TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  person_id          TEXT NOT NULL REFERENCES people(person_id),
  credential_type    TEXT NOT NULL CHECK (credential_type IN (
    'education','gallery_representation','award',
    'exhibition','publication','collection','residency','commission')),
  title              TEXT NOT NULL,
  institution        TEXT,
  description        TEXT,
  date_from          TEXT,
  date_to            TEXT,
  evidence_url       TEXT,
  evidence_json      TEXT DEFAULT '{}',
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN (
    'unverified','pending','verified','rejected')),
  verified_by        TEXT,
  verified_at        TEXT,
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_artist_credentials_person ON artist_credentials(person_id);
CREATE INDEX IF NOT EXISTS idx_artist_credentials_type ON artist_credentials(credential_type);

CREATE TABLE IF NOT EXISTS artist_endorsements (
  endorsement_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  person_id          TEXT NOT NULL REFERENCES people(person_id),
  endorser_person_id TEXT REFERENCES people(person_id),
  endorser_type      TEXT NOT NULL CHECK (endorser_type IN (
    'museum','gallery','artist','curator','institution','collector')),
  endorser_name      TEXT,
  endorser_institution TEXT,
  endorsement_text   TEXT,
  weight             REAL NOT NULL DEFAULT 1.0 CHECK (weight >= 0 AND weight <= 10),
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN (
    'pending','verified','rejected','revoked')),
  verified_by        TEXT,
  verified_at        TEXT,
  created_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_artist_endorsements_person ON artist_endorsements(person_id);
CREATE INDEX IF NOT EXISTS idx_artist_endorsements_status ON artist_endorsements(verification_status);

CREATE TABLE IF NOT EXISTS artist_identity_audit_log (
  audit_id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  person_id          TEXT NOT NULL,
  action             TEXT NOT NULL CHECK (action IN (
    'verification_initiated','verification_approved','verification_rejected',
    'verification_expired','verification_revoked',
    'credential_added','credential_verified','credential_rejected',
    'endorsement_submitted','endorsement_verified','endorsement_rejected','endorsement_revoked',
    'identity_score_computed')),
  entity_type        TEXT,
  entity_id          TEXT,
  actor_person_id    TEXT,
  details_json       TEXT DEFAULT '{}',
  created_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_artist_identity_audit_person ON artist_identity_audit_log(person_id);

-- ═══════════════════════════════════════════════════════════════════════════════
-- 3. OWNERSHIP WALLET — unified wallet, holdings, transactions
-- ═══════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS ownership_wallets (
  wallet_id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  person_id          TEXT NOT NULL UNIQUE REFERENCES people(person_id),
  wallet_type        TEXT NOT NULL DEFAULT 'custodial' CHECK (wallet_type IN (
    'custodial','external','multisig')),
  external_address   TEXT,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN (
    'unverified','pending','verified','revoked')),
  metadata_json      TEXT DEFAULT '{}',
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ownership_wallets_person ON ownership_wallets(person_id);

CREATE TABLE IF NOT EXISTS wallet_holdings (
  holding_id   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  wallet_id    TEXT NOT NULL REFERENCES ownership_wallets(wallet_id),
  master_id    TEXT NOT NULL REFERENCES master_assets(master_id),
  holding_type TEXT NOT NULL CHECK (holding_type IN (
    'full_ownership','fractional','licensed')),
  quantity     INTEGER NOT NULL DEFAULT 1,
  fractional_pct REAL,
  acquired_at  TEXT NOT NULL DEFAULT (datetime('now')),
  source_ref   TEXT,
  metadata_json TEXT DEFAULT '{}',
  UNIQUE(wallet_id, master_id, holding_type)
);

CREATE INDEX IF NOT EXISTS idx_wallet_holdings_wallet ON wallet_holdings(wallet_id);
CREATE INDEX IF NOT EXISTS idx_wallet_holdings_master ON wallet_holdings(master_id);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  transaction_id       TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  wallet_id            TEXT NOT NULL REFERENCES ownership_wallets(wallet_id),
  counterparty_wallet_id TEXT,
  master_id            TEXT,
  transaction_type     TEXT NOT NULL CHECK (transaction_type IN (
    'acquisition','transfer','sale',
    'license_grant','license_revoke',
    'fractionalization','dividend','royalty')),
  amount_usd           REAL,
  quantity             INTEGER,
  metadata_json        TEXT DEFAULT '{}',
  created_at           TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_wallet_transactions_wallet ON wallet_transactions(wallet_id);
CREATE INDEX IF NOT EXISTS idx_wallet_transactions_type ON wallet_transactions(transaction_type);

CREATE TABLE IF NOT EXISTS wallet_activity_log (
  activity_id    TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  wallet_id      TEXT NOT NULL,
  action         TEXT NOT NULL CHECK (action IN (
    'wallet_created','wallet_updated','wallet_verified',
    'holding_added','holding_removed','holding_synced',
    'transfer_sent','transfer_received',
    'transaction_recorded')),
  entity_type    TEXT,
  entity_id      TEXT,
  actor_person_id TEXT,
  details_json   TEXT DEFAULT '{}',
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_wallet_activity_wallet ON wallet_activity_log(wallet_id);
