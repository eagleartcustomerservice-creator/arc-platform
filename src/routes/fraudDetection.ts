/**
 * Fraud Detection Routes
 *
 * API endpoints for AI-powered fraud detection and authentication verification.
 * Includes scanning, review queue management, and configuration.
 */

import type { FastifyInstance } from 'fastify';
import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { FraudDetectionService } from '../services/fraudDetection.js';
import { getMutationContext } from '../services/mutationGate.js';
import { sendOk, sendError } from '../utils/response.js';

const REVIEW_STATUS_VALUES = new Set(['pending', 'in_review', 'approved', 'rejected', 'escalated']);
const REVIEW_PRIORITY_VALUES = new Set(['low', 'medium', 'high', 'urgent']);
const REVIEW_DECISION_VALUES = new Set(['approve', 'reject', 'escalate', 'request_more_info']);
const OPEN_REVIEW_STATUS = new Set(['pending', 'in_review']);
const REVIEW_EVENT_KIND_VALUES = new Set(['created', 'scan_relinked', 'assigned', 'resolved']);

type ReviewDecision = 'approve' | 'reject' | 'escalate' | 'request_more_info';
type ReviewEventKind = 'created' | 'scan_relinked' | 'assigned' | 'resolved';

interface BulkReviewResultRow {
  review_id: string;
  result: 'ok' | 'skipped' | 'error';
  code: string;
  message: string;
}

function parseLimit(value: unknown, fallback = 50, max = 500): number {
  const n = typeof value === 'number' ? value : Number.parseInt(String(value ?? fallback), 10);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(n, max);
}

function parseOffset(value: unknown): number {
  const n = typeof value === 'number' ? value : Number.parseInt(String(value ?? 0), 10);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

function parseReviewIds(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const normalized = value
    .map((item) => String(item ?? '').trim())
    .filter((item) => item.length > 0);
  if (normalized.length === 0 || normalized.length > 200) return null;
  return [...new Set(normalized)];
}

function decisionToFinalStatus(decision: ReviewDecision): 'approved' | 'rejected' | 'pending' | 'escalated' {
  if (decision === 'approve') return 'approved';
  if (decision === 'reject') return 'rejected';
  if (decision === 'request_more_info') return 'pending';
  return 'escalated';
}

function parseDetailJson(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return null;
  }
  return null;
}

function normalizeIsoDateInput(value: unknown): string | null {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const epoch = Date.parse(raw);
  if (!Number.isFinite(epoch)) return null;
  return new Date(epoch).toISOString();
}

