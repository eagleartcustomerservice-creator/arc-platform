import { FastifyPluginAsync } from 'fastify';
import { EventEmitter } from '../services/eventEmitter.js';

/**
 * Analytics Routes
 *
 * Business intelligence endpoints powered by the event spine.
 * All queries are read-only and don't impact OLTP performance.
 */

const analyticsRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const eventEmitter = new EventEmitter(db, fastify.log);

  /**
   * GET /analytics/funnel
   * Conversion funnel metrics
   */
  fastify.get('/analytics/funnel', async (request, reply) => {
    const query = request.query as { days?: string };
    const days = parseInt(query.days || '30');

    const funnel = db
      .prepare(
        `
      SELECT
        DATE(occurred_at) as date,
        SUM(CASE WHEN event_type = 'asset.created' THEN 1 ELSE 0 END) as assets_created,
        SUM(CASE WHEN event_type = 'asset.certified' THEN 1 ELSE 0 END) as assets_certified,
        SUM(CASE WHEN event_type = 'token.listed' THEN 1 ELSE 0 END) as tokens_listed,
        SUM(CASE WHEN event_type = 'token.sold' THEN 1 ELSE 0 END) as tokens_sold
      FROM domain_event
      WHERE occurred_at >= datetime('now', '-${days} days')
      GROUP BY DATE(occurred_at)
      ORDER BY date
    `,
      )
      .all();

    // Calculate conversion rates
    const withRates = funnel.map((row: any) => ({
      date: row.date,
      assets_created: row.assets_created,
      assets_certified: row.assets_certified,
      tokens_listed: row.tokens_listed,
      tokens_sold: row.tokens_sold,
      cert_rate: row.assets_created > 0 ? Math.round((row.assets_certified / row.assets_created) * 100 * 100) / 100 : 0,
      list_rate:
        row.assets_certified > 0 ? Math.round((row.tokens_listed / row.assets_certified) * 100 * 100) / 100 : 0,
      sell_through_rate:
        row.tokens_listed > 0 ? Math.round((row.tokens_sold / row.tokens_listed) * 100 * 100) / 100 : 0,
    }));

    return reply.send({
      ok: true,
      data: {
        period_days: days,
        funnel: withRates,
      },
    });
  });

  /**
   * GET /analytics/lab-sla
   * Print lab SLA compliance metrics
   */
  fastify.get('/analytics/lab-sla', async (request, reply) => {
    const query = request.query as { days?: string };
    const days = parseInt(query.days || '30');

    // Get print job timelines
    const jobs: any[] = db
      .prepare(
        `
      SELECT
        json_extract(event_data, '$.queue_id') as queue_id,
        MIN(CASE WHEN event_type = 'lab.job_claimed' THEN occurred_at END) as claimed_at,
        MIN(CASE WHEN event_type = 'lab.printing_started' THEN occurred_at END) as started_at,
        MIN(CASE WHEN event_type = 'lab.print_completed' THEN occurred_at END) as completed_at,
        MIN(CASE WHEN event_type = 'lab.qc_passed' THEN occurred_at END) as qc_passed_at,
        MIN(CASE WHEN event_type = 'lab.shipped' THEN occurred_at END) as shipped_at
      FROM domain_event
      WHERE event_type LIKE 'lab.%'
        AND occurred_at >= datetime('now', '-${days} days')
      GROUP BY queue_id
    `,
      )
      .all();

    // Calculate SLA metrics (48-hour target from claim to ship)
    const slaHours = 48;
    let totalJobs = 0;
    let shippedJobs = 0;
    let withinSla = 0;
    let totalHours = 0;

    for (const job of jobs) {
      if (!job.claimed_at || !job.shipped_at) continue;

      totalJobs++;
      shippedJobs++;

      const claimedDate = new Date(job.claimed_at);
      const shippedDate = new Date(job.shipped_at);
      const hours = (shippedDate.getTime() - claimedDate.getTime()) / (1000 * 60 * 60);

      totalHours += hours;

      if (hours <= slaHours) {
        withinSla++;
      }
    }

    const avgHours = shippedJobs > 0 ? Math.round((totalHours / shippedJobs) * 100) / 100 : 0;
    const slaCompliance = shippedJobs > 0 ? Math.round((withinSla / shippedJobs) * 100 * 100) / 100 : 0;

    return reply.send({
      ok: true,
      data: {
        period_days: days,
        total_jobs: totalJobs,
        shipped_jobs: shippedJobs,
        avg_hours: avgHours,
        within_sla: withinSla,
        sla_compliance_pct: slaCompliance,
        sla_target_hours: slaHours,
      },
    });
  });

  /**
   * GET /analytics/top-artists
   * Top artists by revenue
   */
  fastify.get('/analytics/top-artists', async (request, reply) => {
    const query = request.query as { days?: string; limit?: string };
    const days = parseInt(query.days || '90');
    const limit = parseInt(query.limit || '20');

    const artists = db
      .prepare(
        `
      SELECT
        json_extract(event_data, '$.seller_person_id') as artist_id,
        COUNT(*) as sales_count,
        SUM(CAST(json_extract(event_data, '$.price_usd') AS REAL)) as total_revenue
      FROM domain_event
      WHERE event_type = 'token.sold'
        AND occurred_at >= datetime('now', '-${days} days')
      GROUP BY artist_id
      ORDER BY total_revenue DESC
      LIMIT ${limit}
    `,
      )
      .all();

    return reply.send({
      ok: true,
      data: {
        period_days: days,
        artists: artists.map((a: any) => ({
          artist_id: a.artist_id,
          sales_count: a.sales_count,
          total_revenue_usd: Math.round(a.total_revenue * 100) / 100,
          avg_sale_price_usd: Math.round((a.total_revenue / a.sales_count) * 100) / 100,
        })),
      },
    });
  });

  /**
   * GET /analytics/defect-rates
   * QC defect rates over time
   */
  fastify.get('/analytics/defect-rates', async (request, reply) => {
    const query = request.query as { days?: string };
    const days = parseInt(query.days || '90');

    const qcResults = db
      .prepare(
        `
      SELECT
        DATE(occurred_at, 'weekday 0', '-6 days') as week_start,
        SUM(CASE WHEN event_type = 'lab.qc_passed' THEN 1 ELSE 0 END) as passed,
        SUM(CASE WHEN event_type = 'lab.qc_failed' THEN 1 ELSE 0 END) as failed
      FROM domain_event
      WHERE event_type IN ('lab.qc_passed', 'lab.qc_failed')
        AND occurred_at >= datetime('now', '-${days} days')
      GROUP BY week_start
      ORDER BY week_start
    `,
      )
      .all();

    const withDefectRate = qcResults.map((row: any) => ({
      week_start: row.week_start,
      passed: row.passed,
      failed: row.failed,
      total: row.passed + row.failed,
      defect_rate_pct:
        row.passed + row.failed > 0 ? Math.round((row.failed / (row.passed + row.failed)) * 100 * 100) / 100 : 0,
    }));

    return reply.send({
      ok: true,
      data: {
        period_days: days,
        weekly_qc: withDefectRate,
      },
    });
  });

  /**
   * GET /analytics/revenue
   * Daily revenue metrics
   */
  fastify.get('/analytics/revenue', async (request, reply) => {
    const query = request.query as { days?: string };
    const days = parseInt(query.days || '30');

    const revenue = db
      .prepare(
        `
      SELECT * FROM v_daily_revenue
      WHERE date >= date('now', '-${days} days')
      ORDER BY date
    `,
      )
      .all();

    return reply.send({
      ok: true,
      data: {
        period_days: days,
        daily_revenue: revenue,
      },
    });
  });

  /**
   * GET /analytics/event-counts
   * Event counts by type
   */
  fastify.get('/analytics/event-counts', async (request, reply) => {
    const query = request.query as { days?: string };
    const days = query.days ? parseInt(query.days) : undefined;

    let startDate: Date | undefined;
    let endDate: Date | undefined;

    if (days) {
      endDate = new Date();
      startDate = new Date(endDate.getTime() - days * 24 * 60 * 60 * 1000);
    }

    const counts = eventEmitter.getEventCounts(startDate, endDate);

    return reply.send({
      ok: true,
      data: {
        period_days: days || 'all_time',
        event_counts: counts,
      },
    });
  });

  /**
   * GET /analytics/event-stream/:aggregate_type/:aggregate_id
   * Get event stream for an aggregate (audit trail)
   */
  fastify.get('/analytics/event-stream/:aggregate_type/:aggregate_id', async (request, reply) => {
    const { aggregate_type, aggregate_id } = request.params as {
      aggregate_type: string;
      aggregate_id: string;
    };

    const events = eventEmitter.getEventStream(aggregate_type, aggregate_id);

    return reply.send({
      ok: true,
      data: {
        aggregate_type,
        aggregate_id,
        event_count: events.length,
        events,
      },
    });
  });

  /**
   * GET /analytics/recent-events
   * Recent events (monitoring)
   */
  fastify.get('/analytics/recent-events', async (request, reply) => {
    const query = request.query as { limit?: string };
    const limit = parseInt(query.limit || '100');

    const events = eventEmitter.getRecentEvents(limit);

    return reply.send({
      ok: true,
      data: {
        limit,
        events,
      },
    });
  });

  /**
   * GET /analytics/correlation/:correlation_id
   * Trace a flow by correlation ID
   */
  fastify.get('/analytics/correlation/:correlation_id', async (request, reply) => {
    const { correlation_id } = request.params as { correlation_id: string };

    const events = eventEmitter.getEventsByCorrelation(correlation_id);

    return reply.send({
      ok: true,
      data: {
        correlation_id,
        event_count: events.length,
        events,
      },
    });
  });

  /**
   * GET /analytics/asset-lifecycle
   * Asset lifecycle timelines
   */
  fastify.get('/analytics/asset-lifecycle', async (request, reply) => {
    const query = request.query as { limit?: string; days?: string };
    const limit = parseInt(query.limit || '100');
    const days = parseInt(query.days || '30');

    const lifecycles = db
      .prepare(
        `
      SELECT * FROM v_asset_lifecycle
      WHERE created_at >= datetime('now', '-${days} days')
      ORDER BY created_at DESC
      LIMIT ${limit}
    `,
      )
      .all();

    return reply.send({
      ok: true,
      data: {
        period_days: days,
        limit,
        lifecycles,
      },
    });
  });
};

export default analyticsRoutes;
