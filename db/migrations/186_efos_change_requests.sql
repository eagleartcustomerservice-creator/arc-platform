-- EFOS Change Requests v1
--
-- Policy-gated Change Request workflow.
-- A Change Request is the only mechanism by which EFOS configuration or policy
-- can be modified. Every CR is validated against guardrails, approved by an
-- operator, applied atomically, and recorded in the Ops Ledger.
--
-- Status transitions:
--   proposed → approved → applied
--   proposed → rejected
--   proposed|approved → cancelled

CREATE TABLE IF NOT EXISTS efos_change_requests (
  change_request_id       TEXT  PRIMARY KEY,          -- cr_<uuid>
  recommendation_id       TEXT,                        -- nullable: rec_<uuid> if created from a recommendation

  -- Classification
  kind                    TEXT  NOT NULL,              -- "policy_bundle_update"|"transport_profile_update"|"screening_defaults_update"|"maintenance_plan"|"workflow_change"
  status                  TEXT  NOT NULL DEFAULT 'proposed',  -- "proposed"|"approved"|"applied"|"rejected"|"cancelled"

  -- Human-readable
  title                   TEXT  NOT NULL,
  rationale               TEXT  NOT NULL,

  -- Bounded, validated change payload
  proposed_change_json    TEXT  NOT NULL,              -- canonical JSON
  proposed_change_hash    TEXT  NOT NULL,              -- sha256(proposed_change_json)

  -- Policy snapshot context (prevents "apply under different conditions")
  policy_snapshot_version INTEGER,
  policy_snapshot_hash    TEXT,

  -- RBAC-style approvals (v1: simple actor strings)
  proposed_by             TEXT  NOT NULL,              -- "user:<id>"|"system"
  approved_by             TEXT,
  applied_by              TEXT,

  proposed_at             TEXT  NOT NULL,
  approved_at             TEXT,
  applied_at              TEXT,
  rejected_at             TEXT,
  reject_reason           TEXT
);

CREATE INDEX IF NOT EXISTS idx_crs_status_proposed_at
ON efos_change_requests(status, proposed_at DESC);

CREATE INDEX IF NOT EXISTS idx_crs_recommendation
ON efos_change_requests(recommendation_id)
WHERE recommendation_id IS NOT NULL;
