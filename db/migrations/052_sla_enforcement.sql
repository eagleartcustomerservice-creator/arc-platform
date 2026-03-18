-- ================================================================
-- 052 SLA Enforcement
-- Adds SLA deadline tracking columns to print_orders and an
-- append-only breach event table for escalation audit.
-- ================================================================

-- Add SLA columns to print_orders
ALTER TABLE print_orders ADD COLUMN sla_due_at TEXT;
ALTER TABLE print_orders ADD COLUMN sla_breached INTEGER DEFAULT 0;
ALTER TABLE print_orders ADD COLUMN sla_breach_at TEXT;

-- Index for watchdog polling: orders approaching/past deadline that haven't been flagged
CREATE INDEX IF NOT EXISTS idx_print_orders_sla_due ON print_orders(sla_due_at)
  WHERE sla_due_at IS NOT NULL
    AND sla_breached = 0
    AND status NOT IN ('completed','cancelled','failed');

-- Append-only breach event log for escalation and audit
CREATE TABLE IF NOT EXISTS sla_breach_events (
  breach_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  breached_status TEXT NOT NULL,
  sla_target_hours REAL NOT NULL,
  deadline TEXT NOT NULL,
  breached_at TEXT NOT NULL DEFAULT (datetime('now')),
  escalation_level INTEGER DEFAULT 1,
  FOREIGN KEY(order_id) REFERENCES print_orders(order_id)
);

CREATE INDEX IF NOT EXISTS idx_sla_breach_order ON sla_breach_events(order_id);
CREATE INDEX IF NOT EXISTS idx_sla_breach_at ON sla_breach_events(breached_at);
