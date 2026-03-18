/**
 * EFOS Remediation Plan Routes
 *
 *   POST /efos/remediation/plans          — generate DRP for an unsafe CPC
 *   GET  /efos/remediation/plans/:id      — get a previously generated plan
 *   GET  /efos/remediation/plans/cpc/:id  — list plans for a given CPC
 *
 * The generate endpoint:
 *   1. Loads CPC safety row (must be unsafe)
 *   2. Builds deterministic plan via template builder
 *   3. Persists to efos_remediation_plans
 *   4. Returns the complete plan (AI augmentation set to pending if requested)
 */

import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  sendOk,
  sendCreated,
  sendNotFound,
  sendBadRequest,
} from '@arc/shared/utils/response';
import { requireCapability } from '@arc/shared/auth/guard';
import { CAPABILITIES } from '@arc/shared/auth/capabilities';

import {
  generatePlan,
  getPlan,
  listPlansForCpc,
} from '../efos/color/remediation_service.js';
import { RemediationError } from '../efos/color/remediation_types.js';

// ── Helpers ────────────────────────────────────────────────────────────────

function actorId(request: FastifyRequest): string {
  return (request as any).actor?.person_id ?? 'system';
}

// ── Route handler ──────────────────────────────────────────────────────────

export default async function efosRemediationRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  // ────────────────────────────────────────────────────────────────────
  // POST /efos/remediation/plans — generate DRP
  // ────────────────────────────────────────────────────────────────────
  fastify.post(
    '/efos/remediation/plans',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_PIPELINE_READ)] },
    async (request, reply) => {
      const body = request.body as {
        trigger: { kind: string; cpc_id: string };
        ai?: { enabled?: boolean };
      };

      if (!body?.trigger?.cpc_id) {
        return sendBadRequest(reply, 'trigger.cpc_id is required');
      }
      if (body.trigger.kind !== 'cpc_safety') {
        return sendBadRequest(reply, 'trigger.kind must be "cpc_safety"');
      }

      try {
        const plan = generatePlan({
          db,
          cpc_id: body.trigger.cpc_id,
          ai_enabled: body.ai?.enabled ?? false,
        });

        return sendCreated(reply, { plan_id: plan.plan_id, plan });
      } catch (err: any) {
        if (err instanceof RemediationError) {
          if (err.code === 'remediation.safety_row_not_found') {
            return sendNotFound(reply, err.message);
          }
          if (err.code === 'remediation.cpc_not_unsafe') {
            reply.status(422);
            return reply.send({
              ok: false,
              error: { code: err.code, message: err.message },
            });
          }
        }
        throw err;
      }
    },
  );

  // ────────────────────────────────────────────────────────────────────
  // GET /efos/remediation/plans/:id — get plan by ID
  // ────────────────────────────────────────────────────────────────────
  fastify.get(
    '/efos/remediation/plans/:id',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_PIPELINE_READ)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      try {
        const plan = getPlan(db, id);
        return sendOk(reply, { plan });
      } catch (err: any) {
        if (err instanceof RemediationError && err.code === 'remediation.plan_not_found') {
          return sendNotFound(reply, err.message);
        }
        throw err;
      }
    },
  );

  // ────────────────────────────────────────────────────────────────────
  // GET /efos/remediation/plans/cpc/:id — list plans for a CPC
  // ────────────────────────────────────────────────────────────────────
  fastify.get(
    '/efos/remediation/plans/cpc/:id',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_PIPELINE_READ)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const q = request.query as Record<string, string>;
      const limit = Math.min(parseInt(q.limit ?? '20', 10) || 20, 100);

      const plans = listPlansForCpc(db, id, limit);
      return sendOk(reply, { plans, total: plans.length });
    },
  );
}
