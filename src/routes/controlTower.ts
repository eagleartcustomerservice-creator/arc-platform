import { FastifyPluginAsync } from 'fastify';
import { CAPABILITIES } from '../auth/capabilities.js';
import { requireCapability } from '../auth/guard.js';

type CountRow = { count: number };
type SumRow = { sum: number | null };

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function countWhereDate(db: any, table: string, column: string, date: string): number {
  const row = db
    .prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE substr(${column}, 1, 10) = ?`)
    .get(date) as CountRow;
  return Number(row?.count ?? 0);
}

function count(db: any, sql: string, params: any[] = []): number {
  const row = db.prepare(sql).get(...params) as CountRow;
  return Number(row?.count ?? 0);
}

function sum(db: any, sql: string, params: any[] = []): number {
  const row = db.prepare(sql).get(...params) as SumRow;
  return Number(row?.sum ?? 0);
}

const controlTowerRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/ops/control-tower/summary',
    { preHandler: requireCapability(CAPABILITIES.OPS_CONTROL_TOWER_READ) },
    async (_request, reply) => {
      const db = (fastify as any).db;
      const today = todayKey();

      const peopleCreatedToday = countWhereDate(db, 'people', 'created_at', today);

      const mastersPendingCertification = count(
        db,
        `SELECT COUNT(*) AS count
         FROM master_assets
         WHERE COALESCE(is_certified, 0) = 0
           AND state IN ('captured','mastered','activated','distributed')`,
      );

      const marketplaceOrdersToday = countWhereDate(db, 'marketplace_orders', 'created_at', today);
      const checkoutSessionsToday = countWhereDate(db, 'checkout_sessions', 'created_at', today);

      const activeListings = count(
        db,
        `SELECT COUNT(*) AS count
         FROM token_listings
         WHERE status = 'active'
           AND (expires_at IS NULL OR expires_at > datetime('now'))`,
      );

      const printQueueActive = count(
        db,
        `SELECT COUNT(*) AS count
         FROM print_queue
         WHERE state NOT IN ('completed','failed','cancelled')`,
      );

      const printQueueByState = db
        .prepare(
          `SELECT state, COUNT(*) AS count
           FROM print_queue
           GROUP BY state`,
        )
        .all() as Array<{ state: string; count: number }>;

      const printOrdersByStatus = db
        .prepare(
          `SELECT status, COUNT(*) AS count
           FROM print_orders
           GROUP BY status`,
        )
        .all() as Array<{ status: string; count: number }>;

      const licensesByStatus = db
        .prepare(
          `SELECT status, COUNT(*) AS count
           FROM licenses
           GROUP BY status`,
        )
        .all() as Array<{ status: string; count: number }>;

      const finTxCountToday = countWhereDate(db, 'financial_transactions', 'created_at', today);
      const finTxUsdToday = sum(
        db,
        `SELECT SUM(amount_usd) AS sum
         FROM financial_transactions
         WHERE substr(created_at, 1, 10) = ?`,
        [today],
      );

      const blockchainEventsToday = countWhereDate(db, 'blockchain_events', 'detected_at', today);

      // Top selling artworks (by completed order count)
      const topSelling = db
        .prepare(
          `SELECT ma.title, p.full_name AS artist,
                  COUNT(DISTINCT oi.order_id) AS sales_count,
                  COALESCE(SUM(oi.price_cents), 0) / 100.0 AS revenue_usd
           FROM master_assets ma
           JOIN tokens t ON t.master_id = ma.master_id
           JOIN order_items oi ON oi.token_id = t.token_id
           JOIN marketplace_orders mo ON mo.order_id = oi.order_id
           JOIN people p ON ma.creator_person_id = p.person_id
           WHERE mo.status IN ('settled','completed','shipped','delivered')
           GROUP BY ma.master_id ORDER BY sales_count DESC LIMIT 5`,
        )
        .all() as Array<{ title: string; artist: string; sales_count: number; revenue_usd: number }>;

      // Print trend (last 7 days)
      const printTrend7d = db
        .prepare(
          `SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS count
           FROM print_queue
           WHERE created_at >= date('now', '-6 days')
           GROUP BY substr(created_at, 1, 10)
           ORDER BY date`,
        )
        .all() as Array<{ date: string; count: number }>;

      // Transaction trend (last 7 days)
      const txTrend7d = db
        .prepare(
          `SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS count
           FROM financial_transactions
           WHERE created_at >= date('now', '-6 days')
           GROUP BY substr(created_at, 1, 10)
           ORDER BY date`,
        )
        .all() as Array<{ date: string; count: number }>;

      // Extract active/pending from licensesByStatus
      const activeCount = licensesByStatus.find((r) => r.status === 'active')?.count ?? 0;
      const pendingCount = licensesByStatus.find((r) => r.status === 'pending')?.count ?? 0;

      return reply.send({
        ok: true,
        as_of: new Date().toISOString(),
        today,
        panels: {
          ecosystem_health: {
            people_created_today: peopleCreatedToday,
            masters_pending_certification: mastersPendingCertification,
            marketplace_orders_today: marketplaceOrdersToday,
            print_queue_active: printQueueActive,
          },
          marketplace_ops: {
            active_listings: activeListings,
            checkout_sessions_today: checkoutSessionsToday,
            marketplace_orders_today: marketplaceOrdersToday,
            top_selling: topSelling,
          },
          print_fulfillment: {
            print_queue_active: printQueueActive,
            print_queue_by_state: printQueueByState,
            print_orders_by_status: printOrdersByStatus,
            print_trend_7d: printTrend7d,
          },
          arc_tv: {
            plans_with_arc_tv: count(
              db,
              `SELECT COUNT(*) AS count FROM subscription_plans WHERE includes_arc_tv_content = 1`,
            ),
            active_subscriptions_with_arc_tv: count(
              db,
              `SELECT COUNT(*) AS count
               FROM enterprise_subscriptions es
               JOIN subscription_plans sp ON sp.plan_code = es.plan_code
               WHERE sp.includes_arc_tv_content = 1
                 AND es.status = 'active'`,
            ),
          },
          licensing_enterprise: {
            licenses_by_status: licensesByStatus,
            active_count: activeCount,
            pending_count: pendingCount,
          },
          arc_coin_blockchain: {
            financial_transactions_today: {
              count: finTxCountToday,
              amount_usd: finTxUsdToday,
            },
            blockchain_events_today: blockchainEventsToday,
            tx_trend_7d: txTrend7d,
          },
        },
      });
    },
  );
};

export default controlTowerRoutes;
