-- Eagle QC Policy Rules
--
-- Per-printer-class and per-lane QC decision thresholds.
-- The executor looks up the most specific matching row (by printer_class + lane)
-- then falls back to a lane-only row, then a global wildcard ('*').
--
-- Columns:
--   rule_id           — unique identifier
--   printer_class     — EaglePrinterClass value (e.g. 'AQ64', 'FP44') or '*' for wildcard
--   lane              — EagleLane value (e.g. 'AQ', 'FP', 'GICLÉE') or '*' for wildcard
--   warn_fail_threshold — reject when telemetry warn count >= this (0 = disabled)
--   error_fail_threshold — reject when telemetry error count >= this (0 = disabled)
--   critical_fail_threshold — reject when telemetry critical count >= this (0 = disabled)
--   reprint_auto_open   — 1 = auto-open a reprint exception on FAIL
--   notes             — operator annotation
--   created_at        — ISO-8601 timestamp
--   updated_at        — ISO-8601 timestamp

CREATE TABLE IF NOT EXISTS eagle_qc_policy_rules (
  rule_id               TEXT PRIMARY KEY NOT NULL,
  printer_class         TEXT NOT NULL DEFAULT '*',
  lane                  TEXT NOT NULL DEFAULT '*',
  warn_fail_threshold   INTEGER NOT NULL DEFAULT 5 CHECK (warn_fail_threshold  >= 0),
  error_fail_threshold  INTEGER NOT NULL DEFAULT 1 CHECK (error_fail_threshold >= 0),
  critical_fail_threshold INTEGER NOT NULL DEFAULT 1 CHECK (critical_fail_threshold >= 0),
  reprint_auto_open     INTEGER NOT NULL DEFAULT 1 CHECK (reprint_auto_open IN (0, 1)),
  notes                 TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Lookup index: most-specific match first (printer_class + lane), then fallback
CREATE INDEX IF NOT EXISTS idx_eagle_qc_policy_rules_class_lane
  ON eagle_qc_policy_rules (printer_class, lane);

-- Seed a global default wildcard rule so the executor always finds a policy row
INSERT OR IGNORE INTO eagle_qc_policy_rules
  (rule_id, printer_class, lane, warn_fail_threshold, error_fail_threshold, critical_fail_threshold, reprint_auto_open, notes)
VALUES
  ('qcpol_default', '*', '*', 5, 1, 1, 1, 'Global default QC policy — override with class/lane-specific rules');
