/**
 * Observability Routes (P6)
 *
 * Endpoints for querying request logs, performance metrics, error rates,
 * and triggering metric rollups.
 *
 * Endpoints:
 *   GET    /ops/observability/requests       — Query request logs
 *   GET    /ops/observability/performance    — Performance metrics (p50/p95/p99)
 *   GET    /ops/observability/errors         — Error rate & top errors
 *   GET    /ops/observability/slow           — Slow request analysis
 *   POST   /ops/observability/rollup         — Trigger metrics rollup
 */

import { FastifyPluginAsync } from 'fastify';
import { CAPABILITIES } from '../auth/capabilities.js';
import { requireCapability } from '../auth/guard.js';
import type { RequestLoggerService } from '../services/requestLogger.js';
import { observabilityRollupSchema } from '../schemas/operations.js';

const observabilityRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  // Use the root-scoped RequestLoggerService (decorated in server.ts)
  const logger = (fastify as any).requestLogger as RequestLoggerService;

  // ════════════════════════════════════════════════════════════════
  // GET /ops/observability/requests — Query request logs
  // ════════════════════════════════════════════════════════════════

  fastify.get(
    '/ops/observability/requests',
    { preHandler: requireCapability(CAPABILITIES.OPS_OBSERVABILITY_READ) },
    async (request, reply) => {
      const query = request.query as {
        since?: string;
        until?: string;
        path?: string;
        min_status?: string;
        method?: string;
        limit?: string;
      };

      const entries = logger.query({
        since: query.since,
        until: query.until,
        path: query.path,
        minStatus: query.min_status ? parseInt(query.min_status) : undefined,
        method: query.method,
        limit: query.limit ? parseInt(query.limit) : undefined,
      });

      return reply.send({
        ok: true,
        count: entries.length,
        entries,
      });
    },
  );

  // ════════════════════════════════════════════════════════════════
  // GET /ops/observability/performance — Aggregated performance metrics
  // ════════════════════════════════════════════════════════════════

  fastify.get(
    '/ops/observability/performance',
    { preHandler: requireCapability(CAPABILITIES.OPS_OBSERVABILITY_READ) },
    async (request, reply) => {
      const query = request.query as { since?: string; path?: string; limit?: string };
      const metrics = logger.getMetrics({
        since: query.since,
        path: query.path,
        limit: query.limit ? parseInt(query.limit) : undefined,
      });

      return reply.send({
        ok: true,
        count: metrics.length,
        metrics,
      });
    },
  );

  // ════════════════════════════════════════════════════════════════
  // GET /ops/observability/errors — Error rate & breakdown
  // ════════════════════════════════════════════════════════════════

  fastify.get(
    '/ops/observability/errors',
    { preHandler: requireCapability(CAPABILITIES.OPS_OBSERVABILITY_READ) },
    async (request, reply) => {
      const query = request.query as { since?: string };
      const since =
        query.since ||
        new Date(Date.now() - 3600_000)
          .toISOString()
          .replace('T', ' ')
          .replace(/\.\d{3}Z$/, '');

      const errorRate = logger.getErrorRate(since);

      // Get top error paths
      const topErrors: any[] = db
        .prepare(
          `
        SELECT path, status_code, COUNT(*) as count
        FROM request_log
        WHERE timestamp >= ? AND status_code >= 400
        GROUP BY path, status_code
        ORDER BY count DESC
        LIMIT 20
      `,
        )
        .all(since);

      return reply.send({
        ok: true,
        since,
        ...errorRate,
        top_errors: topErrors,
      });
    },
  );

  // ════════════════════════════════════════════════════════════════
  // GET /ops/observability/slow — Slow requests
  // ════════════════════════════════════════════════════════════════

  fastify.get(
    '/ops/observability/slow',
    { preHandler: requireCapability(CAPABILITIES.OPS_OBSERVABILITY_READ) },
    async (request, reply) => {
      const query = request.query as { threshold_ms?: string; limit?: string };
      const thresholdMs = query.threshold_ms ? parseFloat(query.threshold_ms) : 1000;
      const limit = query.limit ? parseInt(query.limit) : 50;

      const slowRequests = logger.getSlowQueries(thresholdMs, limit);

      return reply.send({
        ok: true,
        threshold_ms: thresholdMs,
        count: slowRequests.length,
        entries: slowRequests,
      });
    },
  );

  // ════════════════════════════════════════════════════════════════
  // POST /ops/observability/rollup — Trigger metrics rollup
  // ════════════════════════════════════════════════════════════════

  fastify.post(
    '/ops/observability/rollup',
    { schema: { body: observabilityRollupSchema }, preHandler: requireCapability(CAPABILITIES.OPS_OBSERVABILITY_READ) },
    async (request, reply) => {
      const body = request.body as { period_start?: string; period_end?: string } | undefined;

      // Default: last 1 hour
      const now = new Date();
      const periodEnd =
        body?.period_end ||
        now
          .toISOString()
          .replace('T', ' ')
          .replace(/\.\d{3}Z$/, '');
      const periodStart =
        body?.period_start ||
        new Date(now.getTime() - 3600_000)
          .toISOString()
          .replace('T', ' ')
          .replace(/\.\d{3}Z$/, '');

      const metricsCreated = logger.rollupMetrics(periodStart, periodEnd);

      return reply.send({
        ok: true,
        period_start: periodStart,
        period_end: periodEnd,
        metrics_created: metricsCreated,
      });
    },
  );
};

export default observabilityRoutes;
