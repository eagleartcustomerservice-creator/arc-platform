-- ─────────────────────────────────────────────────────────────────────────────
-- 210  Calibration State Registry
--
--      Calibration is the "truth layer" under ICC: the device condition
--      (linearization, ink limits, media settings, measurement evidence)
--      that makes a profile real for a specific printer × media × inkset.
--
--      Tables added:
--        efos_printers                 — physical printer instance registry
--        efos_media                    — media/substrate registry
--        efos_calibration_states       — governed calibration objects (staged→approved→archived)
--        efos_calibration_artifacts    — links calibration ↔ artifact storage (evidence)
--        efos_calibration_events       — forensic event trail (created|approved|archived)
--        efos_calibration_approvals    — immutable approval audit log
--
--      Columns added:
--        efos_color_pipeline_configs.calibration_json  — pinned {cal_id, cal_sha256} or NULL
--        efos_print_jobs.cal_id                        — denormalized cal binding
--        efos_print_jobs.cal_sha256                    — denormalized for immutability gate
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Printer instance registry ────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_printers (
  printer_id    TEXT PRIMARY KEY,    -- prn_<uuid>
  status        TEXT NOT NULL
    CHECK (status IN ('active', 'retired')),
  vendor        TEXT NOT NULL,       -- e.g. Epson
  model         TEXT NOT NULL,       -- e.g. P9570
  serial        TEXT,
  location      TEXT,
  notes         TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_printers_status_model
  ON efos_printers(status, vendor, model);

-- ── Media / substrate registry ───────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_media (
  media_id        TEXT PRIMARY KEY,  -- med_<uuid>
  status          TEXT NOT NULL
    CHECK (status IN ('active', 'archived')),
  brand           TEXT NOT NULL,     -- e.g. Epson
  name            TEXT NOT NULL,     -- e.g. Enhanced Matte
  surface         TEXT,
  thickness_mm    REAL,
  notes           TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_media_status_brand
  ON efos_media(status, brand);

-- ── Calibration state registry ───────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_calibration_states (
  cal_id                        TEXT PRIMARY KEY,   -- cal_<uuid>

  status                        TEXT NOT NULL
    CHECK (status IN ('staged', 'approved', 'archived')),

  -- Canonical functional hash (immutable, set at creation)
  cal_sha256                    TEXT NOT NULL,      -- sha256(deepCanonical(functional_payload))
  cal_json                      TEXT NOT NULL,      -- full CalibrationStateV1 JSON

  -- Device identity (denormalized for query performance)
  printer_id                    TEXT NOT NULL,
  media_id                      TEXT NOT NULL,
  printer_family                TEXT NOT NULL,      -- e.g. epson_p95xx
  ink_set                       TEXT NOT NULL,      -- e.g. pro12

  -- ChannelSet binding (required — ink line-up must be authoritative)
  channelset_id                 TEXT NOT NULL,
  channelset_sha256             TEXT NOT NULL,

  -- Optional profile link (ICC this calibration was built for)
  device_profile_sha256         TEXT,

  -- Measurement evidence metadata (denormalized for UI display)
  measurement_device            TEXT,               -- e.g. i1Pro3
  measurement_conditions_json   TEXT,               -- M0/M1/M2, UV, illuminant JSON
  target_definition_sha256      TEXT,               -- optional chart definition hash

  -- Approval columns
  approved_at                   TEXT,
  approved_by                   TEXT,
  approval_note                 TEXT,
  approval_attestation_id       TEXT,

  created_at                    TEXT NOT NULL,
  updated_at                    TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cal_sha
  ON efos_calibration_states(cal_sha256);

CREATE INDEX IF NOT EXISTS idx_cal_status_printer_media
  ON efos_calibration_states(status, printer_id, media_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_cal_printer_family_ink
  ON efos_calibration_states(printer_family, ink_set, status);

-- ── Calibration artifact links ───────────────────────────────────────────────
--    Evidence + derived artifacts — linked to efos_artifacts via artifact_id.
--    Roles: linearization_curves | ink_limits | chart_measurements | report_pdf | lut

CREATE TABLE IF NOT EXISTS efos_calibration_artifacts (
  link_id       TEXT PRIMARY KEY,   -- calart_<uuid>
  cal_id        TEXT NOT NULL,
  artifact_id   TEXT NOT NULL,      -- efos_artifacts.artifact_id
  role          TEXT NOT NULL,      -- linearization_curves|ink_limits|chart_measurements|report_pdf|lut
  sha256        TEXT NOT NULL,
  size_bytes    INTEGER NOT NULL,
  label         TEXT,
  created_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cal_artifacts_cal
  ON efos_calibration_artifacts(cal_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cal_artifacts_role
  ON efos_calibration_artifacts(cal_id, role);

-- ── Calibration events ───────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_calibration_events (
  event_id      TEXT PRIMARY KEY,   -- cale_<uuid>
  cal_id        TEXT NOT NULL,
  cal_sha256    TEXT NOT NULL,
  event_type    TEXT NOT NULL
    CHECK (event_type IN ('created', 'approved', 'archived')),
  event_json    TEXT NOT NULL,
  actor_id      TEXT,
  created_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cal_events_id_time
  ON efos_calibration_events(cal_id, created_at DESC);

-- ── Calibration approvals (immutable audit log) ──────────────────────────────

CREATE TABLE IF NOT EXISTS efos_calibration_approvals (
  approval_id              TEXT PRIMARY KEY,   -- cala_<uuid>
  cal_id                   TEXT NOT NULL,
  cal_sha256               TEXT NOT NULL,
  approved_by              TEXT NOT NULL,
  approved_at              TEXT NOT NULL,
  note                     TEXT,
  approval_event_hash      TEXT NOT NULL,
  approval_attestation_id  TEXT
);

CREATE INDEX IF NOT EXISTS idx_cal_approvals_id_time
  ON efos_calibration_approvals(cal_id, approved_at DESC);

-- ── Extend CPC table with calibration binding ────────────────────────────────
--    NULL = no calibration attached; policy controls whether this is required
--    at CPC approval time.

ALTER TABLE efos_color_pipeline_configs
  ADD COLUMN calibration_json TEXT;  -- JSON {cal_id, cal_sha256} | NULL

-- ── Extend print jobs with calibration binding ───────────────────────────────

ALTER TABLE efos_print_jobs ADD COLUMN cal_id     TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN cal_sha256 TEXT;

CREATE INDEX IF NOT EXISTS idx_efos_pj_cal
  ON efos_print_jobs(cal_id)
  WHERE cal_id IS NOT NULL;
