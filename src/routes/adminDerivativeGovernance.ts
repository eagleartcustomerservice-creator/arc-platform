import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { DerivativeIdentityService } from '../services/derivativeIdentity.js';
import { DerivativeImpactAnalyzer } from '../services/derivativeImpactAnalyzer.js';
import { DerivativeAdmissionControl } from '../services/derivativeAdmissionControl.js';
import { DerivativeDlqService } from '../services/derivativeDlqService.js';
import { DerivativeRenderingEngine } from '../services/derivativeRenderingEngine.js';
import type { ReplanTriggerType, ReplanScopeType, ErrorCategory } from '../../packages/efos/src/types/derivativeEngine.js';

/**
 * Admin Derivative Governance Routes
 *
 * Endpoints for managing derivative lifecycle:
 * - DLQ: list, retry, skip, resolve dead-letter jobs
 * - Quotas: view and update rate limits
 * - Global Config: view and update worker config
 * - Replan: analyze impact, create and execute replans
 * - Identity: check staleness, find stale derivatives
 */
export default async function adminDerivativeGovernanceRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;
  const hubEvents = (fastify as any).hubEvents;

  // ═════════════════════════════════════════════════════════════════════════
  // DLQ ENDPOINTS
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * GET /v1/admin/derivatives/dlq
   * List dead-letter jobs with optional filters.
   */
  fastify.get(
    '/v1/admin/derivatives/dlq',
    async (request: FastifyRequest<{
      Querystring: {
        error_category?: string;
        job_type?: string;
        resolved?: string;
        limit?: string;
        offset?: string;
      };
    }>, reply: FastifyReply) => {
      const q = request.query as any;
      const dlq = new DerivativeDlqService(db, fastify.log);

      const jobs = dlq.listDlqJobs({
        errorCategory: q.error_category as ErrorCategory,
        jobType: q.job_type,
        resolved: q.resolved === 'true' ? true : q.resolved === 'false' ? false : undefined,
        limit: q.limit ? parseInt(q.limit, 10) : undefined,
        offset: q.offset ? parseInt(q.offset, 10) : undefined,
      });

      return reply.send({ ok: true, data: jobs });
    },
  );

  /**
   * GET /v1/admin/derivatives/dlq/stats
   * Get DLQ statistics.
   */
  fastify.get('/v1/admin/derivatives/dlq/stats', async (_request: FastifyRequest, reply: FastifyReply) => {
    const dlq = new DerivativeDlqService(db, fastify.log);
    const stats = dlq.getDlqStats();
    return reply.send({ ok: true, data: stats });
  });

  /**
   * GET /v1/admin/derivatives/dlq/:job_id
   * Get a single DLQ job.
   */
  fastify.get(
    '/v1/admin/derivatives/dlq/:job_id',
    async (request: FastifyRequest<{ Params: { job_id: string } }>, reply: FastifyReply) => {
      const dlq = new DerivativeDlqService(db, fastify.log);
      const job = dlq.getDlqJob(request.params.job_id);

      if (!job) {
        return reply.code(404).send({ ok: false, error: 'DLQ job not found' });
      }

      return reply.send({ ok: true, data: job });
    },
  );

  /**
   * POST /v1/admin/derivatives/dlq/:job_id/retry
   * Retry a DLQ job (reset to pending).
   */
  fastify.post(
    '/v1/admin/derivatives/dlq/:job_id/retry',
    async (request: FastifyRequest<{ Params: { job_id: string } }>, reply: FastifyReply) => {
      const dlq = new DerivativeDlqService(db, fastify.log);
      const actor = (request as any).actor?.person_id || 'admin';

      try {
        dlq.retryFromDlq(request.params.job_id, actor);
        return reply.send({ ok: true, data: { job_id: request.params.job_id, resolution: 'retried' } });
      } catch (err: any) {
        return reply.code(400).send({ ok: false, error: err.message });
      }
    },
  );

  /**
   * POST /v1/admin/derivatives/dlq/:job_id/skip
   * Skip a DLQ job (mark as resolved without retry).
   */
  fastify.post(
    '/v1/admin/derivatives/dlq/:job_id/skip',
    async (request: FastifyRequest<{ Params: { job_id: string } }>, reply: FastifyReply) => {
      const dlq = new DerivativeDlqService(db, fastify.log);
      const actor = (request as any).actor?.person_id || 'admin';

      try {
        dlq.skipFromDlq(request.params.job_id, actor);
        return reply.send({ ok: true, data: { job_id: request.params.job_id, resolution: 'skipped' } });
      } catch (err: any) {
        return reply.code(400).send({ ok: false, error: err.message });
      }
    },
  );

  /**
   * POST /v1/admin/derivatives/dlq/:job_id/resolve
   * Mark a DLQ job as manually resolved.
   */
  fastify.post(
    '/v1/admin/derivatives/dlq/:job_id/resolve',
    async (request: FastifyRequest<{ Params: { job_id: string } }>, reply: FastifyReply) => {
      const dlq = new DerivativeDlqService(db, fastify.log);
      const actor = (request as any).actor?.person_id || 'admin';

      try {
        dlq.resolveManual(request.params.job_id, actor);
        return reply.send({ ok: true, data: { job_id: request.params.job_id, resolution: 'manual_fix' } });
      } catch (err: any) {
        return reply.code(400).send({ ok: false, error: err.message });
      }
    },
  );

  // ═════════════════════════════════════════════════════════════════════════
  // QUOTA ENDPOINTS
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * GET /v1/admin/derivatives/quotas
   * List all quota configurations.
   */
  fastify.get('/v1/admin/derivatives/quotas', async (_request: FastifyRequest, reply: FastifyReply) => {
    const ctrl = new DerivativeAdmissionControl(db, fastify.log);
    const quotas = ctrl.listQuotas();
    return reply.send({ ok: true, data: quotas });
  });

  /**
   * PUT /v1/admin/derivatives/quotas/:quota_id
   * Update a quota's limits.
   */
  fastify.put(
    '/v1/admin/derivatives/quotas/:quota_id',
    async (
      request: FastifyRequest<{
        Params: { quota_id: string };
        Body: { max_concurrent?: number; max_per_hour?: number; max_per_day?: number; is_active?: number };
      }>,
      reply: FastifyReply,
    ) => {
      const ctrl = new DerivativeAdmissionControl(db, fastify.log);
      const body = request.body as any;

      try {
        ctrl.updateQuota(request.params.quota_id, {
          max_concurrent: body?.max_concurrent,
          max_per_hour: body?.max_per_hour,
          max_per_day: body?.max_per_day,
          is_active: body?.is_active,
        });
        return reply.send({ ok: true, data: { quota_id: request.params.quota_id, updated: true } });
      } catch (err: any) {
        return reply.code(400).send({ ok: false, error: err.message });
      }
    },
  );

  // ═════════════════════════════════════════════════════════════════════════
  // GLOBAL CONFIG ENDPOINTS
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * GET /v1/admin/derivatives/config
   * List all global config entries.
   */
  fastify.get('/v1/admin/derivatives/config', async (_request: FastifyRequest, reply: FastifyReply) => {
    const ctrl = new DerivativeAdmissionControl(db, fastify.log);
    const config = ctrl.listGlobalConfig();
    return reply.send({ ok: true, data: config });
  });

  /**
   * PUT /v1/admin/derivatives/config/:key
   * Update a global config value.
   */
  fastify.put(
    '/v1/admin/derivatives/config/:key',
    async (
      request: FastifyRequest<{
        Params: { key: string };
        Body: { value: string };
      }>,
      reply: FastifyReply,
    ) => {
      const ctrl = new DerivativeAdmissionControl(db, fastify.log);
      const body = request.body as any;
      const actor = (request as any).actor?.person_id || 'admin';

      if (!body?.value && body?.value !== '') {
        return reply.code(400).send({ ok: false, error: 'value is required' });
      }

      ctrl.setGlobalConfig(request.params.key, body.value, actor);
      return reply.send({ ok: true, data: { key: request.params.key, value: body.value } });
    },
  );

  // ═════════════════════════════════════════════════════════════════════════
  // REPLAN ENDPOINTS
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * POST /v1/admin/derivatives/replan/analyze
   * Analyze the impact of a potential replan.
   */
  fastify.post(
    '/v1/admin/derivatives/replan/analyze',
    async (
      request: FastifyRequest<{
        Body: {
          trigger_type: ReplanTriggerType;
          scope_type: ReplanScopeType;
          scope_spec_key?: string;
          scope_master_id?: string;
          selective_fields?: ('spec' | 'watermark' | 'policy' | 'renderer')[];
        };
      }>,
      reply: FastifyReply,
    ) => {
      const body = request.body as any;
      if (!body?.trigger_type || !body?.scope_type) {
        return reply.code(400).send({ ok: false, error: 'trigger_type and scope_type are required' });
      }

      const engine = (fastify as any).derivativeEngine as DerivativeRenderingEngine;
      if (!engine) {
        return reply.code(503).send({ ok: false, error: 'Derivative engine not available' });
      }

      const analyzer = new DerivativeImpactAnalyzer(db, engine, fastify.log);
      const impact = analyzer.analyzeImpact({
        triggerType: body.trigger_type,
        scopeType: body.scope_type,
        scopeSpecKey: body.scope_spec_key,
        scopeMasterId: body.scope_master_id,
        selectiveFields: body.selective_fields,
      });

      // Create the replan log entry
      const actor = (request as any).actor?.person_id || 'admin';
      const replanId = analyzer.createReplanLog({
        triggerType: body.trigger_type,
        triggerDetail: JSON.stringify({
          selective_fields: body.selective_fields,
        }),
        scopeType: body.scope_type,
        scopeSpecKey: body.scope_spec_key,
        scopeMasterId: body.scope_master_id,
        initiatedBy: actor,
        impact,
      });

      return reply.send({ ok: true, data: { replan_id: replanId, impact } });
    },
  );

  /**
   * POST /v1/admin/derivatives/replan/:replan_id/approve
   * Approve a replan for execution.
   */
  fastify.post(
    '/v1/admin/derivatives/replan/:replan_id/approve',
    async (request: FastifyRequest<{ Params: { replan_id: string } }>, reply: FastifyReply) => {
      const engine = (fastify as any).derivativeEngine as DerivativeRenderingEngine;
      if (!engine) {
        return reply.code(503).send({ ok: false, error: 'Derivative engine not available' });
      }

      const analyzer = new DerivativeImpactAnalyzer(db, engine, fastify.log);
      const actor = (request as any).actor?.person_id || 'admin';

      try {
        analyzer.approveReplan(request.params.replan_id, actor);
        if (hubEvents) {
          hubEvents.emitAdminAction({
            actionId: request.params.replan_id, actionType: 'derivative_replan_approved',
            entityType: 'derivative_replan', entityId: request.params.replan_id, adminId: actor,
          }).catch(() => {});
        }
        return reply.send({ ok: true, data: { replan_id: request.params.replan_id, status: 'approved' } });
      } catch (err: any) {
        return reply.code(400).send({ ok: false, error: err.message });
      }
    },
  );

  /**
   * POST /v1/admin/derivatives/replan/:replan_id/execute
   * Execute an approved or analyzed replan.
   */
  fastify.post(
    '/v1/admin/derivatives/replan/:replan_id/execute',
    async (request: FastifyRequest<{ Params: { replan_id: string } }>, reply: FastifyReply) => {
      const engine = (fastify as any).derivativeEngine as DerivativeRenderingEngine;
      if (!engine) {
        return reply.code(503).send({ ok: false, error: 'Derivative engine not available' });
      }

      const analyzer = new DerivativeImpactAnalyzer(db, engine, fastify.log);

      try {
        const result = analyzer.executeReplan(request.params.replan_id);
        return reply.send({ ok: true, data: result });
      } catch (err: any) {
        return reply.code(400).send({ ok: false, error: err.message });
      }
    },
  );

  /**
   * POST /v1/admin/derivatives/replan/:replan_id/cancel
   * Cancel a replan.
   */
  fastify.post(
    '/v1/admin/derivatives/replan/:replan_id/cancel',
    async (request: FastifyRequest<{ Params: { replan_id: string } }>, reply: FastifyReply) => {
      const engine = (fastify as any).derivativeEngine as DerivativeRenderingEngine;
      if (!engine) {
        return reply.code(503).send({ ok: false, error: 'Derivative engine not available' });
      }

      const analyzer = new DerivativeImpactAnalyzer(db, engine, fastify.log);

      try {
        analyzer.cancelReplan(request.params.replan_id);
        return reply.send({ ok: true, data: { replan_id: request.params.replan_id, status: 'cancelled' } });
      } catch (err: any) {
        return reply.code(400).send({ ok: false, error: err.message });
      }
    },
  );

  /**
   * GET /v1/admin/derivatives/replan
   * List replans with optional filters.
   */
  fastify.get(
    '/v1/admin/derivatives/replan',
    async (request: FastifyRequest<{
      Querystring: { status?: string; trigger_type?: string; limit?: string };
    }>, reply: FastifyReply) => {
      const q = request.query as any;
      const engine = (fastify as any).derivativeEngine as DerivativeRenderingEngine;
      if (!engine) {
        return reply.code(503).send({ ok: false, error: 'Derivative engine not available' });
      }

      const analyzer = new DerivativeImpactAnalyzer(db, engine, fastify.log);
      const replans = analyzer.listReplans({
        status: q.status,
        triggerType: q.trigger_type,
        limit: q.limit ? parseInt(q.limit, 10) : undefined,
      });

      return reply.send({ ok: true, data: replans });
    },
  );

  /**
   * GET /v1/admin/derivatives/replan/:replan_id
   * Get a specific replan.
   */
  fastify.get(
    '/v1/admin/derivatives/replan/:replan_id',
    async (request: FastifyRequest<{ Params: { replan_id: string } }>, reply: FastifyReply) => {
      const engine = (fastify as any).derivativeEngine as DerivativeRenderingEngine;
      if (!engine) {
        return reply.code(503).send({ ok: false, error: 'Derivative engine not available' });
      }

      const analyzer = new DerivativeImpactAnalyzer(db, engine, fastify.log);
      const replan = analyzer.getReplan(request.params.replan_id);

      if (!replan) {
        return reply.code(404).send({ ok: false, error: 'Replan not found' });
      }

      return reply.send({ ok: true, data: replan });
    },
  );

  // ═════════════════════════════════════════════════════════════════════════
  // IDENTITY & STALENESS
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * GET /v1/admin/derivatives/stale
   * Find stale derivatives that need re-rendering.
   */
  fastify.get(
    '/v1/admin/derivatives/stale',
    async (request: FastifyRequest<{
      Querystring: { spec_key?: string; master_id?: string };
    }>, reply: FastifyReply) => {
      const q = request.query as any;
      const identity = new DerivativeIdentityService(db, fastify.log);
      const stale = identity.findStaleDerivatives({
        specKey: q.spec_key,
        masterId: q.master_id,
      });

      return reply.send({ ok: true, data: { stale_count: stale.length, derivatives: stale } });
    },
  );

  /**
   * GET /v1/admin/derivatives/:derivative_id/identity
   * Check staleness of a specific derivative.
   */
  fastify.get(
    '/v1/admin/derivatives/:derivative_id/identity',
    async (request: FastifyRequest<{ Params: { derivative_id: string } }>, reply: FastifyReply) => {
      const identity = new DerivativeIdentityService(db, fastify.log);
      const check = identity.checkStale(request.params.derivative_id);

      return reply.send({ ok: true, data: check });
    },
  );

  // ---------------------------------------------------------------------------
  // Batch 6: Bulk DLQ Ops, Config History
  // ---------------------------------------------------------------------------

  /**
   * POST /admin/derivatives/dlq/bulk-retry
   * Retry multiple DLQ jobs at once
   */
  fastify.post('/admin/derivatives/dlq/bulk-retry', async (request: FastifyRequest, reply: FastifyReply) => {
    const { job_ids } = request.body as { job_ids: string[] };
    if (!Array.isArray(job_ids) || job_ids.length === 0) {
      return reply.code(400).send({ ok: false, error: 'INVALID_REQUEST', reason: 'job_ids array is required' });
    }

    const dlq = (fastify as any).derivativeDlq;
    if (!dlq) return reply.code(503).send({ ok: false, error: 'DLQ service not available' });

    const results: { job_id: string; retried: boolean; error?: string }[] = [];
    for (const jobId of job_ids.slice(0, 100)) {
      try {
        dlq.retryJob(jobId);
        results.push({ job_id: jobId, retried: true });
      } catch (err: any) {
        results.push({ job_id: jobId, retried: false, error: err.message });
      }
    }

    return reply.send({ ok: true, data: { retried: results.filter(r => r.retried).length, results } });
  });

  /**
   * POST /admin/derivatives/dlq/bulk-skip
   * Skip multiple DLQ jobs at once
   */
  fastify.post('/admin/derivatives/dlq/bulk-skip', async (request: FastifyRequest, reply: FastifyReply) => {
    const { job_ids, reason } = request.body as { job_ids: string[]; reason?: string };
    if (!Array.isArray(job_ids) || job_ids.length === 0) {
      return reply.code(400).send({ ok: false, error: 'INVALID_REQUEST', reason: 'job_ids array is required' });
    }

    const dlq = (fastify as any).derivativeDlq;
    if (!dlq) return reply.code(503).send({ ok: false, error: 'DLQ service not available' });

    const results: { job_id: string; skipped: boolean; error?: string }[] = [];
    for (const jobId of job_ids.slice(0, 100)) {
      try {
        dlq.skipJob(jobId, reason ?? 'bulk-skip');
        results.push({ job_id: jobId, skipped: true });
      } catch (err: any) {
        results.push({ job_id: jobId, skipped: false, error: err.message });
      }
    }

    return reply.send({ ok: true, data: { skipped: results.filter(r => r.skipped).length, results } });
  });

  /**
   * GET /admin/derivatives/config/history
   * Audit trail of derivative config changes
   */
  fastify.get('/admin/derivatives/config/history', async (request: FastifyRequest, reply: FastifyReply) => {
    const { limit: rawLimit } = request.query as { limit?: string };
    const limit = Math.min(parseInt(rawLimit || '50', 10) || 50, 200);

    try {
      const rows = db.prepare(`
        SELECT * FROM derivative_config_audit
        ORDER BY created_at DESC
        LIMIT ?
      `).all(limit);
      return reply.send({ ok: true, data: rows });
    } catch {
      // Table may not exist — return from domain_event as fallback
      try {
        const rows = db.prepare(`
          SELECT event_id, event_type, occurred_at, metadata
          FROM domain_event
          WHERE event_type LIKE 'derivative.config%'
          ORDER BY occurred_at DESC
          LIMIT ?
        `).all(limit);
        return reply.send({ ok: true, data: rows });
      } catch {
        return reply.send({ ok: true, data: [] });
      }
    }
  });
}
