/**
 * Performance Monitoring Routes
 *
 * Provides real-time performance metrics and monitoring endpoints.
 * These routes are for operational monitoring and debugging.
 *
 * Authorization: Admin/operator only (configured in routeMap)
 */

import { FastifyPluginAsync } from 'fastify';
import { globalMonitor } from '../services/performanceMonitor.js';
import { globalCache } from '../services/queryCache.js';
import { performanceThresholdSchema } from '../schemas/operations.js';

const performanceRoutes: FastifyPluginAsync = async (fastify) => {
  /**
   * GET /ops/performance/metrics
   * Get comprehensive performance metrics
   */
  fastify.get('/ops/performance/metrics', async (request, reply) => {
    const cacheStats = globalCache.getStats();
    const metrics = globalMonitor.getMetrics(cacheStats);

    return reply.send({
      ok: true,
      data: {
        ...metrics,
        health: globalMonitor.getHealthStatus(),
        timestamp: new Date().toISOString(),
      },
    });
  });

  /**
   * GET /ops/performance/queries
   * Get query performance metrics
   */
  fastify.get('/ops/performance/queries', async (request, reply) => {
    const queryMetrics = globalMonitor.getQueryMetrics();

    return reply.send({
      ok: true,
      data: {
        ...queryMetrics,
        timestamp: new Date().toISOString(),
      },
    });
  });

  /**
   * GET /ops/performance/cache
   * Get cache performance metrics
   */
  fastify.get('/ops/performance/cache', async (request, reply) => {
    const cacheStats = globalCache.getStats();
    const cacheMetrics = globalMonitor.getCacheMetrics(cacheStats);

    return reply.send({
      ok: true,
      data: {
        ...cacheMetrics,
        hitRatioPercentage: (cacheMetrics.hitRatio * 100).toFixed(2) + '%',
        timestamp: new Date().toISOString(),
      },
    });
  });

  /**
   * GET /ops/performance/slow-queries
   * Get recent slow queries
   */
  fastify.get('/ops/performance/slow-queries', async (request, reply) => {
    const query = request.query as any;
    const limit = Math.min(parseInt(query.limit) || 50, 200);

    const slowQueries = globalMonitor.getSlowQueries(limit);

    return reply.send({
      ok: true,
      data: {
        slowQueries,
        count: slowQueries.length,
        threshold: globalMonitor.getQueryMetrics().slowQueryThreshold,
        timestamp: new Date().toISOString(),
      },
    });
  });

  /**
   * GET /ops/performance/health
   * Get performance health status
   */
  fastify.get('/ops/performance/health', async (request, reply) => {
    const health = globalMonitor.getHealthStatus();
    const queryMetrics = globalMonitor.getQueryMetrics();
    const cacheStats = globalCache.getStats();

    const isHealthy = health === 'healthy';
    const statusCode = isHealthy ? 200 : health === 'degraded' ? 429 : 503;

    return reply.code(statusCode).send({
      ok: isHealthy,
      health,
      checks: {
        queries: {
          status: queryMetrics.slowQueryPercentage < 1.0 ? 'pass' : 'fail',
          slowQueryPercentage: queryMetrics.slowQueryPercentage.toFixed(2) + '%',
          threshold: '1.0%',
        },
        cache: {
          status: cacheStats.hitRatio > 0.5 ? 'pass' : 'warn',
          hitRatio: (cacheStats.hitRatio * 100).toFixed(2) + '%',
          threshold: '50%',
        },
        responseTime: {
          status: queryMetrics.p95Duration < 20 ? 'pass' : 'warn',
          p95Duration: queryMetrics.p95Duration.toFixed(3) + 'ms',
          threshold: '20ms',
        },
      },
      timestamp: new Date().toISOString(),
    });
  });

  /**
   * POST /ops/performance/reset
   * Reset performance metrics (for testing)
   */
  fastify.post('/ops/performance/reset', async (request, reply) => {
    globalMonitor.reset();
    globalCache.clear();

    return reply.send({
      ok: true,
      message: 'Performance metrics reset',
      timestamp: new Date().toISOString(),
    });
  });

  /**
   * PUT /ops/performance/threshold
   * Update slow query threshold
   */
  fastify.put(
    '/ops/performance/threshold',
    { schema: { body: performanceThresholdSchema } },
    async (request, reply) => {
      const { threshold } = request.body as { threshold: number };

      if (!threshold || threshold < 1 || threshold > 1000) {
        return reply.code(400).send({
          ok: false,
          error: 'INVALID_THRESHOLD',
          reason: 'Threshold must be between 1 and 1000 milliseconds',
        });
      }

      globalMonitor.setSlowQueryThreshold(threshold);

      return reply.send({
        ok: true,
        message: 'Slow query threshold updated',
        threshold,
        timestamp: new Date().toISOString(),
      });
    },
  );

  /**
   * GET /ops/performance/summary
   * Get performance summary for dashboard
   */
  fastify.get('/ops/performance/summary', async (request, reply) => {
    const cacheStats = globalCache.getStats();
    const metrics = globalMonitor.getMetrics(cacheStats);
    const health = globalMonitor.getHealthStatus();

    return reply.send({
      ok: true,
      data: {
        health,
        summary: {
          totalQueries: metrics.queries.totalQueries,
          slowQueries: metrics.queries.slowQueries,
          slowQueryPercentage: metrics.queries.slowQueryPercentage.toFixed(2) + '%',
          avgQueryTime: metrics.queries.avgDuration.toFixed(3) + 'ms',
          p95QueryTime: metrics.queries.p95Duration.toFixed(3) + 'ms',
          cacheHitRatio: (metrics.cache.hitRatio * 100).toFixed(1) + '%',
          cacheSize: metrics.cache.size,
          uptime: formatUptime(metrics.uptime),
          requestCount: metrics.requestCount,
          errorCount: metrics.errorCount,
          errorRate:
            metrics.requestCount > 0 ? ((metrics.errorCount / metrics.requestCount) * 100).toFixed(2) + '%' : '0%',
        },
        timestamp: new Date().toISOString(),
      },
    });
  });
};

/**
 * Format uptime in human-readable format
 */
function formatUptime(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) return `${days}d ${hours % 24}h`;
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
  return `${seconds}s`;
}

export default performanceRoutes;