function csvEscape(value: unknown): string {
  const s = String(value ?? '');
  if (s.includes('"') || s.includes(',') || s.includes('\n')) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

function normalizeConfigValue(configKey: string, configType: string, rawValue: unknown): string | null {
  if (configType === 'threshold') {
    const valueNum = typeof rawValue === 'number' ? rawValue : Number.parseFloat(String(rawValue));
    if (!Number.isFinite(valueNum)) return null;

    // Most fraud thresholds are probabilities.
    if (
      configKey.endsWith('_threshold') ||
      configKey.endsWith('_max_risk') ||
      configKey.endsWith('_min_risk')
    ) {
      if (valueNum < 0 || valueNum > 1) return null;
    } else if (configKey === 'statistical_z_score') {
      if (valueNum <= 0 || valueNum > 20) return null;
    }

    return String(valueNum);
  }

  if (configType === 'feature_flag') {
    if (typeof rawValue === 'boolean') return rawValue ? 'true' : 'false';
    const lower = String(rawValue).toLowerCase();
    if (lower === 'true' || lower === 'false') return lower;
    return null;
  }

  if (configType === 'model_version' || configType === 'api_key') {
    const value = String(rawValue ?? '').trim();
    return value.length > 0 ? value : null;
  }

  return null;
}

export default async function fraudDetectionRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  function updateMasterFraudStatus(masterId: string, decision: ReviewDecision) {
    if (decision === 'approve') {
      db.prepare(`UPDATE master_assets SET fraud_status = 'clean' WHERE master_id = ?`).run(masterId);
      return;
    }
    if (decision === 'reject') {
      db.prepare(`UPDATE master_assets SET fraud_status = 'rejected' WHERE master_id = ?`).run(masterId);
      return;
    }
    db.prepare(`UPDATE master_assets SET fraud_status = 'under_review' WHERE master_id = ?`).run(masterId);
  }

  function emitReviewEvent(args: {
    reviewId: string;
    masterId: string;
    eventKind: ReviewEventKind;
    actorPersonId?: string | null;
    fromStatus?: string | null;
    toStatus?: string | null;
    decision?: ReviewDecision | null;
    detail?: Record<string, unknown> | null;
  }) {
    db.prepare(
      `INSERT INTO fraud_review_events (
        event_id,
        review_id,
        master_id,
        event_kind,
        actor_person_id,
        from_status,
        to_status,
        decision,
        detail_json
      )
      VALUES (
        lower(hex(randomblob(16))),
        ?, ?, ?, ?, ?, ?, ?, ?
      )`,
    ).run(
      args.reviewId,
      args.masterId,
      args.eventKind,
      args.actorPersonId ?? null,
      args.fromStatus ?? null,
      args.toStatus ?? null,
      args.decision ?? null,
      args.detail ? JSON.stringify(args.detail) : null,
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  // GET /ops/fraud-detection/assignees - Search review assignees
  // ──────────────────────────────────────────────────────────────────────────

  fastify.get('/ops/fraud-detection/assignees', async (request, reply) => {
    const { q, limit } = request.query as { q?: string; limit?: number | string };
    const search = String(q ?? '').trim();
    const parsedLimit = parseLimit(limit, 20, 100);

    if (search.length > 0 && search.length < 2) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'q must be at least 2 characters');
    }

    const rows = search.length === 0
      ? db.prepare(
        `SELECT person_id, full_name, identity_type, email
           FROM people
          ORDER BY updated_at DESC
          LIMIT ?`,
      ).all(parsedLimit)
      : db.prepare(
        `SELECT person_id, full_name, identity_type, email
           FROM people
          WHERE person_id LIKE ?
             OR full_name LIKE ?
             OR COALESCE(email, '') LIKE ?
          ORDER BY
            CASE
              WHEN person_id = ? THEN 0
              WHEN full_name LIKE ? THEN 1
              ELSE 2
            END,
            updated_at DESC
          LIMIT ?`,
      ).all(
        `%${search}%`,
        `%${search}%`,
        `%${search}%`,
        search,
        `${search}%`,
        parsedLimit,
      );

    return sendOk(reply, { assignees: rows });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // POST /ops/fraud-detection/scan - Run fraud detection scan on master asset
  // ──────────────────────────────────────────────────────────────────────────

  fastify.post('/ops/fraud-detection/scan', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { master_id, scan_type } = request.body as { master_id: string; scan_type?: string };

    if (!master_id) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'master_id is required');
    }
    if (scan_type && scan_type !== 'full') {
      return sendError(reply, 400, 'INVALID_REQUEST', "scan_type currently supports only 'full'");
    }

    // Verify master asset exists
    const master: any = db.prepare(`SELECT master_id, title FROM master_assets WHERE master_id = ?`).get(master_id);

    if (!master) {
      return sendError(reply, 404, 'NOT_FOUND', `Master asset ${master_id} not found`);
    }

    try {
      const fraudService = new FraudDetectionService(db, ctx.logger);
      const result = await fraudService.detectFraud(master_id);

      ctx.logger.info(
        {
          master_id,
          scan_id: result.scanId,
          risk_score: result.riskScore,
          recommended_action: result.recommendedAction,
        },
        'Fraud detection scan completed',
      );

      return sendOk(reply, {
        scan_id: result.scanId,
        master_id: result.masterId,
        risk_score: result.riskScore,
        confidence: result.confidence,
        recommended_action: result.recommendedAction,
        flags_count: result.flags.length,
        flags: result.flags,
        scanned_at: result.scannedAt,
        scan_duration_ms: result.scanDurationMs,
      });
    } catch (error: any) {
      return sendError(reply, 500, 'FRAUD_DETECTION_FAILED', error.message);
    }
  });

  // ──────────────────────────────────────────────────────────────────────────
  // GET /ops/fraud-detection/results/:master_id - Get fraud scan results
  // ──────────────────────────────────────────────────────────────────────────

  fastify.get('/ops/fraud-detection/results/:master_id', async (request, reply) => {
    const { master_id } = request.params as { master_id: string };

    const fraudService = new FraudDetectionService(db, fastify.log);
    const results = fraudService.getScanResults(master_id);

    if (!results) {
      return sendError(reply, 404, 'NOT_FOUND', `No fraud detection results found for master asset ${master_id}`);
    }

    return sendOk(reply, results);
  });

  // ──────────────────────────────────────────────────────────────────────────
  // GET /ops/fraud-detection/review-queue - Get pending fraud reviews
  // ──────────────────────────────────────────────────────────────────────────

  fastify.get('/ops/fraud-detection/review-queue', async (request, reply) => {
    const { limit, offset, status, priority, master_id, assigned_to_person_id } = request.query as {
      limit?: number | string;
      offset?: number | string;
      status?: string;
      priority?: string;
      master_id?: string;
      assigned_to_person_id?: string;
    };
    const parsedLimit = parseLimit(limit, 50);
    const parsedOffset = parseOffset(offset);

    if (status && !REVIEW_STATUS_VALUES.has(status)) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'invalid status value');
    }
    if (priority && !REVIEW_PRIORITY_VALUES.has(priority)) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'invalid priority value');
    }

    let whereClause = `
      WHERE 1=1
    `;
    const whereParams: any[] = [];

    if (status) {
      whereClause += ` AND r.status = ?`;
      whereParams.push(status);
    } else {
      whereClause += ` AND r.status IN ('pending', 'in_review')`;
    }
    if (priority) {
      whereClause += ` AND r.priority = ?`;
      whereParams.push(priority);
    }
    if (master_id) {
      whereClause += ` AND r.master_id = ?`;
      whereParams.push(master_id);
    }
    if (assigned_to_person_id) {
      whereClause += ` AND r.assigned_to_person_id = ?`;
      whereParams.push(assigned_to_person_id);
    }

    const total = (db.prepare(`
      SELECT COUNT(*) as count
      FROM fraud_review_queue r
      ${whereClause}
    `).get(...whereParams) as any)?.count ?? 0;

    const query = `
      SELECT
        r.review_id,
        r.master_id,
        r.scan_id,
        r.priority,
        r.status,
        r.assigned_to_person_id,
        r.created_at,
        m.title as master_title,
        s.risk_score,
        s.confidence,
        (SELECT COUNT(*) FROM fraud_flags WHERE scan_id = r.scan_id) as flags_count
      FROM fraud_review_queue r
      JOIN master_assets m ON r.master_id = m.master_id
      JOIN fraud_detection_scans s ON r.scan_id = s.scan_id
      ${whereClause}
      ORDER BY
        CASE r.priority
          WHEN 'urgent' THEN 0
          WHEN 'high' THEN 1
          WHEN 'medium' THEN 2
          ELSE 3
        END,
        r.created_at ASC
      LIMIT ? OFFSET ?
    `;

    const reviews = db.prepare(query).all(...whereParams, parsedLimit, parsedOffset);

    return sendOk(reply, {
      reviews,
      total,
      limit: parsedLimit,
      offset: parsedOffset,
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // GET /ops/fraud-detection/review-queue/:review_id/events - Review timeline
  // ──────────────────────────────────────────────────────────────────────────

  fastify.get('/ops/fraud-detection/review-queue/:review_id/events', async (request, reply) => {
    const { review_id } = request.params as { review_id: string };
    const { limit, offset, event_kind, actor_person_id, date_from, date_to } = request.query as {
      limit?: number | string;
      offset?: number | string;
      event_kind?: string;
      actor_person_id?: string;
      date_from?: string;
      date_to?: string;
    };
    const parsedLimit = parseLimit(limit, 100, 500);
    const parsedOffset = parseOffset(offset);

    if (event_kind && !REVIEW_EVENT_KIND_VALUES.has(event_kind)) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'invalid event_kind value');
    }
    const normalizedFrom = normalizeIsoDateInput(date_from);
    if (date_from && !normalizedFrom) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'date_from must be a valid ISO date');
    }
    const normalizedTo = normalizeIsoDateInput(date_to);
    if (date_to && !normalizedTo) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'date_to must be a valid ISO date');
    }
    if (normalizedFrom && normalizedTo && normalizedFrom > normalizedTo) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'date_from must be <= date_to');
    }

    const review = db.prepare(`SELECT review_id FROM fraud_review_queue WHERE review_id = ?`).get(review_id);
    if (!review) {
      return sendError(reply, 404, 'NOT_FOUND', `Review ${review_id} not found`);
    }

    let whereClause = `WHERE e.review_id = ?`;
    const whereParams: unknown[] = [review_id];
    if (event_kind) {
      whereClause += ` AND e.event_kind = ?`;
      whereParams.push(event_kind);
    }
    if (actor_person_id) {
      whereClause += ` AND e.actor_person_id = ?`;
      whereParams.push(actor_person_id);
    }
    if (normalizedFrom) {
      whereClause += ` AND e.created_at >= ?`;
      whereParams.push(normalizedFrom);
    }
    if (normalizedTo) {
      whereClause += ` AND e.created_at <= ?`;
      whereParams.push(normalizedTo);
    }

    const total = (db.prepare(
      `SELECT COUNT(*) as count
       FROM fraud_review_events e
       ${whereClause}`,
    ).get(...whereParams) as { count?: number } | undefined)?.count ?? 0;

    const rows = db.prepare(
      `SELECT
         e.event_id,
         e.review_id,
         e.master_id,
         e.event_kind,
         e.actor_person_id,
         p.full_name as actor_name,
         p.email as actor_email,
         e.from_status,
         e.to_status,
         e.decision,
         e.detail_json,
         e.created_at
       FROM fraud_review_events e
       LEFT JOIN people p ON p.person_id = e.actor_person_id
       ${whereClause}
       ORDER BY e.created_at DESC, e.event_id DESC
       LIMIT ? OFFSET ?`,
    ).all(...whereParams, parsedLimit, parsedOffset) as Array<Record<string, unknown>>;

    const hasNext = parsedOffset + rows.length < total;

    return sendOk(reply, {
      review_id,
      total,
      limit: parsedLimit,
      offset: parsedOffset,
      has_next: hasNext,
      next_offset: hasNext ? parsedOffset + rows.length : null,
      filters: {
        event_kind: event_kind ?? null,
        actor_person_id: actor_person_id ?? null,
        date_from: normalizedFrom,
        date_to: normalizedTo,
      },
      events: rows.map((row) => ({
        ...row,
        detail: parseDetailJson(row.detail_json),
      })),
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // GET /ops/fraud-detection/review-queue/:review_id/events/export.csv
  // Server-side CSV export with immutable audit event
  // ──────────────────────────────────────────────────────────────────────────

  fastify.get('/ops/fraud-detection/review-queue/:review_id/events/export.csv', async (request, reply) => {
    const { review_id } = request.params as { review_id: string };
    const { event_kind, actor_person_id, date_from, date_to, max_rows } = request.query as {
      event_kind?: string;
      actor_person_id?: string;
      date_from?: string;
      date_to?: string;
      max_rows?: number | string;
    };
    const exportLimit = parseLimit(max_rows, 10000, 50000);

    if (event_kind && !REVIEW_EVENT_KIND_VALUES.has(event_kind)) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'invalid event_kind value');
    }
    const normalizedFrom = normalizeIsoDateInput(date_from);
    if (date_from && !normalizedFrom) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'date_from must be a valid ISO date');
    }
    const normalizedTo = normalizeIsoDateInput(date_to);
    if (date_to && !normalizedTo) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'date_to must be a valid ISO date');
    }
    if (normalizedFrom && normalizedTo && normalizedFrom > normalizedTo) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'date_from must be <= date_to');
    }

    const review = db.prepare(`SELECT review_id FROM fraud_review_queue WHERE review_id = ?`).get(review_id);
    if (!review) {
      return sendError(reply, 404, 'NOT_FOUND', `Review ${review_id} not found`);
    }

    let whereClause = `WHERE e.review_id = ?`;
    const whereParams: unknown[] = [review_id];
    if (event_kind) {
      whereClause += ` AND e.event_kind = ?`;
      whereParams.push(event_kind);
    }
    if (actor_person_id) {
      whereClause += ` AND e.actor_person_id = ?`;
      whereParams.push(actor_person_id);
    }
    if (normalizedFrom) {
      whereClause += ` AND e.created_at >= ?`;
      whereParams.push(normalizedFrom);
    }
    if (normalizedTo) {
      whereClause += ` AND e.created_at <= ?`;
      whereParams.push(normalizedTo);
    }

    const totalMatched = (db.prepare(
      `SELECT COUNT(*) as count
       FROM fraud_review_events e
       ${whereClause}`,
    ).get(...whereParams) as { count?: number } | undefined)?.count ?? 0;
    const returnedRows = Math.min(totalMatched, exportLimit);
    const truncated = totalMatched > exportLimit;

    const header = [
      'event_id',
      'review_id',
      'master_id',
      'event_kind',
      'actor_person_id',
      'actor_name',
      'actor_email',
      'from_status',
      'to_status',
      'decision',
      'created_at',
      'detail_json',
    ];

    const actorPersonId = String((request as any).actor?.actor_person_id ?? 'system');
    const eventId = randomUUID();
    const timestamp = new Date().toISOString();
    const userAgent = Array.isArray(request.headers['user-agent'])
      ? request.headers['user-agent'].join(', ')
      : (request.headers['user-agent'] ?? null);
    const auditPayload = JSON.stringify({
      eventId,
      timestamp,
      actor: actorPersonId,
      action: 'generate',
      objectType: 'fraud_review_timeline',
      objectId: review_id,
      filters: {
        event_kind: event_kind ?? null,
        actor_person_id: actor_person_id ?? null,
        date_from: normalizedFrom,
        date_to: normalizedTo,
      },
      matched_count: totalMatched,
      exported_count: returnedRows,
      truncated,
      export_limit: exportLimit,
    });
    const signatureHash = createHash('sha256').update(auditPayload).digest('hex');

    try {
      db.prepare(`
        INSERT INTO audit_events (
          event_id,
          timestamp,
          actor_person_id,
          action,
          object_type,
          object_id,
          reason_code,
          note,
          before_snapshot_json,
          after_snapshot_json,
          ip_ref,
          device_ref,
          signature_hash
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        eventId,
        timestamp,
        actorPersonId,
        'generate',
        'fraud_review_timeline',
        review_id,
        'fraud_timeline_export',
        request.url,
        null,
        JSON.stringify({
          matched_count: totalMatched,
          exported_count: returnedRows,
          truncated,
          export_limit: exportLimit,
          filters: {
            event_kind: event_kind ?? null,
            actor_person_id: actor_person_id ?? null,
            date_from: normalizedFrom,
            date_to: normalizedTo,
          },
        }),
        request.ip,
        userAgent,
        signatureHash,
      );
    } catch (auditError: any) {
      request.log.error(
        { review_id, error: auditError?.message ?? String(auditError) },
        'Failed to write fraud timeline export audit event',
      );
    }

    const exportDate = new Date().toISOString().slice(0, 10);
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header(
      'Content-Disposition',
      `attachment; filename="fraud-review-${review_id}-events-${exportDate}.csv"`,
    );
    reply.header('X-Export-Matched-Rows', String(totalMatched));
    reply.header('X-Export-Returned-Rows', String(returnedRows));
    reply.header('X-Export-Truncated', truncated ? '1' : '0');
    reply.header('X-Export-Max-Rows', String(exportLimit));
    reply.header('Cache-Control', 'no-store');

    const rowsIter = db.prepare(
      `SELECT
         e.event_id,
         e.review_id,
         e.master_id,
         e.event_kind,
         e.actor_person_id,
         p.full_name as actor_name,
         p.email as actor_email,
         e.from_status,
         e.to_status,
         e.decision,
         e.detail_json,
         e.created_at
       FROM fraud_review_events e
       LEFT JOIN people p ON p.person_id = e.actor_person_id
       ${whereClause}
       ORDER BY e.created_at DESC, e.event_id DESC
       LIMIT ?`,
    ).iterate(...whereParams, exportLimit) as Iterable<Record<string, unknown>>;

    const stream = Readable.from((function* csvRows() {
      yield `${header.join(',')}\n`;
      for (const row of rowsIter) {
        const detail = parseDetailJson(row.detail_json);
        yield [
          csvEscape(row.event_id),
          csvEscape(row.review_id),
          csvEscape(row.master_id),
          csvEscape(row.event_kind),
          csvEscape(row.actor_person_id),
          csvEscape(row.actor_name),
          csvEscape(row.actor_email),
          csvEscape(row.from_status),
          csvEscape(row.to_status),
          csvEscape(row.decision),
          csvEscape(row.created_at),
          csvEscape(detail ? JSON.stringify(detail) : ''),
        ].join(',');
        yield '\n';
      }
    })());

    return reply.send(stream);
  });

  // ──────────────────────────────────────────────────────────────────────────
  // POST /ops/fraud-detection/review-queue/bulk-assign - Assign many reviews
  // ──────────────────────────────────────────────────────────────────────────

  fastify.post('/ops/fraud-detection/review-queue/bulk-assign', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { review_ids, assigned_to_person_id } = request.body as {
      review_ids: unknown;
      assigned_to_person_id?: string;
    };
    const actorPersonId = ctx.actor?.actor_person_id as string | undefined;

    if (!actorPersonId) {
      return sendError(reply, 401, 'AUTH_REQUIRED', 'actor is required for assignment');
    }

    const parsedReviewIds = parseReviewIds(review_ids);
    if (!parsedReviewIds) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'review_ids must be a non-empty array (max 200)');
    }

    const assignee = assigned_to_person_id || actorPersonId;
    if (assigned_to_person_id) {
      const person = db.prepare(`SELECT person_id FROM people WHERE person_id = ?`).get(assigned_to_person_id);
      if (!person) return sendError(reply, 404, 'NOT_FOUND', `Assignee ${assigned_to_person_id} not found`);
    }

    const selectReviewStmt = db.prepare(
      `SELECT review_id, master_id, status
       FROM fraud_review_queue
       WHERE review_id = ?`,
    );
    const updateAssignStmt = db.prepare(
      `UPDATE fraud_review_queue
       SET assigned_to_person_id = ?, status = 'in_review'
       WHERE review_id = ? AND status IN ('pending', 'in_review')`,
    );

    const results: BulkReviewResultRow[] = [];

    const transaction = db.transaction(() => {
      for (const reviewId of parsedReviewIds) {
        const review = selectReviewStmt.get(reviewId) as
          | { review_id: string; master_id: string; status: string }
          | undefined;
        if (!review) {
          results.push({
            review_id: reviewId,
            result: 'error',
            code: 'not_found',
            message: `Review ${reviewId} not found`,
          });
          continue;
        }

        if (!OPEN_REVIEW_STATUS.has(review.status)) {
          results.push({
            review_id: reviewId,
            result: 'skipped',
            code: 'already_resolved',
            message: `Review ${reviewId} already resolved`,
          });
          continue;
        }

        updateAssignStmt.run(assignee, reviewId);
        emitReviewEvent({
          reviewId,
          masterId: review.master_id,
          eventKind: 'assigned',
          actorPersonId,
          fromStatus: review.status,
          toStatus: 'in_review',
          detail: { assigned_to_person_id: assignee, source: 'bulk' },
        });
        results.push({
          review_id: reviewId,
          result: 'ok',
          code: 'assigned',
          message: `Review ${reviewId} assigned`,
        });
      }
    });
    transaction();

    const assignedCount = results.filter((row) => row.code === 'assigned').length;
    const skippedCount = results.filter((row) => row.result === 'skipped').length;
    const errorCount = results.filter((row) => row.result === 'error').length;

    ctx.logger.info(
      {
        assignee,
        assigned_count: assignedCount,
        skipped_count: skippedCount,
        error_count: errorCount,
      },
      'Bulk fraud review assignment completed',
    );

    return sendOk(reply, {
      assigned_to_person_id: assignee,
      requested_count: parsedReviewIds.length,
      assigned_count: assignedCount,
      skipped_count: skippedCount,
      error_count: errorCount,
      results,
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // POST /ops/fraud-detection/review-queue/bulk-resolve - Resolve many reviews
  // ──────────────────────────────────────────────────────────────────────────

  fastify.post('/ops/fraud-detection/review-queue/bulk-resolve', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { review_ids, decision, notes } = request.body as {
      review_ids: unknown;
      decision: ReviewDecision;
      notes?: string;
    };
    const actorPersonId = ctx.actor?.actor_person_id as string | undefined;

    if (!actorPersonId) {
      return sendError(reply, 401, 'AUTH_REQUIRED', 'actor is required for review resolution');
    }

    const parsedReviewIds = parseReviewIds(review_ids);
    if (!parsedReviewIds) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'review_ids must be a non-empty array (max 200)');
    }
    if (!decision || !REVIEW_DECISION_VALUES.has(decision)) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'decision is required');
    }

    const finalStatus = decisionToFinalStatus(decision);
    const reviewNotes = notes ? String(notes).trim() : null;

    const selectReviewStmt = db.prepare(
      `SELECT review_id, master_id, status
       FROM fraud_review_queue
       WHERE review_id = ?`,
    );
    const resolveReviewStmt = db.prepare(
      `UPDATE fraud_review_queue
       SET status = ?, final_decision = ?, review_notes = ?, reviewed_at = datetime('now'), reviewed_by_person_id = ?
       WHERE review_id = ? AND status IN ('pending', 'in_review')`,
    );

    const results: BulkReviewResultRow[] = [];
    const resolvedMasterIds: string[] = [];

    const transaction = db.transaction(() => {
      for (const reviewId of parsedReviewIds) {
        const review = selectReviewStmt.get(reviewId) as
          | { review_id: string; master_id: string; status: string }
          | undefined;
        if (!review) {
          results.push({
            review_id: reviewId,
            result: 'error',
            code: 'not_found',
            message: `Review ${reviewId} not found`,
          });
          continue;
        }
        if (!OPEN_REVIEW_STATUS.has(review.status)) {
          results.push({
            review_id: reviewId,
            result: 'skipped',
            code: 'already_resolved',
            message: `Review ${reviewId} already resolved`,
          });
          continue;
        }

        const update = resolveReviewStmt.run(finalStatus, decision, reviewNotes, actorPersonId, reviewId);
        if (update.changes !== 1) {
          results.push({
            review_id: reviewId,
            result: 'error',
            code: 'conflict',
            message: `Review ${reviewId} could not be resolved`,
          });
          continue;
        }

        emitReviewEvent({
          reviewId,
          masterId: review.master_id,
          eventKind: 'resolved',
          actorPersonId,
          fromStatus: review.status,
          toStatus: finalStatus,
          decision,
          detail: { notes: reviewNotes, source: 'bulk' },
        });
        updateMasterFraudStatus(review.master_id, decision);
        resolvedMasterIds.push(review.master_id);
        results.push({
          review_id: reviewId,
          result: 'ok',
          code: 'resolved',
          message: `Review ${reviewId} resolved`,
        });
      }
    });
    transaction();

    const resolvedCount = results.filter((row) => row.code === 'resolved').length;
    const skippedCount = results.filter((row) => row.result === 'skipped').length;
    const errorCount = results.filter((row) => row.result === 'error').length;

    ctx.logger.info(
      {
        decision,
        reviewed_by: actorPersonId,
        resolved_count: resolvedCount,
        skipped_count: skippedCount,
        error_count: errorCount,
      },
      'Bulk fraud review resolution completed',
    );

    return sendOk(reply, {
      decision,
      status: finalStatus,
      reviewed_by: actorPersonId,
      requested_count: parsedReviewIds.length,
      resolved_count: resolvedCount,
      skipped_count: skippedCount,
      error_count: errorCount,
      updated_master_ids: [...new Set(resolvedMasterIds)],
      results,
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // POST /ops/fraud-detection/review-queue/:review_id/assign - Assign review
  // ──────────────────────────────────────────────────────────────────────────

  fastify.post('/ops/fraud-detection/review-queue/:review_id/assign', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { review_id } = request.params as { review_id: string };
    const { assigned_to_person_id } = request.body as { assigned_to_person_id?: string };
    const actorPersonId = ctx.actor?.actor_person_id as string | undefined;

    if (!actorPersonId) {
      return sendError(reply, 401, 'AUTH_REQUIRED', 'actor is required for assignment');
    }

    const assignee = assigned_to_person_id || actorPersonId;

    // Verify review exists
    const review: any = db
      .prepare(`SELECT review_id, master_id, status FROM fraud_review_queue WHERE review_id = ?`)
      .get(review_id);

    if (!review) {
      return sendError(reply, 404, 'NOT_FOUND', `Review ${review_id} not found`);
    }
    if (!OPEN_REVIEW_STATUS.has(review.status)) {
      return sendError(reply, 400, 'ALREADY_RESOLVED', `Review ${review_id} has already been resolved`);
    }

    if (assigned_to_person_id) {
      const person = db.prepare(`SELECT person_id FROM people WHERE person_id = ?`).get(assigned_to_person_id);
      if (!person) return sendError(reply, 404, 'NOT_FOUND', `Assignee ${assigned_to_person_id} not found`);
    }

    // Assign and set status to in_review
    const update = db.prepare(
      `UPDATE fraud_review_queue
       SET assigned_to_person_id = ?, status = 'in_review'
       WHERE review_id = ? AND status IN ('pending', 'in_review')`,
    ).run(assignee, review_id);
    if (update.changes !== 1) {
      return sendError(reply, 409, 'CONFLICT', `Review ${review_id} could not be assigned`);
    }
    emitReviewEvent({
      reviewId: review_id,
      masterId: review.master_id,
      eventKind: 'assigned',
      actorPersonId,
      fromStatus: review.status,
      toStatus: 'in_review',
      detail: { assigned_to_person_id: assignee, source: 'single' },
    });

    ctx.logger.info({ review_id, assigned_to: assignee }, 'Fraud review assigned');

    return sendOk(reply, { review_id, assigned_to_person_id: assignee, status: 'in_review' });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // POST /ops/fraud-detection/review-queue/:review_id/resolve - Resolve review
  // ──────────────────────────────────────────────────────────────────────────

  fastify.post('/ops/fraud-detection/review-queue/:review_id/resolve', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { review_id } = request.params as { review_id: string };
    const { decision, notes } = request.body as {
      decision: ReviewDecision;
      notes?: string;
    };
    const actorPersonId = ctx.actor?.actor_person_id as string | undefined;

    if (!actorPersonId) {
      return sendError(reply, 401, 'AUTH_REQUIRED', 'actor is required for review resolution');
    }
    if (!decision || !REVIEW_DECISION_VALUES.has(decision)) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'decision is required');
    }

    // Verify review exists
    const review: any = db
      .prepare(`SELECT review_id, master_id, status FROM fraud_review_queue WHERE review_id = ?`)
      .get(review_id);

    if (!review) {
      return sendError(reply, 404, 'NOT_FOUND', `Review ${review_id} not found`);
    }

    if (!OPEN_REVIEW_STATUS.has(review.status)) {
      return sendError(reply, 400, 'ALREADY_RESOLVED', `Review ${review_id} has already been resolved`);
    }

    // Update review
    const finalStatus = decisionToFinalStatus(decision);

    const update = db.prepare(
      `UPDATE fraud_review_queue
       SET status = ?, final_decision = ?, review_notes = ?, reviewed_at = datetime('now'), reviewed_by_person_id = ?
       WHERE review_id = ? AND status IN ('pending', 'in_review')`,
    ).run(finalStatus, decision, notes || null, actorPersonId, review_id);
    if (update.changes !== 1) {
      return sendError(reply, 409, 'CONFLICT', `Review ${review_id} could not be resolved`);
    }
    emitReviewEvent({
      reviewId: review_id,
      masterId: review.master_id,
      eventKind: 'resolved',
      actorPersonId,
      fromStatus: review.status,
      toStatus: finalStatus,
      decision,
      detail: { notes: notes || null, source: 'single' },
    });

    // Update master_assets fraud_status
    updateMasterFraudStatus(review.master_id, decision);

    ctx.logger.info(
      { review_id, master_id: review.master_id, decision, reviewed_by: actorPersonId },
      'Fraud review resolved',
    );

    return sendOk(reply, {
      review_id,
      master_id: review.master_id,
      decision,
      status: finalStatus,
      reviewed_by: actorPersonId,
      reviewed_at: new Date().toISOString(),
    });
  });

  // NOTE: /ops/fraud-detection/stats route moved to fraudDetectionStats.ts to avoid duplication

  // ──────────────────────────────────────────────────────────────────────────
  // GET /ops/fraud-detection/config - Get fraud detection configuration
  // ──────────────────────────────────────────────────────────────────────────

  fastify.get('/ops/fraud-detection/config', async (request, reply) => {
    const config = db.prepare(`SELECT * FROM fraud_detection_config ORDER BY config_key`).all();

    return sendOk(reply, { config });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // PUT /ops/fraud-detection/config/:key - Update configuration
  // ──────────────────────────────────────────────────────────────────────────

  fastify.put('/ops/fraud-detection/config/:key', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { key } = request.params as { key: string };
    const { value } = request.body as { value: unknown };
    const actorPersonId = ctx.actor?.actor_person_id as string | undefined;

    if (!actorPersonId) {
      return sendError(reply, 401, 'AUTH_REQUIRED', 'actor is required for config updates');
    }

    if (value === undefined || value === null || value === '') {
      return sendError(reply, 400, 'INVALID_REQUEST', 'value is required');
    }

    // Verify config exists
    const config: any = db
      .prepare(`SELECT config_key, config_type, config_value FROM fraud_detection_config WHERE config_key = ?`)
      .get(key);

    if (!config) {
      return sendError(reply, 404, 'NOT_FOUND', `Config key ${key} not found`);
    }
    const normalizedValue = normalizeConfigValue(config.config_key, config.config_type, value);
    if (normalizedValue === null) {
      return sendError(reply, 400, 'INVALID_REQUEST', `Invalid value for ${config.config_key} (${config.config_type})`);
    }

    // Update config
    const update = db.prepare(
      `UPDATE fraud_detection_config
       SET config_value = ?, updated_at = datetime('now'), updated_by_person_id = ?
       WHERE config_key = ?`,
    ).run(normalizedValue, actorPersonId, key);
    if (update.changes !== 1) {
      return sendError(reply, 409, 'CONFLICT', `Config key ${key} could not be updated`);
    }

    ctx.logger.info({ config_key: key, value: normalizedValue, updated_by: actorPersonId }, 'Fraud detection config updated');

    return sendOk(reply, { config_key: key, value: normalizedValue, updated_by: actorPersonId });
  });
}
