-- Migration 021: Financial Ledger → Event Spine Linkage
-- Purpose:
--  - Attach ledger rows to the audit event spine (`audit_events.event_id`)
--  - Track which event settled a pending obligation (payout / remediation)
--
-- Notes:
--  - We do not enforce a foreign key to audit_events here because ledger rows and audit rows
--    are written in the same application transaction but not necessarily in insertion order.

ALTER TABLE financial_transactions ADD COLUMN event_id TEXT;
ALTER TABLE financial_transactions ADD COLUMN settled_event_id TEXT;

-- Best-effort backfill for rows that already have an event_id and are completed
UPDATE financial_transactions
SET settled_event_id = event_id
WHERE status = 'completed'
  AND settled_event_id IS NULL
  AND event_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fin_tx_event_id ON financial_transactions(event_id);
CREATE INDEX IF NOT EXISTS idx_fin_tx_settled_event_id ON financial_transactions(settled_event_id);

-- Replace immutability triggers to account for new event linkage fields.
DROP TRIGGER IF EXISTS trg_financial_transactions_immutable_delete;
DROP TRIGGER IF EXISTS trg_financial_transactions_immutable_fields;
DROP TRIGGER IF EXISTS trg_financial_transactions_settlement_semantics;

-- Ledger is append-only (no deletes)
CREATE TRIGGER IF NOT EXISTS trg_financial_transactions_immutable_delete
BEFORE DELETE ON financial_transactions
BEGIN
  SELECT RAISE(ABORT, 'FINANCIAL_TRANSACTIONS_IMMUTABLE');
END;

-- Require event linkage on insert; enforce status/settlement field consistency
CREATE TRIGGER IF NOT EXISTS trg_financial_transactions_insert_require_event
BEFORE INSERT ON financial_transactions
BEGIN
  SELECT CASE
    WHEN NEW.event_id IS NULL OR NEW.event_id = '' THEN RAISE(ABORT, 'FINANCIAL_TRANSACTIONS_EVENT_ID_REQUIRED')
    ELSE NULL
  END;

  -- Completed rows must include settled_at + settled_event_id
  SELECT CASE
    WHEN NEW.status = 'completed' AND (NEW.settled_at IS NULL OR NEW.settled_event_id IS NULL OR NEW.settled_event_id = '')
      THEN RAISE(ABORT, 'FINANCIAL_TRANSACTIONS_COMPLETED_REQUIRES_SETTLEMENT_FIELDS')
    ELSE NULL
  END;

  -- Non-completed rows must not have settlement fields
  SELECT CASE
    WHEN NEW.status IN ('pending','failed','reversed') AND (NEW.settled_at IS NOT NULL OR NEW.settled_event_id IS NOT NULL)
      THEN RAISE(ABORT, 'FINANCIAL_TRANSACTIONS_UNSETTLED_STATUS_HAS_SETTLEMENT_FIELDS')
    ELSE NULL
  END;
END;

-- Disallow updates to immutable fields (only status + settled_at + settled_event_id may change)
CREATE TRIGGER IF NOT EXISTS trg_financial_transactions_immutable_fields
BEFORE UPDATE ON financial_transactions
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN NEW.event_id IS OLD.event_id
     AND NEW.transaction_type IS OLD.transaction_type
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

-- Guard settlement semantics:
--  - settled_at and settled_event_id are immutable once set
--  - completed requires both fields; non-completed must not have them
CREATE TRIGGER IF NOT EXISTS trg_financial_transactions_settlement_semantics
BEFORE UPDATE OF status, settled_at, settled_event_id ON financial_transactions
FOR EACH ROW
BEGIN
  -- settled_at is immutable once set
  SELECT CASE
    WHEN OLD.settled_at IS NOT NULL AND NEW.settled_at IS NOT OLD.settled_at THEN RAISE(ABORT, 'FINANCIAL_TRANSACTIONS_SETTLED_AT_IMMUTABLE')
    ELSE NULL
  END;

  -- settled_event_id is immutable once set
  SELECT CASE
    WHEN OLD.settled_event_id IS NOT NULL AND NEW.settled_event_id IS NOT OLD.settled_event_id THEN RAISE(ABORT, 'FINANCIAL_TRANSACTIONS_SETTLED_EVENT_ID_IMMUTABLE')
    ELSE NULL
  END;

  -- completed requires settlement fields
  SELECT CASE
    WHEN NEW.status = 'completed' AND (NEW.settled_at IS NULL OR NEW.settled_event_id IS NULL OR NEW.settled_event_id = '')
      THEN RAISE(ABORT, 'FINANCIAL_TRANSACTIONS_COMPLETED_REQUIRES_SETTLEMENT_FIELDS')
    ELSE NULL
  END;

  -- non-completed must not have settlement fields
  SELECT CASE
    WHEN NEW.status IN ('pending','failed','reversed') AND (NEW.settled_at IS NOT NULL OR NEW.settled_event_id IS NOT NULL)
      THEN RAISE(ABORT, 'FINANCIAL_TRANSACTIONS_UNSETTLED_STATUS_HAS_SETTLEMENT_FIELDS')
    ELSE NULL
  END;
END;

