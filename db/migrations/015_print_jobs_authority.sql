PRAGMA foreign_keys = ON;

-- Optional but required if submitInternalOrder must read marketplace_order_id from print_orders
ALTER TABLE print_orders ADD COLUMN marketplace_order_id TEXT;

-- 1) Print jobs (authoritative)
CREATE TABLE IF NOT EXISTS print_jobs (
  job_id TEXT PRIMARY KEY,
  marketplace_order_id TEXT NOT NULL,
  print_order_id TEXT, -- optional link if you keep print_orders
  queue_id TEXT,       -- optional link if you keep print_queue
  status TEXT NOT NULL CHECK(status IN (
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
  assigned_to TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(marketplace_order_id) REFERENCES marketplace_orders(order_id) ON DELETE RESTRICT,
  FOREIGN KEY(print_order_id) REFERENCES print_orders(order_id) ON DELETE SET NULL,
  FOREIGN KEY(queue_id) REFERENCES print_queue(queue_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_print_jobs_order ON print_jobs(marketplace_order_id);
CREATE INDEX IF NOT EXISTS idx_print_jobs_status ON print_jobs(status);

-- 2) Print job events (append-only)
CREATE TABLE IF NOT EXISTS print_job_events (
  event_id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  marketplace_order_id TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_person_id TEXT,
  source TEXT NOT NULL CHECK(source IN ('system','operator','internal_print_api','webhook')),
  reason_code TEXT,
  note TEXT,
  payload_json TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY(job_id) REFERENCES print_jobs(job_id) ON DELETE CASCADE,
  FOREIGN KEY(marketplace_order_id) REFERENCES marketplace_orders(order_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_print_job_events_job ON print_job_events(job_id);
CREATE INDEX IF NOT EXISTS idx_print_job_events_order ON print_job_events(marketplace_order_id);

-- 3) Shipments (authoritative)
CREATE TABLE IF NOT EXISTS shipments (
  shipment_id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL UNIQUE,
  marketplace_order_id TEXT NOT NULL,
  carrier TEXT NOT NULL,
  tracking_number TEXT NOT NULL,
  label_ref TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL,
  created_by_person_id TEXT NOT NULL,
  shipped_at TEXT,
  shipped_by_person_id TEXT,
  FOREIGN KEY(job_id) REFERENCES print_jobs(job_id) ON DELETE RESTRICT,
  FOREIGN KEY(marketplace_order_id) REFERENCES marketplace_orders(order_id) ON DELETE RESTRICT,
  FOREIGN KEY(created_by_person_id) REFERENCES people(person_id),
  FOREIGN KEY(shipped_by_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_shipments_order ON shipments(marketplace_order_id);
CREATE INDEX IF NOT EXISTS idx_shipments_tracking ON shipments(tracking_number);

-- 4) Enforce append-only events
CREATE TRIGGER IF NOT EXISTS trg_print_job_events_immutable_update
BEFORE UPDATE ON print_job_events
BEGIN
  SELECT RAISE(ABORT, 'PRINT_JOB_EVENTS_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_print_job_events_immutable_delete
BEFORE DELETE ON print_job_events
BEGIN
  SELECT RAISE(ABORT, 'PRINT_JOB_EVENTS_IMMUTABLE');
END;
