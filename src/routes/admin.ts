import { FastifyPluginAsync } from 'fastify';

/**
 * Admin Dashboard Routes
 *
 * Provides comprehensive views for platform operators:
 * - System overview and health
 * - Order management
 * - Financial reporting
 * - User activity
 * - Performance metrics
 */

const adminRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;

  /**
   * GET /admin/dashboard
   * Platform overview - key metrics and recent activity
   */
  fastify.get('/admin/dashboard', async (request, reply) => {
    const now = new Date();
    const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const last7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const last30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

    // Orders metrics
    const ordersLast24h: any = db
      .prepare(
        `
      SELECT COUNT(*) as count, COALESCE(SUM(total_usd), 0) as revenue
      FROM marketplace_orders
      WHERE created_at >= ?
    `,
      )
      .get(last24h);

    const ordersLast7d: any = db
      .prepare(
        `
      SELECT COUNT(*) as count, COALESCE(SUM(total_usd), 0) as revenue
      FROM marketplace_orders
      WHERE created_at >= ?
    `,
      )
      .get(last7d);

    const ordersLast30d: any = db
      .prepare(
        `
      SELECT COUNT(*) as count, COALESCE(SUM(total_usd), 0) as revenue
      FROM marketplace_orders
      WHERE created_at >= ?
    `,
      )
      .get(last30d);

    // Active listings
    const activeListings: any = db
      .prepare(
        `
      SELECT COUNT(*) as count
      FROM token_listings
      WHERE status = 'active'
    `,
      )
      .get();

    // Pending payouts
    const pendingPayouts: any = db
      .prepare(
        `
      SELECT COUNT(DISTINCT to_person_id) as artist_count,
             COALESCE(SUM(amount_usd), 0) as total_pending
      FROM financial_transactions
      WHERE status = 'pending' AND transaction_type IN ('sale', 'royalty')
    `,
      )
      .get();

    // Print queue
    const printQueue: any = db
      .prepare(
        `
      SELECT COUNT(*) as count
      FROM print_fulfillment_queue
      WHERE state = 'queued'
    `,
      )
      .get();

    // Token stats
    const tokenStats: any = db
      .prepare(
        `
      SELECT
        COUNT(*) as total_tokens,
        SUM(CASE WHEN status = 'minted' THEN 1 ELSE 0 END) as available,
        SUM(CASE WHEN status = 'sold' THEN 1 ELSE 0 END) as sold
      FROM tokens
    `,
      )
      .get();

    // Recent orders (last 10)
    const recentOrders = db
      .prepare(
        `
      SELECT
        o.order_id,
        o.order_number,
        o.buyer_person_id,
        p.full_name as buyer_name,
        o.total_usd,
        o.status,
        o.created_at
      FROM marketplace_orders o
      JOIN people p ON o.buyer_person_id = p.person_id
      ORDER BY o.created_at DESC
      LIMIT 10
    `,
      )
      .all();

    // System health
    const health = {
      database: 'healthy',
      timestamp: now.toISOString(),
      uptime_seconds: process.uptime(),
    };

    return reply.send({
      ok: true,
      data: {
        overview: {
          orders_24h: ordersLast24h.count,
          revenue_24h_usd: ordersLast24h.revenue,
          orders_7d: ordersLast7d.count,
          revenue_7d_usd: ordersLast7d.revenue,
          orders_30d: ordersLast30d.count,
          revenue_30d_usd: ordersLast30d.revenue,
          active_listings: activeListings.count,
          pending_payout_artists: pendingPayouts.artist_count,
          pending_payout_usd: pendingPayouts.total_pending,
          print_queue_items: printQueue.count,
          total_tokens: tokenStats.total_tokens,
          tokens_available: tokenStats.available,
          tokens_sold: tokenStats.sold,
        },
        recent_orders: recentOrders,
        health,
      },
    });
  });

  /**
   * GET /admin/orders
   * Order management - search, filter, and view orders
   */
  fastify.get('/admin/orders', async (request, reply) => {
    const query = request.query as any;

    const limit = parseInt(query.limit || '50');
    const offset = parseInt(query.offset || '0');
    const status = query.status;
    const buyer = query.buyer_person_id;
    const dateFrom = query.date_from;
    const dateTo = query.date_to;

    let sql = `
      SELECT
        o.order_id,
        o.order_number,
        o.buyer_person_id,
        p.full_name as buyer_name,
        p.email as buyer_email,
        o.total_usd,
        o.status,
        cs.payment_intent_id,
        o.created_at,
        COUNT(oi.order_item_id) as item_count
      FROM marketplace_orders o
      JOIN people p ON o.buyer_person_id = p.person_id
      LEFT JOIN checkout_sessions cs ON o.checkout_session_id = cs.session_id
      LEFT JOIN order_items oi ON o.order_id = oi.order_id
      WHERE 1=1
    `;

    const params: any[] = [];

    if (status) {
      sql += ` AND o.status = ?`;
      params.push(status);
    }

    if (buyer) {
      sql += ` AND o.buyer_person_id = ?`;
      params.push(buyer);
    }

    if (dateFrom) {
      sql += ` AND o.created_at >= ?`;
      params.push(dateFrom);
    }

    if (dateTo) {
      sql += ` AND o.created_at <= ?`;
      params.push(dateTo);
    }

    sql += `
      GROUP BY o.order_id
      ORDER BY o.created_at DESC
      LIMIT ? OFFSET ?
    `;

    params.push(limit, offset);

    const orders = db.prepare(sql).all(...params);

    // Get total count
    let countSql = `SELECT COUNT(*) as total FROM marketplace_orders o WHERE 1=1`;
    const countParams: any[] = [];

    if (status) {
      countSql += ` AND o.status = ?`;
      countParams.push(status);
    }
    if (buyer) {
      countSql += ` AND o.buyer_person_id = ?`;
      countParams.push(buyer);
    }
    if (dateFrom) {
      countSql += ` AND o.created_at >= ?`;
      countParams.push(dateFrom);
    }
    if (dateTo) {
      countSql += ` AND o.created_at <= ?`;
      countParams.push(dateTo);
    }

    const countResult: any = db.prepare(countSql).get(...countParams);

    return reply.send({
      ok: true,
      data: {
        orders,
        pagination: {
          limit,
          offset,
          total: countResult.total,
          has_more: offset + limit < countResult.total,
        },
      },
    });
  });

  /**
   * GET /admin/orders/:order_id
   * Order details
   */
  fastify.get('/admin/orders/:order_id', async (request, reply) => {
    const { order_id } = request.params as { order_id: string };

    const order: any = db
      .prepare(
        `
      SELECT
        o.*,
        p.full_name as buyer_name,
        p.email as buyer_email
      FROM marketplace_orders o
      JOIN people p ON o.buyer_person_id = p.person_id
      WHERE o.order_id = ?
    `,
      )
      .get(order_id);

    if (!order) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Order '${order_id}' not found`,
      });
    }

    const items = order.items_json ? JSON.parse(order.items_json) : [];

    const transactions = db
      .prepare(
        `
      SELECT * FROM financial_transactions
      WHERE related_order_id = ?
      ORDER BY created_at
    `,
      )
      .all(order_id);

    const printFulfillment = db
      .prepare(
        `
      SELECT * FROM print_fulfillment_queue
      WHERE marketplace_order_id = ?
    `,
      )
      .all(order_id);

    return reply.send({
      ok: true,
      data: {
        order,
        items,
        transactions,
        print_fulfillment: printFulfillment,
      },
    });
  });

  /**
   * GET /admin/health
   * System health check
   */
  fastify.get('/admin/health', async (request, reply) => {
    const health: any = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime_seconds: process.uptime(),
      version: '1.2.0',
      environment: process.env.NODE_ENV || 'development',
    };

    try {
      db.prepare('SELECT 1').get();
      health.database = { status: 'healthy' };
    } catch (err: any) {
      health.database = { status: 'unhealthy', error: err.message };
      health.status = 'degraded';
    }

    health.stripe = {
      enabled: process.env.STRIPE_ENABLED === 'true',
      configured: !!process.env.STRIPE_SECRET_KEY,
    };

    health.blockchain = {
      enabled: process.env.BLOCKCHAIN_ENABLED === 'true',
    };

    const printQueue: any = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM print_fulfillment_queue WHERE state = 'queued'
    `,
      )
      .get();

    health.queues = {
      print_fulfillment_pending: printQueue.count,
    };

    return reply.send({
      ok: true,
      data: health,
    });
  });
};

export default adminRoutes;
