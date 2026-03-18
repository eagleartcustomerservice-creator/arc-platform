-- Migration 020: Financial Ledger Immutability
-- Purpose: Enforce "append-only" semantics for the monetary ledger.
-- Allowed in-place updates: status + settled_at only (no amount/counterparty rewrites).

-- Normalize empty-string external references (keeps idempotency index semantics sane)
UPDATE financial_transactions
SET external_reference = NULL
WHERE external_reference = '';

-- Backfill: normalize historical platform_fee entries to reference the platform identity.
--
-- Note: prior builds wrote platform_fee rows with NULL to_person_id, which allowed duplicates to bypass the
-- settlement idempotency index (`idx_financial_transactions_idempotency`) because NULLs do not conflict.
-- Before setting to_person_id='platform', de-duplicate external_reference values by appending transaction_id
-- to all but one row in each duplicate group, ensuring the backfill cannot violate the unique index.
UPDATE financial_transactions
SET external_reference = external_reference || ':dupe:' || transaction_id
WHERE transaction_type = 'platform_fee'
  AND (to_person_id IS NULL OR to_person_id = '')
  AND external_reference IS NOT NULL
  AND external_reference IN (
    SELECT external_reference
    FROM financial_transactions
    WHERE transaction_type = 'platform_fee'
      AND (to_person_id IS NULL OR to_person_id = '')
      AND external_reference IS NOT NULL
    GROUP BY external_reference
    HAVING COUNT(*) > 1
  )
  AND transaction_id NOT IN (
    SELECT MIN(transaction_id)
    FROM financial_transactions
    WHERE transaction_type = 'platform_fee'
      AND (to_person_id IS NULL OR to_person_id = '')
      AND external_reference IS NOT NULL
    GROUP BY external_reference
    HAVING COUNT(*) > 1
  );

UPDATE financial_transactions
SET to_person_id = 'platform'
WHERE transaction_type = 'platform_fee'
  AND (to_person_id IS NULL OR to_person_id = '');

-- Disallow deletes (ledger is append-only)
CREATE TRIGGER IF NOT EXISTS trg_financial_transactions_immutable_delete
BEFORE DELETE ON financial_transactions
BEGIN
  SELECT RAISE(ABORT, 'FINANCIAL_TRANSACTIONS_IMMUTABLE');
END;

-- Disallow updates to immutable fields (only status + settled_at may change)
CREATE TRIGGER IF NOT EXISTS trg_financial_transactions_immutable_fields
BEFORE UPDATE ON financial_transactions
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN NEW.transaction_type IS OLD.transaction_type
     AND NEW.related_order_id IS OLD.related_order_id
     AND NEW.related_transfer_id IS OLD.related_transfer_id
     AND NEW.from_person_id IS OLD.from_person_id
     AND NEW.to_person_id IS OLD.to_person_id
     AND NEW.amount_usd IS OLD.amount_usd
     AND NEW.currency IS OLD.currency
     AND NEW.payment_method IS OLD.payment_method
     AND NEW.external_reference IS OLD.external_reference
     AND NEW.description IS OLD.description
     AND NEW.created_at IS OLD.created_at
    THEN NULL
    ELSE RAISE(ABORT, 'FINANCIAL_TRANSACTIONS_IMMUTABLE_FIELDS')
  END;
END;

-- Guard settled_at semantics (only completed rows may be settled; settled_at is immutable once set)
CREATE TRIGGER IF NOT EXISTS trg_financial_transactions_settlement_semantics
BEFORE UPDATE OF status, settled_at ON financial_transactions
FOR EACH ROW
BEGIN
  -- settled_at is immutable once set
  SELECT CASE
    WHEN OLD.settled_at IS NOT NULL AND NEW.settled_at IS NOT OLD.settled_at THEN RAISE(ABORT, 'FINANCIAL_TRANSACTIONS_SETTLED_AT_IMMUTABLE')
    ELSE NULL
  END;

  -- completed requires settled_at
  SELECT CASE
    WHEN NEW.status = 'completed' AND NEW.settled_at IS NULL THEN RAISE(ABORT, 'FINANCIAL_TRANSACTIONS_COMPLETED_REQUIRES_SETTLED_AT')
    ELSE NULL
  END;

  -- non-completed must not have settled_at
  SELECT CASE
    WHEN NEW.status IN ('pending','failed','reversed') AND NEW.settled_at IS NOT NULL THEN RAISE(ABORT, 'FINANCIAL_TRANSACTIONS_UNSETTLED_STATUS_HAS_SETTLED_AT')
    ELSE NULL
  END;
END;
