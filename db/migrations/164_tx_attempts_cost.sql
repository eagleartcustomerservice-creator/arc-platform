-- Migration 164: Denormalized cost + mined fields on efos_tx_attempts
--
-- Fast path for per-attempt analytics without joining efos_tx_receipts.
-- Set by the receipt worker when a receipt is fetched.

ALTER TABLE efos_tx_attempts ADD COLUMN mined_status       INTEGER DEFAULT NULL;  -- 1 success, 0 fail
ALTER TABLE efos_tx_attempts ADD COLUMN mined_block_number INTEGER DEFAULT NULL;
ALTER TABLE efos_tx_attempts ADD COLUMN mined_at           TEXT    DEFAULT NULL;  -- ISO when receipt first observed
ALTER TABLE efos_tx_attempts ADD COLUMN cost_wei           TEXT    DEFAULT NULL;  -- gasUsed * effectiveGasPrice
