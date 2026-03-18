-- Migration 015: Settlement Idempotency
-- Purpose: Enforce one order per checkout session and prevent duplicate ledger entries
-- Reference: docs/BUILD-EVALUATION-AND-PLAN-2026-02-05.md P1 Gap #8

-- Add unique constraint to marketplace_orders to prevent duplicate settlements
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_checkout_session
ON marketplace_orders(checkout_session_id);

-- Add unique constraint to token_transfers to prevent duplicate transfers per transaction
-- (Allows multiple transfers for same token over time, but not for the same transaction_ref)
CREATE UNIQUE INDEX IF NOT EXISTS idx_transfers_token_transaction
ON token_transfers(token_id, transaction_ref);

-- Add unique constraint to financial_transactions to prevent duplicate ledger entries
-- (Based on external_reference + transaction_type + to_person_id for idempotency)
-- This prevents: same payment creating duplicate platform fees, duplicate royalties, duplicate sales
CREATE UNIQUE INDEX IF NOT EXISTS idx_financial_transactions_idempotency
ON financial_transactions(external_reference, transaction_type, to_person_id)
WHERE external_reference IS NOT NULL;
