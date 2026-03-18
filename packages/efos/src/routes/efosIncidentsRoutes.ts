/**
 * EFOS Incidents Routes — SLA Violation Ledger API
 *
 * Routes:
 *   GET  /efos/incidents            — list incidents with status/severity/kind filter
 *   GET  /efos/incidents/counts     — aggregate counts (open, ack, resolved, severity breakdown)
 *   GET  /efos/incidents/:id        — single incident detail (enriched with drilldown + parsed details)
 *   POST /efos/incidents/:id/ack    — acknowledge an open incident
 *   POST /efos/incidents/:id/resolve — manually resolve an incident
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { sendOk, sendNotFound, sendBadRequest, sendConflict } from '@arc/shared/utils/response';
import { nowIso } from '../services/efosUtil.js';
import {
  listIncidentsQuerySchema,
  incidentParamsSchema,
} from '../schemas/efosIncidents.js';

import type { Database } from 'better-sqlite3';

// ── Drilldown helpers ───────────────────────────────────────────────────

/**
 * Map SLA threshold_hours to the canonical ready_age_bucket filter key
 * used by the Jobs List page.
 *
 * Buckets match the server-side age buckets:
 *   h1_24  → 1h threshold  (ready ≥ 1h, <24h — jobs that breached warning)
 *   d1_7   → 24h threshold (ready ≥ 24h, <7d — jobs that breached critical)
 *   gt_7d  → 168h threshold (ready ≥ 7d — jobs that breached severe)
 */
function readyBucketForThresholdHours(th: number): string {
  if (th >= 168) return 'gt_7d';
  if (th >= 24) return 'd1_7';
  return 'h1_24';
}

function buildAdminJobsHref(q: Record<string, string>): string {
  const sp = new URLSearchParams(q);
  return `/efos/print-jobs?${sp.toString()}`;
}

function buildJobsDrilldown(
  kind: string,
  detailsJson: string | null,
): { drilldown_query: Record<string, string>; drilldown_href: string } | null {
  if (kind !== 'sla.ready_unanchored') return null;

  try {
    const details = JSON.parse(detailsJson ?? '{}');
    const threshold = details?.threshold_hours;
    if (!threshold) {
      // Fallback: deep-link to ready-unanchored without a specific bucket
      const query: Record<string, string> = { anchored: '0', ready: '1' };
      return { drilldown_query: query, drilldown_href: buildAdminJobsHref(query) };
    }

    const query: Record<string, string> = {
      anchored: '0',
      ready: '1',
      ready_age_bucket: readyBucketForThresholdHours(threshold),
    };
    return {
      drilldown_query: query,
      drilldown_href: buildAdminJobsHref(query),
    };
  } catch {
    return null;
  }
}

/**
 * Build canonical drilldown hrefs for severity tiers.
 * Returned by /counts so UI stays completely server-driven.
 */
function buildSeverityDrilldowns(): Record<string, string> {
  return {
    ready_unanchored: buildAdminJobsHref({ anchored: '0', ready: '1' }),
    warning: buildAdminJobsHref({ anchored: '0', ready: '1', ready_age_bucket: 'h1_24' }),
    critical: buildAdminJobsHref({ anchored: '0', ready: '1', ready_age_bucket: 'd1_7' }),
    severe: buildAdminJobsHref({ anchored: '0', ready: '1', ready_age_bucket: 'gt_7d' }),
  };
}

// ── SQL ─────────────────────────────────────────────────────────────────

const SQL_COUNTS = `
  SELECT
    COUNT(*)                                                         AS total,
    SUM(CASE WHEN status = 'open'         THEN 1 ELSE 0 END)        AS open,
    SUM(CASE WHEN status = 'acknowledged' THEN 1 ELSE 0 END)        AS acknowledged,
    SUM(CASE WHEN status = 'resolved'     THEN 1 ELSE 0 END)        AS resolved,
    SUM(CASE WHEN severity = 'severe'   AND status IN ('open','acknowledged') THEN 1 ELSE 0 END) AS severe_active,
    SUM(CASE WHEN severity = 'critical' AND status IN ('open','acknowledged') THEN 1 ELSE 0 END) AS critical_active,
    SUM(CASE WHEN severity = 'warning'  AND status IN ('open','acknowledged') THEN 1 ELSE 0 END) AS warning_active
  FROM efos_incidents
`;

const SQL_GET_BY_ID = `
  SELECT * FROM efos_incidents WHERE incident_id = ?
`;

// ── Plugin ──────────────────────────────────────────────────────────────

