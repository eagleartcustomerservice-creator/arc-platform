-- EFOS SLA Policy — single-row config for ready-but-unanchored thresholds
-- Evaluator checks every eval_interval_seconds for jobs exceeding warn/crit/severe hours.

CREATE TABLE IF NOT EXISTS efos_sla_policy (
  policy_id              TEXT PRIMARY KEY,
  is_enabled             INTEGER NOT NULL DEFAULT 1,
  eval_interval_seconds  INTEGER NOT NULL DEFAULT 300,
  ready_unanchored_warn_hours    INTEGER NOT NULL DEFAULT 1,
  ready_unanchored_crit_hours    INTEGER NOT NULL DEFAULT 24,
  ready_unanchored_severe_hours  INTEGER NOT NULL DEFAULT 168,
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL
);

INSERT OR IGNORE INTO efos_sla_policy
  (policy_id, is_enabled, eval_interval_seconds,
   ready_unanchored_warn_hours, ready_unanchored_crit_hours, ready_unanchored_severe_hours,
   created_at, updated_at)
VALUES
  ('default', 1, 300, 1, 24, 168, datetime('now'), datetime('now'));
