-- Migration 162: EFOS Anchor Analytics Daily Rollups
--
-- Pre-aggregated daily stats per chain for the Anchoring KPI dashboard.
-- Computed on-demand initially; the evaluator can persist snapshots later.
-- Avoids heavy live queries on the anchor_jobs table for dashboard reads.

CREATE TABLE IF NOT EXISTS efos_anchor_analytics_daily (
  day                   TEXT NOT NULL,               -- YYYY-MM-DD (UTC)
  chain_key             TEXT NOT NULL,               -- e.g. "ethereum:mainnet"

  jobs_submitted        INTEGER NOT NULL DEFAULT 0,
  jobs_confirmed        INTEGER NOT NULL DEFAULT 0,
  jobs_failed           INTEGER NOT NULL DEFAULT 0,

  avg_confirm_sec       REAL    NOT NULL DEFAULT 0,
  avg_bumps             REAL    NOT NULL DEFAULT 0,
  avg_rebroadcasts      REAL    NOT NULL DEFAULT 0,

  stuck_jobs_over_15m   INTEGER NOT NULL DEFAULT 0,
  stuck_jobs_over_30m   INTEGER NOT NULL DEFAULT 0,

  total_gas_used        INTEGER NOT NULL DEFAULT 0,

  updated_at            TEXT NOT NULL,

  PRIMARY KEY (day, chain_key)
);
