-- =============================================================================
-- 098 — Utility Schedule + Passport Composition Support
--
-- 1. arc_utility_schedules — calendar-based milestone unlocks per asset
--    (complements existing time_states T0–T3 from migration 042)
--
-- 2. ALTER arc_rights_grants — add source_contract_doc_id for contract linkage
--    (forward-compatible with Phase 3 contract_documents table)
-- =============================================================================

-- ── 1. arc_utility_schedules ──────────────────────────────────────
-- Calendar-based utility milestones per master asset.
-- Each row represents a scheduled unlock event (e.g. "print-buy opens May 1").

CREATE TABLE IF NOT EXISTS arc_utility_schedules (
  schedule_id       TEXT PRIMARY KEY,
  master_asset_id   TEXT NOT NULL,
  milestone_at      TEXT NOT NULL,
  utility_code      TEXT NOT NULL CHECK(utility_code IN (
    'PRINT_BUY', 'HIRES_VIEW', 'LICENSE_TIER_A', 'LICENSE_TIER_B',
    'COLLECTOR_PERKS', 'MINT_ELIGIBLE', 'CUSTOM'
  )),
  label             TEXT NOT NULL,
  description       TEXT,
  condition_json    TEXT,
  is_enabled        INTEGER NOT NULL DEFAULT 1 CHECK(is_enabled IN (0, 1)),
  created_by        TEXT NOT NULL,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (master_asset_id) REFERENCES master_assets(master_id)
);

CREATE INDEX IF NOT EXISTS idx_arc_utility_schedules_asset_milestone
  ON arc_utility_schedules(master_asset_id, milestone_at);

CREATE INDEX IF NOT EXISTS idx_arc_utility_schedules_code_enabled
  ON arc_utility_schedules(utility_code, is_enabled);

-- ── 2. ALTER arc_rights_grants — contract linkage column ──────────
-- Links a rights grant back to the contract document that issued it.
-- Nullable because existing grants were created without contracts.

ALTER TABLE arc_rights_grants
ADD COLUMN source_contract_doc_id TEXT;
