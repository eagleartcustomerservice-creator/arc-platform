/**
 * EFOS Ops Ledger — Hash-Chain Provenance API
 *
 * Routes (all under /v1 prefix):
 *   GET  /efos/ops/ledger/head
 *     → Current head pointer (latest seq + hash).
 *
 *   GET  /efos/ops/ledger/events?after_seq=0&limit=100
 *     → Paginated event list (cursor by seq).
 *
 *   GET  /efos/ops/ledger/verify?from_seq=1&to_seq=9999
 *     → Full or partial chain integrity verification.
 *       Returns 200 if chain is consistent, 409 if drift detected.
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { verifyOpsLedger } from '../lib/opsLedger.js';
import { sendOk } from '@arc/shared/utils/response';

export default async function efosOpsLedgerRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  // ── GET /efos/ops/ledger/head ─────────────────────────────────
  fastify.get(
    '/efos/ops/ledger/head',
    async (_req: FastifyRequest, reply: FastifyReply) => {
      const head = db
        .prepare(
          `SELECT head_seq, head_event_hash, updated_at
           FROM efos_ops_ledger_head
           WHERE head_id = 1`,
        )
        .get() as { head_seq: number; head_event_hash: string; updated_at: string } | undefined;

      return sendOk(reply, { head: head ?? null });
    },
  );

  // ── GET /efos/ops/ledger/events ───────────────────────────────
  fastify.get(
    '/efos/ops/ledger/events',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const q = req.query as Record<string, string | undefined>;
      const afterSeq = Number(q.after_seq ?? 0);
      const limit = Math.min(Math.max(Number(q.limit ?? 100), 1), 500);

      const rows = db
        .prepare(
          `SELECT seq, event_id, kind, ref_type, ref_id,
                  prev_event_hash, event_hash, created_at
           FROM efos_global_chain_events
           WHERE seq > ?
           ORDER BY seq ASC
           LIMIT ?`,
        )
        .all(afterSeq, limit) as Array<{
        seq: number;
        event_id: string;
        kind: string;
        ref_type: string;
        ref_id: string;
        prev_event_hash: string;
        event_hash: string;
        created_at: string;
      }>;

      const nextAfterSeq = rows.length > 0 ? Number(rows[rows.length - 1].seq) : afterSeq;

      return sendOk(reply, { rows, next_after_seq: nextAfterSeq });
    },
  );

  // ── GET /efos/ops/ledger/verify ───────────────────────────────
  fastify.get(
    '/efos/ops/ledger/verify',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const q = req.query as Record<string, string | undefined>;
      const fromSeq = q.from_seq != null ? Number(q.from_seq) : undefined;
      const toSeq = q.to_seq != null ? Number(q.to_seq) : undefined;

      const result = verifyOpsLedger(db, {
        from_seq: fromSeq,
        to_seq: toSeq,
        limit_steps: 200_000,
      });

      if (!result.ok) {
        return reply.code(409).send({
          ok: false,
          error: {
            code: 'ops_ledger.verify_failed',
            message: result.error,
          },
          details: result,
        });
      }

      return sendOk(reply, { result });
    },
  );
}
