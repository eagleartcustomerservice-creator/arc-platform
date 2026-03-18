-- Migration 011: Shop-floor print workflow hardening (state machine + auditability)
--
-- Canonical chain (order + job):
--   print_intent_created
--     -> print_job_issued
--       -> claimed
--         -> printing
--           -> printed_qc_pending
--             -> qc_passed / qc_failed
--               -> packed
--                 -> shipment_created
--                   -> shipped
--                     -> completed (immutable)
--
-- This migration:
-- - Expands print_orders.status and print_queue.state enums to match the canonical chain
-- - Adds shop-floor supporting records (QC reports, shipments)
-- - Adds DB-level guards to prevent skipping/jumping and to enforce immutability at "completed"

PRAGMA foreign_keys = OFF;

-- -----------------------------
-- 1) Rebuild print_orders table
-- -----------------------------

CREATE TABLE IF NOT EXISTS print_orders_new (
  order_id TEXT PRIMARY KEY,
  token_id TEXT,
  master_id TEXT,
  requester_person_id TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  print_size TEXT NOT NULL,
  paper_type TEXT NOT NULL,
  finish TEXT CHECK(finish IN ('glossy','matte','satin')),
  status TEXT NOT NULL DEFAULT 'print_intent_created' CHECK(status IN (
    'print_intent_created',
    'print_job_issued',
    'claimed',
    'printing',
    'printed_qc_pending',
    'qc_passed',
    'qc_failed',
    'packed',
    'shipment_created',
    'shipped',
    'completed',
    'failed',
    'cancelled'
  )),
  cost_usd REAL,
  margin_usd REAL,
  fulfillment_node TEXT,
  fulfillment_order_id TEXT,
  active_queue_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(token_id) REFERENCES tokens(token_id) ON DELETE SET NULL,
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE SET NULL,
  FOREIGN KEY(requester_person_id) REFERENCES people(person_id) ON DELETE CASCADE
);

INSERT INTO print_orders_new (
  order_id, token_id, master_id, requester_person_id, quantity,
  print_size, paper_type, finish, status, cost_usd, margin_usd,
  fulfillment_node, fulfillment_order_id, active_queue_id, created_at, updated_at
)
SELECT
  order_id,
  token_id,
  master_id,
  requester_person_id,
  quantity,
  print_size,
  paper_type,
  finish,
  CASE status
    WHEN 'pending' THEN 'print_intent_created'
    WHEN 'processing' THEN 'print_job_issued'
    WHEN 'printed' THEN 'printed_qc_pending'
    WHEN 'shipped' THEN 'shipped'
    WHEN 'delivered' THEN 'completed'
    WHEN 'cancelled' THEN 'cancelled'
    ELSE 'print_intent_created'
  END as status,
  cost_usd,
  margin_usd,
  fulfillment_node,
  fulfillment_order_id,
  NULL as active_queue_id,
  created_at,
  updated_at
FROM print_orders;

DROP TABLE print_orders;
ALTER TABLE print_orders_new RENAME TO print_orders;

CREATE INDEX IF NOT EXISTS idx_print_orders_requester ON print_orders(requester_person_id);
CREATE INDEX IF NOT EXISTS idx_print_orders_status ON print_orders(status);
CREATE INDEX IF NOT EXISTS idx_print_orders_active_queue ON print_orders(active_queue_id);

-- -----------------------------
-- 2) Rebuild print_queue table
-- -----------------------------

CREATE TABLE IF NOT EXISTS print_queue_new (
  queue_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 0,
  assigned_to TEXT,
  state TEXT NOT NULL CHECK(state IN (
    'print_job_issued',
    'claimed',
    'printing',
    'printed_qc_pending',
    'qc_passed',
    'qc_failed',
    'packed',
    'shipment_created',
    'shipped',
    'completed',
    'failed',
    'cancelled'
  )),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  claimed_at TEXT,
  printing_started_at TEXT,
  printed_at TEXT,
  qc_completed_at TEXT,
  packed_at TEXT,
  shipment_id TEXT,
  shipped_at TEXT,
  completed_at TEXT,
  cancelled_at TEXT,
  failed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(order_id) REFERENCES print_orders(order_id) ON DELETE CASCADE
);

