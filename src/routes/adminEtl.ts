/**
 * Admin ETL Routes — Sprint 7
 *
 * Cap-protected endpoints for ETL control plane observability and deadletter management.
 *
 * GET  /admin/etl/jobs                  cap:etl.admin  — list jobs (filterable)
 * GET  /admin/etl/jobs/:run_id          cap:etl.admin  — single job detail
 * POST /admin/etl/jobs/:run_id/replay   cap:etl.admin  — requeue a deadletter job
 * GET  /admin/etl/stats                 cap:etl.admin  — aggregate counts by status
 * GET  /admin/etl/verify-cache/stats    cap:etl.admin  — verify cache stats
 */

import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { EtlRunner } from '../services/etlRunner.js';
import { VerifyCacheService } from '../services/verifyCacheService.js';

const adminEtlRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const runner = new EtlRunner(db, fastify.log);
  const verifyCacheService = new VerifyCacheService(db, fastify.log);

  // ═══════════════════════════════════════════════════════════════
  // ETL JOB LISTING + DETAIL
  // ═══════════════════════════════════════════════════════════════

  // GET /admin/etl/jobs
  fastify.get(
    '/admin/etl/jobs',
    async (
      req: FastifyRequest<{
        Querystring: {
          status?: string;
          job_name_prefix?: string;
          entity_id?: string;
          limit?: string;
        };
      }>,
      reply,
    ) => {
      const { status, job_name_prefix, entity_id, limit } = req.query ?? {};

      const parsedLimit = limit ? parseInt(limit, 10) : 50;
      if (isNaN(parsedLimit) || parsedLimit < 1 || parsedLimit > 500) {
        return reply.code(400).send({ error: 'limit must be between 1 and 500' });
      }

      const jobs = runner.listJobs({
        status,
        jobNamePrefix: job_name_prefix,
        limit: parsedLimit,
      });

      // If entity_id filter was provided, apply post-filter (listJobs doesn't support it natively)
      const filtered = entity_id
        ? jobs.filter((j: any) => j.entity_id === entity_id)
        : jobs;

      return reply.code(200).send({ jobs: filtered, total: filtered.length });
    },
  );

  // GET /admin/etl/stats  (must come before /:run_id to avoid param collision)
  fastify.get('/admin/etl/stats', async (_req, reply) => {
    const stats = runner.getStats();
    const total = Object.values(stats).reduce((acc, v) => acc + Number(v), 0);
    return reply.code(200).send({ stats, total });
  });

  // GET /admin/etl/jobs/:run_id
  fastify.get(
    '/admin/etl/jobs/:run_id',
    async (req: FastifyRequest<{ Params: { run_id: string } }>, reply) => {
      const { run_id } = req.params;
      const jobs = runner.listJobs({ limit: 1 });
      // Look up specific job by run_id directly from DB
      const row = (fastify as any).db.prepare(
        `SELECT run_id, job_name, entity_type, entity_id, status, attempts,
                last_error_code, last_error_message, deadletter_reason,
                scheduled_at, started_at, finished_at, next_retry_at,
                result_summary, idempotency_key, created_at, updated_at
         FROM job_runs WHERE run_id = ?`,
      ).get(run_id);

      if (!row) {
        return reply.code(404).send({ error: 'Job run not found', run_id });
      }
      return reply.code(200).send({ job: row });
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // DEADLETTER REPLAY
  // ═══════════════════════════════════════════════════════════════

  // POST /admin/etl/jobs/:run_id/replay
  fastify.post(
    '/admin/etl/jobs/:run_id/replay',
    {
      schema: {
        params: {
          type: 'object',
          required: ['run_id'],
          properties: { run_id: { type: 'string' } },
        },
      },
    },
    async (req: FastifyRequest<{ Params: { run_id: string } }>, reply) => {
      const { run_id } = req.params;

      // Check existence first
      const row = (fastify as any).db.prepare(
        `SELECT run_id, status FROM job_runs WHERE run_id = ?`,
      ).get(run_id) as any;

      if (!row) {
        return reply.code(404).send({ error: 'Job run not found', run_id });
      }
      if (row.status !== 'deadletter') {
        return reply.code(409).send({
          error: 'Only deadletter jobs can be replayed',
          run_id,
          current_status: row.status,
        });
      }

      runner.markForReplay(run_id);

      return reply.code(200).send({
        ok: true,
        run_id,
        status: 'queued',
        message: 'Job has been requeued for replay',
      });
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // VERIFY CACHE STATS
  // ═══════════════════════════════════════════════════════════════

  // GET /admin/etl/verify-cache/stats
  fastify.get('/admin/etl/verify-cache/stats', async (_req, reply) => {
    const stats = verifyCacheService.getStats();
    return reply.code(200).send(stats);
  });

  // ---------------------------------------------------------------------------
  // Batch 6: Bulk Replay, Performance Metrics, Date Range Filtering
  // ---------------------------------------------------------------------------

  /**
   * POST /admin/etl/jobs/bulk-replay
   * Replay multiple deadletter jobs at once
   */
  fastify.post('/admin/etl/jobs/bulk-replay', async (req, reply) => {
    const { run_ids } = req.body as { run_ids: string[] };
    if (!Array.isArray(run_ids) || run_ids.length === 0) {
      return reply.code(400).send({ ok: false, error: 'INVALID_REQUEST', reason: 'run_ids array is required' });
    }

    const results: { run_id: string; replayed: boolean; error?: string }[] = [];
    for (const runId of run_ids.slice(0, 100)) {
      try {
        const row = db.prepare('SELECT run_id, status FROM job_runs WHERE run_id = ?').get(runId) as any;
        if (!row) {
          results.push({ run_id: runId, replayed: false, error: 'Not found' });
          continue;
        }
        if (row.status !== 'deadletter') {
          results.push({ run_id: runId, replayed: false, error: `Status is ${row.status}, not deadletter` });
          continue;
        }
        runner.markForReplay(runId);
        results.push({ run_id: runId, replayed: true });
      } catch (err: any) {
        results.push({ run_id: runId, replayed: false, error: err.message });
      }
    }

    return reply.code(200).send({
      ok: true,
      data: { replayed: results.filter(r => r.replayed).length, total: results.length, results },
    });
  });

  /**
   * GET /admin/etl/performance
   * Job duration percentiles and throughput metrics
   */
  fastify.get('/admin/etl/performance', async (req, reply) => {
    const { hours } = req.query as { hours?: string };
    const lookback = Math.min(parseInt(hours || '24', 10) || 24, 168);

    const rows: any[] = db.prepare(`
      SELECT
        COUNT(*) as total_jobs,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
        SUM(CASE WHEN status = 'deadletter' THEN 1 ELSE 0 END) as deadlettered,
        AVG(CASE WHEN finished_at IS NOT NULL AND started_at IS NOT NULL
          THEN (julianday(finished_at) - julianday(started_at)) * 86400
          ELSE NULL END) as avg_duration_seconds,
        MAX(CASE WHEN finished_at IS NOT NULL AND started_at IS NOT NULL
          THEN (julianday(finished_at) - julianday(started_at)) * 86400
          ELSE NULL END) as max_duration_seconds,
        MIN(CASE WHEN finished_at IS NOT NULL AND started_at IS NOT NULL
          THEN (julianday(finished_at) - julianday(started_at)) * 86400
          ELSE NULL END) as min_duration_seconds
      FROM job_runs
      WHERE created_at >= datetime('now', ? || ' hours')
    `).all(`-${lookback}`);

    const stats = rows[0] ?? {};

    return reply.code(200).send({
      ok: true,
      data: {
        window_hours: lookback,
        total_jobs: stats.total_jobs ?? 0,
        completed: stats.completed ?? 0,
        failed: stats.failed ?? 0,
        deadlettered: stats.deadlettered ?? 0,
        avg_duration_seconds: stats.avg_duration_seconds ? Math.round(stats.avg_duration_seconds * 100) / 100 : null,
        max_duration_seconds: stats.max_duration_seconds ? Math.round(stats.max_duration_seconds * 100) / 100 : null,
        min_duration_seconds: stats.min_duration_seconds ? Math.round(stats.min_duration_seconds * 100) / 100 : null,
        throughput_per_hour: stats.total_jobs ? Math.round((stats.total_jobs / lookback) * 100) / 100 : 0,
      },
    });
  });
};

export default adminEtlRoutes;
