/**
 * Error Tracking Routes
 *
 * Provides error monitoring and alerting endpoints:
 * - Recent error events
 * - Error statistics
 * - Error details with context
 * - Active alerts
 * - Alert acknowledgment
 *
 * Authorization: Admin/operator only (configured in routeMap)
 */

import { FastifyPluginAsync } from 'fastify';
import ErrorTrackingService from '../services/errorTracking.js';

const errorTrackingRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const errorService = new ErrorTrackingService(db, fastify.log);

  /**
   * GET /ops/errors/recent
   * Get recent errors (default: 50)
   */
  fastify.get('/ops/errors/recent', async (request, reply) => {
    const query = request.query as any;
    const limit = query.limit ? parseInt(query.limit, 10) : 50;

    const errors = errorService.getRecentErrors(limit);

    return reply.send({
      ok: true,
      data: {
        errors,
        count: errors.length,
        timestamp: new Date().toISOString(),
      },
    });
  });

  /**
   * GET /ops/errors/:error_id
   * Get detailed error information with all contexts
   */
  fastify.get('/ops/errors/:error_id', async (request, reply) => {
    const params = request.params as any;
    const errorId = params.error_id;

    const errorDetails = errorService.getErrorDetails(errorId);

    if (!errorDetails) {
      return reply.status(404).send({
        ok: false,
        error: 'Error not found',
        error_id: errorId,
      });
    }

    return reply.send({
      ok: true,
      data: errorDetails,
    });
  });

  /**
   * GET /ops/errors/stats
   * Get error statistics and trends
   */
  fastify.get('/ops/errors/stats', async (request, reply) => {
    const stats = errorService.getErrorStats();

    return reply.send({
      ok: true,
      data: {
        stats,
        summary: {
          total_errors: stats.total_errors,
          total_occurrences: stats.total_occurrences,
          unresolved_errors: stats.unresolved_errors,
          resolution_rate:
            stats.total_errors > 0
              ? `${(((stats.total_errors - stats.unresolved_errors) / stats.total_errors) * 100).toFixed(1)}%`
              : '0%',
        },
        timestamp: new Date().toISOString(),
      },
    });
  });

  /**
   * POST /ops/errors/:error_id/resolve
   * Mark an error as resolved
   */
  fastify.post('/ops/errors/:error_id/resolve', async (request, reply) => {
    const params = request.params as any;
    const body = request.body as any;
    const errorId = params.error_id;
    const resolvedBy = body.resolved_by || 'unknown';
    const notes = body.notes;

    // Verify error exists
    const errorDetails = errorService.getErrorDetails(errorId);
    if (!errorDetails) {
      return reply.status(404).send({
        ok: false,
        error: 'Error not found',
        error_id: errorId,
      });
    }

    errorService.resolveError(errorId, resolvedBy, notes);

    return reply.send({
      ok: true,
      data: {
        error_id: errorId,
        resolved_by: resolvedBy,
        resolved_at: new Date().toISOString(),
      },
    });
  });

  /**
   * GET /ops/alerts/active
   * Get active alerts
   */
  fastify.get('/ops/alerts/active', async (request, reply) => {
    const alerts = errorService.getActiveAlerts();

    return reply.send({
      ok: true,
      data: {
        alerts,
        count: alerts.length,
        timestamp: new Date().toISOString(),
      },
    });
  });

  /**
   * POST /ops/alerts/:alert_id/acknowledge
   * Acknowledge an alert
   */
  fastify.post('/ops/alerts/:alert_id/acknowledge', async (request, reply) => {
    const params = request.params as any;
    const body = request.body as any;
    const alertId = params.alert_id;
    const acknowledgedBy = body.acknowledged_by || 'unknown';

    // Verify alert exists
    const alerts = errorService.getActiveAlerts();
    const alert = alerts.find((a: any) => a.alert_id === alertId);

    if (!alert) {
      return reply.status(404).send({
        ok: false,
        error: 'Alert not found',
        alert_id: alertId,
      });
    }

    errorService.acknowledgeAlert(alertId, acknowledgedBy);

    return reply.send({
      ok: true,
      data: {
        alert_id: alertId,
        acknowledged_by: acknowledgedBy,
        acknowledged_at: new Date().toISOString(),
      },
    });
  });

  /**
   * GET /ops/errors/summary
   * Quick error summary for dashboard
   */
  fastify.get('/ops/errors/summary', async (request, reply) => {
    const recentErrors = errorService.getRecentErrors(10);
    const stats = errorService.getErrorStats();
    const alerts = errorService.getActiveAlerts();

    return reply.send({
      ok: true,
      data: {
        summary: {
          recent_errors_count: recentErrors.length,
          unresolved_errors: stats.unresolved_errors,
          active_alerts: alerts.length,
          critical_alerts: alerts.filter((a: any) => a.severity === 'critical').length,
        },
        recent_errors: recentErrors.slice(0, 5),
        active_alerts: alerts.slice(0, 5),
        timestamp: new Date().toISOString(),
      },
    });
  });
};

export default errorTrackingRoutes;
