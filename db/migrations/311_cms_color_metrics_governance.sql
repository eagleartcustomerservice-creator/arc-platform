-- 311_cms_color_metrics_governance.sql
-- Adds color-conformance governance: metrics packs, spectro measurements, scorecards.

-- ── Governed threshold sets (draft → active → retired) ──────────────────
CREATE TABLE IF NOT EXISTS cms_metrics_packs (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  description     TEXT,
  status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','retired')),

  -- ΔE2000 thresholds
  de00_mean_max   REAL NOT NULL DEFAULT 1.5,
  de00_p95_max    REAL NOT NULL DEFAULT 3.0,
  de00_max_max    REAL NOT NULL DEFAULT 5.0,

  -- Neutral-axis thresholds (chroma distance)
  neutral_mean_max REAL NOT NULL DEFAULT 1.0,
  neutral_max_max  REAL NOT NULL DEFAULT 2.0,

  -- Tone response curve thresholds
  trc_rmse_max         REAL NOT NULL DEFAULT 2.0,
  trc_max_deviation    REAL NOT NULL DEFAULT 4.0,

  -- Immutability hash — computed on activation, locks thresholds
  pack_hash       TEXT,

  created_by      TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cms_metrics_packs_status ON cms_metrics_packs(status);

-- ── Raw measurement bundles ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cms_measurements (
  id              TEXT PRIMARY KEY,
  session_id      TEXT NOT NULL REFERENCES cms_sessions(id),
  render_id       TEXT REFERENCES cms_renders(id),
  chart_type      TEXT NOT NULL CHECK (chart_type IN ('IT8','ColorChecker24','ColorChecker_SG','custom')),
  patches_json    TEXT NOT NULL,
  patches_sha256  TEXT NOT NULL,
  patch_count     INTEGER NOT NULL,
  evidence_id     TEXT REFERENCES cms_evidence(id),
  created_by      TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),

  UNIQUE(session_id, patches_sha256)
);

CREATE INDEX IF NOT EXISTS idx_cms_measurements_session ON cms_measurements(session_id);

-- ── Deterministic scorecards ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cms_scorecards (
  id                  TEXT PRIMARY KEY,
  measurement_id      TEXT NOT NULL REFERENCES cms_measurements(id),
  metrics_pack_id     TEXT NOT NULL REFERENCES cms_metrics_packs(id),
  session_id          TEXT NOT NULL REFERENCES cms_sessions(id),

  -- Computed ΔE2000 stats
  de00_mean           REAL NOT NULL,
  de00_p95            REAL NOT NULL,
  de00_p99            REAL NOT NULL,
  de00_max            REAL NOT NULL,

  -- Neutral-axis stats
  neutral_mean        REAL NOT NULL,
  neutral_max         REAL NOT NULL,

  -- Tone response curve stats
  trc_rmse            REAL NOT NULL,
  trc_max_deviation   REAL NOT NULL,

  -- Overall pass/fail
  passed              INTEGER NOT NULL DEFAULT 0,
  pass_details_json   TEXT NOT NULL,

  -- Determinism hash
  scorecard_hash      TEXT NOT NULL,

  evidence_id         TEXT REFERENCES cms_evidence(id),
  created_by          TEXT NOT NULL,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),

  UNIQUE(measurement_id, metrics_pack_id)
);

CREATE INDEX IF NOT EXISTS idx_cms_scorecards_session ON cms_scorecards(session_id);
CREATE INDEX IF NOT EXISTS idx_cms_scorecards_measurement ON cms_scorecards(measurement_id);

-- ── Freeze metrics pack on session (like CPC snapshot) ──────────────────
ALTER TABLE cms_sessions ADD COLUMN metrics_pack_id TEXT REFERENCES cms_metrics_packs(id);
