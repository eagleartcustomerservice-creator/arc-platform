-- Migration 443: PTT runtime tables
-- Adds ptt_checkpoints (signed, grade-stratified checkpoint store)
-- and ptt_regime_history (audit trail of regime transitions)

-- PTT checkpoint store: signed, immutable snapshots of runtime state
CREATE TABLE IF NOT EXISTS ptt_checkpoints (
  checkpoint_id TEXT    PRIMARY KEY NOT NULL,
  session_id    TEXT    NOT NULL,
  timestamp     TEXT    NOT NULL,
  mode_id       TEXT    NOT NULL,
  payload_json  TEXT    NOT NULL,
  hash          TEXT    NOT NULL,
  reason        TEXT    NOT NULL,
  immutability  TEXT    NOT NULL CHECK(immutability IN (
    'lightweight',
    'medium',
    'high',
    'threshold_grade',
    'canonical_immutable'
  )),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ptt_checkpoints_session
  ON ptt_checkpoints(session_id);

CREATE INDEX IF NOT EXISTS idx_ptt_checkpoints_timestamp
  ON ptt_checkpoints(timestamp DESC);

-- PTT regime history: audit trail of all regime transitions
CREATE TABLE IF NOT EXISTS ptt_regime_history (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id  TEXT    NOT NULL,
  from_regime TEXT,
  to_regime   TEXT    NOT NULL,
  lambda_ev   REAL,
  readiness   REAL,
  mu          REAL,
  delta_gap   REAL,
  timestamp   TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ptt_regime_history_session
  ON ptt_regime_history(session_id);

CREATE INDEX IF NOT EXISTS idx_ptt_regime_history_timestamp
  ON ptt_regime_history(timestamp DESC);
