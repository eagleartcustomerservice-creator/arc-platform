-- FX Health Snapshots — summarizes dual-source FX state at evaluation time.
-- Enables ops dashboard: confidence grade, spread, staleness without heavy queries.

CREATE TABLE IF NOT EXISTS efos_fx_health (
  id                     TEXT PRIMARY KEY,
  base_asset             TEXT NOT NULL,
  quote_asset            TEXT NOT NULL,

  primary_source         TEXT NOT NULL,
  secondary_source       TEXT NOT NULL,

  primary_fx_rate_id     TEXT DEFAULT NULL,
  secondary_fx_rate_id   TEXT DEFAULT NULL,

  primary_price_usd_e8   TEXT DEFAULT NULL,
  secondary_price_usd_e8 TEXT DEFAULT NULL,

  spread_bps             INTEGER DEFAULT NULL,
  confidence             TEXT NOT NULL CHECK (confidence IN ('A', 'B', 'C', 'D')),
  status                 TEXT NOT NULL CHECK (status IN ('ok', 'divergent', 'stale', 'partial', 'down')),

  notes_json             TEXT NOT NULL DEFAULT '{}',
  evaluated_at           TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fx_health_latest
  ON efos_fx_health(base_asset, quote_asset, evaluated_at DESC);
