PRAGMA foreign_keys = ON;

-- Migration 012: Print Fulfillment Queue (Intent Layer)
--
-- Operating principle:
-- - This is the buffer between commerce (marketplace_orders) and manufacturing (print_jobs / shop-floor work).
--
-- State machine (immutable spine):
--   queued -> issued
--   queued -> cancelled
--
-- Rules (enforced here, not UI):
-- - Created only when marketplace_orders.status is settled (we treat 'confirmed' as settled)
-- - Can only transition to issued once (no re-issue)
-- - Cannot be modified after issuance (issued is immutable)

CREATE TABLE IF NOT EXISTS print_fulfillment_queue (
  intent_id TEXT PRIMARY KEY,
  marketplace_order_id TEXT NOT NULL,
  cart_item_id TEXT, -- Optional: link back to cart_items snapshot ID (if still present)
  token_id TEXT, -- Optional: fulfillment reference
  print_config_json TEXT, -- JSON snapshot: size, paper, finish, etc
  quantity INTEGER NOT NULL DEFAULT 1,
  state TEXT NOT NULL CHECK(state IN ('queued','issued','cancelled')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  issued_at TEXT,
  issued_by_person_id TEXT,
  cancelled_at TEXT,
  cancelled_by_person_id TEXT,
  cancel_reason TEXT,
  FOREIGN KEY(marketplace_order_id) REFERENCES marketplace_orders(order_id) ON DELETE RESTRICT,
  FOREIGN KEY(token_id) REFERENCES tokens(token_id) ON DELETE SET NULL,
  FOREIGN KEY(issued_by_person_id) REFERENCES people(person_id),
  FOREIGN KEY(cancelled_by_person_id) REFERENCES people(person_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_print_fulfillment_queue_unique_order_item
ON print_fulfillment_queue(marketplace_order_id, cart_item_id)
WHERE cart_item_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_print_fulfillment_queue_state ON print_fulfillment_queue(state);
CREATE INDEX IF NOT EXISTS idx_print_fulfillment_queue_order ON print_fulfillment_queue(marketplace_order_id);

-- Append-only events (transition trace). Actor attribution comes from audit_events (mutation gate).
CREATE TABLE IF NOT EXISTS print_fulfillment_queue_events (
  event_id TEXT PRIMARY KEY,
  intent_id TEXT NOT NULL,
  marketplace_order_id TEXT NOT NULL,
  from_state TEXT,
  to_state TEXT NOT NULL,
  source TEXT NOT NULL CHECK(source IN ('system','operator','internal_print_api','webhook')),
  payload_json TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY(intent_id) REFERENCES print_fulfillment_queue(intent_id) ON DELETE CASCADE,
  FOREIGN KEY(marketplace_order_id) REFERENCES marketplace_orders(order_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pfq_events_intent ON print_fulfillment_queue_events(intent_id);
CREATE INDEX IF NOT EXISTS idx_pfq_events_order ON print_fulfillment_queue_events(marketplace_order_id);

CREATE TRIGGER IF NOT EXISTS trg_pfq_events_immutable_update
BEFORE UPDATE ON print_fulfillment_queue_events
BEGIN
  SELECT RAISE(ABORT, 'PRINT_FULFILLMENT_QUEUE_EVENTS_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_pfq_events_immutable_delete
BEFORE DELETE ON print_fulfillment_queue_events
BEGIN
  SELECT RAISE(ABORT, 'PRINT_FULFILLMENT_QUEUE_EVENTS_IMMUTABLE');
END;

-- Guard: intent can only be created for settled marketplace orders.
-- In current schema, 'confirmed' is the settlement terminal for creation.
CREATE TRIGGER IF NOT EXISTS trg_pfq_insert_requires_settled_order
BEFORE INSERT ON print_fulfillment_queue
BEGIN
  SELECT CASE
    WHEN (SELECT status FROM marketplace_orders WHERE order_id = NEW.marketplace_order_id) = 'confirmed'
      THEN NULL
    ELSE RAISE(ABORT, 'MARKETPLACE_ORDER_NOT_SETTLED')
  END;
END;

-- Guard: issued intent cannot be modified or deleted.
CREATE TRIGGER IF NOT EXISTS trg_pfq_issued_immutable_update
BEFORE UPDATE ON print_fulfillment_queue
WHEN OLD.state = 'issued'
BEGIN
  SELECT RAISE(ABORT, 'PRINT_FULFILLMENT_INTENT_ISSUED_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_pfq_issued_immutable_delete
BEFORE DELETE ON print_fulfillment_queue
WHEN OLD.state = 'issued'
BEGIN
  SELECT RAISE(ABORT, 'PRINT_FULFILLMENT_INTENT_ISSUED_IMMUTABLE');
END;

-- Guard: state machine is strict (no skipping, no re-issue).
CREATE TRIGGER IF NOT EXISTS trg_pfq_state_machine
BEFORE UPDATE OF state ON print_fulfillment_queue
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN OLD.state = NEW.state THEN NULL
    WHEN OLD.state = 'queued' AND NEW.state IN ('issued','cancelled') THEN NULL
    ELSE RAISE(ABORT, 'INVALID_PRINT_FULFILLMENT_INTENT_TRANSITION')
  END;
END;

-- Auto-log events for insert + state transitions (minimal, system-sourced).
CREATE TRIGGER IF NOT EXISTS trg_pfq_event_on_insert
AFTER INSERT ON print_fulfillment_queue
BEGIN
  INSERT INTO print_fulfillment_queue_events (
    event_id, intent_id, marketplace_order_id, from_state, to_state, source, payload_json, created_at
  ) VALUES (
    lower(hex(randomblob(16))),
    NEW.intent_id,
    NEW.marketplace_order_id,
    NULL,
    NEW.state,
    'system',
    NULL,
    NEW.created_at
  );
END;

CREATE TRIGGER IF NOT EXISTS trg_pfq_event_on_state_change
AFTER UPDATE OF state ON print_fulfillment_queue
FOR EACH ROW
WHEN OLD.state <> NEW.state
BEGIN
  INSERT INTO print_fulfillment_queue_events (
    event_id, intent_id, marketplace_order_id, from_state, to_state, source, payload_json, created_at
  ) VALUES (
    lower(hex(randomblob(16))),
    NEW.intent_id,
    NEW.marketplace_order_id,
    OLD.state,
    NEW.state,
    'system',
    NULL,
    NEW.updated_at
  );
END;

