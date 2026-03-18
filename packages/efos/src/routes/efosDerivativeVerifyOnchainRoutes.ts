/**
 * EFOS Derivative Verify — On-chain Verification Route
 *
 * Route (under /v1 prefix):
 *   POST /efos/derivatives/:job_id/verify/runs/:run_id/verify-onchain
 *
 * Prerequisites:
 *   1. Attestation created for the run
 *   2. Tail batch built (anchor_job_id set on attestation)
 *   3. Admin submitted tx_hash on the anchor job
 *
 * Returns: { ok, attestation_id, attestation_sha256, anchor_job_id,
 *            commitment_sha256, tx_hash, chain_key, status, explorer_href }
 *
 * Side effect: marks anchor job status='confirmed' on first call.
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { sendOk, sendBadRequest, sendNotFound } from '@arc/shared/utils/response';
import { nowIso } from '../services/efosUtil.js';
import { renderExplorerTxUrl } from '../lib/explorer.js';

export default async function efosDerivativeVerifyOnchainRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  // ── POST /efos/derivatives/:job_id/verify/runs/:run_id/verify-onchain ───────
  fastify.post(
    '/efos/derivatives/:job_id/verify/runs/:run_id/verify-onchain',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { job_id, run_id } = req.params as { job_id: string; run_id: string };

      // ── 1. Load attestation ──────────────────────────────────────
      const att = db
        .prepare(
          `SELECT * FROM efos_derivative_verify_attestations
           WHERE verify_run_id = ? AND derivative_job_id = ?`,
        )
        .get(run_id, job_id) as any;

      if (!att) {
        return sendNotFound(reply, 'Attestation not found — create attestation first');
      }
      if (!att.anchor_job_id) {
        return sendBadRequest(
          reply,
          'Attestation not yet anchored — build tail batch first',
        );
      }

      // ── 2. Load anchor job ───────────────────────────────────────
      const anchorJob = db
        .prepare('SELECT * FROM efos_anchor_jobs WHERE id = ?')
        .get(att.anchor_job_id) as any;

      if (!anchorJob) return sendNotFound(reply, 'Anchor job not found');
      if (!anchorJob.tx_hash) {
        return sendBadRequest(
          reply,
          'Anchor job tx_hash not set — admin must submit transaction first',
        );
      }

      // ── 3. Build explorer href from chain registry ───────────────
      // chain_key format: "chain:network" e.g. "ethereum:mainnet"
      const parts = String(anchorJob.chain_key).split(':');
      const chain = (parts[0] ?? '').toLowerCase();
      const network = (parts[1] ?? '').toLowerCase();

      const registry =
        chain && network
          ? (db
              .prepare(
                `SELECT explorer_tx_url_template FROM efos_chain_network_registry
                 WHERE chain = ? AND network = ? AND is_enabled = 1`,
              )
              .get(chain, network) as any)
          : null;

      const explorer_href = registry?.explorer_tx_url_template
        ? renderExplorerTxUrl(String(registry.explorer_tx_url_template), anchorJob.tx_hash)
        : null;

      // ── 4. Mark anchor job confirmed ─────────────────────────────
      if (anchorJob.status !== 'confirmed') {
        db.prepare(
          `UPDATE efos_anchor_jobs
           SET status = 'confirmed', confirmed_at = ?
           WHERE id = ?`,
        ).run(nowIso(), anchorJob.id);
      }

      return sendOk(reply, {
        ok: true,
        verify_run_id: run_id,
        attestation_id: att.id,
        attestation_sha256: att.attestation_sha256,
        anchor_job_id: anchorJob.id,
        commitment_sha256: anchorJob.commitment_sha256,
        tx_hash: anchorJob.tx_hash,
        chain_key: anchorJob.chain_key,
        status: 'confirmed',
        explorer_href,
      });
    },
  );
}
