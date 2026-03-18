/**
 * EFOS PrintOps Intelligence Service (EPIS) — Recommendation API
 *
 * Phase A: Advisory-only endpoints.
 *
 * Routes (all under /v1 prefix):
 *
 *   POST /efos/epis/recommendations
 *     → Create a new recommendation (AI or manual).
 *
 *   GET  /efos/epis/recommendations
 *     → List recommendations with filters (status, type, risk_level, ref_type/ref_id).
 *
 *   GET  /efos/epis/recommendations/stats
 *     → Aggregate statistics (counts by status, type, risk; avg confidence).
 *
 *   GET  /efos/epis/recommendations/:id
 *     → Single recommendation detail.
 *
 *   POST /efos/epis/recommendations/:id/resolve
 *     → Transition status: acknowledge, approve, apply, dismiss.
 *
 *   POST /efos/epis/recommendations/expire
 *     → Sweep and expire all stale pending recommendations past their TTL.
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import {
  createRecommendation,
  resolveRecommendation,
  expireStaleRecommendations,
  getEpisStats,
  validateRecommendationInput,
  type EpisRecommendationInput,
  type EpisRecommendationRow,
  type ResolveInput,
} from '../lib/episRecommendation.js';
import { sendOk, sendCreated, sendNotFound, sendBadRequest, sendConflict } from '@arc/shared/utils/response';

// ── SQL ─────────────────────────────────────────────────────────

const SQL_LIST = `
  SELECT *
  FROM efos_epis_recommendations
  WHERE 1=1
  ORDER BY
    CASE risk_level
      WHEN 'critical' THEN 0
      WHEN 'high'     THEN 1
      WHEN 'medium'   THEN 2
      WHEN 'low'      THEN 3
    END,
    created_at DESC
  LIMIT ? OFFSET ?
`;

const SQL_LIST_STATUS = `
  SELECT *
  FROM efos_epis_recommendations
  WHERE status = ?
  ORDER BY
    CASE risk_level
      WHEN 'critical' THEN 0
      WHEN 'high'     THEN 1
      WHEN 'medium'   THEN 2
      WHEN 'low'      THEN 3
    END,
    created_at DESC
  LIMIT ? OFFSET ?
`;

const SQL_LIST_TYPE = `
  SELECT *
  FROM efos_epis_recommendations
  WHERE type = ?
  ORDER BY
    CASE risk_level
      WHEN 'critical' THEN 0
      WHEN 'high'     THEN 1
      WHEN 'medium'   THEN 2
      WHEN 'low'      THEN 3
    END,
    created_at DESC
  LIMIT ? OFFSET ?
`;

const SQL_LIST_STATUS_TYPE = `
  SELECT *
  FROM efos_epis_recommendations
  WHERE status = ? AND type = ?
  ORDER BY
    CASE risk_level
      WHEN 'critical' THEN 0
      WHEN 'high'     THEN 1
      WHEN 'medium'   THEN 2
      WHEN 'low'      THEN 3
    END,
    created_at DESC
  LIMIT ? OFFSET ?
`;

const SQL_LIST_REF = `
  SELECT *
  FROM efos_epis_recommendations
  WHERE ref_type = ? AND ref_id = ?
  ORDER BY created_at DESC
  LIMIT ? OFFSET ?
`;

const SQL_COUNT = `SELECT COUNT(*) AS c FROM efos_epis_recommendations WHERE 1=1`;
const SQL_COUNT_STATUS = `SELECT COUNT(*) AS c FROM efos_epis_recommendations WHERE status = ?`;
const SQL_COUNT_TYPE = `SELECT COUNT(*) AS c FROM efos_epis_recommendations WHERE type = ?`;
const SQL_COUNT_STATUS_TYPE = `SELECT COUNT(*) AS c FROM efos_epis_recommendations WHERE status = ? AND type = ?`;
const SQL_COUNT_REF = `SELECT COUNT(*) AS c FROM efos_epis_recommendations WHERE ref_type = ? AND ref_id = ?`;

const SQL_DETAIL = `SELECT * FROM efos_epis_recommendations WHERE recommendation_id = ?`;

// ── Route Registration ──────────────────────────────────────────

export default async function episRecommendationRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  // ── POST /efos/epis/recommendations ───────────────────────────
  fastify.post(
    '/efos/epis/recommendations',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const body = req.body as EpisRecommendationInput;

      const err = validateRecommendationInput(body);
      if (err) return sendBadRequest(reply, err);

      try {
        const row = createRecommendation(db, body);
        return sendCreated(reply, { recommendation: row });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        return sendBadRequest(reply, msg);
      }
    },
  );

  // ── GET /efos/epis/recommendations ────────────────────────────
  fastify.get(
    '/efos/epis/recommendations',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const q = req.query as Record<string, string | undefined>;
      const limit = Math.min(Math.max(Number(q.limit ?? 50), 1), 200);
      const offset = Math.max(Number(q.offset ?? 0), 0);
      const status = q.status || '';
      const type = q.type || '';
      const refType = q.ref_type || '';
      const refId = q.ref_id || '';

      let rows: EpisRecommendationRow[];
      let total: number;

      if (refType && refId) {
        rows = db.prepare(SQL_LIST_REF).all(refType, refId, limit, offset) as EpisRecommendationRow[];
        total = (db.prepare(SQL_COUNT_REF).get(refType, refId) as { c: number }).c;
      } else if (status && type) {
        rows = db.prepare(SQL_LIST_STATUS_TYPE).all(status, type, limit, offset) as EpisRecommendationRow[];
        total = (db.prepare(SQL_COUNT_STATUS_TYPE).get(status, type) as { c: number }).c;
      } else if (status) {
        rows = db.prepare(SQL_LIST_STATUS).all(status, limit, offset) as EpisRecommendationRow[];
        total = (db.prepare(SQL_COUNT_STATUS).get(status) as { c: number }).c;
      } else if (type) {
        rows = db.prepare(SQL_LIST_TYPE).all(type, limit, offset) as EpisRecommendationRow[];
        total = (db.prepare(SQL_COUNT_TYPE).get(type) as { c: number }).c;
      } else {
        rows = db.prepare(SQL_LIST).all(limit, offset) as EpisRecommendationRow[];
        total = (db.prepare(SQL_COUNT).get() as { c: number }).c;
      }

      return sendOk(reply, { recommendations: rows, total, limit, offset });
    },
  );

  // ── GET /efos/epis/recommendations/stats ──────────────────────
  fastify.get(
    '/efos/epis/recommendations/stats',
    async (_req: FastifyRequest, reply: FastifyReply) => {
      const stats = getEpisStats(db);
      return sendOk(reply, { stats });
    },
  );

  // ── GET /efos/epis/recommendations/:id ────────────────────────
  fastify.get(
    '/efos/epis/recommendations/:id',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id } = req.params as { id: string };
      const row = db.prepare(SQL_DETAIL).get(id) as EpisRecommendationRow | undefined;
      if (!row) return sendNotFound(reply, `Recommendation not found: ${id}`);

      // Parse JSON fields for the client
      const parsed = {
        ...row,
        proposed_change: row.proposed_change ? JSON.parse(row.proposed_change) : null,
        evidence_refs: row.evidence_refs ? JSON.parse(row.evidence_refs) : [],
      };

      return sendOk(reply, { recommendation: parsed });
    },
  );

  // ── POST /efos/epis/recommendations/:id/resolve ───────────────
  fastify.post(
    '/efos/epis/recommendations/:id/resolve',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id } = req.params as { id: string };
      const body = req.body as ResolveInput;

      if (!body.action) {
        return sendBadRequest(reply, 'action is required (acknowledge, approve, apply, dismiss)');
      }

      try {
        const row = resolveRecommendation(db, id, body);
        if (!row) return sendNotFound(reply, `Recommendation not found: ${id}`);
        return sendOk(reply, { recommendation: row });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        if (msg.includes('Cannot transition')) {
          return sendConflict(reply, msg);
        }
        return sendBadRequest(reply, msg);
      }
    },
  );

  // ── POST /efos/epis/recommendations/expire ────────────────────
  fastify.post(
    '/efos/epis/recommendations/expire',
    async (_req: FastifyRequest, reply: FastifyReply) => {
      const count = expireStaleRecommendations(db);
      return sendOk(reply, { expired_count: count });
    },
  );
}