INSERT INTO print_queue_new (
  queue_id, order_id, priority, assigned_to, state, attempts, last_error,
  claimed_at, printing_started_at, printed_at, qc_completed_at, packed_at,
  shipment_id, shipped_at, completed_at, cancelled_at, failed_at,
  created_at, updated_at
)
SELECT
  queue_id,
  order_id,
  priority,
  assigned_to,
  CASE state
    WHEN 'queued' THEN 'print_job_issued'
    WHEN 'processing' THEN 'claimed'
    WHEN 'printed' THEN 'printed_qc_pending'
    WHEN 'shipped' THEN 'shipped'
    WHEN 'delivered' THEN 'completed'
    WHEN 'failed' THEN 'failed'
    WHEN 'cancelled' THEN 'cancelled'
    ELSE 'print_job_issued'
  END as state,
  attempts,
  last_error,
  CASE WHEN state = 'processing' THEN updated_at ELSE NULL END as claimed_at,
  NULL as printing_started_at,
  CASE WHEN state IN ('printed','shipped','delivered') THEN updated_at ELSE NULL END as printed_at,
  NULL as qc_completed_at,
  NULL as packed_at,
  NULL as shipment_id,
  CASE WHEN state IN ('shipped','delivered') THEN updated_at ELSE NULL END as shipped_at,
  CASE WHEN state = 'delivered' THEN updated_at ELSE NULL END as completed_at,
  CASE WHEN state = 'cancelled' THEN updated_at ELSE NULL END as cancelled_at,
  CASE WHEN state = 'failed' THEN updated_at ELSE NULL END as failed_at,
  created_at,
  updated_at
FROM print_queue;

DROP TABLE print_queue;
ALTER TABLE print_queue_new RENAME TO print_queue;

CREATE INDEX IF NOT EXISTS idx_print_queue_state ON print_queue(state);
CREATE INDEX IF NOT EXISTS idx_print_queue_order ON print_queue(order_id);
CREATE INDEX IF NOT EXISTS idx_print_queue_assigned ON print_queue(assigned_to);

-- Ensure one active job per order (prevents accidental double-prints)
CREATE UNIQUE INDEX IF NOT EXISTS idx_print_queue_one_active_job_per_order
ON print_queue(order_id)
WHERE state IN (
  'print_job_issued',
  'claimed',
  'printing',
  'printed_qc_pending',
  'qc_passed',
  'packed',
  'shipment_created',
  'shipped'
);

-- Backfill order.active_queue_id and align order.status with latest job state (if present)
UPDATE print_orders
SET active_queue_id = (
  SELECT pq.queue_id
  FROM print_queue pq
  WHERE pq.order_id = print_orders.order_id
  ORDER BY pq.created_at DESC
  LIMIT 1
)
WHERE EXISTS (SELECT 1 FROM print_queue pq WHERE pq.order_id = print_orders.order_id);

UPDATE print_orders
SET status = (
  SELECT pq.state
  FROM print_queue pq
  WHERE pq.queue_id = print_orders.active_queue_id
)
WHERE active_queue_id IS NOT NULL
  AND status NOT IN ('cancelled','completed');

-- -----------------------------------------
-- 3) Supporting records: QC + shipments
-- -----------------------------------------

