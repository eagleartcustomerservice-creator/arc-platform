-- Per-attempt USD cost persistence: immutable once set.
-- Enables accounting-grade cost analytics without retroactive revaluation.
--
-- Audit trail: attempt → receipt → fx_quote_id → usd_cost_e8

ALTER TABLE efos_tx_attempts ADD COLUMN fx_rate_id TEXT DEFAULT NULL;
ALTER TABLE efos_tx_attempts ADD COLUMN cost_usd_e8 TEXT DEFAULT NULL;
ALTER TABLE efos_tx_attempts ADD COLUMN usd_priced_at TEXT DEFAULT NULL;
ALTER TABLE efos_tx_attempts ADD COLUMN usd_price_source TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_tx_attempts_fx_rate
  ON efos_tx_attempts(fx_rate_id);
