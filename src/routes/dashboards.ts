/**
 * Dashboard Routes
 *
 * Provides unified dashboard endpoints for operational monitoring:
 * - System health overview
 * - Real-time metrics
 * - Component status
 * - Time-series data for charts
 * - Top issues requiring attention
 *
 * Authorization: Admin/operator only (configured in routeMap)
 */

import { FastifyPluginAsync } from 'fastify';
import DashboardMetricsService from '../services/dashboardMetrics.js';

const dashboardRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const dashboardService = new DashboardMetricsService(db, fastify.log);

  /**
   * GET /ops/dashboard/overview
   * Get comprehensive dashboard overview with all key metrics
   */
  fastify.get('/ops/dashboard/overview', async (request, reply) => {
    const overview = dashboardService.getDashboardOverview();

    return reply.send({
      ok: true,
      data: overview,
      timestamp: new Date().toISOString(),
    });
  });

  /**
   * GET /ops/dashboard/health
   * Get system health status
   */
  fastify.get('/ops/dashboard/health', async (request, reply) => {
    const health = dashboardService.getSystemHealth();

    return reply.send({
      ok: true,
      data: {
        health,
        status_code: health.overall_status === 'healthy' ? 200 : health.overall_status === 'degraded' ? 503 : 500,
      },
      timestamp: new Date().toISOString(),
    });
  });

  /**
   * GET /ops/dashboard/components
   * Get detailed component metrics
   */
  fastify.get('/ops/dashboard/components', async (request, reply) => {
    const components = dashboardService.getComponentMetrics();

    return reply.send({
      ok: true,
      data: {
        components,
        total_components: components.length,
        healthy_components: components.filter((c) => c.status === 'healthy').length,
        degraded_components: components.filter((c) => c.status === 'degraded').length,
        critical_components: components.filter((c) => c.status === 'critical').length,
      },
      timestamp: new Date().toISOString(),
    });
  });

  /**
   * GET /ops/dashboard/timeseries
   * Get time-series metrics for charts
   */
  fastify.get('/ops/dashboard/timeseries', async (request, reply) => {
    const query = request.query as any;
    const hours = query.hours ? parseInt(query.hours, 10) : 24;

    if (hours < 1 || hours > 168) {
      return reply.status(400).send({
        ok: false,
        error: 'hours parameter must be between 1 and 168 (7 days)',
      });
    }

    const timeseries = dashboardService.getTimeSeriesMetrics(hours);

    return reply.send({
      ok: true,
      data: {
        timeseries,
        period_hours: hours,
        data_points: timeseries.timestamps.length,
      },
      timestamp: new Date().toISOString(),
    });
  });

  /**
   * GET /ops/dashboard/issues
   * Get top issues requiring attention
   */
  fastify.get('/ops/dashboard/issues', async (request, reply) => {
    const query = request.query as any;
    const limit = query.limit ? parseInt(query.limit, 10) : 10;

    const issues = dashboardService.getTopIssues(limit);

    return reply.send({
      ok: true,
      data: {
        issues,
        count: issues.length,
        critical_count: issues.filter((i) => i.priority === 1).length,
      },
      timestamp: new Date().toISOString(),
    });
  });

  /**
   * GET /ops/dashboard/alerts
   * Get all active alerts across systems
   */
  fastify.get('/ops/dashboard/alerts', async (request, reply) => {
    const overview = dashboardService.getDashboardOverview();
    const alerts = overview.alerts;

    return reply.send({
      ok: true,
      data: {
        alerts,
        total_alerts: alerts.length,
        critical_alerts: alerts.filter((a) => a.severity === 'critical').length,
        warning_alerts: alerts.filter((a) => a.severity === 'warning').length,
      },
      timestamp: new Date().toISOString(),
    });
  });

  /**
   * GET /ops/dashboard/summary
   * Quick summary for status page
   */
  fastify.get('/ops/dashboard/summary', async (request, reply) => {
    const health = dashboardService.getSystemHealth();
    const overview = dashboardService.getDashboardOverview();

    return reply.send({
      ok: true,
      data: {
        status: health.overall_status,
        active_alerts: health.active_alerts,
        critical_alerts: health.critical_alerts,
        gmv_today_usd: overview.business_metrics.gmv_today_usd,
        orders_today: overview.business_metrics.orders_today,
        pending_payouts: overview.financial_health.pending_payouts,
        unresolved_errors: overview.error_summary.unresolved_errors,
      },
      timestamp: new Date().toISOString(),
    });
  });
};

export default dashboardRoutes;
