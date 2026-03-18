/**
 * EFOS Derivative Verify — Attestation Routes
 *
 * Routes (all under /v1 prefix):
 *   POST /efos/derivatives/:job_id/verify/runs/:run_id/attest
 *     → Create (or return existing) attestation for a verify run.
 *       Idempotent. Also appends leaf to the Ops Ledger.
 *
 *   GET  /efos/derivatives/:job_id/verify/runs/:run_id/attestation
 *     → Retrieve existing attestation for a verify run (404 if not yet created).
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { createDerivativeVerifyAttestation } from '../efos/attestations/derivativeVerifyAttest.js';
import { sendOk, sendNotFound } from '@arc/shared/utils/response';

export default async function efosDerivativeVerifyAttestRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  // ── POST /efos/derivatives/:job_id/verify/runs/:run_id/attest ──────────────
  fastify.post(
    '/efos/derivatives/:job_id/verify/runs/:run_id/attest',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { job_id, run_id } = req.params as { job_id: string; run_id: string };

      try {
        const att = await createDerivativeVerifyAttestation(db, {
          derivative_job_id: job_id,
          verify_run_id: run_id,
        });
        return sendOk(reply, att);
      } catch (err: any) {
        if (err?.code === 'efos.derivative.not_found') return sendNotFound(reply, err.message);
        if (err?.code === 'efos.verify_run.not_found') return sendNotFound(reply, err.message);
        throw err;
      }
    },
  );

  // ── GET /efos/derivatives/:job_id/verify/runs/:run_id/attestation ──────────
  fastify.get(
    '/efos/derivatives/:job_id/verify/runs/:run_id/attestation',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { run_id } = req.params as { job_id: string; run_id: string };

      const row = db
        .prepare(
          'SELECT * FROM efos_derivative_verify_attestations WHERE verify_run_id = ?',
        )
        .get(run_id);

      if (!row) return sendNotFound(reply, 'Attestation not found for this run');
      return sendOk(reply, row);
    },
  );
}
