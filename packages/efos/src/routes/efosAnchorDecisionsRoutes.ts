/**
 * EFOS Anchor Decisions Routes — Decision Timeline + KPI Dashboard API
 *
 * Routes:
 *   GET /efos/anchor-jobs/:id/decisions  — decision timeline for a job
 *   GET /efos/anchor-decisions/:id       — full decision detail
 *   GET /efos/anchors/kpis               — live anchoring KPIs
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { sendOk, sendNotFound } from '@arc/shared/utils/response';
import {
  anchorDecisionListQuerySchema,
  anchorDecisionParamsSchema,
  anchorKpisQuerySchema,
  anchorKpisResponseSchema,
} from '../schemas/efosAnchorDecisions.js';

import type { Database } from 'better-sqlite3';

// ── SQL: Decision queries ────────────────────────────────────────────────

const SQL_DECISIONS_FOR_JOB = `
  SELECT id, decision_kind, decision_reason, decision_sha256,
         created_at, ops_ledger_event_id, attestation_id
  FROM efos_anchor_decisions
  WHERE anchor_job_id = ?
  ORDER BY created_at DESC
  LIMIT ?
`;

const SQL_DECISION_BY_ID = `
  SELECT * FROM efos_anchor_decisions WHERE id = ?
`;

// ── SQL: KPI queries (live) ──────────────────────────────────────────────

const SQL_STATUS_COUNTS = `
  SELECT
    SUM(CASE WHEN status = 'prepared'  THEN 1 ELSE 0 END) AS prepared,
    SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) AS submitted,
    SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed,
    SUM(CASE WHEN status = 'failed'    THEN 1 ELSE 0 END) AS failed
  FROM efos_anchor_jobs
`;

const SQL_STATUS_COUNTS_CHAIN = `
  SELECT
    SUM(CASE WHEN status = 'prepared'  THEN 1 ELSE 0 END) AS prepared,
    SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) AS submitted,
    SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed,
    SUM(CASE WHEN status = 'failed'    THEN 1 ELSE 0 END) AS failed
  FROM efos_anchor_jobs
  WHERE chain_key = ?
`;

const SQL_PENDING_AGE_BUCKETS = `
  SELECT
    SUM(CASE WHEN (julianday('now') - julianday(submitted_at))*86400 <  900 THEN 1 ELSE 0 END) AS under_15m,
    SUM(CASE WHEN (julianday('now') - julianday(submitted_at))*86400 >= 900
          AND (julianday('now') - julianday(submitted_at))*86400 <  1800 THEN 1 ELSE 0 END) AS m15_to_30,
    SUM(CASE WHEN (julianday('now') - julianday(submitted_at))*86400 >= 1800
          AND (julianday('now') - julianday(submitted_at))*86400 <  3600 THEN 1 ELSE 0 END) AS m30_to_60,
    SUM(CASE WHEN (julianday('now') - julianday(submitted_at))*86400 >= 3600 THEN 1 ELSE 0 END) AS over_60m
  FROM efos_anchor_jobs
  WHERE status = 'submitted' AND submitted_at IS NOT NULL
`;

const SQL_PENDING_AGE_BUCKETS_CHAIN = `
  SELECT
    SUM(CASE WHEN (julianday('now') - julianday(submitted_at))*86400 <  900 THEN 1 ELSE 0 END) AS under_15m,
    SUM(CASE WHEN (julianday('now') - julianday(submitted_at))*86400 >= 900
          AND (julianday('now') - julianday(submitted_at))*86400 <  1800 THEN 1 ELSE 0 END) AS m15_to_30,
    SUM(CASE WHEN (julianday('now') - julianday(submitted_at))*86400 >= 1800
          AND (julianday('now') - julianday(submitted_at))*86400 <  3600 THEN 1 ELSE 0 END) AS m30_to_60,
    SUM(CASE WHEN (julianday('now') - julianday(submitted_at))*86400 >= 3600 THEN 1 ELSE 0 END) AS over_60m
  FROM efos_anchor_jobs
  WHERE status = 'submitted' AND submitted_at IS NOT NULL AND chain_key = ?
`;

const SQL_AVG_CONFIRM = `
  SELECT
    AVG((julianday(confirmed_at) - julianday(submitted_at)) * 86400) AS avg_confirm_sec,
    AVG(bump_count) AS avg_bumps,
    AVG(rebroadcast_count) AS avg_rebroadcasts
  FROM efos_anchor_jobs
  WHERE status = 'confirmed' AND submitted_at IS NOT NULL AND confirmed_at IS NOT NULL
`;

const SQL_AVG_CONFIRM_CHAIN = `
  SELECT
    AVG((julianday(confirmed_at) - julianday(submitted_at)) * 86400) AS avg_confirm_sec,
    AVG(bump_count) AS avg_bumps,
    AVG(rebroadcast_count) AS avg_rebroadcasts
  FROM efos_anchor_jobs
  WHERE status = 'confirmed' AND submitted_at IS NOT NULL AND confirmed_at IS NOT NULL AND chain_key = ?
`;

const SQL_DECISION_KIND_COUNTS = `
  SELECT decision_kind AS kind, COUNT(*) AS count
  FROM efos_anchor_decisions
  GROUP BY decision_kind
  ORDER BY count DESC
`;

const SQL_DECISION_KIND_COUNTS_CHAIN = `
  SELECT decision_kind AS kind, COUNT(*) AS count
  FROM efos_anchor_decisions
  WHERE chain_key = ?
  GROUP BY decision_kind
  ORDER BY count DESC
`;

// ── Plugin ───────────────────────────────────────────────────────────────

export default async function efosAnchorDecisionsRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db as Database;

  // ── GET /efos/anchor-jobs/:id/decisions — timeline ──
  fastify.get(
    '/efos/anchor-jobs/:id/decisions',
    { schema: { querystring: anchorDecisionListQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { id } = request.params as { id: string };
      const query = request.query as { limit?: number };
      const limit = Math.min(query.limit ?? 100, 500);

      const rows = db.prepare(SQL_DECISIONS_FOR_JOB).all(id, limit);

      return sendOk(reply, { decisions: rows, anchor_job_id: id });
    },
  );

  // ── GET /efos/anchor-decisions/:id — full decision detail ──
  fastify.get(
    '/efos/anchor-decisions/:id',
    { schema: { params: anchorDecisionParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { id } = request.params as { id: string };

      const row = db.prepare(SQL_DECISION_BY_ID).get(id) as Record<string, unknown> | undefined;
      if (!row) {
        return sendNotFound(reply, 'Anchor decision not found');
      }

      // Parse decision_json for the response
      let parsed = null;
      try {
        parsed = JSON.parse(row.decision_json as string);
      } catch {
        // leave as null
      }

      return sendOk(reply, {
        ...row,
        decision_parsed: parsed,
      });
    },
  );

  // ── GET /efos/anchors/kpis — live anchoring KPIs ──
  fastify.get(
    '/efos/anchors/kpis',
    {
      schema: {
        querystring: anchorKpisQuerySchema,
        response: { 200: anchorKpisResponseSchema },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as { chain_key?: string };
      const chainKey = query.chain_key ?? null;

      // Status counts
      const statusRow = chainKey
        ? db.prepare(SQL_STATUS_COUNTS_CHAIN).get(chainKey) as Record<string, number>
        : db.prepare(SQL_STATUS_COUNTS).get() as Record<string, number>;

      // Pending age buckets (submitted jobs only)
      const ageRow = chainKey
        ? db.prepare(SQL_PENDING_AGE_BUCKETS_CHAIN).get(chainKey) as Record<string, number>
        : db.prepare(SQL_PENDING_AGE_BUCKETS).get() as Record<string, number>;

      // Average confirm time + bumps + rebroadcasts
      const avgRow = chainKey
        ? db.prepare(SQL_AVG_CONFIRM_CHAIN).get(chainKey) as Record<string, number | null>
        : db.prepare(SQL_AVG_CONFIRM).get() as Record<string, number | null>;

      // Decision kind distribution
      const decisionRows = chainKey
        ? db.prepare(SQL_DECISION_KIND_COUNTS_CHAIN).all(chainKey) as { kind: string; count: number }[]
        : db.prepare(SQL_DECISION_KIND_COUNTS).all() as { kind: string; count: number }[];

      // Compute stuck rate: (submitted / total_non_prepared) * 100 or 0
      const totalActive = (statusRow.submitted ?? 0) + (statusRow.confirmed ?? 0) + (statusRow.failed ?? 0);
      const stuckRate = totalActive > 0
        ? ((statusRow.submitted ?? 0) / totalActive) * 100
        : 0;

      return sendOk(reply, {
        status_counts: {
          prepared:  statusRow.prepared  ?? 0,
          submitted: statusRow.submitted ?? 0,
          confirmed: statusRow.confirmed ?? 0,
          failed:    statusRow.failed    ?? 0,
        },
        pending_age_buckets: {
          under_15m: ageRow.under_15m ?? 0,
          m15_to_30: ageRow.m15_to_30 ?? 0,
          m30_to_60: ageRow.m30_to_60 ?? 0,
          over_60m:  ageRow.over_60m  ?? 0,
        },
        avg_confirm_sec:  Math.round((avgRow.avg_confirm_sec ?? 0) * 100) / 100,
        avg_bumps:        Math.round((avgRow.avg_bumps ?? 0) * 100) / 100,
        avg_rebroadcasts: Math.round((avgRow.avg_rebroadcasts ?? 0) * 100) / 100,
        stuck_rate:       Math.round(stuckRate * 100) / 100,
        decision_kind_counts: decisionRows,
      });
    },
  );
}