export default async function efosIncidentsRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db as Database;

  // ── GET /efos/incidents — list with optional filters ──
  fastify.get(
    '/efos/incidents',
    { schema: { querystring: listIncidentsQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as {
        status?: string;
        severity?: string;
        kind?: string;
        job_id?: string;
        limit?: number;
        offset?: number;
      };

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (query.status) {
        conditions.push('status = ?');
        params.push(query.status);
      }
      if (query.severity) {
        conditions.push('severity = ?');
        params.push(query.severity);
      }
      if (query.kind) {
        conditions.push('kind = ?');
        params.push(query.kind);
      }
      if (query.job_id) {
        conditions.push('job_id = ?');
        params.push(query.job_id);
      }

      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const limit = query.limit ?? 50;
      const offset = query.offset ?? 0;

      // Count total matching
      const countRow = db
        .prepare(`SELECT COUNT(*) AS total FROM efos_incidents ${where}`)
        .get(...params) as { total: number };

      // Fetch page
      const rows = db
        .prepare(
          `SELECT * FROM efos_incidents ${where} ORDER BY last_detected_at DESC LIMIT ? OFFSET ?`,
        )
        .all(...params, limit, offset) as {
        incident_id: string;
        kind: string;
        details_json: string | null;
        [k: string]: unknown;
      }[];

      // Enrich with drilldown links (server-supplied, UI stays dumb)
      const incidents = rows.map((r) => {
        const drill = buildJobsDrilldown(r.kind, r.details_json);
        return {
          ...r,
          drilldown_query: drill?.drilldown_query ?? null,
          drilldown_href: drill?.drilldown_href ?? null,
        };
      });

      return sendOk(reply, {
        incidents,
        total: countRow.total,
        limit,
        offset,
      });
    },
  );

  // ── GET /efos/incidents/counts — aggregate counts + canonical drilldowns ──
  fastify.get(
    '/efos/incidents/counts',
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const row = db.prepare(SQL_COUNTS).get() as {
        total: number;
        open: number;
        acknowledged: number;
        resolved: number;
        severe_active: number;
        critical_active: number;
        warning_active: number;
      };

      return sendOk(reply, {
        total: row.total ?? 0,
        open: row.open ?? 0,
        acknowledged: row.acknowledged ?? 0,
        resolved: row.resolved ?? 0,
        severe_active: row.severe_active ?? 0,
        critical_active: row.critical_active ?? 0,
        warning_active: row.warning_active ?? 0,
        drilldowns: buildSeverityDrilldowns(),
      });
    },
  );

  // ── GET /efos/incidents/:id — single incident detail ──
  fastify.get(
    '/efos/incidents/:id',
    { schema: { params: incidentParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { id } = request.params as { id: string };

      const row = db.prepare(SQL_GET_BY_ID).get(id) as {
        incident_id: string;
        kind: string;
        details_json: string | null;
        [k: string]: unknown;
      } | undefined;

      if (!row) {
        return sendNotFound(reply, 'Incident not found');
      }

      // Parse details_json into a real object
      let details: unknown = {};
      try {
        details = JSON.parse(row.details_json ?? '{}');
      } catch {
        details = row.details_json;
      }

      // Compute drilldown link
      const drill = buildJobsDrilldown(row.kind, row.details_json);

      return sendOk(reply, {
        incident: {
          ...row,
          details,
          drilldown_query: drill?.drilldown_query ?? null,
          drilldown_href: drill?.drilldown_href ?? null,
        },
      });
    },
  );

  // ── POST /efos/incidents/:id/ack — acknowledge an open incident ──
  fastify.post(
    '/efos/incidents/:id/ack',
    { schema: { params: incidentParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { id } = request.params as { id: string };
      const actor = (request as any).actor?.person_id ?? 'system';

      const incident = db.prepare(SQL_GET_BY_ID).get(id) as {
        incident_id: string;
        status: string;
      } | undefined;

      if (!incident) {
        return sendNotFound(reply, 'Incident not found');
      }

      if (incident.status === 'resolved') {
        return sendConflict(reply, 'Cannot acknowledge a resolved incident');
      }

      if (incident.status === 'acknowledged') {
        // Idempotent — already ack'd
        const row = db.prepare(SQL_GET_BY_ID).get(id);
        return sendOk(reply, { incident: row, idempotent: true });
      }

      const t = nowIso();
      db.prepare(`
        UPDATE efos_incidents
        SET status = 'acknowledged', acknowledged_at = ?, acknowledged_by = ?, updated_at = ?
        WHERE incident_id = ?
      `).run(t, actor, t, id);

      const updated = db.prepare(SQL_GET_BY_ID).get(id);
      return sendOk(reply, { incident: updated, idempotent: false });
    },
  );

  // ── POST /efos/incidents/:id/resolve — manually resolve an incident ──
  fastify.post(
    '/efos/incidents/:id/resolve',
    { schema: { params: incidentParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { id } = request.params as { id: string };
      const actor = (request as any).actor?.person_id ?? 'system';

      const incident = db.prepare(SQL_GET_BY_ID).get(id) as {
        incident_id: string;
        status: string;
      } | undefined;

      if (!incident) {
        return sendNotFound(reply, 'Incident not found');
      }

      if (incident.status === 'resolved') {
        // Idempotent — already resolved
        const row = db.prepare(SQL_GET_BY_ID).get(id);
        return sendOk(reply, { incident: row, idempotent: true });
      }

      const t = nowIso();
      db.prepare(`
        UPDATE efos_incidents
        SET status = 'resolved', resolved_at = ?, resolved_by = ?, updated_at = ?
        WHERE incident_id = ?
      `).run(t, actor, t, id);

      const updated = db.prepare(SQL_GET_BY_ID).get(id);
      return sendOk(reply, { incident: updated, idempotent: false });
    },
  );
}
