-- EFOS Policy Bundles v1
--
-- Stores the active EFOS policy bundle as a JSON document.
-- Change Requests with kind="policy_bundle_update" apply JSON Patch operations
-- against this record (bundle_id='active').
--
-- Versioned: every applied CR increments version + recalculates bundle_hash.
-- The hash chain provides tamper-evidence; the ops ledger anchors each change.

CREATE TABLE IF NOT EXISTS efos_policy_bundles (
  bundle_id      TEXT     PRIMARY KEY,               -- "active" for the live bundle; "archived_<uuid>" for history
  bundle_json    TEXT     NOT NULL,                  -- canonical JSON policy document
  bundle_hash    TEXT     NOT NULL,                  -- sha256(bundle_json)
  version        INTEGER  NOT NULL DEFAULT 1,        -- incremented on every applied CR

  -- Lineage
  source_cr_id   TEXT,                              -- cr_<uuid> that produced this version (null for seed)
  parent_hash    TEXT,                              -- hash of the previous version (null for seed)

  created_at     TEXT     NOT NULL,
  updated_at     TEXT     NOT NULL
);

-- Seed: insert the initial "active" policy bundle (empty document, version 1).
-- This row is required before any "policy_bundle_update" CR can be applied.
INSERT OR IGNORE INTO efos_policy_bundles
  (bundle_id, bundle_json, bundle_hash, version, source_cr_id, parent_hash, created_at, updated_at)
VALUES (
  'active',
  '{}',
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  1,
  NULL,
  NULL,
  datetime('now'),
  datetime('now')
);
