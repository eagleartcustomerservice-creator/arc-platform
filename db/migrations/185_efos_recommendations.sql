-- EFOS Recommendations v1
--
-- Advisory-first: AI/rules/operator create structured recommendation objects.
-- Operators review in Admin and convert to Change Requests to apply safely.
-- No automated changes — recommendations are purely advisory until a gated
-- Change Request is created and approved.

CREATE TABLE IF NOT EXISTS efos_recommendations (
  recommendation_id  TEXT  PRIMARY KEY,              -- rec_<uuid>

  -- Classification
  kind               TEXT  NOT NULL,                 -- "incident_triage"|"color_drift"|"transport_tuning"|"screening_tuning"|"governance"|"maintenance"
  status             TEXT  NOT NULL DEFAULT 'open',  -- "open"|"accepted"|"dismissed"|"superseded"

  -- Risk & confidence
  severity           TEXT  NOT NULL,                 -- "info"|"warning"|"critical"
  confidence         REAL  NOT NULL DEFAULT 0.5,     -- 0..1

  -- Human-readable
  title              TEXT  NOT NULL,
  summary            TEXT  NOT NULL,

  -- Structured payload (canonical JSON)
  recommendation_json TEXT NOT NULL,
  evidence_json       TEXT NOT NULL,                 -- {"incident_ids":[],"job_ids":[],"batch_ids":[],"ops_ledger_seq_from":...}

  -- Source attribution
  source             TEXT  NOT NULL,                 -- "ai"|"rules"|"operator"
  model_name         TEXT,                           -- optional: "gpt-..." or internal model id

  -- Idempotency
  dedupe_key         TEXT  UNIQUE,

  created_at         TEXT  NOT NULL,
  updated_at         TEXT  NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_recs_status_created
ON efos_recommendations(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_recs_kind_status
ON efos_recommendations(kind, status, created_at DESC);
