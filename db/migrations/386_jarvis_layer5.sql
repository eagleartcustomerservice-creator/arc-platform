-- 386_cortex_layer5.sql — Cortex Layer 5: Decision & Orchestration Intelligence
-- Execution controller, evidence guardian, and monitoring agent tables.

-- ── Execution Controller: supervised workflow runs with escalation ──

CREATE TABLE IF NOT EXISTS cortex_supervised_executions (
  supervision_id    TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  execution_id      TEXT NOT NULL,
  workflow_id       TEXT NOT NULL,
  trace_id          TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN (
    'active','paused','escalated','completed','failed','aborted')),
  retry_count       INTEGER NOT NULL DEFAULT 0,
  max_retries       INTEGER NOT NULL DEFAULT 3,
  escalation_level  INTEGER NOT NULL DEFAULT 0,
  escalation_reason TEXT,
  last_step_id      TEXT,
  last_error        TEXT,
  supervisor_notes  TEXT DEFAULT '{}',
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at      TEXT
);

CREATE INDEX IF NOT EXISTS idx_supervised_exec_status ON cortex_supervised_executions(status);
CREATE INDEX IF NOT EXISTS idx_supervised_exec_trace ON cortex_supervised_executions(trace_id);

-- ── Escalation log ──

CREATE TABLE IF NOT EXISTS cortex_escalations (
  escalation_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  supervision_id    TEXT NOT NULL REFERENCES cortex_supervised_executions(supervision_id),
  level             INTEGER NOT NULL,
  reason            TEXT NOT NULL,
  action_taken      TEXT NOT NULL CHECK (action_taken IN (
    'retry','skip_step','pause','escalate_human','abort','fallback')),
  resolution        TEXT,
  resolved_by       TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at       TEXT
);

-- ── Evidence Guardian: integrity checkpoints ──

CREATE TABLE IF NOT EXISTS cortex_evidence_checkpoints (
  checkpoint_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  trace_id          TEXT NOT NULL,
  execution_id      TEXT,
  step_id           TEXT,
  checkpoint_type   TEXT NOT NULL CHECK (checkpoint_type IN (
    'input_hash','output_hash','decision_hash','evidence_bundle','chain_anchor','custody_transfer')),
  entity_type       TEXT,
  entity_id         TEXT,
  hash_value        TEXT NOT NULL,
  prev_hash         TEXT,
  metadata_json     TEXT DEFAULT '{}',
  verified          INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_evidence_checkpoints_trace ON cortex_evidence_checkpoints(trace_id);
CREATE INDEX IF NOT EXISTS idx_evidence_checkpoints_type ON cortex_evidence_checkpoints(checkpoint_type);

-- ── Monitoring Agent: anomaly detection + incidents ──

CREATE TABLE IF NOT EXISTS cortex_anomalies (
  anomaly_id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  anomaly_type      TEXT NOT NULL CHECK (anomaly_type IN (
    'failure_spike','latency_spike','throughput_drop',
    'policy_violation_surge','evidence_gap','chain_break',
    'circuit_breaker_cascade','concurrent_limit_saturation',
    'fingerprint_collision','unusual_access_pattern')),
  severity          TEXT NOT NULL DEFAULT 'warning' CHECK (severity IN (
    'info','warning','critical')),
  description       TEXT NOT NULL,
  metrics_json      TEXT DEFAULT '{}',
  threshold_value   REAL,
  actual_value      REAL,
  detection_method  TEXT,
  auto_response     TEXT,
  acknowledged      INTEGER NOT NULL DEFAULT 0,
  acknowledged_by   TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at       TEXT
);

CREATE INDEX IF NOT EXISTS idx_anomalies_type ON cortex_anomalies(anomaly_type);
CREATE INDEX IF NOT EXISTS idx_anomalies_severity ON cortex_anomalies(severity);
CREATE INDEX IF NOT EXISTS idx_anomalies_created ON cortex_anomalies(created_at);
