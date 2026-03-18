/**
 * EFOS Admin Action Routes — Signed Action Protocol
 *
 *   POST /efos/admin/actions/prepare  — issue nonce + canonical_json_to_sign
 *   POST /efos/admin/actions/commit   — verify signature + execute binding
 *   GET  /efos/admin/actions/:id      — get action status
 *   GET  /efos/cpc-bindings/:id       — get current CPC binding
 *   GET  /efos/cpc-bindings/:id/events — binding audit trail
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
  prepareAction,
  commitAction,
} from '../efos/color/admin_action_service.js';
import {
  AdminActionError,
} from '../efos/color/admin_action_types.js';
import type {
  PrepareActionRequest,
  CommitActionRequest,
} from '../efos/color/admin_action_types.js';

// ── Helpers ────────────────────────────────────────────────────────────────

function actorId(request: FastifyRequest): string {
  return (request as any).actor?.person_id ?? 'system';
}

// ── Route handler ──────────────────────────────────────────────────────────

export default async function efosAdminActionRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  // ────────────────────────────────────────────────────────────────────
  // POST /efos/admin/actions/prepare — issue nonce
  // ────────────────────────────────────────────────────────────────────
  fastify.post(
    '/efos/admin/actions/prepare',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_ADMIN_ACTION_PREPARE)] },
    async (request, reply) => {
      const body = request.body as PrepareActionRequest;

      if (!body?.action_type) {
        return sendBadRequest(reply, 'action_type is required');
      }
      if (!body?.admin_key_id) {
        return sendBadRequest(reply, 'admin_key_id is required');
      }
      if (!body?.payload?.cpc_id || !body?.payload?.cal_id) {
        return sendBadRequest(reply, 'payload.cpc_id and payload.cal_id are required');
      }
      if (!body?.payload?.expected_cpc_sha256 || !body?.payload?.expected_cal_sha256) {
        return sendBadRequest(reply, 'payload.expected_cpc_sha256 and payload.expected_cal_sha256 are required');
      }

      try {
        const result = prepareAction({ db, request: body });
        return sendCreated(reply, result);
      } catch (err: any) {
        if (err instanceof AdminActionError) {
          const status = err.code.startsWith('admin.key_') ? 422 : 400;
          reply.status(status);
          return reply.send({
            ok: false,
            error: { code: err.code, message: err.message, ...(err.details ?? {}) },
          });
        }
        throw err;
      }
    },
  );

  // ────────────────────────────────────────────────────────────────────
  // POST /efos/admin/actions/commit — verify signature + execute
  // ────────────────────────────────────────────────────────────────────
  fastify.post(
    '/efos/admin/actions/commit',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_ADMIN_ACTION_COMMIT)] },
    async (request, reply) => {
      const body = request.body as CommitActionRequest;

      if (!body?.action_id) {
        return sendBadRequest(reply, 'action_id is required');
      }
      if (!body?.signature_b64) {
        return sendBadRequest(reply, 'signature_b64 is required');
      }

      const attestFn = (fastify as any).attestJson as
        | ((args: { kind: string; canonical_json: string; sha256: string; signature_b64?: string; admin_key_id?: string }) => string)
        | undefined;

      try {
        const result = commitAction({
          db,
          request: body,
          attestFn,
        });
        return sendOk(reply, result);
      } catch (err: any) {
        if (err instanceof AdminActionError) {
          const statusMap: Record<string, number> = {
            'admin.action_not_found': 404,
            'admin.action_expired': 410,
            'admin.signature_invalid': 403,
            'calibration.not_found': 404,
          };
          const status = statusMap[err.code] ?? 422;
          reply.status(status);
          return reply.send({
            ok: false,
            error: { code: err.code, message: err.message, ...(err.details ?? {}) },
          });
        }
        throw err;
      }
    },
  );

  // ────────────────────────────────────────────────────────────────────
  // GET /efos/admin/actions/:id — get action status
  // ────────────────────────────────────────────────────────────────────
  fastify.get(
    '/efos/admin/actions/:id',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_ADMIN_ACTION_PREPARE)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const row = db.prepare(`
        SELECT action_id, action_type, status, admin_key_id,
               nonce, expires_at, canonical_sha256,
               signature_b64, committed_at, attestation_id,
               error_code, error_json, created_at
        FROM efos_admin_actions
        WHERE action_id = ?
        LIMIT 1
      `).get(id) as Record<string, unknown> | undefined;

      if (!row) {
        return sendNotFound(reply, `Admin action "${id}" not found`);
      }

      return sendOk(reply, { action: row });
    },
  );

  // ────────────────────────────────────────────────────────────────────
  // GET /efos/cpc-bindings/:id — get current CPC binding
  // ────────────────────────────────────────────────────────────────────
  fastify.get(
    '/efos/cpc-bindings/:id',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_PIPELINE_READ)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const row = db.prepare(`
        SELECT cpc_id, status, binding_sha256, binding_json,
               cal_id, cal_sha256, bound_by_action_id, bound_at, updated_at
        FROM efos_cpc_bindings
        WHERE cpc_id = ?
        LIMIT 1
      `).get(id) as Record<string, unknown> | undefined;

      if (!row) {
        return sendNotFound(reply, `No binding found for CPC "${id}"`);
      }

      return sendOk(reply, { binding: row });
    },
  );

  // ────────────────────────────────────────────────────────────────────
  // GET /efos/cpc-bindings/:id/events — binding audit trail
  // ────────────────────────────────────────────────────────────────────
  fastify.get(
    '/efos/cpc-bindings/:id/events',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_PIPELINE_READ)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const q = request.query as Record<string, string>;
      const limit = Math.min(parseInt(q.limit ?? '50', 10) || 50, 200);

      const events = db.prepare(`
        SELECT event_id, cpc_id, binding_sha256, action_id,
               event_type, event_json, created_at
        FROM efos_cpc_binding_events
        WHERE cpc_id = ?
        ORDER BY created_at DESC
        LIMIT ?
      `).all(id, limit) as Record<string, unknown>[];

      return sendOk(reply, { events, total: events.length });
    },
  );
}
