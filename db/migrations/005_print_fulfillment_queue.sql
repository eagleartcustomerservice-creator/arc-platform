-- Print fulfillment queue and status history

-- Add fulfillment_order_id to print_orders for internal provider tracking
ALTER TABLE print_orders ADD COLUMN fulfillment_order_id TEXT;

-- Print queue table (what the lab works from)
CREATE TABLE IF NOT EXISTS print_queue (
  queue_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 0,
  assigned_to TEXT,
  state TEXT NOT NULL CHECK(state IN ('queued','processing','printed','shipped','delivered','failed','cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(order_id) REFERENCES print_orders(order_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_print_queue_state ON print_queue(state);
CREATE INDEX IF NOT EXISTS idx_print_queue_order ON print_queue(order_id);

-- Print status events (append-only history)
CREATE TABLE IF NOT EXISTS print_status_events (
  event_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  source TEXT NOT NULL CHECK(source IN ('system','operator','internal_print_api','webhook')),
  payload_json TEXT,
  timestamp TEXT NOT NULL,
  FOREIGN KEY(order_id) REFERENCES print_orders(order_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_print_status_events_order ON print_status_events(order_id);
CREATE INDEX IF NOT EXISTS idx_print_status_events_to ON print_status_events(to_status);
