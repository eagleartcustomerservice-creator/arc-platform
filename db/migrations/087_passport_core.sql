-- Migration 087: Passport Core
-- Provenance Passport v1 — core tables: signer_keys, passports, passport_versions,
-- rights_policies, rights_policy_versions, rights_snapshots

-- ── Signer Keys ────────────────────────────────────────────────────────────
-- Registered public keys used to verify passport signatures.
CREATE TABLE IF NOT EXISTS signer_keys (
  key_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  org_id     TEXT NOT NULL,
  kid        TEXT NOT NULL UNIQUE,           -- e.g. "arc-prod-ed25519-1"
  alg        TEXT NOT NULL CHECK(alg IN ('ed25519','secp256k1','p256')),
  public_key TEXT NOT NULL,                  -- base64url-encoded public key
  status     TEXT NOT NULL DEFAULT 'active'
               CHECK(status IN ('active','retired','revoked')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  retired_at TEXT
);

-- ── Passports ─────────────────────────────────────────────────────────────
-- One passport per master asset (UNIQUE constraint on master_asset_id).
CREATE TABLE IF NOT EXISTS passports (
  passport_id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  master_asset_id    TEXT NOT NULL REFERENCES master_assets(master_id),
  issuer_org_id      TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'valid'
                       CHECK(status IN ('valid','superseded','revoked','disputed')),
  current_version_id TEXT,                   -- FK to passport_versions (set after first version)
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_passports_master ON passports(master_asset_id);
CREATE INDEX        IF NOT EXISTS idx_passports_status ON passports(status);

-- ── Passport Versions ──────────────────────────────────────────────────────
-- Immutable append-only version history for each passport.
CREATE TABLE IF NOT EXISTS passport_versions (
  version_id    TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  passport_id   TEXT NOT NULL REFERENCES passports(passport_id),
  version       INTEGER NOT NULL DEFAULT 1,
  passport_json TEXT NOT NULL CHECK(json_valid(passport_json)),
  passport_hash TEXT NOT NULL,               -- sha256(JCS(full_passport_json)) hex
  signed_at     TEXT NOT NULL DEFAULT (datetime('now')),
  signer_key_id TEXT NOT NULL REFERENCES signer_keys(key_id),
  reason_code   TEXT CHECK(reason_code IN ('initial','update','correction','supersede','revoke')),
  UNIQUE(passport_id, version)
);
CREATE INDEX IF NOT EXISTS idx_passport_versions_passport ON passport_versions(passport_id, version DESC);

-- ── Rights Policies ────────────────────────────────────────────────────────
-- One active policy per master asset (UNIQUE constraint).
CREATE TABLE IF NOT EXISTS rights_policies (
  policy_id       TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  master_asset_id TEXT NOT NULL REFERENCES master_assets(master_id),
  status          TEXT NOT NULL DEFAULT 'active'
                    CHECK(status IN ('active','draft','archived')),
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_rights_policies_master
  ON rights_policies(master_asset_id) WHERE status = 'active';

-- ── Rights Policy Versions ─────────────────────────────────────────────────
-- Immutable version history for each rights policy.
CREATE TABLE IF NOT EXISTS rights_policy_versions (
  rpv_id      TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  policy_id   TEXT NOT NULL REFERENCES rights_policies(policy_id),
  version     INTEGER NOT NULL DEFAULT 1,
  policy_json TEXT NOT NULL CHECK(json_valid(policy_json)),
  policy_hash TEXT NOT NULL,                 -- sha256(JCS(policy_json)) hex
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  created_by  TEXT,
  UNIQUE(policy_id, version)
);
CREATE INDEX IF NOT EXISTS idx_rpv_policy ON rights_policy_versions(policy_id, version DESC);

-- ── Rights Snapshots ───────────────────────────────────────────────────────
-- Point-in-time evaluated rights_now artifacts cached per passport.
CREATE TABLE IF NOT EXISTS rights_snapshots (
  snapshot_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  passport_id     TEXT NOT NULL REFERENCES passports(passport_id),
  computed_at     TEXT NOT NULL DEFAULT (datetime('now')),
  rights_now_json TEXT NOT NULL CHECK(json_valid(rights_now_json)),
  rights_now_hash TEXT NOT NULL              -- sha256(JCS(rights_now_json)) hex
);
CREATE INDEX IF NOT EXISTS idx_rights_snapshots_passport
  ON rights_snapshots(passport_id, computed_at DESC);
