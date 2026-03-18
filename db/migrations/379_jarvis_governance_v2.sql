-- Cortex Governance v2 — workflow executions, policy rules catalog, enriched decisions.

CREATE TABLE IF NOT EXISTS cortex_workflow_executions (
  execution_id      TEXT PRIMARY KEY,
  workflow_id       TEXT NOT NULL,
  workflow_version  INTEGER NOT NULL DEFAULT 1,
  status            TEXT NOT NULL CHECK (status IN ('pending','running','awaiting_gate','completed','failed','aborted')),
  subject_id        TEXT NOT NULL,
  current_step_index INTEGER NOT NULL DEFAULT 0,
  context_json      TEXT NOT NULL DEFAULT '{}',
  step_results_json TEXT NOT NULL DEFAULT '[]',
  started_at        TEXT NOT NULL,
  completed_at      TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cortex_wf_exec_workflow_status ON cortex_workflow_executions(workflow_id, status);
CREATE INDEX IF NOT EXISTS idx_cortex_wf_exec_subject ON cortex_workflow_executions(subject_id, created_at);

CREATE TABLE IF NOT EXISTS cortex_policy_rules (
  rule_id       TEXT PRIMARY KEY,
  priority      INTEGER NOT NULL,
  description   TEXT NOT NULL,
  enabled       INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

ALTER TABLE cortex_policy_decisions ADD COLUMN policy_id TEXT;
ALTER TABLE cortex_policy_decisions ADD COLUMN reason_codes_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE cortex_policy_decisions ADD COLUMN evidence_required_json TEXT NOT NULL DEFAULT '[]';
