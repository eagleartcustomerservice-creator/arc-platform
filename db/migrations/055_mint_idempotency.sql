-- Migration 055: Mint Idempotency Hardening
--
-- Cross-references mint_operations with blockchain_mint_queue.
-- Stores masterwork hash on queue entries for on-chain pre-flight checks.

ALTER TABLE mint_operations ADD COLUMN queue_id TEXT;
CREATE INDEX IF NOT EXISTS idx_mint_operations_queue_id ON mint_operations(queue_id);

ALTER TABLE blockchain_mint_queue ADD COLUMN masterwork_hash_bytes32 TEXT;
