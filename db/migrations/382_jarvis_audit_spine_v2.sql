-- ─────────────────────────────────────────────────────────────────
-- 382  Cortex Audit Spine v2 — Full Trace Model
--
--      Adds request-level traces, tool invocation records, hash-addressed
--      evidence objects, evidence linking, and an append-only tamper-evident
--      hash chain. Enriches cortex_policy_decisions with trace_id.
--
--      The existing cortex_audit_events table (from AuditSpine v1) remains
--      unchanged — these new tables provide the full enterprise audit model
--      that wraps around the existing event chain.
-- ─────────────────────────────────────────────────────────────────

-- ── Request Traces: one Cortex request = one trace_id ──────────
CREATE TABLE IF NOT EXISTS cortex_traces (
  trace_id             TEXT PRIMARY KEY,
  created_at_utc       TEXT NOT NULL,
  principal_type       TEXT NOT NULL CHECK (principal_type IN ('user','agent','service')),
  principal_id         TEXT NOT NULL,
  org_id               TEXT,
  source_channel       TEXT NOT NULL CHECK (source_channel IN ('portal','api','automation','cli','webhook')),
  intent_text          TEXT,
  risk_level           TEXT NOT NULL DEFAULT 'medium' CHECK (risk_level IN ('low','medium','high')),
  status               TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','failed')),
  closed_at_utc        TEXT
);

CREATE INDEX IF NOT EXISTS idx_cortex_traces_principal
  ON cortex_traces(principal_id, created_at_utc);
CREATE INDEX IF NOT EXISTS idx_cortex_traces_status
  ON cortex_traces(status, created_at_utc);

-- ── Tool Invocations: every tool call Cortex makes ─────────────
CREATE TABLE IF NOT EXISTS cortex_tool_invocations (
  invocation_id        TEXT PRIMARY KEY,
  trace_id             TEXT NOT NULL,
  tool_id              TEXT NOT NULL,
  domain               TEXT NOT NULL,
  verb                 TEXT NOT NULL,
  invoked_at_utc       TEXT NOT NULL,
  idempotency_key      TEXT,
  status               TEXT NOT NULL CHECK (status IN ('success','error','timeout','skipped')),
  latency_ms           INTEGER,
  input_hash           TEXT,
  output_hash          TEXT,
  error_code           TEXT,
  error_message        TEXT,
  obligations_json     TEXT NOT NULL DEFAULT '[]',
  FOREIGN KEY(trace_id) REFERENCES cortex_traces(trace_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_tool_invocations_trace
  ON cortex_tool_invocations(trace_id, invoked_at_utc);
CREATE INDEX IF NOT EXISTS idx_tool_invocations_tool
  ON cortex_tool_invocations(tool_id, invoked_at_utc);
CREATE INDEX IF NOT EXISTS idx_tool_invocations_idemp
  ON cortex_tool_invocations(idempotency_key) WHERE idempotency_key IS NOT NULL;

-- ── Evidence Objects: hash-addressed artifacts ─────────────────
CREATE TABLE IF NOT EXISTS cortex_evidence (
  evidence_id          TEXT PRIMARY KEY,
  created_at_utc       TEXT NOT NULL,
  evidence_type        TEXT NOT NULL CHECK (evidence_type IN (
    'hash','bundle','contract','certificate','delivery',
    'approval','attestation','report','manifest','proof_bundle'
  )),
  sha256               TEXT NOT NULL,
  object_key           TEXT,
  media_type           TEXT,
  size_bytes           INTEGER,
  metadata_json        TEXT NOT NULL DEFAULT '{}'
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cortex_evidence_sha256
  ON cortex_evidence(sha256);

-- ── Evidence Links: attach evidence to traces/decisions/invocations ─
CREATE TABLE IF NOT EXISTS cortex_evidence_links (
  link_id              TEXT PRIMARY KEY,
  trace_id             TEXT NOT NULL,
  decision_id          TEXT,
  invocation_id        TEXT,
  evidence_id          TEXT NOT NULL,
  role                 TEXT NOT NULL CHECK (role IN ('required','produced','attached','consumed')),
  note                 TEXT,
  created_at_utc       TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(trace_id) REFERENCES cortex_traces(trace_id) ON DELETE CASCADE,
  FOREIGN KEY(evidence_id) REFERENCES cortex_evidence(evidence_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_evidence_links_trace
  ON cortex_evidence_links(trace_id);
CREATE INDEX IF NOT EXISTS idx_evidence_links_evidence
  ON cortex_evidence_links(evidence_id);

-- ── Append-Only Hash Chain: tamper-evident audit trail ──────────
CREATE TABLE IF NOT EXISTS cortex_audit_chain (
  chain_id             TEXT PRIMARY KEY,
  created_at_utc       TEXT NOT NULL,
  trace_id             TEXT NOT NULL,
  prev_chain_id        TEXT,
  payload_sha256       TEXT NOT NULL,
  chain_sha256         TEXT NOT NULL,
  FOREIGN KEY(trace_id) REFERENCES cortex_traces(trace_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_audit_chain_trace
  ON cortex_audit_chain(trace_id, created_at_utc);
CREATE INDEX IF NOT EXISTS idx_audit_chain_created
  ON cortex_audit_chain(created_at_utc);

-- ── Enrich existing cortex_policy_decisions with trace_id ───────
-- Note: context_json and obligations_json already exist from 376_cortex_governance.sql
-- Note: policy_id, reason_codes_json, evidence_required_json already exist from 379_cortex_governance_v2.sql
ALTER TABLE cortex_policy_decisions ADD COLUMN trace_id TEXT;
ALTER TABLE cortex_policy_decisions ADD COLUMN subject_json TEXT;
ALTER TABLE cortex_policy_decisions ADD COLUMN object_json TEXT;
ALTER TABLE cortex_policy_decisions ADD COLUMN action_json TEXT;

CREATE INDEX IF NOT EXISTS idx_policy_decisions_trace
  ON cortex_policy_decisions(trace_id) WHERE trace_id IS NOT NULL;
