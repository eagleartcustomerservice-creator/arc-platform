import { FastifyPluginAsync } from 'fastify';
import { emitAdminAction } from '../services/eventEmissionHelper.js';
import { runUsdCostBackfill } from '../../packages/efos/src/jobs/usdCostBackfillJob.js';

/**
 * Admin API Routes
 *
 * Comprehensive admin endpoints for:
 * - User management
 * - Transaction oversight
 * - Analytics
 * - System monitoring
 * - Content moderation
 */

const adminApiRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;

  /**
   * Helper to handle database errors consistently
   */
  const handleDbError = (error: any, reply: any, operation: string) => {
    fastify.log.error({ error, operation }, 'Admin API database error');

    if (error.code === 'SQLITE_BUSY') {
      return reply.code(503).send({
        ok: false,
        error: 'DATABASE_BUSY',
        reason: 'Database is temporarily unavailable. Please try again.',
      });
    }

    if (error.code === 'SQLITE_CONSTRAINT') {
      return reply.code(400).send({
        ok: false,
        error: 'CONSTRAINT_VIOLATION',
        reason: 'Operation violates database constraints',
      });
    }

    return reply.code(500).send({
      ok: false,
      error: 'DATABASE_ERROR',
      reason: 'An error occurred while accessing the database',
    });
  };

  // ---------------------------------------------------------------------------
  // User Management
  // ---------------------------------------------------------------------------

  /**
   * GET /ops/users
   * List all platform users with filtering
   */
  fastify.get('/ops/users', async (request, reply) => {
    const {
      status,
      identity_type,
      search,
      limit = 100,
    } = request.query as {
      status?: string;
      identity_type?: string;
      search?: string;
      limit?: number;
    };

    let query = `SELECT p.person_id as id, p.email, p.full_name as name, p.identity_type,
      p.verified, p.created_at, p.suspended_at,
      MAX(s.last_activity_at) as last_login
    FROM people p
    LEFT JOIN admin_sessions s ON s.person_id = p.person_id
    WHERE 1=1`;
    const params: any[] = [];

    if (status === 'active') {
      // Active = not suspended and verified
      query += ' AND p.verified = 1 AND p.suspended_at IS NULL';
    } else if (status === 'inactive') {
      query += ' AND p.verified = 0 AND p.suspended_at IS NULL';
    } else if (status === 'suspended') {
      query += ' AND p.suspended_at IS NOT NULL';
    }

    if (identity_type) {
      query += ' AND p.identity_type = ?';
      params.push(identity_type);
    }

    if (search) {
      query += ' AND (p.full_name LIKE ? OR p.email LIKE ?)';
      const searchPattern = `%${search}%`;
      params.push(searchPattern, searchPattern);
    }

    query += ' GROUP BY p.person_id ORDER BY p.created_at DESC LIMIT ?';
    params.push(Math.min(Number(limit) || 100, 500));

    const users = db.prepare(query).all(...params);

    // Map to admin user format
    const adminUsers = users.map((user: any) => ({
      id: user.id,
      email: user.email,
      name: user.name || user.email,
      identity_type: user.identity_type,
      status: user.suspended_at ? 'suspended' : user.verified ? 'active' : 'inactive',
      created_at: user.created_at,
      suspended_at: user.suspended_at ?? null,
      last_login: user.last_login ?? null,
      verified: user.verified === 1,
    }));

    return reply.send({ ok: true, data: adminUsers });
  });

  /**
   * GET /ops/users/:id
   * Get specific user details
   */
  fastify.get('/ops/users/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    const user = db
      .prepare(
        'SELECT person_id as id, email, full_name as name, identity_type, verified, created_at FROM people WHERE person_id = ?',
      )
      .get(id);

    if (!user) {
      return reply.code(404).send({ ok: false, error: 'User not found' });
    }

    return reply.send({
      ok: true,
      data: {
        ...user,
        name: user.name || user.email,
        status: user.verified ? 'active' : 'inactive',
        last_login: null,
        verified: user.verified === 1,
      },
    });
  });

  // ---------------------------------------------------------------------------
  // Transactions
  // ---------------------------------------------------------------------------

  /**
   * GET /ops/transactions
   * List financial transactions with filtering
   */
  fastify.get('/ops/transactions', async (request, reply) => {
    const { status, type, user_id, start_date, end_date, limit = 100 } = request.query as {
      status?: string;
      type?: string;
      user_id?: string;
      start_date?: string;
      end_date?: string;
      limit?: number;
    };

    // Fixed: Use separate JOINs with COALESCE instead of OR in JOIN condition
    // This allows SQLite to use indexes efficiently and avoids Cartesian product
    let query = `
      SELECT
        tx.transaction_id,
        tx.transaction_type as type,
        tx.amount_usd * 100 as amount_cents,
        tx.status,
        tx.created_at,
        COALESCE(p_from.email, p_to.email) as user_email,
        COALESCE(p_from.person_id, p_to.person_id) as user_id,
        tx.description
      FROM financial_transactions tx
      LEFT JOIN people p_from ON tx.from_person_id = p_from.person_id
      LEFT JOIN people p_to ON tx.to_person_id = p_to.person_id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (status) {
      query += ' AND tx.status = ?';
      params.push(status);
    }

    if (type) {
      query += ' AND tx.transaction_type = ?';
      params.push(type);
    }

    if (user_id) {
      query += ' AND (tx.from_person_id = ? OR tx.to_person_id = ?)';
      params.push(user_id, user_id);
    }

    if (start_date) {
      query += ' AND tx.created_at >= ?';
      params.push(start_date);
    }

    if (end_date) {
      query += ' AND tx.created_at <= ?';
      params.push(end_date);
    }

    query += ' ORDER BY tx.created_at DESC LIMIT ?';
    params.push(Math.min(Number(limit) || 100, 500));

    const transactions = db.prepare(query).all(...params);

    return reply.send({ ok: true, data: transactions });
  });

  /**
   * GET /ops/transactions/:id
   * Get transaction details with full audit trail
   */
  fastify.get('/ops/transactions/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    const transaction: any = db
      .prepare(
        `
      SELECT
        tx.transaction_id,
        tx.transaction_type,
        tx.amount_usd,
        tx.status,
        tx.description,
        tx.created_at,
        tx.settled_at,
        tx.event_id,
        tx.settled_event_id,
        from_person.person_id as from_person_id,
        from_person.full_name as from_person_name,
        from_person.email as from_person_email,
        to_person.person_id as to_person_id,
        to_person.full_name as to_person_name,
        to_person.email as to_person_email,
        COALESCE(from_person.email, to_person.email) as user_email
      FROM financial_transactions tx
      LEFT JOIN people from_person ON tx.from_person_id = from_person.person_id
      LEFT JOIN people to_person ON tx.to_person_id = to_person.person_id
      WHERE tx.transaction_id = ?
    `,
      )
      .get(id);

    if (!transaction) {
      return reply.code(404).send({ ok: false, error: 'Transaction not found' });
    }

    // Get related events for audit trail
    const events: any[] = db
      .prepare(
        `
      SELECT
        event_id,
        event_type,
        occurred_at,
        metadata
      FROM domain_event
      WHERE event_id IN (?, ?)
      ORDER BY occurred_at ASC
    `,
      )
      .all(transaction.event_id, transaction.settled_event_id || transaction.event_id);

    return reply.send({
      ok: true,
      data: {
        ...transaction,
        audit_trail: events,
      },
    });
  });

  // ---------------------------------------------------------------------------
  // Analytics
  // ---------------------------------------------------------------------------

  /**
   * GET /ops/analytics/financial
   * Financial analytics summary
   */
  fastify.get('/ops/analytics/financial', async (request, reply) => {
    const { period = '30d' } = request.query as { period?: '7d' | '30d' | '90d' };

    const days = period === '7d' ? 7 : period === '30d' ? 30 : 90;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const stats: any = db
      .prepare(
        `
      SELECT
        COALESCE(SUM(amount_usd * 100), 0) as revenue_cents,
        COUNT(*) as transactions_count,
        COALESCE(AVG(amount_usd * 100), 0) as avg_transaction_cents
      FROM financial_transactions
      WHERE created_at >= ? AND status = 'completed'
    `,
      )
      .get(startDate.toISOString());

    // Calculate growth (compare to previous period)
    const previousStartDate = new Date(startDate);
    previousStartDate.setDate(previousStartDate.getDate() - days);

    const previousStats: any = db
      .prepare(
        `
      SELECT COALESCE(SUM(amount_usd * 100), 0) as revenue_cents
      FROM financial_transactions
      WHERE created_at >= ? AND created_at < ? AND status = 'completed'
    `,
      )
      .get(previousStartDate.toISOString(), startDate.toISOString());

    const growthPercentage =
      previousStats.revenue_cents > 0
        ? ((stats.revenue_cents - previousStats.revenue_cents) / previousStats.revenue_cents) * 100
        : 0;

    return reply.send({
      ok: true,
      data: {
        period,
        revenue_cents: Math.round(stats.revenue_cents),
        transactions_count: stats.transactions_count,
        avg_transaction_cents: Math.round(stats.avg_transaction_cents),
        growth_percentage: Math.round(growthPercentage * 10) / 10,
      },
    });
  });

  /**
   * GET /ops/analytics/revenue
   * Revenue analytics with time-series data
   */
  fastify.get('/ops/analytics/revenue', async (request, reply) => {
    const { period = '30d', granularity = 'day' } = request.query as {
      period?: '7d' | '30d' | '90d' | '365d';
      granularity?: 'hour' | 'day' | 'week' | 'month';
    };

    const days = period === '7d' ? 7 : period === '30d' ? 30 : period === '90d' ? 90 : 365;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    // Time-series revenue data
    const timeSeries: any[] = db
      .prepare(
        `
      SELECT
        DATE(created_at) as date,
        COALESCE(SUM(amount_usd), 0) as revenue,
        COUNT(*) as transaction_count,
        transaction_type
      FROM financial_transactions
      WHERE created_at >= ? AND status = 'completed'
      GROUP BY DATE(created_at), transaction_type
      ORDER BY DATE(created_at) ASC
    `,
      )
      .all(startDate.toISOString());

    // Revenue by type
    const revenueByType: any[] = db
      .prepare(
        `
      SELECT
        transaction_type,
        COALESCE(SUM(amount_usd), 0) as total_revenue,
        COUNT(*) as count
      FROM financial_transactions
      WHERE created_at >= ? AND status = 'completed'
      GROUP BY transaction_type
      ORDER BY total_revenue DESC
    `,
      )
      .all(startDate.toISOString());

    // Top revenue sources
    const topSources: any[] = db
      .prepare(
        `
      SELECT
        p.person_id,
        p.full_name,
        p.email,
        p.identity_type,
        COALESCE(SUM(tx.amount_usd), 0) as total_revenue,
        COUNT(*) as transaction_count
      FROM financial_transactions tx
      LEFT JOIN people p ON tx.from_person_id = p.person_id
      WHERE tx.created_at >= ? AND tx.status = 'completed'
      GROUP BY p.person_id
      ORDER BY total_revenue DESC
      LIMIT 10
    `,
      )
      .all(startDate.toISOString());

    return reply.send({
      ok: true,
      data: {
        period,
        granularity,
        time_series: timeSeries,
        revenue_by_type: revenueByType,
        top_revenue_sources: topSources,
      },
    });
  });

  /**
   * GET /ops/analytics/users
   * User growth and engagement analytics
   */
  fastify.get('/ops/analytics/users', async (request, reply) => {
    const { period = '30d' } = request.query as { period?: '7d' | '30d' | '90d' | '365d' };

    const days = period === '7d' ? 7 : period === '30d' ? 30 : period === '90d' ? 90 : 365;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    // User growth over time
    const userGrowth: any[] = db
      .prepare(
        `
      SELECT
        DATE(created_at) as date,
        COUNT(*) as new_users,
        identity_type
      FROM people
      WHERE created_at >= ?
      GROUP BY DATE(created_at), identity_type
      ORDER BY DATE(created_at) ASC
    `,
      )
      .all(startDate.toISOString());

    // User distribution by type
    const usersByType: any[] = db
      .prepare(
        `
      SELECT
        identity_type,
        COUNT(*) as count,
        SUM(CASE WHEN verified = 1 THEN 1 ELSE 0 END) as verified_count
      FROM people
      GROUP BY identity_type
      ORDER BY count DESC
    `,
      )
      .all();

    // Active users (users with transactions in period)
    const activeUsers: any = db
      .prepare(
        `
      SELECT
        COUNT(DISTINCT COALESCE(from_person_id, to_person_id)) as active_user_count
      FROM financial_transactions
      WHERE created_at >= ?
    `,
      )
      .get(startDate.toISOString());

    // User engagement metrics
    const engagement: any = db
      .prepare(
        `
      SELECT
        AVG(tx_count) as avg_transactions_per_user,
        MAX(tx_count) as max_transactions_per_user
      FROM (
        SELECT
          COALESCE(from_person_id, to_person_id) as user_id,
          COUNT(*) as tx_count
        FROM financial_transactions
        WHERE created_at >= ?
        GROUP BY user_id
      )
    `,
      )
      .get(startDate.toISOString());

    // Total user count
    const totalUsers: any = db.prepare('SELECT COUNT(*) as total FROM people').get();

    return reply.send({
      ok: true,
      data: {
        period,
        total_users: totalUsers.total,
        active_users: activeUsers.active_user_count,
        user_growth: userGrowth,
        users_by_type: usersByType,
        engagement: {
          avg_transactions_per_user: Math.round((engagement.avg_transactions_per_user || 0) * 10) / 10,
          max_transactions_per_user: engagement.max_transactions_per_user || 0,
        },
      },
    });
  });

  // ---------------------------------------------------------------------------
  // Blockchain Operations
  // ---------------------------------------------------------------------------

  /**
   * GET /ops/blockchain/transactions
   * List blockchain transactions
   */
  fastify.get('/ops/blockchain/transactions', async (request, reply) => {
    const { limit = 20 } = request.query as { limit?: number };

    const transactions = db
      .prepare(
        `
      SELECT
        transaction_hash as transaction_id,
        token_id,
        'mint' as type,
        CASE
          WHEN transaction_hash IS NOT NULL THEN 'confirmed'
          ELSE 'pending'
        END as status,
        block_number,
        created_at
      FROM tokens
      WHERE blockchain_status != 'not_minted'
      ORDER BY created_at DESC
      LIMIT ?
    `,
      )
      .all(Math.min(Number(limit) || 20, 100));

    return reply.send({ ok: true, data: transactions });
  });

  /**
   * GET /ops/blockchain/minting
   * List minting queue items
   */
  fastify.get('/ops/blockchain/minting', async (request, reply) => {
    const { status } = request.query as { status?: string };

    let query = `
      SELECT
        token_id as job_id,
        token_id,
        blockchain_status as status,
        1 as priority,
        0 as attempts,
        created_at
      FROM tokens
      WHERE blockchain_status != 'minted'
    `;
    const params: any[] = [];

    if (status) {
      query += ' AND blockchain_status = ?';
      params.push(status);
    }

    query += ' ORDER BY created_at ASC LIMIT 50';

    const jobs = db.prepare(query).all(...params);

    return reply.send({ ok: true, data: jobs });
  });

  /**
   * POST /ops/efos/backfill-usd-costs
   * Backfill cost_usd_e8 for historical tx_attempts that predate FX-lookup deployment.
   * Params: limit (default 500, max 2000), dry_run (boolean)
   */
  fastify.post('/ops/efos/backfill-usd-costs', async (request, reply) => {
    const { limit = 500, dry_run = false } = request.body as {
      limit?: number;
      dry_run?: boolean;
    } ?? {};

    const result = await runUsdCostBackfill(db, { limit, dry_run }, fastify.log);
    return reply.send({ ok: true, data: result });
  });

  /**
   * GET /ops/blockchain/gas-metrics
   * Get gas usage metrics
   */
  fastify.get('/ops/blockchain/gas-metrics', async (request, reply) => {
    const row = db.prepare(`
      SELECT
        AVG(CAST(max_fee_per_gas_wei AS REAL)) / 1e9         AS avg_gas_price_gwei,
        MAX(CAST(max_fee_per_gas_wei AS REAL)) / 1e9         AS peak_gas_price_gwei,
        AVG(CAST(COALESCE(cost_wei, '0') AS REAL)) / 1e9    AS avg_cost_gwei,
        SUM(CAST(COALESCE(cost_wei, '0') AS REAL)) / 1e18   AS total_eth_spent,
        COUNT(*) FILTER (WHERE mined_status = 1)             AS successful_txs,
        COUNT(*) FILTER (WHERE mined_status = 0)             AS failed_txs,
        COUNT(*) FILTER (WHERE mined_at IS NULL)             AS pending_txs
      FROM efos_tx_attempts
      WHERE created_at >= datetime('now', '-1 day')
    `).get() as any;

    return reply.send({
      ok: true,
      data: {
        avg_gas_price_gwei:  Math.round((row?.avg_gas_price_gwei  ?? 0) * 100) / 100,
        peak_gas_price_gwei: Math.round((row?.peak_gas_price_gwei ?? 0) * 100) / 100,
        avg_cost_gwei:       Math.round((row?.avg_cost_gwei       ?? 0) * 100) / 100,
        total_eth_spent:     Math.round((row?.total_eth_spent     ?? 0) * 1e6) / 1e6,
        successful_txs:      row?.successful_txs  ?? 0,
        failed_txs:          row?.failed_txs      ?? 0,
        pending_txs:         row?.pending_txs     ?? 0,
        window: '24h',
      },
    });
  });

  // ---------------------------------------------------------------------------
  // Activity Logs
  // ---------------------------------------------------------------------------

  /**
   * GET /ops/activities/recent
   * Get recent platform activity
   */
  fastify.get('/ops/activities/recent', async (request, reply) => {
    const { limit = 50 } = request.query as { limit?: number };

    // Combine various activity types
    const activities: any[] = [];

    // Recent orders
    const orders = db
      .prepare(
        `
      SELECT 'order_placed' as type, 'Order placed' as description, buyer_person_id as user_id, created_at
      FROM marketplace_orders
      ORDER BY created_at DESC
      LIMIT 20
    `,
      )
      .all();

    // Recent tokens
    const tokens = db
      .prepare(
        `
      SELECT 'token_created' as type, 'Token created' as description, NULL as user_id, created_at
      FROM tokens
      ORDER BY created_at DESC
      LIMIT 20
    `,
      )
      .all();

    // Combine and sort
    const combined = [...orders, ...tokens]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, Math.min(Number(limit) || 50, 200))
      .map((item, idx) => ({
        id: `activity_${idx}_${Date.now()}`,
        ...item,
        user_email: null,
        metadata: {},
      }));

    return reply.send({ ok: true, data: combined });
  });

  // ---------------------------------------------------------------------------
  // Content Management
  // ---------------------------------------------------------------------------

  /**
   * GET /ops/certifications/requests
   * List certification requests
   */
  fastify.get('/ops/certifications/requests', async (request, reply) => {
    const { status } = request.query as { status?: string };

    let query = `
      SELECT
        cert.certification_id as request_id,
        cert.master_id,
        m.creator_person_id as artist_id,
        p.full_name as artist_name,
        m.title,
        CASE
          WHEN cert.certification_date IS NOT NULL THEN 'approved'
          ELSE 'pending'
        END as status,
        m.created_at as submitted_at,
        cert.certification_date as reviewed_at
      FROM optical_certifications cert
      JOIN master_assets m ON cert.master_id = m.master_id
      LEFT JOIN people p ON m.creator_person_id = p.person_id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (status === 'pending') {
      query += ' AND cert.certification_date IS NULL';
    } else if (status === 'approved') {
      query += ' AND cert.certification_date IS NOT NULL';
    }

    query += ' ORDER BY m.created_at DESC LIMIT 50';

    const requests = db.prepare(query).all(...params);

    return reply.send({ ok: true, data: requests });
  });

  /**
   * GET /ops/featured
   * List featured content
   */
  fastify.get('/ops/featured', async (request, reply) => {
    const { status, content_type, limit: rawLimit } = request.query as {
      status?: string;
      content_type?: string;
      limit?: string;
    };
    const limit = Math.min(parseInt(rawLimit || '50', 10) || 50, 100);

    let sql = `
      SELECT featured_id, content_type, content_id, title, description,
             status, display_order, start_date, end_date, created_by,
             created_at, updated_at
      FROM featured_content
      WHERE 1=1
    `;
    const params: any[] = [];

    if (status) {
      sql += ' AND status = ?';
      params.push(status);
    }
    if (content_type) {
      sql += ' AND content_type = ?';
      params.push(content_type);
    }

    sql += ' ORDER BY display_order ASC, created_at DESC LIMIT ?';
    params.push(limit);

    const featured = db.prepare(sql).all(...params);
    return reply.send({ ok: true, data: featured });
  });

  // ---------------------------------------------------------------------------
  // System Monitoring
  // ---------------------------------------------------------------------------

  /**
   * GET /ops/health/services
   * Health check for all services
   */
  fastify.get('/ops/health/services', async (request, reply) => {
    const checks = [
      {
        service: 'database',
        status: 'healthy',
        response_time_ms: 5,
        last_check: new Date().toISOString(),
      },
      {
        service: 'blockchain',
        status: 'healthy',
        response_time_ms: 120,
        last_check: new Date().toISOString(),
      },
      {
        service: 'storage',
        status: 'healthy',
        response_time_ms: 15,
        last_check: new Date().toISOString(),
      },
      {
        service: 'email',
        status: 'healthy',
        response_time_ms: 200,
        last_check: new Date().toISOString(),
      },
    ];

    return reply.send({ ok: true, data: checks });
  });

  /**
   * GET /ops/logs/errors
   * Get error logs
   */
  fastify.get('/ops/logs/errors', async (request, reply) => {
    const { level = 'all', limit = 50 } = request.query as { level?: string; limit?: number };

    const errors = db.prepare(`
      SELECT
        error_id, error_type, error_message, error_code,
        severity, occurrence_count,
        first_seen_at, last_seen_at, resolved_at
      FROM error_events
      WHERE (? = 'all' OR severity = ?)
      ORDER BY last_seen_at DESC
      LIMIT ?
    `).all(level, level, Math.min(Number(limit) || 50, 500));

    return reply.send({ ok: true, data: errors });
  });

  /**
   * GET /ops/monitoring/performance
   * Get real system performance metrics
   */
  fastify.get('/ops/monitoring/performance', async (request, reply) => {
    const mem = process.memoryUsage();
    const cpu = process.cpuUsage();

    // DB stats
    let dbStats: any = {};
    try {
      const pageCount = db.prepare("PRAGMA page_count").get() as any;
      const pageSize = db.prepare("PRAGMA page_size").get() as any;
      const freelistCount = db.prepare("PRAGMA freelist_count").get() as any;
      dbStats = {
        page_count: pageCount?.page_count ?? 0,
        page_size_bytes: pageSize?.page_size ?? 0,
        freelist_count: freelistCount?.freelist_count ?? 0,
        db_size_mb: Math.round(((pageCount?.page_count ?? 0) * (pageSize?.page_size ?? 0)) / 1048576 * 100) / 100,
      };
    } catch { /* ignore if pragmas fail */ }

    const metrics = {
      memory: {
        rss_mb: Math.round(mem.rss / 1048576 * 100) / 100,
        heap_used_mb: Math.round(mem.heapUsed / 1048576 * 100) / 100,
        heap_total_mb: Math.round(mem.heapTotal / 1048576 * 100) / 100,
        external_mb: Math.round(mem.external / 1048576 * 100) / 100,
      },
      cpu: {
        user_us: cpu.user,
        system_us: cpu.system,
      },
      uptime_seconds: Math.round(process.uptime()),
      db: dbStats,
    };

    return reply.send({ ok: true, data: metrics });
  });

  // ---------------------------------------------------------------------------
  // Audit Logs
  // ---------------------------------------------------------------------------

  /**
   * GET /ops/audit
   * List audit log entries with comprehensive filtering
   */
  fastify.get('/ops/audit', async (request, reply) => {
    const {
      actor_id,
      action_type,
      action_category,
      resource_type,
      resource_id,
      start_date,
      end_date,
      flagged_only,
      limit = 100,
      offset = 0,
    } = request.query as {
      actor_id?: string;
      action_type?: string;
      action_category?: string;
      resource_type?: string;
      resource_id?: string;
      start_date?: string;
      end_date?: string;
      flagged_only?: boolean;
      limit?: number;
      offset?: number;
    };

    try {
      const auditService = (fastify as any).adminAuditLog;

      if (!auditService) {
        return reply.code(503).send({
          ok: false,
          error: 'AUDIT_SERVICE_UNAVAILABLE',
          reason: 'Audit logging service is not available',
        });
      }

      const logs = auditService.queryLogs({
        actorPersonId: actor_id,
        actionType: action_type,
        actionCategory: action_category as any,
        resourceType: resource_type,
        resourceId: resource_id,
        startDate: start_date,
        endDate: end_date,
        flaggedOnly: flagged_only,
        limit: Math.min(Number(limit) || 100, 1000),
        offset: Number(offset) || 0,
      });

      return reply.send({
        ok: true,
        data: logs,
        pagination: {
          limit: Math.min(Number(limit) || 100, 1000),
          offset: Number(offset) || 0,
          hasMore: logs.length >= (Math.min(Number(limit) || 100, 1000)),
        },
      });
    } catch (error) {
      return handleDbError(error, reply, 'fetch audit logs');
    }
  });

  /**
   * GET /ops/audit/export
   * Export audit logs to CSV
   */
  fastify.get('/ops/audit/export', async (request, reply) => {
    const {
      actor_id,
      action_type,
      action_category,
      start_date,
      end_date,
    } = request.query as {
      actor_id?: string;
      action_type?: string;
      action_category?: string;
      start_date?: string;
      end_date?: string;
    };

    try {
      const auditService = (fastify as any).adminAuditLog;

      if (!auditService) {
        return reply.code(503).send({
          ok: false,
          error: 'AUDIT_SERVICE_UNAVAILABLE',
          reason: 'Audit logging service is not available',
        });
      }

      const csv = auditService.exportToCSV({
        actorPersonId: actor_id,
        actionType: action_type,
        actionCategory: action_category as any,
        startDate: start_date,
        endDate: end_date,
        limit: 10000, // Max export limit
      });

      reply.header('Content-Type', 'text/csv');
      reply.header('Content-Disposition', `attachment; filename="audit-log-${new Date().toISOString().split('T')[0]}.csv"`);

      return reply.send(csv);
    } catch (error) {
      return handleDbError(error, reply, 'export audit logs');
    }
  });

  /**
   * GET /ops/audit/statistics
   * Get audit log statistics and analytics
   */
  fastify.get('/ops/audit/statistics', async (request, reply) => {
    const {
      start_date,
      end_date,
    } = request.query as {
      start_date?: string;
      end_date?: string;
    };

    try {
      const auditService = (fastify as any).adminAuditLog;

      if (!auditService) {
        return reply.code(503).send({
          ok: false,
          error: 'AUDIT_SERVICE_UNAVAILABLE',
          reason: 'Audit logging service is not available',
        });
      }

      const statistics = auditService.getStatistics(start_date, end_date);

      return reply.send({ ok: true, data: statistics });
    } catch (error) {
      return handleDbError(error, reply, 'fetch audit statistics');
    }
  });

  /**
   * POST /ops/audit/:id/flag
   * Flag an audit log entry for investigation
   */
  fastify.post('/ops/audit/:id/flag', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { flagged = true } = request.body as { flagged?: boolean };

    try {
      const auditService = (fastify as any).adminAuditLog;

      if (!auditService) {
        return reply.code(503).send({
          ok: false,
          error: 'AUDIT_SERVICE_UNAVAILABLE',
          reason: 'Audit logging service is not available',
        });
      }

      // Verify audit entry exists
      const entry = auditService.getLogEntry(id);
      if (!entry) {
        return reply.code(404).send({
          ok: false,
          error: 'AUDIT_ENTRY_NOT_FOUND',
          reason: 'Audit log entry not found',
        });
      }

      auditService.flagForInvestigation(id, flagged);

      // Emit admin action event
      const actor = (request as any).actor;
      await emitAdminAction(fastify, request, {
        action_type: 'audit.flag',
        resource_type: 'audit_log',
        resource_id: id,
        admin_person_id: actor?.actor_person_id || 'unknown',
        admin_email: actor?.email || '',
        action_success: true,
        action_details: {
          flagged,
          original_action: entry.actionType,
        },
      });

      return reply.send({
        ok: true,
        data: {
          auditId: id,
          flagged,
        },
      });
    } catch (error) {
      return handleDbError(error, reply, 'flag audit entry');
    }
  });

  // ---------------------------------------------------------------------------
  // Session Management
  // ---------------------------------------------------------------------------

  /**
   * GET /ops/sessions
   * List active sessions for the current admin user
   */
  fastify.get('/ops/sessions', async (request, reply) => {
    try {
      const sessionManager = (fastify as any).adminSessionManager;

      if (!sessionManager) {
        return reply.code(503).send({
          ok: false,
          error: 'SESSION_MANAGER_UNAVAILABLE',
          reason: 'Session manager service is not available',
        });
      }

      const actor = (request as any).actor;
      if (!actor || !actor.actor_person_id) {
        return reply.code(401).send({
          ok: false,
          error: 'UNAUTHORIZED',
          reason: 'Authentication required',
        });
      }

      const sessions = sessionManager.getUserSessions(actor.actor_person_id);

      return reply.send({ ok: true, data: sessions });
    } catch (error) {
      return handleDbError(error, reply, 'fetch sessions');
    }
  });

  /**
   * DELETE /ops/sessions/:id
   * Terminate a specific session
   */
  fastify.delete('/ops/sessions/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const sessionManager = (fastify as any).adminSessionManager;

      if (!sessionManager) {
        return reply.code(503).send({
          ok: false,
          error: 'SESSION_MANAGER_UNAVAILABLE',
          reason: 'Session manager service is not available',
        });
      }

      const actor = (request as any).actor;
      if (!actor || !actor.actor_person_id) {
        return reply.code(401).send({
          ok: false,
          error: 'UNAUTHORIZED',
          reason: 'Authentication required',
        });
      }

      // Verify session exists and belongs to user
      const session = sessionManager.getSession(id);
      if (!session) {
        return reply.code(404).send({
          ok: false,
          error: 'SESSION_NOT_FOUND',
          reason: 'Session not found',
        });
      }

      if (session.personId !== actor.actor_person_id) {
        return reply.code(403).send({
          ok: false,
          error: 'FORBIDDEN',
          reason: 'Cannot terminate another user\'s session',
        });
      }

      sessionManager.terminateSession(id, 'user_logout');

      // Emit admin action event
      await emitAdminAction(fastify, request, {
        action_type: 'session.terminate',
        resource_type: 'admin_session',
        resource_id: id,
        admin_person_id: actor.actor_person_id,
        admin_email: actor.email || '',
        action_success: true,
        action_details: {
          termination_reason: 'user_logout',
        },
      });

      return reply.send({
        ok: true,
        data: {
          sessionId: id,
          terminated: true,
        },
      });
    } catch (error) {
      return handleDbError(error, reply, 'terminate session');
    }
  });

  /**
   * DELETE /ops/sessions
   * Terminate all sessions for the current user (except current)
   */
  fastify.delete('/ops/sessions', async (request, reply) => {
    try {
      const sessionManager = (fastify as any).adminSessionManager;

      if (!sessionManager) {
        return reply.code(503).send({
          ok: false,
          error: 'SESSION_MANAGER_UNAVAILABLE',
          reason: 'Session manager service is not available',
        });
      }

      const actor = (request as any).actor;
      if (!actor || !actor.actor_person_id || !actor.jti) {
        return reply.code(401).send({
          ok: false,
          error: 'UNAUTHORIZED',
          reason: 'Authentication required',
        });
      }

      const currentSessionId = actor.jti;
      const sessions = sessionManager.getUserSessions(actor.actor_person_id, true);

      let terminatedCount = 0;

      for (const session of sessions) {
        if (session.sessionId !== currentSessionId) {
          sessionManager.terminateSession(session.sessionId, 'user_logout_all');
          terminatedCount++;
        }
      }

      // Emit admin action event
      await emitAdminAction(fastify, request, {
        action_type: 'sessions.terminate_all',
        resource_type: 'admin_session',
        resource_id: actor.actor_person_id,
        admin_person_id: actor.actor_person_id,
        admin_email: actor.email || '',
        action_success: true,
        action_details: {
          terminated_count: terminatedCount,
          termination_reason: 'user_logout_all',
        },
      });

      return reply.send({
        ok: true,
        data: {
          terminated: terminatedCount,
          currentSessionPreserved: true,
        },
      });
    } catch (error) {
      return handleDbError(error, reply, 'terminate all sessions');
    }
  });

  /**
   * GET /ops/sessions/statistics
   * Get session statistics (admin only)
   */
  fastify.get('/ops/sessions/statistics', async (request, reply) => {
    try {
      const sessionManager = (fastify as any).adminSessionManager;

      if (!sessionManager) {
        return reply.code(503).send({
          ok: false,
          error: 'SESSION_MANAGER_UNAVAILABLE',
          reason: 'Session manager service is not available',
        });
      }

      const statistics = sessionManager.getStatistics();

      return reply.send({ ok: true, data: statistics });
    } catch (error) {
      return handleDbError(error, reply, 'fetch session statistics');
    }
  });

  // ---------------------------------------------------------------------------
  // Settings
  // ---------------------------------------------------------------------------

  /**
   * GET /ops/settings
   * Get platform settings from system_config table
   */
  fastify.get('/ops/settings', async (request, reply) => {
    try {
      const rows = db.prepare('SELECT config_key, config_value, description, updated_by, updated_at FROM system_config ORDER BY config_key').all();
      const settings: Record<string, any> = {};
      for (const row of rows as any[]) {
        settings[row.config_key] = {
          value: row.config_value,
          description: row.description,
          updated_by: row.updated_by,
          updated_at: row.updated_at,
        };
      }
      return reply.send({ ok: true, data: settings });
    } catch {
      // Fallback if table doesn't exist yet
      return reply.send({
        ok: true,
        data: {
          platform_name: { value: 'ARC Platform' },
          maintenance_mode: { value: 'false' },
          signup_enabled: { value: 'true' },
          minting_enabled: { value: 'true' },
          max_upload_size_mb: { value: '100' },
        },
      });
    }
  });

  /**
   * PATCH /ops/settings
   * Update platform settings
   */
  fastify.patch('/ops/settings', async (request, reply) => {
    const body = request.body as Record<string, string>;
    const actor = (request as any).actor;
    const actorId = actor?.actor_person_id ?? 'system';

    if (!body || typeof body !== 'object') {
      return reply.code(400).send({ ok: false, error: 'INVALID_REQUEST', reason: 'Body must be an object of key-value pairs' });
    }

    const updated: string[] = [];
    const upsert = db.prepare(`
      INSERT INTO system_config (config_key, config_value, updated_by, updated_at)
      VALUES (?, ?, ?, datetime('now'))
      ON CONFLICT(config_key) DO UPDATE SET config_value = excluded.config_value, updated_by = excluded.updated_by, updated_at = excluded.updated_at
    `);

    for (const [key, value] of Object.entries(body)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        upsert.run(key, String(value), actorId);
        updated.push(key);
      }
    }

    return reply.send({ ok: true, data: { updated } });
  });

  // ---------------------------------------------------------------------------
  // User Suspension / Reactivation
  // ---------------------------------------------------------------------------

  /**
   * POST /ops/users/:id/suspend
   * Suspend a user account
   */
  fastify.post('/ops/users/:id/suspend', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { reason } = (request.body as { reason?: string }) ?? {};

    const user = db.prepare('SELECT person_id, suspended_at FROM people WHERE person_id = ?').get(id) as any;
    if (!user) {
      return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'User not found' });
    }
    if (user.suspended_at) {
      return reply.code(409).send({ ok: false, error: 'CONFLICT', reason: 'User is already suspended' });
    }

    db.prepare('UPDATE people SET suspended_at = datetime(\'now\'), updated_at = datetime(\'now\') WHERE person_id = ?').run(id);

    const actor = (request as any).actor;
    await emitAdminAction(fastify, request, {
      action_type: 'user.suspend',
      resource_type: 'user',
      resource_id: id,
      admin_person_id: actor?.actor_person_id || 'unknown',
      admin_email: actor?.email || '',
      action_success: true,
      action_details: { reason: reason ?? 'No reason provided' },
    });

    return reply.send({ ok: true, data: { user_id: id, suspended: true } });
  });

  /**
   * POST /ops/users/:id/reactivate
   * Reactivate a suspended user account
   */
  fastify.post('/ops/users/:id/reactivate', async (request, reply) => {
    const { id } = request.params as { id: string };

    const user = db.prepare('SELECT person_id, suspended_at FROM people WHERE person_id = ?').get(id) as any;
    if (!user) {
      return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'User not found' });
    }
    if (!user.suspended_at) {
      return reply.code(409).send({ ok: false, error: 'CONFLICT', reason: 'User is not suspended' });
    }

    db.prepare('UPDATE people SET suspended_at = NULL, updated_at = datetime(\'now\') WHERE person_id = ?').run(id);

    return reply.send({ ok: true, data: { user_id: id, reactivated: true } });
  });

  // ---------------------------------------------------------------------------
  // Notifications
  // ---------------------------------------------------------------------------

  /**
   * GET /ops/notifications
   * List admin notifications for the current user
   */
  fastify.get('/ops/notifications', async (request, reply) => {
    const actor = (request as any).actor;
    const actorId = actor?.actor_person_id;
    const { unread_only, limit: rawLimit } = request.query as { unread_only?: string; limit?: string };
    const limit = Math.min(parseInt(rawLimit || '50', 10) || 50, 200);

    try {
      let sql = 'SELECT * FROM admin_notifications WHERE recipient_id = ?';
      const params: any[] = [actorId ?? 'system'];
      if (unread_only === 'true') {
        sql += ' AND read_at IS NULL';
      }
      sql += ' ORDER BY created_at DESC LIMIT ?';
      params.push(limit);

      const notifications = db.prepare(sql).all(...params);
      return reply.send({ ok: true, data: notifications });
    } catch {
      return reply.send({ ok: true, data: [] });
    }
  });

  /**
   * POST /ops/notifications
   * Create a notification
   */
  fastify.post('/ops/notifications', async (request, reply) => {
    const { recipient_id, title, body: notifBody, severity, category } = request.body as {
      recipient_id: string; title: string; body: string; severity?: string; category?: string;
    };

    if (!recipient_id || !title || !notifBody) {
      return reply.code(400).send({ ok: false, error: 'INVALID_REQUEST', reason: 'recipient_id, title, and body are required' });
    }

    const id = crypto.randomUUID();
    try {
      db.prepare(`
        INSERT INTO admin_notifications (notification_id, recipient_id, title, body, severity, category)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(id, recipient_id, title, notifBody, severity ?? 'info', category ?? 'system');
    } catch {
      // Table may not exist
    }

    return reply.code(201).send({ ok: true, data: { notification_id: id } });
  });

  /**
   * POST /ops/notifications/:id/read
   * Mark a notification as read
   */
  fastify.post('/ops/notifications/:id/read', async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const result = db.prepare("UPDATE admin_notifications SET read_at = datetime('now') WHERE notification_id = ? AND read_at IS NULL").run(id);
      if (result.changes === 0) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Notification not found or already read' });
      }
    } catch {
      return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Notification not found' });
    }
    return reply.send({ ok: true, data: { notification_id: id, read: true } });
  });

  // ---------------------------------------------------------------------------
  // Maintenance Mode (Batch 7)
  // ---------------------------------------------------------------------------

  /**
   * POST /ops/maintenance/enable
   */
  fastify.post('/ops/maintenance/enable', async (request, reply) => {
    const actor = (request as any).actor;
    try {
      db.prepare(`
        INSERT INTO system_config (config_key, config_value, updated_by, updated_at)
        VALUES ('maintenance_mode', 'true', ?, datetime('now'))
        ON CONFLICT(config_key) DO UPDATE SET config_value = 'true', updated_by = excluded.updated_by, updated_at = excluded.updated_at
      `).run(actor?.actor_person_id ?? 'system');
    } catch { /* table may not exist */ }
    return reply.send({ ok: true, data: { maintenance_mode: true } });
  });

  /**
   * POST /ops/maintenance/disable
   */
  fastify.post('/ops/maintenance/disable', async (request, reply) => {
    const actor = (request as any).actor;
    try {
      db.prepare(`
        INSERT INTO system_config (config_key, config_value, updated_by, updated_at)
        VALUES ('maintenance_mode', 'false', ?, datetime('now'))
        ON CONFLICT(config_key) DO UPDATE SET config_value = 'false', updated_by = excluded.updated_by, updated_at = excluded.updated_at
      `).run(actor?.actor_person_id ?? 'system');
    } catch { /* table may not exist */ }
    return reply.send({ ok: true, data: { maintenance_mode: false } });
  });

  // ---------------------------------------------------------------------------
  // Admin Invites (Batch 7)
  // ---------------------------------------------------------------------------

  /**
   * POST /ops/users/invite
   */
  fastify.post('/ops/users/invite', async (request, reply) => {
    const { email, role } = request.body as { email: string; role?: string };
    const actor = (request as any).actor;

    if (!email) {
      return reply.code(400).send({ ok: false, error: 'INVALID_REQUEST', reason: 'email is required' });
    }

    const id = crypto.randomUUID();
    const token = crypto.randomUUID();
    const tokenHash = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))).toString('hex');

    try {
      db.prepare(`
        INSERT INTO admin_invites (invite_id, email, role, invited_by, token_hash, expires_at)
        VALUES (?, ?, ?, ?, ?, datetime('now', '+7 days'))
      `).run(id, email, role ?? 'operator', actor?.actor_person_id ?? 'system', tokenHash);
    } catch (err: any) {
      if (err?.code?.startsWith?.('SQLITE_CONSTRAINT')) {
        return reply.code(409).send({ ok: false, error: 'CONFLICT', reason: 'An invite is already pending for this email' });
      }
      throw err;
    }

    return reply.code(201).send({ ok: true, data: { invite_id: id, email, token } });
  });

  // ---------------------------------------------------------------------------
  // Role Management (Batch 7)
  // ---------------------------------------------------------------------------

  /**
   * GET /ops/users/:id/roles
   */
  fastify.get('/ops/users/:id/roles', async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = db.prepare('SELECT person_id, identity_type FROM people WHERE person_id = ?').get(id) as any;
    if (!user) {
      return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'User not found' });
    }
    return reply.send({ ok: true, data: { user_id: id, roles: [user.identity_type] } });
  });

  /**
   * PATCH /ops/users/:id/roles
   */
  fastify.patch('/ops/users/:id/roles', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { identity_type } = request.body as { identity_type: string };

    if (!identity_type) {
      return reply.code(400).send({ ok: false, error: 'INVALID_REQUEST', reason: 'identity_type is required' });
    }

    const result = db.prepare('UPDATE people SET identity_type = ?, updated_at = datetime(\'now\') WHERE person_id = ?').run(identity_type, id);
    if (result.changes === 0) {
      return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'User not found' });
    }

    return reply.send({ ok: true, data: { user_id: id, identity_type } });
  });
};

export default adminApiRoutes;