CREATE TABLE IF NOT EXISTS print_qc_reports (
  qc_id TEXT PRIMARY KEY,
  queue_id TEXT NOT NULL UNIQUE,
  order_id TEXT NOT NULL,
  inspector_person_id TEXT NOT NULL,
  passed BOOLEAN NOT NULL,
  defect_codes TEXT, -- JSON array (optional)
  notes TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY(queue_id) REFERENCES print_queue(queue_id) ON DELETE CASCADE,
  FOREIGN KEY(order_id) REFERENCES print_orders(order_id) ON DELETE CASCADE,
  FOREIGN KEY(inspector_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_print_qc_reports_order ON print_qc_reports(order_id);
CREATE INDEX IF NOT EXISTS idx_print_qc_reports_passed ON print_qc_reports(passed);

CREATE TABLE IF NOT EXISTS print_shipments (
  shipment_id TEXT PRIMARY KEY,
  queue_id TEXT NOT NULL UNIQUE,
  order_id TEXT NOT NULL,
  carrier TEXT NOT NULL,
  tracking_number TEXT NOT NULL,
  label_ref TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL,
  created_by_person_id TEXT NOT NULL,
  shipped_at TEXT,
  shipped_by_person_id TEXT,
  FOREIGN KEY(queue_id) REFERENCES print_queue(queue_id) ON DELETE CASCADE,
  FOREIGN KEY(order_id) REFERENCES print_orders(order_id) ON DELETE CASCADE,
  FOREIGN KEY(created_by_person_id) REFERENCES people(person_id),
  FOREIGN KEY(shipped_by_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_print_shipments_order ON print_shipments(order_id);
CREATE INDEX IF NOT EXISTS idx_print_shipments_tracking ON print_shipments(tracking_number);

-- -----------------------------------------
-- 4) Enrich print_status_events for shop-floor auditability
-- -----------------------------------------

ALTER TABLE print_status_events ADD COLUMN queue_id TEXT;
ALTER TABLE print_status_events ADD COLUMN actor_person_id TEXT;
ALTER TABLE print_status_events ADD COLUMN reason_code TEXT;
ALTER TABLE print_status_events ADD COLUMN note TEXT;

CREATE INDEX IF NOT EXISTS idx_print_status_events_queue ON print_status_events(queue_id);
CREATE INDEX IF NOT EXISTS idx_print_status_events_actor ON print_status_events(actor_person_id);

-- Make print_status_events append-only
CREATE TRIGGER IF NOT EXISTS trg_print_status_events_immutable_update
BEFORE UPDATE ON print_status_events
BEGIN
  SELECT RAISE(ABORT, 'PRINT_STATUS_EVENTS_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_print_status_events_immutable_delete
BEFORE DELETE ON print_status_events
BEGIN
  SELECT RAISE(ABORT, 'PRINT_STATUS_EVENTS_IMMUTABLE');
END;

-- -----------------------------------------
-- 5) DB guards: immutability + state machine
-- -----------------------------------------

-- Completed is immutable (order)
CREATE TRIGGER IF NOT EXISTS trg_print_orders_completed_immutable_update
BEFORE UPDATE ON print_orders
WHEN OLD.status = 'completed'
BEGIN
  SELECT RAISE(ABORT, 'PRINT_ORDER_COMPLETED_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_print_orders_completed_immutable_delete
BEFORE DELETE ON print_orders
WHEN OLD.status = 'completed'
BEGIN
  SELECT RAISE(ABORT, 'PRINT_ORDER_COMPLETED_IMMUTABLE');
END;

-- Completed is immutable (job)
CREATE TRIGGER IF NOT EXISTS trg_print_queue_completed_immutable_update
BEFORE UPDATE ON print_queue
WHEN OLD.state = 'completed'
BEGIN
  SELECT RAISE(ABORT, 'PRINT_JOB_COMPLETED_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_print_queue_completed_immutable_delete
BEFORE DELETE ON print_queue
WHEN OLD.state = 'completed'
BEGIN
  SELECT RAISE(ABORT, 'PRINT_JOB_COMPLETED_IMMUTABLE');
END;

-- Prevent invalid initial job inserts (jobs must start at print_job_issued and cannot be created for completed/cancelled orders)
CREATE TRIGGER IF NOT EXISTS trg_print_queue_insert_guard
BEFORE INSERT ON print_queue
BEGIN
  SELECT CASE
    WHEN NEW.state = 'print_job_issued' THEN NULL
    ELSE RAISE(ABORT, 'PRINT_JOB_INVALID_INITIAL_STATE')
  END;
  SELECT CASE
    WHEN (SELECT status FROM print_orders WHERE order_id = NEW.order_id) NOT IN ('completed','cancelled') THEN NULL
    ELSE RAISE(ABORT, 'PRINT_ORDER_TERMINAL')
  END;
END;

-- Strict job state machine (preconditions + no skipping/jumping)
CREATE TRIGGER IF NOT EXISTS trg_print_queue_state_guard
BEFORE UPDATE OF state ON print_queue
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN OLD.state = NEW.state THEN NULL
    WHEN OLD.state = 'print_job_issued' AND NEW.state IN ('claimed','cancelled','failed') THEN NULL
    WHEN OLD.state = 'claimed' AND NEW.state IN ('printing','cancelled','failed') THEN NULL
    WHEN OLD.state = 'printing' AND NEW.state IN ('printed_qc_pending','failed') THEN NULL
    WHEN OLD.state = 'printed_qc_pending' AND NEW.state IN ('qc_passed','qc_failed','failed') THEN NULL
    WHEN OLD.state = 'qc_passed' AND NEW.state IN ('packed','failed') THEN NULL
    WHEN OLD.state = 'packed' AND NEW.state IN ('shipment_created','failed') THEN NULL
    WHEN OLD.state = 'shipment_created' AND NEW.state IN ('shipped','failed') THEN NULL
    WHEN OLD.state = 'shipped' AND NEW.state = 'completed' THEN NULL
    ELSE RAISE(ABORT, 'INVALID_PRINT_JOB_TRANSITION')
  END;
END;

-- QC transition requires QC report (and must match pass/fail)
CREATE TRIGGER IF NOT EXISTS trg_print_queue_qc_requires_report
BEFORE UPDATE OF state ON print_queue
FOR EACH ROW
WHEN NEW.state IN ('qc_passed','qc_failed')
BEGIN
  SELECT CASE
    WHEN NEW.state = 'qc_passed' AND EXISTS(
      SELECT 1 FROM print_qc_reports WHERE queue_id = OLD.queue_id AND passed = 1
    ) THEN NULL
    WHEN NEW.state = 'qc_failed' AND EXISTS(
      SELECT 1 FROM print_qc_reports WHERE queue_id = OLD.queue_id AND passed = 0
    ) THEN NULL
    ELSE RAISE(ABORT, 'PRINT_JOB_QC_REPORT_REQUIRED')
  END;
END;

-- Shipment transitions require shipment record
CREATE TRIGGER IF NOT EXISTS trg_print_queue_shipment_created_requires_record
BEFORE UPDATE OF state ON print_queue
FOR EACH ROW
WHEN NEW.state = 'shipment_created'
BEGIN
  SELECT CASE
    WHEN EXISTS(SELECT 1 FROM print_shipments WHERE queue_id = OLD.queue_id) THEN NULL
    ELSE RAISE(ABORT, 'PRINT_JOB_SHIPMENT_REQUIRED')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_print_queue_shipped_requires_shipped_at
BEFORE UPDATE OF state ON print_queue
FOR EACH ROW
WHEN NEW.state = 'shipped'
BEGIN
  SELECT CASE
    WHEN EXISTS(SELECT 1 FROM print_shipments WHERE queue_id = OLD.queue_id AND shipped_at IS NOT NULL) THEN NULL
    ELSE RAISE(ABORT, 'PRINT_JOB_SHIPMENT_NOT_SHIPPED')
  END;
END;

-- Strict order status machine (mirrors job chain + re-issue allowed after qc_failed/failed)
CREATE TRIGGER IF NOT EXISTS trg_print_orders_status_guard
BEFORE UPDATE OF status ON print_orders
FOR EACH ROW
BEGIN
  SELECT CASE
    WHEN OLD.status = NEW.status THEN NULL
    WHEN OLD.status = 'print_intent_created' AND NEW.status IN ('print_job_issued','cancelled') THEN NULL
    WHEN OLD.status = 'print_job_issued' AND NEW.status IN ('claimed','cancelled','failed') THEN NULL
    WHEN OLD.status = 'claimed' AND NEW.status IN ('printing','cancelled','failed') THEN NULL
    WHEN OLD.status = 'printing' AND NEW.status IN ('printed_qc_pending','failed') THEN NULL
    WHEN OLD.status = 'printed_qc_pending' AND NEW.status IN ('qc_passed','qc_failed','failed') THEN NULL
    WHEN OLD.status = 'qc_passed' AND NEW.status IN ('packed','failed') THEN NULL
    WHEN OLD.status = 'qc_failed' AND NEW.status IN ('print_job_issued','cancelled') THEN NULL
    WHEN OLD.status = 'packed' AND NEW.status IN ('shipment_created','failed') THEN NULL
    WHEN OLD.status = 'shipment_created' AND NEW.status IN ('shipped','failed') THEN NULL
    WHEN OLD.status = 'shipped' AND NEW.status = 'completed' THEN NULL
    WHEN OLD.status = 'failed' AND NEW.status IN ('print_job_issued','cancelled') THEN NULL
    ELSE RAISE(ABORT, 'INVALID_PRINT_ORDER_STATUS_TRANSITION')
  END;
END;

PRAGMA foreign_keys = ON;

