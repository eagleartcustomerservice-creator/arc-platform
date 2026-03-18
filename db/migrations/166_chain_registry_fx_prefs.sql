-- Chain registry FX policy knobs for time-aligned USD pricing.
-- fx_source_preference: optional provider preference (e.g. 'coingecko', 'coinbase')
-- fx_max_age_sec: maximum age (in seconds) of FX quote relative to mined_at for strict pricing

ALTER TABLE efos_chain_network_registry ADD COLUMN fx_source_preference TEXT DEFAULT NULL;
ALTER TABLE efos_chain_network_registry ADD COLUMN fx_max_age_sec INTEGER DEFAULT NULL;
