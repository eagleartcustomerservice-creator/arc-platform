-- Migration 212: EFOS Deterministic Remediation Plans (DRP)
--
-- Persists deterministic remediation plans generated from CPC safety evaluations.
-- Each plan maps a safety reason_code → operator checklist with prefilled
-- calibration create URLs and optional AI augmentation.
--
-- Immutability invariant: plan_sha256 is the hash of the deterministic core only.
-- AI augmentation is treated as a non-functional annotation and does NOT affect
-- the plan_sha256.

CREATE TABLE IF NOT EXISTS efos_remediation_plans (
  plan_id         TEXT PRIMARY KEY,           -- rp_<uuid>
  plan_sha256     TEXT NOT NULL,              -- sha256(canonical deterministic core)
  plan_json       TEXT NOT NULL,              -- full canonical JSON (includes ai section)

  trigger_kind    TEXT NOT NULL,              -- "cpc_safety"
  cpc_id          TEXT NOT NULL,
  cpc_sha256      TEXT NOT NULL,
  reason_code     TEXT NOT NULL,

  printer_id      TEXT,
  media_id        TEXT,
  cal_id          TEXT,

  ai_enabled      INTEGER NOT NULL DEFAULT 0, -- 0/1
  ai_status       TEXT NOT NULL DEFAULT 'none', -- none | pending | ready | failed
  ai_error        TEXT,

  created_at      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rp_cpc_time
  ON efos_remediation_plans(cpc_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_rp_reason_time
  ON efos_remediation_plans(reason_code, created_at DESC);
