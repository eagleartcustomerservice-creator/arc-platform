-- Migration 169: Forensic SLA breach events — append-only, hash-chained
--
-- Every SLA breach creation or severity escalation writes an immutable
-- attestation event. Hash chain: event_hash = sha256(prev_event_hash + "\n" + payload_json).
-- No UPDATE/DELETE permitted — INSERT only (enforced by application convention).
--
-- Separate from efos_attestation_events (migration 128) which tracks
-- attestation governance events (created, anchored, rotated, breach).
-- This table is the forensic compliance tier for SLA violations.

CREATE TABLE IF NOT EXISTS efos_sla_breach_events (
  event_id          TEXT PRIMARY KEY,
  attestation_id    TEXT,                   -- nullable if job has no attestation yet

  kind              TEXT NOT NULL,          -- "sla.breach"
  severity          TEXT NOT NULL CHECK (severity IN ('warning', 'critical', 'severe')),
  status            TEXT NOT NULL CHECK (status IN ('open', 'escalated')),
  threshold_hours   INTEGER NOT NULL,

  incident_id       TEXT NOT NULL,
  job_id            TEXT NOT NULL,

  payload_json      TEXT NOT NULL,          -- canonical JSON snapshot (deterministic key order)
  created_at        TEXT NOT NULL,

  prev_event_hash   TEXT,                   -- NULL for first event in a chain
  event_hash        TEXT NOT NULL            -- sha256(prev_event_hash + "\n" + payload_json)
);

-- Lookup all events for a given attestation chain
CREATE INDEX IF NOT EXISTS idx_sla_breach_attestation
  ON efos_sla_breach_events(attestation_id);

-- Lookup all events for a given incident
CREATE INDEX IF NOT EXISTS idx_sla_breach_incident
  ON efos_sla_breach_events(incident_id);

-- Lookup all events for a given job
CREATE INDEX IF NOT EXISTS idx_sla_breach_job
  ON efos_sla_breach_events(job_id);

-- Idempotency: one event per incident+kind+status combination
CREATE UNIQUE INDEX IF NOT EXISTS uq_sla_breach_incident_kind
  ON efos_sla_breach_events(incident_id, kind, status, severity);
