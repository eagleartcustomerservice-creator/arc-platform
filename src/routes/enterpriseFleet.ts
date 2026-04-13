/**
 * Enterprise Fleet Dispatch Routes
 *
 * POST /ef/dispatch        — enqueue a fleet.v1 job → EF sidecar
 * GET  /ef/dispatch/:id    — poll job state + result
 * GET  /ef/sidecar/health  — proxy sidecar health check
 */

import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { CAPABILITIES } from '../auth/capabilities.js';

export default async function enterpriseFleetRoutes(fastify: FastifyInstance) {
  const requireCap = (fastify as any).requireCapability;

  // ── POST /ef/dispatch ──────────────────────────────────────────────────────
  fastify.post(
    '/ef/dispatch',
    { preHandler: [requireCap(CAPABILITIES.EF_DISPATCH_WRITE)] },
    async (req, reply) => {
      const body = req.body as {
        project_title: string;
        instructions: string;
        assembled_cards: unknown[];
        dispatch_id?: string;
      };

      if (!body.project_title || !body.instructions || !Array.isArray(body.assembled_cards) || body.assembled_cards.length === 0) {
        return reply.code(400).send({ ok: false, error: 'Bad Request', reason: 'project_title, instructions, and assembled_cards (non-empty) are required' });
      }

      const jobId = randomUUID();
      const dispatchId = body.dispatch_id ?? randomUUID();
      const now = new Date().toISOString();

      const payload = {
        dispatch_id: dispatchId,
        project_title: body.project_title,
        instructions: body.instructions,
        assembled_cards: body.assembled_cards,
      };

      const db = (fastify as any).db;
      try {
        db.prepare(`
          INSERT INTO derivative_job_queue (
            job_id, job_type, master_id, priority, state,
            idempotency_key, payload_json, max_attempts,
            triggered_by, created_at, updated_at
          ) VALUES (?, 'fleet.v1', NULL, 50, 'pending', ?, ?, 3, ?, ?, ?)
        `).run(jobId, dispatchId, JSON.stringify(payload), (req as any).actor?.personId ?? 'system', now, now);

      } catch (err: any) {
        if (err.message?.includes('UNIQUE constraint failed')) {
          return reply.code(409).send({ ok: false, error: 'Conflict', reason: 'A job with this dispatch_id already exists' });
        }
        throw err;
      }

      return reply.code(202).send({ ok: true, data: { job_id: jobId, dispatch_id: dispatchId, state: 'pending' } });
    },
  );

  // ── GET /ef/dispatch/:job_id ───────────────────────────────────────────────
  fastify.get(
    '/ef/dispatch/:job_id',
    { preHandler: [requireCap(CAPABILITIES.EF_DISPATCH_READ)] },
    async (req, reply) => {
      const { job_id } = req.params as { job_id: string };

      const db = (fastify as any).db;
      const job = db.prepare(`
        SELECT job_id, state, result_json, error_message, attempts, created_at, updated_at
        FROM derivative_job_queue
        WHERE job_id = ? AND job_type = 'fleet.v1'
      `).get(job_id) as {
        job_id: string;
        state: string;
        result_json: string | null;
        error_message: string | null;
        attempts: number;
        created_at: string;
        updated_at: string;
      } | undefined;

      if (!job) {
        return reply.code(404).send({ ok: false, error: 'Not Found', reason: 'Fleet dispatch job not found' });
      }

      const result = job.result_json ? JSON.parse(job.result_json) : null;

      return reply.send({
        ok: true,
        data: {
          job_id: job.job_id,
          state: job.state,
          result,
          error: job.error_message ?? null,
          attempts: job.attempts,
          created_at: job.created_at,
          updated_at: job.updated_at,
        },
      });
    },
  );

  // ── GET /ef/sidecar/health ─────────────────────────────────────────────────
  fastify.get(
    '/ef/sidecar/health',
    { preHandler: [requireCap(CAPABILITIES.EF_SIDECAR_HEALTH)] },
    async (_req, reply) => {
      const efUrl = process.env.EF_SIDECAR_URL ?? 'http://localhost:8080';
      try {
        const res = await fetch(`${efUrl}/health`, { signal: AbortSignal.timeout(5_000) });
        const sidecarBody = await res.json() as Record<string, unknown>;
        return reply.send({ ok: true, data: { sidecar_url: efUrl, ...sidecarBody } });
      } catch {
        return reply.code(503).send({ ok: false, error: 'Service Unavailable', reason: 'EF sidecar is not reachable' });
      }
    },
  );
}
