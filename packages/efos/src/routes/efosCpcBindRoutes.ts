/**
 * EFOS CPC Binding Routes — Suggestions + Safety Refresh
 *
 *   GET  /efos/calibrations/:cal_id/cpc-suggestions  — match cal → compatible CPCs
 *   POST /efos/color/pipelines/safety/refresh         — batch safety re-eval
 */

import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  sendOk,
  sendNotFound,
  sendBadRequest,
} from '@arc/shared/utils/response';
import { requireCapability } from '@arc/shared/auth/guard';
import { CAPABILITIES } from '@arc/shared/auth/capabilities';

import {
  suggestCpcBindings,
  SuggestionError,
} from '../efos/color/cpc_bind_suggestions.js';

import {
  refreshCpcSafety,
} from '../efos/color/cpc_safety_refresh.js';

// ── Route handler ──────────────────────────────────────────────────────────

export default async function efosCpcBindRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  // ────────────────────────────────────────────────────────────────────
  // GET /efos/calibrations/:cal_id/cpc-suggestions
  // ────────────────────────────────────────────────────────────────────
  fastify.get(
    '/efos/calibrations/:cal_id/cpc-suggestions',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_PIPELINE_READ)] },
    async (request, reply) => {
      const { cal_id } = request.params as { cal_id: string };
      const q = request.query as Record<string, string>;
      const limit = Math.min(parseInt(q.limit ?? '50', 10) || 50, 200);

      try {
        const result = suggestCpcBindings({ db, cal_id, limit });
        return sendOk(reply, result);
      } catch (err: any) {
        if (err instanceof SuggestionError) {
          if (err.code === 'calibration.not_found') {
            return sendNotFound(reply, err.message);
          }
          if (err.code === 'calibration.not_approved') {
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
  // POST /efos/color/pipelines/safety/refresh
  // ────────────────────────────────────────────────────────────────────
  fastify.post(
    '/efos/color/pipelines/safety/refresh',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_PIPELINE_ADMIN)] },
    async (request, reply) => {
      const body = request.body as {
        cpc_ids?: string[];
        reason?: string;
      };

      if (!Array.isArray(body?.cpc_ids) || body.cpc_ids.length === 0) {
        return sendBadRequest(reply, 'cpc_ids must be a non-empty array');
      }

      if (body.cpc_ids.length > 200) {
        return sendBadRequest(reply, 'Maximum 200 CPC IDs per request');
      }

      const result = refreshCpcSafety({ db, cpc_ids: body.cpc_ids });
      return sendOk(reply, result);
    },
  );
}
