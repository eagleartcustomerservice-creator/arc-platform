/**
 * EFOS Ops Ledger — Tail Batch + Anchor Job Routes
 *
 * Routes (all under /v1 prefix):
 *   POST  /efos/ops-ledger/tail/batches
 *     → Build a new tail batch over unbatched ledger events + prepare AnchorJob.
 *
 *   GET   /efos/ops-ledger/tail/batches
 *     → List recent tail batches (latest 50).
 *
 *   PATCH /efos/anchor-jobs/:id/submit
 *     → Admin records on-chain tx_hash; sets status='submitted'.
 *       Also back-fills tx_hash onto linked attestations.
 *
 * NOTE: GET /efos/anchor-jobs/:id is provided by efosAnchorJobsRoutes (registered separately).
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { buildOpsLedgerTailBatch } from '../efos/opsLedger/tailBatchWorker.js';
import { sendOk, sendBadRequest, sendNotFound } from '@arc/shared/utils/response';
import { nowIso } from '../services/efosUtil.js';

export default async function efosOpsLedgerTailRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  // ── POST /efos/ops-ledger/tail/batches ─────────────────────────────────────
  fastify.post(
    '/efos/ops-ledger/tail/batches',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const body = (req.body ?? {}) as any;
      const chain_key = String(body.chain_key ?? '').trim();
      const max_events = Math.min(Number(body.max_events ?? 200), 2000);

      if (!chain_key) return sendBadRequest(reply, 'chain_key is required (format: chain:network)');

      const result = await buildOpsLedgerTailBatch(db, { chain_key, max_events });

      if (!result) return sendOk(reply, { ok: true, message: 'no new events to batch' });
      return sendOk(reply, result);
    },
  );

  // ── GET /efos/ops-ledger/tail/batches ──────────────────────────────────────
  fastify.get(
    '/efos/ops-ledger/tail/batches',
    async (_req: FastifyRequest, reply: FastifyReply) => {
      const rows = db
        .prepare(
          'SELECT * FROM efos_ops_ledger_tail_batches ORDER BY created_at DESC LIMIT 50',
        )
        .all();
      return sendOk(reply, { batches: rows });
    },
  );

  // ── PATCH /efos/anchor-jobs/:id/submit ─────────────────────────────────────
  // Admin records the on-chain transaction hash after submitting calldata.
  fastify.patch(
    '/efos/anchor-jobs/:id/submit',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id } = req.params as { id: string };
      const body = (req.body ?? {}) as any;
      const tx_hash = String(body.tx_hash ?? '').trim();

      if (!tx_hash) return sendBadRequest(reply, 'tx_hash is required');

      const row = db.prepare('SELECT * FROM efos_anchor_jobs WHERE id = ?').get(id) as any;
      if (!row) return sendNotFound(reply, 'Anchor job not found');

      const now = nowIso();
      db.prepare(
        `UPDATE efos_anchor_jobs
         SET tx_hash = ?, status = 'submitted', submitted_at = ?
         WHERE id = ?`,
      ).run(tx_hash, now, id);

      // Back-fill tx_hash onto attestations linked to this anchor job
      db.prepare(
        `UPDATE efos_derivative_verify_attestations SET tx_hash = ? WHERE anchor_job_id = ?`,
      ).run(tx_hash, id);

      const updated = db.prepare('SELECT * FROM efos_anchor_jobs WHERE id = ?').get(id);
      return sendOk(reply, updated);
    },
  );
}
