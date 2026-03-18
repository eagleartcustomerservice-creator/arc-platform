-- ─────────────────────────────────────────────────────────────────────────────
-- 211  CPC Safety — Derived safety cache + immutable transition events
--
--      CPC safety is a DERIVED state — the system recomputes it whenever
--      underlying conditions change (calibration validity, dependency status).
--      Operators cannot set safety directly; it is enforced at job creation.
--
--      Tables added:
--        efos_cpc_safety           — one-row-per-CPC safety cache (upserted)
--        efos_cpc_safety_events    — immutable transition log (safe→unsafe or reverse)
--
--      States:
--        safe   — CPC may be selected for new print jobs
--        unsafe — CPC is blocked; job creation gate rejects it
-- ─────────────────────────────────────────────────────────────────────────────

-- ── CPC safety cache ───────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_cpc_safety (
  cpc_id                TEXT PRIMARY KEY,
  cpc_sha256            TEXT NOT NULL,

  safety_status         TEXT NOT NULL
    CHECK (safety_status IN ('safe', 'unsafe')),
  reason_code           TEXT NOT NULL,
  reason_json           TEXT NOT NULL,        -- canonical JSON details

  last_evaluated_at     TEXT NOT NULL,

  -- Denormalized for fast UI filtering / join-free queries
  cal_id                TEXT,
  cal_sha256            TEXT,
  cal_validity_status   TEXT,                 -- valid|warning|expired|invalidated|null
  printer_id            TEXT,
  media_id              TEXT
);

CREATE INDEX IF NOT EXISTS idx_cpc_safety_status_eval
  ON efos_cpc_safety(safety_status, last_evaluated_at DESC);

CREATE INDEX IF NOT EXISTS idx_cpc_safety_cal
  ON efos_cpc_safety(cal_id, cal_validity_status);

-- ── CPC safety transition events (immutable audit trail) ───────────────────

CREATE TABLE IF NOT EXISTS efos_cpc_safety_events (
  event_id              TEXT PRIMARY KEY,     -- cse_<uuid>
  cpc_id                TEXT NOT NULL,
  cpc_sha256            TEXT NOT NULL,

  from_status           TEXT NOT NULL,
  to_status             TEXT NOT NULL,
  reason_code           TEXT NOT NULL,
  reason_json           TEXT NOT NULL,

  created_at            TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cpc_safety_events_id_time
  ON efos_cpc_safety_events(cpc_id, created_at DESC);
