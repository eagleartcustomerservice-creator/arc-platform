import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { BackfillRunner } from '../services/backfillRunner.js';
import { DerivativeRenderingEngine } from '../services/derivativeRenderingEngine.js';
import type { BackfillType, BackfillConfig } from '../../packages/efos/src/types/derivativeEngine.js';

/**
 * Backfill Routes — Admin endpoints for managing derivative backfill runs.
 *
 * These endpoints allow operators to:
 * - Start a new backfill (analyze or plan)
 * - Resume a paused backfill
 * - Pause or cancel a running backfill
 * - Check progress and coverage stats
 */
export default async function backfillRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  /**
   * POST /v1/admin/backfill/start
   *
   * Start a new backfill run. The run processes in the background
   * and can be monitored via the progress endpoint.
   */
  fastify.post(
    '/v1/admin/backfill/start',
    async (
      request: FastifyRequest<{
        Body: {
          type: BackfillType;
          batch_size?: number;
          delay_between_batches_ms?: number;
          max_enqueue_per_run?: number;
        };
      }>,
      reply: FastifyReply,
    ) => {
      const engine = (fastify as any).derivativeEngine as DerivativeRenderingEngine;
      if (!engine) {
        return reply.code(503).send({ ok: false, error: 'Derivative engine not available' });
      }

      const body = request.body as any;
      const type = body?.type;

      if (!type || !['master_analyze', 'derivatives_plan'].includes(type)) {
        return reply.code(400).send({
          ok: false,
          error: 'Invalid backfill type. Must be "master_analyze" or "derivatives_plan".',
        });
      }

      const config: BackfillConfig = {
        batchSize: body?.batch_size,
        delayBetweenBatchesMs: body?.delay_between_batches_ms,
        maxEnqueuePerRun: body?.max_enqueue_per_run,
        triggeredBy: 'admin_api',
      };

      const runner = new BackfillRunner(db, engine, fastify.log);

      try {
        // Run in background — don't await the full result
        const resultPromise = runner.start(type, config);

        // Get the backfill_id from the newly created row
        const runs = runner.listRuns({ type, status: 'running', limit: 1 });

        if (runs.length > 0) {
          // Return immediately with the backfill ID
          // The run continues in the background
          resultPromise.then((result) => {
            fastify.log.info?.(result, 'Backfill run completed');
          }).catch((err) => {
            fastify.log.error?.({ error: err.message }, 'Backfill run error');
          });

          return reply.send({
            ok: true,
            data: {
              backfill_id: runs[0].backfill_id,
              type,
              status: 'running',
              message: 'Backfill started. Use GET /v1/admin/backfill/:backfill_id to check progress.',
            },
          });
        }

        // If we couldn't find the running row, wait for result
        const result = await resultPromise;
        return reply.send({ ok: true, data: result });
      } catch (err: any) {
        return reply.code(409).send({
          ok: false,
          error: err.message,
        });
      }
    },
  );

  /**
   * POST /v1/admin/backfill/:backfill_id/resume
   *
   * Resume a paused backfill run.
   */
  fastify.post(
    '/v1/admin/backfill/:backfill_id/resume',
    async (
      request: FastifyRequest<{ Params: { backfill_id: string } }>,
      reply: FastifyReply,
    ) => {
      const engine = (fastify as any).derivativeEngine as DerivativeRenderingEngine;
      if (!engine) {
        return reply.code(503).send({ ok: false, error: 'Derivative engine not available' });
      }

      const { backfill_id } = request.params;
      const runner = new BackfillRunner(db, engine, fastify.log);

      try {
        const resultPromise = runner.resume(backfill_id);

        // Return immediately
        resultPromise.then((result) => {
          fastify.log.info?.(result, 'Backfill resume completed');
        }).catch((err) => {
          fastify.log.error?.({ error: err.message }, 'Backfill resume error');
        });

        return reply.send({
          ok: true,
          data: {
            backfill_id,
            status: 'running',
            message: 'Backfill resumed.',
          },
        });
      } catch (err: any) {
        return reply.code(400).send({ ok: false, error: err.message });
      }
    },
  );

  /**
   * POST /v1/admin/backfill/:backfill_id/pause
   *
   * Pause a running backfill. It can be resumed later.
   */
  fastify.post(
    '/v1/admin/backfill/:backfill_id/pause',
    async (
      request: FastifyRequest<{ Params: { backfill_id: string } }>,
      reply: FastifyReply,
    ) => {
      const engine = (fastify as any).derivativeEngine as DerivativeRenderingEngine;
      if (!engine) {
        return reply.code(503).send({ ok: false, error: 'Derivative engine not available' });
      }

      const { backfill_id } = request.params;
      const runner = new BackfillRunner(db, engine, fastify.log);
      runner.pause(backfill_id);

      return reply.send({
        ok: true,
        data: {
          backfill_id,
          status: 'paused',
          message: 'Backfill paused. Use POST .../resume to continue.',
        },
      });
    },
  );

  /**
   * POST /v1/admin/backfill/:backfill_id/cancel
   *
   * Cancel a backfill run permanently.
   */
  fastify.post(
    '/v1/admin/backfill/:backfill_id/cancel',
    async (
      request: FastifyRequest<{ Params: { backfill_id: string } }>,
      reply: FastifyReply,
    ) => {
      const engine = (fastify as any).derivativeEngine as DerivativeRenderingEngine;
      if (!engine) {
        return reply.code(503).send({ ok: false, error: 'Derivative engine not available' });
      }

      const { backfill_id } = request.params;
      const runner = new BackfillRunner(db, engine, fastify.log);
      runner.cancel(backfill_id);

      return reply.send({
        ok: true,
        data: {
          backfill_id,
          status: 'cancelled',
          message: 'Backfill cancelled.',
        },
      });
    },
  );

  /**
   * GET /v1/admin/backfill/:backfill_id
   *
   * Get progress for a specific backfill run.
   */
  fastify.get(
    '/v1/admin/backfill/:backfill_id',
    async (
      request: FastifyRequest<{ Params: { backfill_id: string } }>,
      reply: FastifyReply,
    ) => {
      const { backfill_id } = request.params;
      const engine = (fastify as any).derivativeEngine as DerivativeRenderingEngine;
      const runner = new BackfillRunner(db, engine, fastify.log);
      const progress = runner.getProgress(backfill_id);

      if (!progress) {
        return reply.code(404).send({ ok: false, error: 'Backfill not found' });
      }

      return reply.send({ ok: true, data: progress });
    },
  );

  /**
   * GET /v1/admin/backfill
   *
   * List all backfill runs with optional filters.
   */
  fastify.get(
    '/v1/admin/backfill',
    async (
      request: FastifyRequest<{
        Querystring: { type?: string; status?: string; limit?: string };
      }>,
      reply: FastifyReply,
    ) => {
      const query = request.query as any;
      const engine = (fastify as any).derivativeEngine as DerivativeRenderingEngine;
      const runner = new BackfillRunner(db, engine, fastify.log);
      const runs = runner.listRuns({
        type: query?.type as any,
        status: query?.status as any,
        limit: query?.limit ? parseInt(query.limit, 10) : undefined,
      });

      return reply.send({ ok: true, data: runs });
    },
  );

  /**
   * GET /v1/admin/backfill/coverage
   *
   * Get coverage stats: how many masters have facts vs derivatives.
   */
  fastify.get(
    '/v1/admin/backfill/coverage',
    async (
      _request: FastifyRequest,
      reply: FastifyReply,
    ) => {
      const engine = (fastify as any).derivativeEngine as DerivativeRenderingEngine;
      const runner = new BackfillRunner(db, engine, fastify.log);
      const stats = runner.getCoverageStats();

      return reply.send({ ok: true, data: stats });
    },
  );
}
