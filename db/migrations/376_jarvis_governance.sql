-- Cortex Governance Layer — audit spine, policy decisions, and tool execution log.
-- Hash-chained event log for tamper-evident audit trail.

CREATE TABLE IF NOT EXISTS cortex_audit_events (
  event_id          TEXT PRIMARY KEY,
  kind              TEXT NOT NULL CHECK (kind IN (
    'policy_decision', 'tool_execution', 'obligation_fulfilled',
    'obligation_violated', 'evidence_attached', 'incident_raised', 'human_override'
  )),
  timestamp         TEXT NOT NULL,
  subject_id        TEXT NOT NULL,
  object_id         TEXT NOT NULL,
  action            TEXT NOT NULL,
  outcome           TEXT NOT NULL,
  detail_json       TEXT NOT NULL DEFAULT '{}',
  evidence_sha256   TEXT NOT NULL,
  prev_event_hash   TEXT NOT NULL,
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cortex_audit_events_kind ON cortex_audit_events(kind, timestamp);
CREATE INDEX IF NOT EXISTS idx_cortex_audit_events_subject ON cortex_audit_events(subject_id, timestamp);
CREATE INDEX IF NOT EXISTS idx_cortex_audit_events_object ON cortex_audit_events(object_id, timestamp);
CREATE INDEX IF NOT EXISTS idx_cortex_audit_events_chain ON cortex_audit_events(prev_event_hash);

-- Policy decision cache for recent evaluations (queryable)
CREATE TABLE IF NOT EXISTS cortex_policy_decisions (
  decision_id       TEXT PRIMARY KEY,
  subject_id        TEXT NOT NULL,
  subject_kind      TEXT NOT NULL,
  object_id         TEXT NOT NULL,
  object_kind       TEXT NOT NULL,
  action            TEXT NOT NULL,
  outcome           TEXT NOT NULL CHECK (outcome IN ('allow', 'deny', 'allow_with_obligations')),
  reason            TEXT NOT NULL,
  risk_tier         INTEGER NOT NULL CHECK (risk_tier IN (0, 1, 2)),
  obligations_json  TEXT NOT NULL DEFAULT '[]',
  requires_human    INTEGER NOT NULL DEFAULT 0,
  context_json      TEXT NOT NULL DEFAULT '{}',
  audit_event_id    TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cortex_policy_decisions_subject ON cortex_policy_decisions(subject_id, created_at);
CREATE INDEX IF NOT EXISTS idx_cortex_policy_decisions_outcome ON cortex_policy_decisions(outcome, created_at);
