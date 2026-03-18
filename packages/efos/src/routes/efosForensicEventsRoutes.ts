/**
 * EFOS Forensic Events Routes — SLA Breach Audit Trail
 *
 * Routes:
 *   GET  /efos/forensic/events                    — list breach events (filtered)
 *   GET  /efos/forensic/events/:jobId             — events for a specific job (hash chain view)
 *   GET  /efos/forensic/verify/:jobId             — verify hash chain integrity
 *   GET  /efos/forensic/incident/:incidentId/chain — verified chain for an incident
 *
 * The forensic ledger is append-only and hash-chained. Each event's
 * event_hash = sha256(prev_event_hash + "\n" + payload_json), forming
 * a tamper-evident audit trail.
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { sendOk, sendNotFound } from '@arc/shared/utils/response';
import {
  forensicEventsQuerySchema,
  forensicJobParamsSchema,
} from '../schemas/efosForensicEvents.js';
import { verifySlaBreachChain, verifySlaBreachChainDetailed } from '../services/efosSlaBreachWriter.js';

import type { Database } from 'better-sqlite3';

// ── SQL ──────────────────────────────────────────────────────────

const SQL_LIST_EVENTS = `
  SELECT event_id, attestation_id, kind, severity, status, threshold_hours,
         incident_id, job_id, payload_json, created_at,
         prev_event_hash, event_hash
  FROM efos_sla_breach_events
`;

const SQL_JOB_EVENTS = `
  SELECT event_id, attestation_id, kind, severity, status, threshold_hours,
         incident_id, job_id, payload_json, created_at,
         prev_event_hash, event_hash
  FROM efos_sla_breach_events
  WHERE job_id = ?
  ORDER BY created_at ASC
`;

const SQL_COUNT_EVENTS = `
  SELECT COUNT(*) AS total FROM efos_sla_breach_events
`;

// ── Helpers ──────────────────────────────────────────────────────

interface EventRow {
  event_id: string;
  attestation_id: string | null;
  kind: string;
  severity: string;
  status: string;
  threshold_hours: number;
  incident_id: string;
  job_id: string;
  payload_json: string;
  created_at: string;
  prev_event_hash: string | null;
  event_hash: string;
}

function formatEvent(row: EventRow) {
  let payload: unknown = {};
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    payload = row.payload_json;
  }
  return {
    event_id: row.event_id,
    attestation_id: row.attestation_id,
    kind: row.kind,
    severity: row.severity,
    status: row.status,
    threshold_hours: row.threshold_hours,
    incident_id: row.incident_id,
    job_id: row.job_id,
    payload: payload,
    created_at: row.created_at,
    prev_event_hash: row.prev_event_hash,
    event_hash: row.event_hash,
  };
}

// ── Plugin ───────────────────────────────────────────────────────

export default async function efosForensicEventsRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db as Database;

  // ── GET /efos/forensic/events — list with filters ──
  fastify.get(
    '/efos/forensic/events',
    { schema: { querystring: forensicEventsQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as {
        limit?: number;
        offset?: number;
        job_id?: string;
        incident_id?: string;
        severity?: string;
      };

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (query.job_id) {
        conditions.push('job_id = ?');
        params.push(query.job_id);
      }
      if (query.incident_id) {
        conditions.push('incident_id = ?');
        params.push(query.incident_id);
      }
      if (query.severity) {
        conditions.push('severity = ?');
        params.push(query.severity);
      }

      const where = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';
      const limit = query.limit ?? 100;
      const offset = query.offset ?? 0;

      const countRow = db
        .prepare(`${SQL_COUNT_EVENTS}${where}`)
        .get(...params) as { total: number };

      const rows = db
        .prepare(
          `${SQL_LIST_EVENTS}${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
        )
        .all(...params, limit, offset) as EventRow[];

      return sendOk(reply, {
        events: rows.map(formatEvent),
        total: countRow.total,
        limit,
        offset,
      });
    },
  );

  // ── GET /efos/forensic/events/:jobId — events for a job (chain order) ──
  fastify.get(
    '/efos/forensic/events/:jobId',
    { schema: { params: forensicJobParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { jobId } = request.params as { jobId: string };

      const rows = db.prepare(SQL_JOB_EVENTS).all(jobId) as EventRow[];

      if (rows.length === 0) {
        return sendNotFound(reply, `No forensic events found for job ${jobId}`);
      }

      return sendOk(reply, {
        job_id: jobId,
        chain_length: rows.length,
        first_event_at: rows[0].created_at,
        last_event_at: rows[rows.length - 1].created_at,
        events: rows.map(formatEvent),
      });
    },
  );

  // ── GET /efos/forensic/verify/:jobId — verify hash chain ──
  fastify.get(
    '/efos/forensic/verify/:jobId',
    { schema: { params: forensicJobParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { jobId } = request.params as { jobId: string };

      const result = verifySlaBreachChain(db, jobId);

      return sendOk(reply, {
        job_id: jobId,
        chain_valid: result.valid,
        events_checked: result.events_checked,
        first_broken_at: result.first_broken_at,
      });
    },
  );

  // ── GET /efos/forensic/incident/:incidentId/chain — verified chain for an incident ──
  fastify.get(
    '/efos/forensic/incident/:incidentId/chain',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { incidentId } = request.params as { incidentId: string };

      // Look up incident to get job_id (chain is scoped per job)
      const incident = db.prepare(
        'SELECT incident_id, job_id, attestation_id FROM efos_incidents WHERE incident_id = ?',
      ).get(incidentId) as { incident_id: string; job_id: string; attestation_id: string | null } | undefined;

      if (!incident) {
        return sendNotFound(reply, 'Incident not found');
      }

      // Run detailed per-event chain verification for the job
      const result = verifySlaBreachChainDetailed(db, incident.job_id);

      return sendOk(reply, {
        incident_id: incidentId,
        job_id: incident.job_id,
        attestation_id: incident.attestation_id,
        summary: {
          chain_ok: result.chain_ok,
          count: result.count,
          head_event_hash: result.head_event_hash,
          tail_event_hash: result.tail_event_hash,
        },
        events: result.events,
      });
    },
  );
}
