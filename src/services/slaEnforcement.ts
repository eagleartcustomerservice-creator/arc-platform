/**
 * SLA Enforcement Service
 *
 * Manages SLA deadlines for print orders. Each state transition sets a
 * new sla_due_at based on the configured target hours for that stage.
 * The watchdog polls for overdue orders and marks them as breached.
 *
 * SLA targets represent maximum acceptable time in each non-terminal state.
 */

import { randomUUID } from 'crypto';

/**
 * Per-state SLA targets in hours.
 * Total end-to-end SLA: ~96h (4 days).
 */
export const SLA_TARGETS: Record<string, number> = {
  print_job_issued: 4, // Partner must claim within 4h
  claimed: 24, // Printing should start within 24h of claim
  printing: 24, // Printing itself should complete in 24h
  printed_qc_pending: 8, // QC inspection within 8h
  qc_passed: 4, // Packing within 4h of QC pass
  packed: 48, // Shipment created within 48h of pack
  shipment_created: 4, // Handed to carrier within 4h
  shipped: 168, // Delivery within 7 days of ship (carrier-dependent)
};

/** Terminal states — no SLA applies */
const TERMINAL_STATES = new Set(['completed', 'cancelled', 'failed', 'qc_failed']);

/**
 * Set the SLA deadline for an order based on its new status.
 * Called after every successful state transition.
 */
export function setSLADeadline(db: any, orderId: string, toStatus: string): void {
  const targetHours = SLA_TARGETS[toStatus];
  if (!targetHours || TERMINAL_STATES.has(toStatus)) {
    // Terminal states or unknown statuses don't get deadlines
    return;
  }

  const dueAt = new Date(Date.now() + targetHours * 60 * 60 * 1000).toISOString();

  db.prepare(
    `
    UPDATE print_orders
    SET sla_due_at = ?, sla_breached = 0, sla_breach_at = NULL, updated_at = datetime('now')
    WHERE order_id = ?
  `,
  ).run(dueAt, orderId);
}

/**
 * Clear SLA deadline (for terminal states).
 */
export function clearSLADeadline(db: any, orderId: string): void {
  db.prepare(
    `
    UPDATE print_orders
    SET sla_due_at = NULL, updated_at = datetime('now')
    WHERE order_id = ?
  `,
  ).run(orderId);
}

/**
 * Check for SLA breaches: orders past their deadline that haven't been flagged.
 * Returns the number of newly breached orders.
 */
export function checkBreaches(db: any, logger?: any): number {
  const now = new Date().toISOString();

  const overdue: any[] = db
    .prepare(
      `
    SELECT order_id, status, sla_due_at
    FROM print_orders
    WHERE sla_due_at IS NOT NULL
      AND sla_due_at < ?
      AND sla_breached = 0
      AND status NOT IN ('completed', 'cancelled', 'failed', 'qc_failed')
  `,
    )
    .all(now);

  if (overdue.length === 0) return 0;

  const markBreached = db.prepare(`
    UPDATE print_orders
    SET sla_breached = 1, sla_breach_at = ?, updated_at = datetime('now')
    WHERE order_id = ?
  `);

  const insertBreach = db.prepare(`
    INSERT INTO sla_breach_events (breach_id, order_id, breached_status, sla_target_hours, deadline, breached_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const markAll = db.transaction(() => {
    for (const order of overdue) {
      const targetHours = SLA_TARGETS[order.status] || 0;

      markBreached.run(now, order.order_id);

      insertBreach.run(
        `breach_${randomUUID().replace(/-/g, '').slice(0, 20)}`,
        order.order_id,
        order.status,
        targetHours,
        order.sla_due_at,
        now,
      );

      if (logger) {
        logger.warn(
          {
            order_id: order.order_id,
            status: order.status,
            sla_due_at: order.sla_due_at,
            target_hours: targetHours,
          },
          'SLA breach detected',
        );
      }
    }
  });

  markAll();
  return overdue.length;
}

/**
 * Get SLA breach report: breach rates by status stage.
 */
export function getSLAReport(db: any, days: number = 30): any {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const byStatus: any[] = db
    .prepare(
      `
    SELECT
      breached_status,
      COUNT(*) as breach_count,
      ROUND(AVG(sla_target_hours), 1) as avg_target_hours
    FROM sla_breach_events
    WHERE breached_at >= ?
    GROUP BY breached_status
    ORDER BY breach_count DESC
  `,
    )
    .all(since);

  const total: any = db
    .prepare(
      `
    SELECT
      COUNT(*) as total_breaches,
      COUNT(DISTINCT order_id) as unique_orders
    FROM sla_breach_events
    WHERE breached_at >= ?
  `,
    )
    .get(since);

  // Overall compliance rate
  const allOrders: any = db
    .prepare(
      `
    SELECT
      COUNT(*) as total_orders,
      SUM(CASE WHEN sla_breached = 1 THEN 1 ELSE 0 END) as breached_orders
    FROM print_orders
    WHERE created_at >= ?
  `,
    )
    .get(since);

  const complianceRate =
    allOrders.total_orders > 0
      ? (((allOrders.total_orders - allOrders.breached_orders) / allOrders.total_orders) * 100).toFixed(1)
      : '100.0';

  return {
    period_days: days,
    total_breaches: total.total_breaches || 0,
    unique_orders_breached: total.unique_orders || 0,
    compliance_rate_percent: parseFloat(complianceRate),
    by_status: byStatus,
  };
}
