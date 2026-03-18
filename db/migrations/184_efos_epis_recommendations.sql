-- EFOS PrintOps Intelligence Service (EPIS) — Recommendations Table
--
-- Phase A: Advisory-only AI recommendations.
-- AI generates structured recommendation objects; human operators review,
-- approve, or dismiss. No automated changes — "AI writes suggestions;
-- EFOS writes reality."
--
-- Recommendation types:
--   color       — color governance (profile mismatch, intent suggestion, gamut warning)
--   transport   — transport/driver config (spool format, connection, LP options)
--   screening   — screening params (LPI, dither seed, dot shape)
--   maintenance — predictive maintenance (head clean, nozzle check, linearization)
--   workflow    — workflow optimization (retry strategy, queue reorder, batch grouping)
--   incident    — incident triage (root cause, next best action, severity adjustment)

CREATE TABLE IF NOT EXISTS efos_epis_recommendations (
  recommendation_id   TEXT    PRIMARY KEY,

  -- Classification
  type                TEXT    NOT NULL CHECK (type IN (
                        'color','transport','screening','maintenance','workflow','incident'
                      )),
  category            TEXT    NOT NULL DEFAULT 'general',
  title               TEXT    NOT NULL,
  summary             TEXT    NOT NULL,

  -- Confidence & risk
  confidence          REAL    NOT NULL CHECK (confidence >= 0.0 AND confidence <= 1.0),
  risk_level          TEXT    NOT NULL CHECK (risk_level IN ('low','medium','high','critical')),

  -- Proposed change (JSON diff against current policy/config snapshot)
  proposed_change     TEXT,

  -- Approval workflow
  status              TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN (
                        'pending','acknowledged','approved','applied','dismissed','expired'
                      )),
  required_approver_role TEXT NOT NULL DEFAULT 'operator',

  -- Evidence references (JSON array of {type, id, label} objects)
  evidence_refs       TEXT,

  -- Context: which entity triggered this recommendation
  ref_type            TEXT,
  ref_id              TEXT,

  -- Source AI model/service
  source_model        TEXT    NOT NULL DEFAULT 'epis-v1',
  source_version      TEXT,

  -- Reasoning (human-readable explanation for audit + training)
  reasoning           TEXT,

  -- Operator notes (set on acknowledge/approve/dismiss)
  operator_notes      TEXT,
  resolved_by         TEXT,
  resolved_at         TEXT,

  -- Ops ledger linkage (seq at time of creation for provenance)
  ops_ledger_seq      INTEGER,

  -- Timestamps
  created_at          TEXT    NOT NULL,
  updated_at          TEXT    NOT NULL,
  expires_at          TEXT
);

-- List by status (most common query: "show me pending recommendations")
CREATE INDEX IF NOT EXISTS idx_epis_rec_status
ON efos_epis_recommendations(status, created_at DESC);

-- List by type (filter by recommendation category)
CREATE INDEX IF NOT EXISTS idx_epis_rec_type
ON efos_epis_recommendations(type, status, created_at DESC);

-- Lookup by reference entity
CREATE INDEX IF NOT EXISTS idx_epis_rec_ref
ON efos_epis_recommendations(ref_type, ref_id);

-- Expiry scan (find expired pending recommendations)
CREATE INDEX IF NOT EXISTS idx_epis_rec_expires
ON efos_epis_recommendations(expires_at)
WHERE expires_at IS NOT NULL AND status = 'pending';

-- Risk level filter (critical recommendations first)
CREATE INDEX IF NOT EXISTS idx_epis_rec_risk
ON efos_epis_recommendations(risk_level, status, created_at DESC);
