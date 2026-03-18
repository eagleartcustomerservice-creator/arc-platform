/**
 * EFOS Derivative — Forensic Readback Verify Routes
 *
 * Routes (all under /v1 prefix):
 *   POST /efos/derivatives/:job_id/verify
 *     → Run a spot or full readback verify pass; raises incident on mismatch.
 *
 *   GET  /efos/derivatives/:job_id/verify/runs
 *     → List verify runs for a job (latest 25).
 *
 *   GET  /efos/derivatives/:job_id/verify/runs/:run_id/failures
 *     → List per-tile failure evidence for a run (up to 200).
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { verifyCommittedTiles } from '../efos/derivatives/verify/verifyCommittedTiles.js';
import { raiseDerivativeMismatchIncident } from '../efos/derivatives/verify/onVerifyMismatch.js';
import { createDerivativeVerifyAttestation } from '../efos/attestations/derivativeVerifyAttest.js';
import { sendOk, sendBadRequest, sendNotFound } from '@arc/shared/utils/response';

export default async function efosDerivativeVerifyRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  // ── POST /efos/derivatives/:job_id/verify ─────────────────────────────────
  //
  // Body (optional):
  //   { mode?: 'spot' | 'full', spot_count?: number }
  //
  // Returns the verify run result. If status==='failed', an incident is raised
  // and the job is hard-locked to status='failed'.
  fastify.post(
    '/efos/derivatives/:job_id/verify',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = req.params as { job_id: string };
      const body = (req.body ?? {}) as any;
      const mode: 'spot' | 'full' = body.mode === 'full' ? 'full' : 'spot';
      const spot_count = body.spot_count ? Number(body.spot_count) : undefined;

      try {
        const result = await verifyCommittedTiles(db, { job_id, mode, spot_count });

        if (result.status === 'failed') {
          const incident = raiseDerivativeMismatchIncident(db, {
            job_id,
            verify_run_id: result.verify_run_id,
            tiles_failed: result.tiles_failed,
          });
          // Auto-attest failure — tamper-evident evidence of mismatch (non-fatal)
          try {
            await createDerivativeVerifyAttestation(db, {
              derivative_job_id: job_id,
              verify_run_id: result.verify_run_id,
            });
          } catch { /* Non-fatal: signed keys may not be configured in dev */ }
          return sendOk(reply, { ...result, incident_id: incident.incident_id });
        }

        // Auto-attest passing run (non-fatal)
        try {
          await createDerivativeVerifyAttestation(db, {
            derivative_job_id: job_id,
            verify_run_id: result.verify_run_id,
          });
        } catch { /* Non-fatal */ }

        return sendOk(reply, result);
      } catch (err: any) {
        if (err?.code === 'efos.derivative.not_found') return sendNotFound(reply, err.message);
        if (err?.code === 'efos.derivative.no_output') return sendBadRequest(reply, err.message);
        if (err?.code === 'efos.derivative.no_committed_tiles') return sendBadRequest(reply, err.message);
        throw err;
      }
    },
  );

  // ── GET /efos/derivatives/:job_id/verify/runs ─────────────────────────────
  fastify.get(
    '/efos/derivatives/:job_id/verify/runs',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = req.params as { job_id: string };
      const rows = db.prepare(`
        SELECT * FROM efos_derivative_verify_runs
        WHERE job_id = ?
        ORDER BY started_at DESC
        LIMIT 25
      `).all(job_id);
      return sendOk(reply, { runs: rows });
    },
  );

  // ── GET /efos/derivatives/:job_id/verify/runs/:run_id/failures ────────────
  fastify.get(
    '/efos/derivatives/:job_id/verify/runs/:run_id/failures',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { job_id, run_id } = req.params as { job_id: string; run_id: string };
      const rows = db.prepare(`
        SELECT * FROM efos_derivative_verify_failures
        WHERE job_id = ? AND verify_run_id = ?
        ORDER BY created_at ASC
        LIMIT 200
      `).all(job_id, run_id);
      return sendOk(reply, { failures: rows });
    },
  );

  // ── GET /efos/derivatives/:job_id/verify/incidents ────────────────────────
  fastify.get(
    '/efos/derivatives/:job_id/verify/incidents',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = req.params as { job_id: string };
      const rows = db.prepare(`
        SELECT * FROM efos_derivative_verify_incidents
        WHERE job_id = ?
        ORDER BY created_at DESC
        LIMIT 25
      `).all(job_id);
      return sendOk(reply, { incidents: rows });
    },
  );
}
