-- EFOS FX Rates — integer-scaled, audit-friendly ETH/USD price history
--
-- Design invariant: prices stored as integer-scaled (USD * 1e8) to eliminate
-- float drift at any price magnitude.
--
--   price_usd_e8 = ETH price in USD × 1_000_000_00
--   e.g. $3,123.45678901 → "312345678901"
--
-- observed_at: market/server timestamp (from provider)
-- fetched_at:  wall-clock time we fetched it (always system time)
--
-- UNIQUE(base,quote,source,observed_at) prevents duplicate ingest rows.

CREATE TABLE IF NOT EXISTS efos_fx_rates (
  id            TEXT NOT NULL PRIMARY KEY,        -- fx_<uuid>
  base_asset    TEXT NOT NULL,                    -- 'ETH'
  quote_asset   TEXT NOT NULL,                    -- 'USD'
  source        TEXT NOT NULL,                    -- 'coingecko'|'coinbase'|...
  price_usd_e8  TEXT NOT NULL,                    -- bigint decimal string (USD * 1e8)
  observed_at   TEXT NOT NULL,                    -- ISO — market time from provider
  fetched_at    TEXT NOT NULL,                    -- ISO — wall-clock ingest time
  evidence_json TEXT NOT NULL DEFAULT '{}'        -- raw provider payload
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_fx_rates_key
  ON efos_fx_rates(base_asset, quote_asset, source, observed_at);

CREATE INDEX IF NOT EXISTS idx_fx_rates_latest
  ON efos_fx_rates(base_asset, quote_asset, source, observed_at DESC);
