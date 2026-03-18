-- Migration 158: EFOS Anchor Jobs — EIP-1559 replacement tx columns
--
-- first_tx_hash    : immutable — the very first broadcast hash (audit trail)
-- current_tx_hash  : mutable   — the most-recent broadcast (what confirm/bump workers poll)
-- bump_count       : number of fee-bump replacements issued
-- last_fee_bump_at : ISO-8601 timestamp of most-recent bump (rate-limiting gate)

ALTER TABLE efos_anchor_jobs ADD COLUMN first_tx_hash    TEXT    DEFAULT NULL;
ALTER TABLE efos_anchor_jobs ADD COLUMN current_tx_hash  TEXT    DEFAULT NULL;
ALTER TABLE efos_anchor_jobs ADD COLUMN bump_count       INTEGER NOT NULL DEFAULT 0;
ALTER TABLE efos_anchor_jobs ADD COLUMN last_fee_bump_at TEXT    DEFAULT NULL;

-- Backfill: for rows that already have tx_hash set, align the new columns
UPDATE efos_anchor_jobs
SET first_tx_hash   = COALESCE(first_tx_hash,   tx_hash),
    current_tx_hash = COALESCE(current_tx_hash, tx_hash)
WHERE tx_hash IS NOT NULL;
