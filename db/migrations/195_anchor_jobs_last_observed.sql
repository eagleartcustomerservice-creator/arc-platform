-- Migration 195: Store last observed on-chain verification result on anchor jobs
--
-- last_observed_json holds the most recent result from verifyAnchorJobByKind()
-- (or verifyEvmAnchoredEvent() for critical_mismatch_anchor jobs) as a JSON
-- object:  { ok, reason, observed_commitment_sha256, explorer_href, checked_at }
-- For critical jobs the `observed` sub-object may also carry
-- { merkle_root, commitment_hash, config_hash, blockNumber }.
--
-- Updated on every verify-onchain call so the operator detail page always shows
-- the latest receipt state without re-querying the chain.

ALTER TABLE efos_anchor_jobs ADD COLUMN last_observed_json TEXT NULL;
