-- ═══════════════════════════════════════════════════════════════
-- Migration 097: Trust Gate + Derivative Factory + Rights Ledger Lite
--
-- Creates the enforcement chain:
--   Asset → Provenance Classification → Rights Grant → Derivative Recipe
--   → Deterministic Render → SKU/Listing → Order → Eagle Print → Audit
--
-- Tables:
--   1. arc_asset_provenance       – provenance class per master asset
--   2. arc_chroma_capture_sessions – Chroma capture session tracking
--   3. arc_artist_verifications   – artist verification proof
--   4. arc_derivative_recipes     – deterministic, versioned recipe specs
--   5. arc_derivatives            – generated derivative artifacts (hash chain)
--   6. arc_derivative_entitlements – what each derivative is allowed to do
--   7. arc_rights_grants          – per-asset rights enforcement
-- ═══════════════════════════════════════════════════════════════

-- ── 1. arc_asset_provenance ──────────────────────────────────────
-- One provenance record per master asset.
-- Classifies the trust level of the asset based on evidence.

CREATE TABLE IF NOT EXISTS arc_asset_provenance (
  provenance_id       TEXT PRIMARY KEY,
  master_asset_id     TEXT NOT NULL,
  provenance_class    TEXT NOT NULL CHECK(provenance_class IN ('CHROMA_CAPTURED', 'ARTIST_VERIFIED', 'UNVERIFIED')),
  evidence_type       TEXT NOT NULL CHECK(evidence_type IN ('CAPTURE_SESSION', 'ARTIST_KYC', 'MANUAL_ADMIN')),
  evidence_id         TEXT,
  badge_codes         TEXT DEFAULT '[]',
  cert_signed_at      TEXT,
  cert_signer_key_id  TEXT,
  assigned_by         TEXT NOT NULL,
  assigned_at         TEXT NOT NULL DEFAULT (datetime('now')),
  notes               TEXT,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (master_asset_id) REFERENCES master_assets(master_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_arc_asset_provenance_master
  ON arc_asset_provenance(master_asset_id);

-- ── 2. arc_chroma_capture_sessions ───────────────────────────────
-- Traceability for Optical Precision capture.
-- Links a capture session to a master asset with operator + equipment context.

CREATE TABLE IF NOT EXISTS arc_chroma_capture_sessions (
  capture_session_id      TEXT PRIMARY KEY,
  master_asset_id         TEXT,
  operator_person_id      TEXT NOT NULL,
  session_type            TEXT NOT NULL CHECK(session_type IN ('full_capture', 're_capture', 'calibration_only')),
  status                  TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'capturing', 'processing', 'completed', 'failed')),
  equipment_manifest_json TEXT,
  calibration_profile_id  TEXT,
  started_at              TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at            TEXT,
  notes                   TEXT,
  created_at              TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at              TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (master_asset_id) REFERENCES master_assets(master_id)
);

CREATE INDEX IF NOT EXISTS idx_arc_chroma_sessions_master
  ON arc_chroma_capture_sessions(master_asset_id);

-- ── 3. arc_artist_verifications ──────────────────────────────────
-- Artist identity verification proof.
-- Used as evidence for ARTIST_VERIFIED provenance class.

CREATE TABLE IF NOT EXISTS arc_artist_verifications (
  verification_id      TEXT PRIMARY KEY,
  artist_person_id     TEXT NOT NULL,
  verification_method  TEXT NOT NULL CHECK(verification_method IN ('kyc_identity', 'portfolio_review', 'in_person', 'institutional_voucher')),
  verification_level   TEXT NOT NULL CHECK(verification_level IN ('basic', 'standard', 'enhanced')),
  status               TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected', 'expired')),
  reviewer_person_id   TEXT,
  reviewed_at          TEXT,
  evidence_json        TEXT,
  expires_at           TEXT,
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at           TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_arc_artist_verifications_artist
  ON arc_artist_verifications(artist_person_id);

CREATE INDEX IF NOT EXISTS idx_arc_artist_verifications_status
  ON arc_artist_verifications(artist_person_id, status);

-- ── 4. arc_derivative_recipes ────────────────────────────────────
-- Deterministic, versioned recipe specifications.
-- Same master + same recipe = same output hash. Always.

CREATE TABLE IF NOT EXISTS arc_derivative_recipes (
  recipe_id           TEXT PRIMARY KEY,
  recipe_name         TEXT NOT NULL,
  recipe_version      INTEGER NOT NULL DEFAULT 1,
  recipe_spec_json    TEXT NOT NULL CHECK(json_valid(recipe_spec_json)),
  recipe_hash_sha256  TEXT NOT NULL,
  output_type         TEXT NOT NULL CHECK(output_type IN ('print', 'web', 'thumbnail', 'analysis')),
  media_family        TEXT,
  status              TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'approved', 'deprecated')),
  approved_by         TEXT,
  approved_at         TEXT,
  created_by          TEXT NOT NULL,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(recipe_name, recipe_version)
);

