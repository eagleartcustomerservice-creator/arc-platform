-- ─────────────────────────────────────────────────────────────────
-- 199  ICC Profile Governance Columns
--
--      Migration 172 created efos_icc_profiles with the operational
--      schema (file-based, active/deprecated). Migration 198's
--      CREATE TABLE IF NOT EXISTS version is a no-op since 172 wins.
--
--      This migration adds the governance columns needed for the
--      ICC Registry approval workflow, device binding metadata,
--      and content-addressed storage.
-- ─────────────────────────────────────────────────────────────────

-- ── Device Binding Metadata ──────────────────────────────────────

ALTER TABLE efos_icc_profiles ADD COLUMN printer_family TEXT;
ALTER TABLE efos_icc_profiles ADD COLUMN ink_set        TEXT;
ALTER TABLE efos_icc_profiles ADD COLUMN media_sku      TEXT;
ALTER TABLE efos_icc_profiles ADD COLUMN mode_key       TEXT;

-- ── Provenance ───────────────────────────────────────────────────

ALTER TABLE efos_icc_profiles ADD COLUMN source_kind TEXT NOT NULL DEFAULT 'builtin';
-- CHECK(source_kind IN ('builtin','uploaded','vendor','measurement'))

-- ── Approval Workflow ────────────────────────────────────────────

ALTER TABLE efos_icc_profiles ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved';
-- CHECK(approval_status IN ('pending','approved','disabled'))
-- Migration 172 has `status` with CHECK ('active','deprecated').
-- We add approval_status as the governance lifecycle column.
-- active + approved = usable; deprecated or disabled = blocked.

ALTER TABLE efos_icc_profiles ADD COLUMN approved_by TEXT;
ALTER TABLE efos_icc_profiles ADD COLUMN approved_at TEXT;

-- ── Content-addressed storage (base64 optional) ─────────────────

ALTER TABLE efos_icc_profiles ADD COLUMN profile_data_b64 TEXT;

-- ── Indexes for Governance Queries ───────────────────────────────

CREATE INDEX IF NOT EXISTS idx_icc_profiles_approval
  ON efos_icc_profiles(approval_status);

CREATE INDEX IF NOT EXISTS idx_icc_profiles_device_binding
  ON efos_icc_profiles(printer_family, media_sku, mode_key);

-- Deferred from 198 — requires printer_family / media_sku (added above)
CREATE INDEX IF NOT EXISTS idx_efos_icc_printer
  ON efos_icc_profiles(printer_family, media_sku);

-- ── ICC Bundle Items (junction table) ────────────────────────────
-- Migration 198 created efos_icc_bundles with profile_ids_json.
-- This adds a proper junction table for relational queries.

CREATE TABLE IF NOT EXISTS efos_icc_bundle_items (
  bundle_id       TEXT NOT NULL,
  profile_id      TEXT NOT NULL,
  sort_order      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bundle_id, profile_id)
);

CREATE INDEX IF NOT EXISTS idx_icc_bundle_items_bundle
  ON efos_icc_bundle_items(bundle_id);