CREATE INDEX IF NOT EXISTS idx_arc_recipes_status
  ON arc_derivative_recipes(status);

-- ── 5. arc_derivatives ───────────────────────────────────────────
-- Generated derivative artifacts with full hash chain.
-- master_sha256 + recipe_hash_sha256 → output_sha256

CREATE TABLE IF NOT EXISTS arc_derivatives (
  derivative_id       TEXT PRIMARY KEY,
  master_asset_id     TEXT NOT NULL,
  recipe_id           TEXT NOT NULL,
  render_spec_id      TEXT,
  master_sha256       TEXT NOT NULL,
  recipe_hash_sha256  TEXT NOT NULL,
  output_sha256       TEXT NOT NULL,
  output_file_path    TEXT,
  output_px_width     INTEGER,
  output_px_height    INTEGER,
  output_file_size_bytes INTEGER,
  generator_version   TEXT NOT NULL,
  provenance_class    TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'rendering', 'complete', 'failed')),
  error_message       TEXT,
  rendered_at         TEXT,
  created_by          TEXT,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (master_asset_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (recipe_id) REFERENCES arc_derivative_recipes(recipe_id)
);

CREATE INDEX IF NOT EXISTS idx_arc_derivatives_master
  ON arc_derivatives(master_asset_id);

CREATE INDEX IF NOT EXISTS idx_arc_derivatives_recipe
  ON arc_derivatives(recipe_id);

CREATE INDEX IF NOT EXISTS idx_arc_derivatives_output_hash
  ON arc_derivatives(output_sha256);

-- ── 6. arc_derivative_entitlements ───────────────────────────────
-- What each derivative is allowed to do.
-- Entitlements are attached at generation time based on provenance class.

CREATE TABLE IF NOT EXISTS arc_derivative_entitlements (
  entitlement_id    TEXT PRIMARY KEY,
  derivative_id     TEXT NOT NULL,
  entitlement_type  TEXT NOT NULL CHECK(entitlement_type IN ('PRINT', 'LICENSE', 'MINT', 'PREVIEW_ONLY')),
  granted_at        TEXT NOT NULL DEFAULT (datetime('now')),
  granted_by        TEXT,
  revoked_at        TEXT,
  notes             TEXT,
  FOREIGN KEY (derivative_id) REFERENCES arc_derivatives(derivative_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_arc_entitlements_derivative
  ON arc_derivative_entitlements(derivative_id);

CREATE INDEX IF NOT EXISTS idx_arc_entitlements_type
  ON arc_derivative_entitlements(derivative_id, entitlement_type);

-- ── 7. arc_rights_grants ─────────────────────────────────────────
-- Per-asset rights enforcement.
-- Simple, direct enforcement: does this asset have a PRINT/LICENSE/MINT
-- grant that is currently active?

CREATE TABLE IF NOT EXISTS arc_rights_grants (
  grant_id            TEXT PRIMARY KEY,
  master_asset_id     TEXT NOT NULL,
  right_type          TEXT NOT NULL CHECK(right_type IN ('PRINT', 'LICENSE', 'MINT')),
  grantee_type        TEXT NOT NULL CHECK(grantee_type IN ('platform', 'person', 'institution', 'partner')),
  grantee_id          TEXT,
  territory           TEXT NOT NULL DEFAULT 'WORLDWIDE',
  max_editions        INTEGER,
  editions_used       INTEGER NOT NULL DEFAULT 0,
  valid_from          TEXT NOT NULL DEFAULT (datetime('now')),
  valid_until         TEXT,
  status              TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'expired', 'revoked', 'exhausted')),
  granted_by          TEXT NOT NULL,
  granted_at          TEXT NOT NULL DEFAULT (datetime('now')),
  revoked_at          TEXT,
  revocation_reason   TEXT,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (master_asset_id) REFERENCES master_assets(master_id)
);

CREATE INDEX IF NOT EXISTS idx_arc_rights_grants_asset_status
  ON arc_rights_grants(master_asset_id, status);

CREATE INDEX IF NOT EXISTS idx_arc_rights_grants_grantee
  ON arc_rights_grants(grantee_type, grantee_id);

CREATE INDEX IF NOT EXISTS idx_arc_rights_grants_type
  ON arc_rights_grants(master_asset_id, right_type, status);
