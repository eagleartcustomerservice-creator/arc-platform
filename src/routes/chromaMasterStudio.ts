import { createHash } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { canonicalize } from 'json-canonicalize';
import { sendCreated, sendConflict, sendError, sendNotFound, sendOk } from '../utils/response.js';
import {
  ChromaMasterStudioService,
  CmsServiceError,
  classifyGraphParity,
  type CmsGraphRow,
  type CmsManifestRow,
} from '../services/chromaMasterStudioService.js';
import type { CmsSessionStatus } from '../schemas/cms.js';
import { resolveOutputIccProfileRef } from '../cms/kernel/iccProfileResolver.js';
import type { DerivativeRenderingEngine } from '../services/derivativeRenderingEngine.js';

/** Map internal { id } → frontend-expected field names */
function mapSession(row: { id: string; [k: string]: unknown }) {
  const { id, ...rest } = row;
  return { id, session_id: id, ...rest };
}

function mapGraph(row: { id: string; [k: string]: unknown }) {
  const { id, ...rest } = row;
  return { id, graph_id: id, ...rest };
}

function mapRender(row: { id: string; [k: string]: unknown }) {
  const { id, ...rest } = row;
  const output_object_key =
    typeof rest.output_object_key === 'string'
      ? rest.output_object_key
      : (typeof rest.out_object_key === 'string' ? rest.out_object_key : null);
  const output_sha256 =
    typeof rest.output_sha256 === 'string'
      ? rest.output_sha256
      : (typeof rest.out_sha256 === 'string' ? rest.out_sha256 : null);
  const output_width =
    typeof rest.output_width === 'number'
      ? rest.output_width
      : (typeof rest.out_width === 'number' ? rest.out_width : null);
  const output_height =
    typeof rest.output_height === 'number'
      ? rest.output_height
      : (typeof rest.out_height === 'number' ? rest.out_height : null);
  const output_size_bytes =
    typeof rest.output_size_bytes === 'number'
      ? rest.output_size_bytes
      : (typeof rest.out_bytes === 'number' ? rest.out_bytes : null);
  const output_dpi =
    typeof rest.output_dpi === 'number'
      ? rest.output_dpi
      : (typeof rest.out_dpi_x === 'number'
        ? rest.out_dpi_x
        : (typeof rest.out_dpi_y === 'number' ? rest.out_dpi_y : null));

  return {
    id,
    render_id: id,
    ...rest,
    output_object_key,
    output_sha256,
    output_width,
    output_height,
    output_size_bytes,
    output_dpi,
  };
}

function mapManifest(row: { id: string; [k: string]: unknown }) {
  const { id, ...rest } = row;
  return { id, manifest_id: id, ...rest };
}

const chromaMasterStudioRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const derivativeEngine = (fastify as any).derivativeEngine as DerivativeRenderingEngine | undefined;
  const emailService = (fastify as any).email as { isEnabled(): boolean; queue(params: any): string | null } | undefined;
  const notifyAdapter = emailService?.isEnabled()
    ? {
        sendEmail: async (to: string, subject: string, html: string) => {
          emailService.queue({ to, subject, template: 'custom' as any, data: { html }, eventType: 'cms_cooldown_notification' });
        },
      }
    : undefined;

  const cms = new ChromaMasterStudioService(db, fastify.log,
    derivativeEngine?.getObjectBytes
      ? {
          getObjectBytes: (key: string) => derivativeEngine.getObjectBytes(key),
          putObjectBytes: derivativeEngine.putObjectBytes
            ? (key: string, data: Buffer, mime?: string) => derivativeEngine.putObjectBytes(key, data, mime ?? 'application/octet-stream')
            : undefined,
        }
      : undefined,
    notifyAdapter,
  );

  // ── Cooldown-ready scanner (60s poll) ────────────────────────────────────
  const scannerInterval = setInterval(async () => {
    try {
      const result = await cms.scanAndNotifyCooldownReady();
      if (result.notified > 0) {
        fastify.log.info({ scanned: result.scanned, notified: result.notified }, 'cms_cooldown_ready_scan');
      }
    } catch (e) {
      fastify.log.error({ err: e }, 'cms_cooldown_ready_scan_failed');
    }
  }, 60_000);

  fastify.addHook('onClose', () => {
    clearInterval(scannerInterval);
  });

  // ── NL Edit — natural language command parsing ──────────────────────────

  fastify.post<{ Params: { sessionId: string } }>(
    '/cms/sessions/:sessionId/nl-edit',
    async (request, reply) => {
      const { sessionId } = request.params;
      const body = request.body as { command?: string };
      if (!body.command || typeof body.command !== 'string' || body.command.trim().length === 0) {
        return sendError(reply, 400, 'MISSING_COMMAND', 'command is required');
      }

      const cmsAutomation = (fastify as any).cortexCmsAutomation;
      if (!cmsAutomation) {
        return sendError(reply, 503, 'NL_UNAVAILABLE', 'CMS automation bridge not available');
      }

      // Verify session exists
      const session = cms.getSessionById(sessionId);
      if (!session) {
        return sendNotFound(reply, 'Session not found');
      }

      try {
        const result = cmsAutomation.parseNaturalLanguage({ raw: body.command });
        // Convert ops object { wb: {...}, tone: {...} } → array [{ op: 'wb', params: {...} }, ...]
        const opsArray = Object.entries(result.ops).map(([op, params]) => ({ op, params }));
        return sendOk(reply, {
          session_id: sessionId,
          ops: opsArray,
          confidence: result.confidence,
          reasoning: result.reasoning,
        });
      } catch (err: unknown) {
        return sendError(reply, 500, 'NL_PARSE_FAILED', (err as Error).message);
      }
    },
  );

  // ── Sessions ─────────────────────────────────────────────────────────────

  fastify.post('/cms/sessions', async (request, reply) => {
    try {
      const body = request.body as {
        asset_id?: string;
        input_object_key?: string;
        input_sha256?: string;
        input_mime?: string;
        cpc_id?: string;
        policy_id?: string;
        color_spec_id?: string;
        pipeline_version?: string;
      };

      const actorId = ((request as any).actor?.actor_person_id || (request as any).actor?.person_id || 'system:cms') as string;

      const session = cms.createSession({
        asset_id: String(body?.asset_id ?? '').trim(),
        input_object_key: String(body?.input_object_key ?? '').trim(),
        input_sha256: String(body?.input_sha256 ?? '').trim(),
        input_mime: String(body?.input_mime ?? '').trim(),
        cpc_id: String(body?.cpc_id ?? '').trim(),
        policy_id: String(body?.policy_id ?? '').trim(), // legacy alias
        color_spec_id: body?.color_spec_id?.trim(),
        pipeline_version: body?.pipeline_version?.trim(),
        created_by: actorId,
      });

      return sendCreated(reply, mapSession(session));
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/cms/sessions', async (request, reply) => {
    try {
      const q = request.query as {
        status?: CmsSessionStatus;
        asset_id?: string;
        cursor?: string;
        limit?: string;
      };

      const result = cms.listSessions({
        status: q.status,
        asset_id: q.asset_id,
        cursor: q.cursor,
        limit: q.limit ? parseInt(q.limit, 10) : undefined,
      });

      return sendOk(reply, {
        items: result.items.map(mapSession),
        next_cursor: result.next_cursor,
      });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/cms/sessions/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const session = cms.getSessionById(id);
      if (!session) {
        return sendNotFound(reply, `CMS session ${id} not found`);
      }
      return sendOk(reply, mapSession(session));
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.patch('/cms/sessions/:id/status', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const body = request.body as { status?: CmsSessionStatus };
      if (!body?.status) {
        return sendError(reply, 400, 'INVALID_REQUEST', 'status is required');
      }

      const updated = cms.updateSessionStatus(id, body.status);
      return sendOk(reply, mapSession(updated));
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Edit Graphs ──────────────────────────────────────────────────────────

  fastify.post('/cms/sessions/:id/graphs', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const body = request.body as Record<string, unknown>;
      const graphInput = isRecord(body?.graph) ? body.graph : body;
      const actorId = ((request as any).actor?.actor_person_id || (request as any).actor?.person_id || 'system:cms') as string;

      const result = cms.createGraph(id, graphInput, actorId);

      return sendCreated(reply, {
        graph_id: result.graph.id,
        session_id: result.graph.session_id,
        version: result.graph.version,
        graph_sha256: result.graph.graph_sha256,
        duplicate: result.duplicate,
      });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/cms/sessions/:id/graphs', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const rows = cms.listGraphs(id);
      return sendOk(reply, rows.map((r) => mapGraph(withParsedGraph(r))));
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/cms/graphs/:graph_id', async (request, reply) => {
    const { graph_id } = request.params as { graph_id: string };

    try {
      const row = cms.getGraphById(graph_id);
      if (!row) {
        return sendNotFound(reply, `CMS graph ${graph_id} not found`);
      }
      return sendOk(reply, mapGraph(withParsedGraph(row)));
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Preview Render (Step 1 queue contract only) ─────────────────────────

  fastify.post('/cms/sessions/:id/render/preview', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const body = request.body as { graph_sha256?: string; size?: string | number };
      if (!body?.graph_sha256) {
        return sendError(reply, 400, 'INVALID_REQUEST', 'graph_sha256 is required');
      }

      const sizeRaw = body.size ?? '1024';
      const size = typeof sizeRaw === 'number' ? sizeRaw : parseInt(String(sizeRaw), 10);
      if (size !== 1024 && size !== 2048) {
        return sendError(reply, 400, 'INVALID_REQUEST', 'size must be 1024 or 2048');
      }

      const result = cms.queuePreviewRender({
        session_id: id,
        graph_sha256: body.graph_sha256,
        size,
      });

      return sendOk(reply, {
        render_id: result.render.id,
        kind: result.render.kind,
        status: result.render.status,
        queued: result.queued,
        deduped: result.deduped,
      });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/cms/renders/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const render = cms.getRenderById(id);
      if (!render) {
        return sendNotFound(reply, `CMS render ${id} not found`);
      }
      return sendOk(reply, mapRender(render));
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Render Fingerprint Verification ────────────────────────────────────

  fastify.get('/cms/renders/:id/verify', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const result = cms.verifyRenderFingerprint(id);
      return sendOk(reply, result);
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Verify Output Fingerprint (re-reads bytes from storage) ─────────────
  //
  // Governance chain:
  //   Verify → Incident (de-duped) → Evidence (attested) →
  //   cms.signedAttachEvidence() → cms_actions row + approval gate (critical) →
  //   respond with action_id + optional approval_request_id + drilldown
  //
  // This calls the same signedAttachEvidence() that the attach route
  // (POST /admin/cms/evidence/:id/attach) uses — the exact code path the
  // SignedAttachEvidenceModal triggers via apiFetch. No guessing, no
  // duplicate logic, no HTTP-inject prefix/cap mismatch risk.
  //

  fastify.post('/admin/cms/renders/:id/verify-fingerprint', async (request, reply) => {
    const { id: renderId } = request.params as { id: string };

    try {
      if (!derivativeEngine?.getObjectBytes) {
        return sendError(reply, 503, 'STORAGE_UNAVAILABLE', 'Object storage not available for output verification');
      }

      const actorId = (request as any).actor?.actor_person_id ?? 'system';
      const loadOutputBytes = async (objectKey: string): Promise<Buffer> => {
        return derivativeEngine.getObjectBytes(objectKey);
      };

      const result = await cms.verifyOutputFingerprint(renderId, loadOutputBytes, actorId);

      if (result.status === 'no_output') {
        return sendError(reply, 400, 'NO_OUTPUT', 'Render has no output to verify');
      }

      if (result.status === 'match') {
        return sendOk(reply, result);
      }

      // ── Mismatch: attach evidence via signedAttachEvidence ──────────
      // Same code path as POST /admin/cms/evidence/:id/attach.
      let action_id: string | null = null;
      let approval_request_id: string | null = null;
      let action_status: string | null = null;
      let scopes_snapshot_evidence_id: string | null = null;

      try {
        const r = cms.signedAttachEvidence({
          evidence_id: result.evidence_id!,
          link_type: 'cms_incident',
          link_id: result.incident_id!,
          actor_id: actorId,
          severity: result.severity,
          incident_title: 'CMS render output fingerprint mismatch detected',
        });

        action_id = r.action_id || null;
        approval_request_id = r.approval_request_id;
        action_status = r.action_status;

        // Auto-quarantine session on critical drift — single choke point
        // quarantineSession() handles scopes snapshot capture + dedupe internally
        if (result.severity === 'critical' && result.session_id) {
          try {
            const qResult = await cms.quarantineSession({
              session_id: result.session_id,
              reason: 'Auto-quarantined: critical proof fingerprint drift detected',
              incident_id: result.incident_id,
              approval_request_id: r.approval_request_id ?? undefined,
              quarantined_by: actorId,
            });
            scopes_snapshot_evidence_id = qResult.scopes_snapshot_evidence_id;
          } catch {
            // Quarantine is best-effort — don't block mismatch response
          }
        }
      } catch (e: unknown) {
        fastify.log.error(
          { err: e, incidentId: result.incident_id, evidenceId: result.evidence_id },
          'Signed attach action failed — mismatch still reported',
        );
      }

      const drilldown: {
        incident_path: string;
        evidence_path: string;
        action_path: string | null;
        approval_path: string | null;
      } = {
        incident_path: `/admin/cms/incidents/${result.incident_id}`,
        evidence_path: `/admin/cms/evidence/${result.evidence_id}`,
        action_path: action_id ? `/admin/cms/actions/${action_id}` : null,
        approval_path: approval_request_id ? `/admin/cms/approvals/${approval_request_id}` : null,
      };

      return sendOk(reply, {
        render_id: result.render_id,
        status: 'mismatch',
        stored_fp: result.stored_fp,
        computed_fp: result.computed_fp,
        mismatch_reason_code: result.has_full_lineage ? 'drift_same_lineage' : 'drift_unclassified',
        incident_id: result.incident_id,
        evidence_id: result.evidence_id,
        severity: result.severity,
        action_id,
        approval_request_id,
        action_status,
        lineage: result.lineage,
        drilldown,
        scopes_snapshot_evidence_id,
      });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Session Unquarantine ───────────────────────────────────────────────

  fastify.post('/admin/cms/sessions/:id/unquarantine', async (request, reply) => {
    const { id: sessionId } = request.params as { id: string };
    const body = (request.body ?? {}) as { reason?: string };

    const actorId = (request as any).actor?.actor_person_id
      ?? (request as any).user?.id
      ?? (request as any).admin?.id
      ?? null;
    if (!actorId) return sendError(reply, 401, 'UNAUTHORIZED', 'missing_actor_id');

    try {
      const result = cms.signedUnquarantineSession({
        session_id: sessionId,
        actor_id: actorId,
        reason: body.reason ?? undefined,
      });

      return sendOk(reply, result);
    } catch (e: unknown) {
      const msg = String((e as Error)?.message ?? e);
      if ((e as any).code === 'unquarantine_blocked') return sendError(reply, 409, 'UNQUARANTINE_BLOCKED', msg);
      if ((e as any).code === 'approval_not_approved') return sendError(reply, 403, 'APPROVAL_NOT_APPROVED', msg);
      if (msg.startsWith('cms_session_not_found')) return sendError(reply, 404, 'SESSION_NOT_FOUND', msg);
      if (msg.startsWith('cms_session_not_quarantined')) return sendError(reply, 409, 'SESSION_NOT_QUARANTINED', msg);
      if (msg.startsWith('approval_request_not_found')) return sendError(reply, 404, 'APPROVAL_NOT_FOUND', msg);
      throw e;
    }
  });

  // ── Override Unquarantine (2-person rule) ────────────────────────────

  fastify.post('/admin/cms/sessions/:id/unquarantine-override/request', async (request, reply) => {
    const { id: sessionId } = request.params as { id: string };
    const body = (request.body ?? {}) as { incident_id?: string; justification?: string };

    const actorId = (request as any).actor?.actor_person_id
      ?? (request as any).user?.id
      ?? (request as any).admin?.id
      ?? null;
    if (!actorId) return sendError(reply, 401, 'UNAUTHORIZED', 'missing_actor_id');

    try {
      const result = cms.requestUnquarantineOverride({
        session_id: sessionId,
        actor_id: actorId,
        incident_id: body.incident_id ?? '',
        justification: body.justification ?? '',
      });

      return sendCreated(reply, result);
    } catch (e: unknown) {
      const msg = String((e as Error)?.message ?? e);
      if (msg.startsWith('cms_session_not_found')) return sendError(reply, 404, 'SESSION_NOT_FOUND', msg);
      if (msg.startsWith('cms_session_not_quarantined')) return sendError(reply, 409, 'SESSION_NOT_QUARANTINED', msg);
      if (msg.includes('justification_too_short')) return sendError(reply, 400, 'JUSTIFICATION_TOO_SHORT', msg);
      return handleCmsError(reply, e, fastify.log);
    }
  });

  fastify.post('/admin/cms/unquarantine-override/execute', async (request, reply) => {
    const body = (request.body ?? {}) as { action_id?: string };

    const actorId = (request as any).actor?.actor_person_id
      ?? (request as any).user?.id
      ?? (request as any).admin?.id
      ?? null;
    if (!actorId) return sendError(reply, 401, 'UNAUTHORIZED', 'missing_actor_id');

    if (!body.action_id) return sendError(reply, 400, 'MISSING_ACTION_ID', 'action_id is required');

    try {
      const result = cms.executeUnquarantineOverride({
        action_id: body.action_id,
        actor_id: actorId,
      });

      return sendOk(reply, result);
    } catch (e: unknown) {
      const msg = String((e as Error)?.message ?? e);
      if (msg.startsWith('override_action_not_found')) return sendError(reply, 404, 'OVERRIDE_NOT_FOUND', msg);
      if ((e as any).code === 'cooldown_not_elapsed') {
        return reply.code(403).send({
          ok: false,
          error: 'COOLDOWN_NOT_ELAPSED',
          reason: msg,
          seconds_remaining: (e as any).seconds_remaining,
          ready_at: (e as any).ready_at,
        });
      }
      if (msg.includes('not_approved')) return sendError(reply, 403, 'OVERRIDE_NOT_APPROVED', msg);
      if (msg.includes('wrong_action_type')) return sendError(reply, 400, 'WRONG_ACTION_TYPE', msg);
      return handleCmsError(reply, e, fastify.log);
    }
  });

  // ── Approval Read (pending-count first, then list, then single by :id) ────

  fastify.get('/admin/cms/approvals/pending-count', async (_request, reply) => {
    const row = db.prepare(`
      SELECT COUNT(*) AS n FROM cms_approval_requests WHERE status = 'pending'
    `).get() as { n: number };

    return sendOk(reply, { pending: Number(row?.n ?? 0) });
  });

  fastify.get('/admin/cms/approvals', async (request, reply) => {
    const q = (request.query ?? {}) as {
      status?: string; q?: string; limit?: string; offset?: string;
      subject_type?: string; subject_id?: string;
      sort?: string; order?: string;
    };
    const statusFilter = q.status ? String(q.status) : null;
    const term = q.q ? String(q.q).trim() : null;
    const subjectType = q.subject_type ? String(q.subject_type) : null;
    const subjectId = q.subject_id ? String(q.subject_id) : null;
    const limit = Math.min(Number(q.limit ?? 50), 200);
    const offset = Math.max(Number(q.offset ?? 0), 0);

    // Sort — strict whitelist (SQL identifiers can't be parameterized)
    const sortCol = q.sort === 'decided_at' ? 'ar.decided_at' : 'ar.created_at';
    const orderDir = q.order?.toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    const where: string[] = [];
    const args: unknown[] = [];

    if (statusFilter) {
      where.push('ar.status = ?');
      args.push(statusFilter);
    }
    if (term) {
      where.push('(ar.reason LIKE ? OR ar.action_id LIKE ?)');
      args.push(`%${term}%`, `%${term}%`);
    }
    if (subjectType && subjectId) {
      where.push('a.subject_type = ? AND a.subject_id = ?');
      args.push(subjectType, subjectId);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const totalRow = db.prepare(`
      SELECT COUNT(*) AS n
      FROM cms_approval_requests ar
      JOIN cms_actions a ON a.id = ar.action_id
      ${whereSql}
    `).get(...args) as { n: number };

    const total = Number(totalRow?.n ?? 0);

    const rows = db.prepare(`
      SELECT
        ar.id,
        ar.action_id,
        ar.reason,
        ar.status,
        ar.decided_by,
        ar.decided_at,
        ar.created_at,
        a.action_type,
        a.subject_type,
        a.subject_id
      FROM cms_approval_requests ar
      JOIN cms_actions a ON a.id = ar.action_id
      ${whereSql}
      ORDER BY ${sortCol} ${orderDir}
      LIMIT ? OFFSET ?
    `).all(...args, limit, offset);

    return sendOk(reply, {
      approvals: rows,
      paging: {
        total,
        limit,
        offset,
        has_prev: offset > 0,
        has_next: offset + rows.length < total,
      },
      filters: {
        status: statusFilter,
        q: term,
        subject_type: subjectType,
        subject_id: subjectId,
        sort: q.sort === 'decided_at' ? 'decided_at' : 'created_at',
        order: q.order?.toLowerCase() === 'asc' ? 'asc' : 'desc',
      },
    });
  });

  fastify.get('/admin/cms/approvals/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    const row = db.prepare(`
      SELECT id, action_id, reason, status, decided_by, decided_at, created_at
      FROM cms_approval_requests
      WHERE id = ?
    `).get(id);

    if (!row) return sendError(reply, 404, 'APPROVAL_NOT_FOUND', 'approval_request_not_found');
    return sendOk(reply, { approval_request: row });
  });

  // ── Session Quarantine Status (inline approval) ──────────────────────────

  fastify.get('/admin/cms/sessions/:id/quarantine', async (request, reply) => {
    const { id: sessionId } = request.params as { id: string };

    let s: any;
    try {
      s = db.prepare(`
        SELECT id, quarantine_status, quarantine_reason, quarantine_incident_id,
               quarantine_approval_request_id, quarantine_scopes_evidence_id,
               quarantined_at, quarantined_by
        FROM cms_sessions
        WHERE id = ?
      `).get(sessionId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/no such column/i.test(msg)) {
        // Migration 352 not run — return minimal
        const base = db.prepare('SELECT id FROM cms_sessions WHERE id = ?').get(sessionId);
        if (!base) return sendError(reply, 404, 'SESSION_NOT_FOUND', 'cms_session_not_found');
        return sendOk(reply, { session_id: sessionId, quarantine: null, approval_request: null });
      }
      throw err;
    }

    if (!s) return sendError(reply, 404, 'SESSION_NOT_FOUND', 'cms_session_not_found');

    let approval: unknown = null;
    if (s.quarantine_approval_request_id) {
      try {
        approval = db.prepare(`
          SELECT id, action_id, reason, status, decided_by, decided_at, created_at
          FROM cms_approval_requests
          WHERE id = ?
        `).get(s.quarantine_approval_request_id) ?? null;
      } catch {
        // cms_approval_requests table missing — leave null
      }
    }

    let snapshot_evidence: {
      evidence_id: string; kind: string; created_at: string; payload_sha256: string | null;
    } | null = null;
    if (s.quarantine_scopes_evidence_id) {
      try {
        const ev = db.prepare(`
          SELECT id AS evidence_id, kind, created_at, evidence_json
          FROM cms_evidence
          WHERE id = ?
        `).get(s.quarantine_scopes_evidence_id) as {
          evidence_id: string; kind: string; created_at: string; evidence_json: string | null;
        } | undefined;
        if (ev) {
          let payloadSha: string | null = null;
          if (ev.evidence_json) {
            try {
              const parsed = JSON.parse(ev.evidence_json);
              payloadSha = parsed?.payload_sha256 ?? null;
            } catch { /* malformed json — leave null */ }
          }
          snapshot_evidence = {
            evidence_id: ev.evidence_id,
            kind: ev.kind,
            created_at: ev.created_at,
            payload_sha256: payloadSha,
          };
        }
      } catch {
        // cms_evidence table missing — leave null
      }
    }

    return sendOk(reply, {
      session_id: sessionId,
      quarantine: {
        quarantine_status: s.quarantine_status,
        quarantine_reason: s.quarantine_reason,
        quarantine_incident_id: s.quarantine_incident_id,
        quarantine_approval_request_id: s.quarantine_approval_request_id,
        quarantine_scopes_evidence_id: s.quarantine_scopes_evidence_id,
        quarantined_at: s.quarantined_at,
        quarantined_by: s.quarantined_by,
      },
      approval_request: approval,
      snapshot_evidence,
    });
  });

  // ── Parity Check ────────────────────────────────────────────────────────

  fastify.get('/admin/cms/sessions/:id/parity', async (request, reply) => {
    const { id: sessionId } = request.params as { id: string };

    // Get latest graph for this session
    let graphRow: any;
    try {
      graphRow = db.prepare(`
        SELECT graph_json FROM cms_edit_graphs
        WHERE session_id = ?
        ORDER BY version DESC
        LIMIT 1
      `).get(sessionId);
    } catch {
      return sendError(reply, 404, 'SESSION_NOT_FOUND', 'cms_session_not_found');
    }

    if (!graphRow) return sendError(reply, 404, 'GRAPH_NOT_FOUND', 'no_graph_for_session');

    let parityResult: ReturnType<typeof classifyGraphParity>;
    try {
      parityResult = classifyGraphParity(String(graphRow.graph_json ?? ''));
    } catch {
      return sendError(reply, 500, 'GRAPH_PARSE_ERROR', 'failed_to_parse_graph_json');
    }

    return sendOk(reply, {
      session_id: sessionId,
      parity: parityResult.parity,
      ops: parityResult.ops,
      blockers: parityResult.blockers,
      structural_blockers: parityResult.structural_blockers,
      effective_ops: parityResult.effective_ops,
    });
  });

  // ── Approval Decision ────────────────────────────────────────────────────

  fastify.post('/admin/cms/approvals/:id/decide', async (request, reply) => {
    const { id: approvalId } = request.params as { id: string };
    const body = (request.body ?? {}) as { decision?: string };

    const decisionRaw = String(body.decision ?? '').toLowerCase();
    if (decisionRaw !== 'approved' && decisionRaw !== 'rejected') {
      return sendError(reply, 400, 'INVALID_DECISION', 'decision must be "approved" or "rejected"');
    }

    const actorId = (request as any).actor?.actor_person_id
      ?? (request as any).user?.id
      ?? (request as any).admin?.id
      ?? null;
    if (!actorId) return sendError(reply, 401, 'UNAUTHORIZED', 'missing_actor_id');

    try {
      const result = cms.decideApprovalRequest({
        approval_request_id: approvalId,
        decision: decisionRaw as 'approved' | 'rejected',
        decided_by: actorId,
      });

      return sendOk(reply, result);
    } catch (e: unknown) {
      const msg = String((e as Error)?.message ?? e);
      if (msg.startsWith('approval_request_not_found')) return sendError(reply, 404, 'APPROVAL_NOT_FOUND', msg);
      if (msg.startsWith('approval_not_pending')) return sendError(reply, 409, 'APPROVAL_ALREADY_DECIDED', msg);
      if ((e as any).code === 'two_person_rule_violation') return sendError(reply, 400, 'TWO_PERSON_RULE_VIOLATION', msg);
      if ((e as any).code === 'already_voted') return sendError(reply, 409, 'ALREADY_VOTED', msg);
      if ((e as any).code === 'role_diversity_violation') return sendError(reply, 400, 'ROLE_DIVERSITY_VIOLATION', msg);
      if ((e as any).code === 'required_group_violation') return sendError(reply, 400, 'REQUIRED_GROUP_VIOLATION', msg);
      throw e;
    }
  });

  // ── Bulk Approval Decision ──────────────────────────────────────────────

  fastify.post('/admin/cms/approvals/decide-bulk', async (request, reply) => {
    const body = (request.body ?? {}) as {
      decision?: string;
      approval_request_ids?: string[];
    };

    const decisionRaw = String(body.decision ?? '').toLowerCase();
    if (decisionRaw !== 'approved' && decisionRaw !== 'rejected') {
      return sendError(reply, 400, 'INVALID_DECISION', 'decision must be "approved" or "rejected"');
    }

    const ids = Array.isArray(body.approval_request_ids) ? body.approval_request_ids : [];
    if (!ids.length) return sendError(reply, 400, 'MISSING_IDS', 'approval_request_ids is required and must be non-empty');
    if (ids.length > 200) return sendError(reply, 400, 'TOO_MANY_IDS', 'max 200 approval_request_ids per request');

    const actorId = (request as any).actor?.actor_person_id
      ?? (request as any).user?.id
      ?? (request as any).admin?.id
      ?? null;
    if (!actorId) return sendError(reply, 401, 'UNAUTHORIZED', 'missing_actor_id');

    const now = new Date().toISOString();
    const results: Array<{
      id: string; ok: boolean; action_id?: string; action_status?: string;
      request_status?: string; approved_count?: number; required_approvals?: number; error?: string;
    }> = [];

    for (const approvalId of ids) {
      try {
        const result = cms.decideApprovalRequest({
          approval_request_id: String(approvalId),
          decision: decisionRaw as 'approved' | 'rejected',
          decided_by: actorId,
        });
        results.push({
          id: String(approvalId),
          ok: true,
          action_id: result.action.id,
          action_status: result.effects.action_status,
          request_status: result.request_status,
          approved_count: result.approved_count,
          required_approvals: result.required_approvals,
        });
      } catch (e: unknown) {
        const msg = String((e as Error)?.message ?? e);
        results.push({ id: String(approvalId), ok: false, error: msg });
      }
    }

    return sendOk(reply, { decision: decisionRaw, decided_by: actorId, decided_at: now, results });
  });

  // ── Notifications (list + retry) ─────────────────────────────────────────

  fastify.get('/admin/cms/notifications', async (request, reply) => {
    const q = (request.query ?? {}) as Record<string, string>;
    const status = q.status || null;
    const kind = q.kind || null;
    const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 200);
    const offset = Math.max(Number(q.offset) || 0, 0);

    const where: string[] = [];
    const args: (string | number)[] = [];
    if (status) { where.push('status = ?'); args.push(status); }
    if (kind) { where.push('kind = ?'); args.push(kind); }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const totalRow = db.prepare(`SELECT COUNT(*) AS n FROM cms_notifications ${whereSql}`).get(...args) as { n: number };
    const rows = db.prepare(`
      SELECT id, kind, action_id, approval_request_id, incident_id, session_id,
             recipient, status, error, created_at, sent_at
      FROM cms_notifications ${whereSql}
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `).all(...args, limit, offset);

    return sendOk(reply, {
      notifications: rows,
      paging: {
        total: Number(totalRow?.n ?? 0),
        limit,
        offset,
        has_prev: offset > 0,
        has_next: offset + rows.length < Number(totalRow?.n ?? 0),
      },
      filters: { status, kind },
    });
  });

  fastify.post('/admin/cms/notifications/:id/retry', async (request, reply) => {
    const { id } = request.params as { id: string };
    const actorId = (request as any).actor?.actor_person_id
      ?? (request as any).user?.id
      ?? (request as any).admin?.id
      ?? 'system:cms';

    try {
      const result = await cms.retryNotification({ notification_id: id, actor_id: String(actorId) });
      return sendOk(reply, result);
    } catch (e: any) {
      if (e?.statusCode === 404) return sendError(reply, 404, e.code, e.message);
      if (e?.statusCode === 400) return sendError(reply, 400, e.code, e.message);
      if (e?.statusCode === 503) return sendError(reply, 503, e.code, e.message);
      return sendError(reply, 500, 'RETRY_FAILED', String(e?.message ?? e));
    }
  });

  // ── Master Export (Step 1 queue contract only) ──────────────────────────

  fastify.post('/cms/sessions/:id/export', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const body = request.body as { graph_sha256?: string; export_spec?: unknown };
      if (!body?.graph_sha256) {
        return sendError(reply, 400, 'INVALID_REQUEST', 'graph_sha256 is required');
      }
      if (!body?.export_spec) {
        return sendError(reply, 400, 'INVALID_REQUEST', 'export_spec is required');
      }

      const result = cms.queueMasterExport({
        session_id: id,
        graph_sha256: body.graph_sha256,
        export_spec: body.export_spec,
      });

      return sendOk(reply, {
        render_id: result.render.id,
        kind: result.render.kind,
        status: result.render.status,
        queued: result.queued,
        deduped: result.deduped,
        export_spec: result.export_spec,
      });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Manifests ────────────────────────────────────────────────────────────

  fastify.get('/cms/sessions/:id/manifests', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const manifests = cms.listManifests(id);
      return sendOk(reply, manifests.map((r) => mapManifest(withParsedManifest(r))));
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/cms/manifests/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const manifest = cms.getManifestById(id);
      if (!manifest) {
        return sendNotFound(reply, `CMS manifest ${id} not found`);
      }
      return sendOk(reply, mapManifest(withParsedManifest(manifest)));
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Admin CMS Governance ─────────────────────────────────────────────────

  fastify.get('/admin/cms/sessions', async (request, reply) => {
    try {
      const q = request.query as {
        status?: CmsSessionStatus;
        asset_id?: string;
        cursor?: string;
        limit?: string;
      };

      const result = cms.listAdminSessions({
        status: q.status,
        asset_id: q.asset_id,
        cursor: q.cursor,
        limit: q.limit ? parseInt(q.limit, 10) : undefined,
      });

      return sendOk(reply, result);
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/admin/cms/sessions/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const detail = cms.getAdminSessionDetail(id);

      return sendOk(reply, {
        session: mapSession(detail.session),
        graphs: detail.graphs.map((r) => mapGraph(withParsedGraph(r))),
        renders: detail.renders.map(mapRender),
        manifests: detail.manifests.map((r) => mapManifest(withParsedManifest(r))),
      });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Evidence Store + Attach ────────────────────────────────────────────────

  fastify.post('/admin/cms/evidence', async (request, reply) => {
    try {
      const body = request.body as {
        kind?: string;
        subject_type?: string;
        subject_id?: string;
        evidence_json?: unknown;
        attest?: boolean;
      };
      if (!body?.kind || !body?.subject_type || !body?.subject_id || !body?.evidence_json) {
        return sendError(reply, 400, 'INVALID_REQUEST', 'kind, subject_type, subject_id, and evidence_json are required');
      }

      const actorId = ((request as any).actor?.actor_person_id || 'system:cms') as string;

      const result = cms.storeEvidence({
        kind: String(body.kind),
        subject_type: String(body.subject_type),
        subject_id: String(body.subject_id),
        evidence_json: body.evidence_json,
        attest: !!body.attest,
        created_by: actorId,
      });

      return sendCreated(reply, result);
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.post('/admin/cms/evidence/:evidence_id/attach', async (request, reply) => {
    const { evidence_id } = request.params as { evidence_id: string };

    try {
      const body = request.body as {
        link_type?: string;
        link_id?: string;
        severity?: string;
      };
      if (!body?.link_type || !body?.link_id) {
        return sendError(reply, 400, 'INVALID_REQUEST', 'link_type and link_id are required');
      }

      const actorId = ((request as any).actor?.actor_person_id || 'system:cms') as string;

      // Use signed attach action (governance-grade) — creates action log + optional approval gate
      const result = cms.signedAttachEvidence({
        evidence_id,
        link_type: String(body.link_type),
        link_id: String(body.link_id),
        actor_id: actorId,
        severity: body.severity ? String(body.severity) : undefined,
      });

      return sendCreated(reply, result);
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/admin/cms/evidence/by-link', async (request, reply) => {
    try {
      const q = request.query as { link_type?: string; link_id?: string };
      if (!q?.link_type || !q?.link_id) {
        return sendError(reply, 400, 'INVALID_REQUEST', 'link_type and link_id query params are required');
      }

      const items = cms.listEvidenceForLink(q.link_type, q.link_id);
      return sendOk(reply, { items });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/admin/cms/evidence/:evidence_id', async (request, reply) => {
    const { evidence_id } = request.params as { evidence_id: string };

    try {
      const ev = cms.getEvidenceById(evidence_id);
      if (!ev) {
        return sendNotFound(reply, `Evidence ${evidence_id} not found`);
      }
      return sendOk(reply, ev);
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Evidence Hash Verification ──────────────────────────────────────

  fastify.post('/admin/cms/evidence/:evidence_id/verify-hash', async (request, reply) => {
    const { evidence_id: evidenceId } = request.params as { evidence_id: string };
    const actorId = (request as any).actor?.actor_person_id
      ?? (request as any).user?.id
      ?? (request as any).admin?.id
      ?? null;
    if (!actorId) return sendError(reply, 401, 'UNAUTHORIZED', 'missing_actor_id');

    try {
      const ev = db.prepare(`
        SELECT id, kind, subject_type, subject_id, evidence_json, evidence_sha256, created_at
        FROM cms_evidence
        WHERE id = ?
      `).get(evidenceId) as {
        id: string; kind: string; subject_type: string; subject_id: string;
        evidence_json: string | null; evidence_sha256: string; created_at: string;
      } | undefined;

      if (!ev) return sendNotFound(reply, 'evidence_not_found');
      if (!ev.evidence_json) return sendError(reply, 400, 'EVIDENCE_MISSING_JSON', 'evidence_json is empty');

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(ev.evidence_json);
      } catch {
        return sendError(reply, 400, 'EVIDENCE_JSON_PARSE_ERROR', 'evidence_json is not valid JSON');
      }

      const storedPayloadSha = (parsed.payload_sha256 as string) ?? null;
      const payload = parsed.payload ?? null;

      if (!storedPayloadSha || !payload) {
        return sendError(reply, 400, 'EVIDENCE_NO_ENVELOPE', 'evidence_json missing payload_sha256 or payload');
      }

      // Re-canonicalize payload and compute sha256
      const computedSha = createHash('sha256')
        .update(canonicalize(payload as object), 'utf8')
        .digest('hex');

      if (storedPayloadSha === computedSha) {
        return sendOk(reply, {
          evidence_id: evidenceId,
          status: 'match',
          stored_sha256: storedPayloadSha,
          computed_sha256: computedSha,
        });
      }

      // ── Mismatch: governance escalation ──
      // Extract session_id from payload for incident subject
      const sessionId = (payload as Record<string, unknown>).session_id as string | undefined;
      const subjectType = sessionId ? 'cms_session' : ev.subject_type;
      const subjectId = sessionId ?? ev.subject_id;

      // Create incident
      let incident: { id: string } | null = null;
      try {
        incident = cms.createIncident({
          subject_type: subjectType,
          subject_id: subjectId,
          severity: 'critical',
          title: 'Evidence payload hash mismatch detected',
          details_json: {
            schema: 'cms.evidence_hash_mismatch.v1',
            evidence_id: evidenceId,
            kind: ev.kind,
            subject_type: ev.subject_type,
            subject_id: ev.subject_id,
            stored_sha256: storedPayloadSha,
            computed_sha256: computedSha,
            observed_at: new Date().toISOString(),
          },
          created_by: actorId,
        });
      } catch (incErr: unknown) {
        fastify.log.error({ err: incErr, evidenceId }, 'hash_mismatch_incident_creation_failed');
      }

      // Create attested evidence bundle about the mismatch
      let mismatchEvidenceId: string | null = null;
      let attachResult: { action_id: string | null; approval_request_id?: string | null; action_status?: string } | null = null;

      if (incident) {
        try {
          const bundle = cms.storeEvidence({
            kind: 'cms_evidence_verify_bundle',
            subject_type: 'incident',
            subject_id: incident.id,
            evidence_json: {
              schema: 'cms.evidence_verify_bundle.v1',
              exported_at: new Date().toISOString(),
              checked_evidence: {
                evidence_id: evidenceId,
                kind: ev.kind,
                subject_type: ev.subject_type,
                subject_id: ev.subject_id,
                created_at: ev.created_at,
              },
              stored_sha256: storedPayloadSha,
              computed_sha256: computedSha,
              envelope_present: true,
            },
            attest: true,
            created_by: actorId,
          });
          mismatchEvidenceId = bundle.evidence_id;

          // Signed attach (critical → approval-gated)
          attachResult = cms.signedAttachEvidence({
            evidence_id: bundle.evidence_id,
            link_type: 'cms_incident',
            link_id: incident.id,
            actor_id: actorId,
            severity: 'critical',
            incident_title: 'Evidence payload hash mismatch detected',
          });
        } catch (bundleErr: unknown) {
          fastify.log.error({ err: bundleErr, evidenceId }, 'hash_mismatch_bundle_creation_failed');
        }
      }

      // ── Quarantine escalation: lock the impacted session ──
      let quarantine: {
        session_id: string;
        quarantine_status: string;
        scopes_snapshot_evidence_id: string | null;
      } | null = null;

      if (incident) {
        try {
          // Resolve impacted session from evidence subject chain
          const resolvedSessionId = resolveSessionIdForEvidence(db, ev)
            // Fallback: try payload.session_id (snapshot envelope)
            ?? ((payload as Record<string, unknown>).session_id as string | undefined)
            ?? null;

          if (resolvedSessionId) {
            const qResult = await cms.quarantineSession({
              session_id: resolvedSessionId,
              reason: `evidence_hash_mismatch: ${evidenceId}`,
              incident_id: incident.id,
              approval_request_id: attachResult?.approval_request_id ?? undefined,
              quarantined_by: actorId,
            });
            quarantine = {
              session_id: resolvedSessionId,
              quarantine_status: qResult.quarantine_status,
              scopes_snapshot_evidence_id: qResult.scopes_snapshot_evidence_id,
            };
          }
        } catch (qErr: unknown) {
          fastify.log.error({ err: qErr, evidenceId, incidentId: incident.id }, 'hash_mismatch_quarantine_failed');
        }
      }

      return sendOk(reply, {
        evidence_id: evidenceId,
        status: 'mismatch',
        stored_sha256: storedPayloadSha,
        computed_sha256: computedSha,
        incident_id: incident?.id ?? null,
        mismatch_evidence_id: mismatchEvidenceId,
        action_id: attachResult?.action_id ?? null,
        approval_request_id: attachResult?.approval_request_id ?? null,
        action_status: attachResult?.action_status ?? null,
        quarantine,
        drilldown: {
          incident_path: incident ? `/admin/cms/incidents/${incident.id}` : null,
          session_path: quarantine?.session_id ? `/admin/cms/sessions/${quarantine.session_id}` : null,
        },
      });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Color Specs ────────────────────────────────────────────────────

  fastify.post('/admin/cms/color-specs', async (request, reply) => {
    try {
      const body = request.body as {
        name?: string;
        working_space?: string;
        illuminant?: string;
        observer?: string;
        intent?: string;
        target_profile_ref?: string;
        version?: number;
        action?: 'activate' | 'retire';
        spec_id?: string;
      };

      const actorId = ((request as any).actor?.actor_person_id || (request as any).actor?.person_id || 'system:cms') as string;

      if (body?.action === 'activate' && body?.spec_id) {
        const spec = cms.activateColorSpec(body.spec_id, actorId);
        return sendOk(reply, spec);
      }
      if (body?.action === 'retire' && body?.spec_id) {
        const spec = cms.retireColorSpec(body.spec_id, actorId);
        return sendOk(reply, spec);
      }

      const spec = cms.createColorSpec({
        name: String(body?.name ?? '').trim(),
        working_space: String(body?.working_space ?? '').trim(),
        illuminant: body?.illuminant?.trim(),
        observer: body?.observer?.trim(),
        intent: body?.intent?.trim(),
        target_profile_ref: body?.target_profile_ref?.trim(),
        version: body?.version,
        created_by: actorId,
      });

      return sendCreated(reply, spec);
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/admin/cms/color-specs', async (request, reply) => {
    try {
      const q = request.query as { status?: string };
      const items = cms.listColorSpecs(q?.status ? { status: q.status as any } : undefined);
      return sendOk(reply, { items });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/admin/cms/color-specs/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const spec = cms.getColorSpecById(id);
      if (!spec) {
        return sendNotFound(reply, `Color spec ${id} not found`);
      }
      return sendOk(reply, spec);
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Metrics Packs ───────────────────────────────────────────────────

  fastify.post('/admin/cms/metrics-packs', async (request, reply) => {
    try {
      const body = request.body as {
        name?: string;
        description?: string;
        action?: 'activate' | 'retire';
        pack_id?: string;
        de00_mean_max?: number;
        de00_p95_max?: number;
        de00_max_max?: number;
        neutral_mean_max?: number;
        neutral_max_max?: number;
        trc_rmse_max?: number;
        trc_max_deviation?: number;
      };

      const actorId = ((request as any).actor?.actor_person_id || (request as any).actor?.person_id || 'system:cms') as string;

      // Lifecycle actions
      if (body?.action === 'activate' && body?.pack_id) {
        const pack = cms.activateMetricsPack(body.pack_id, actorId);
        return sendOk(reply, pack);
      }
      if (body?.action === 'retire' && body?.pack_id) {
        const pack = cms.retireMetricsPack(body.pack_id, actorId);
        return sendOk(reply, pack);
      }

      // Create new pack
      const pack = cms.createMetricsPack({
        name: String(body?.name ?? '').trim(),
        description: body?.description?.trim(),
        de00_mean_max: body?.de00_mean_max,
        de00_p95_max: body?.de00_p95_max,
        de00_max_max: body?.de00_max_max,
        neutral_mean_max: body?.neutral_mean_max,
        neutral_max_max: body?.neutral_max_max,
        trc_rmse_max: body?.trc_rmse_max,
        trc_max_deviation: body?.trc_max_deviation,
        created_by: actorId,
      });

      return sendCreated(reply, pack);
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/admin/cms/metrics-packs', async (request, reply) => {
    try {
      const q = request.query as { status?: string };
      const items = cms.listMetricsPacks(q?.status ? { status: q.status as any } : undefined);
      return sendOk(reply, { items });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/admin/cms/metrics-packs/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const pack = cms.getMetricsPackById(id);
      if (!pack) {
        return sendNotFound(reply, `Metrics pack ${id} not found`);
      }
      return sendOk(reply, pack);
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Measurements ────────────────────────────────────────────────────

  fastify.post('/admin/cms/sessions/:id/measurements', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const body = request.body as {
        chart_type?: string;
        render_id?: string;
        patches?: unknown[];
      };

      const actorId = ((request as any).actor?.actor_person_id || (request as any).actor?.person_id || 'system:cms') as string;

      const result = cms.ingestMeasurement({
        session_id: id,
        render_id: body?.render_id,
        chart_type: String(body?.chart_type ?? ''),
        patches: (body?.patches ?? []) as any,
        created_by: actorId,
      });

      if (result.duplicate) {
        return sendOk(reply, { ...result.measurement, duplicate: true });
      }
      return sendCreated(reply, result.measurement);
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/admin/cms/sessions/:id/measurements', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const items = cms.listMeasurements(id);
      return sendOk(reply, { items });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Scorecards ──────────────────────────────────────────────────────

  fastify.post('/admin/cms/sessions/:id/compute-scorecard', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const body = request.body as {
        measurement_id?: string;
        metrics_pack_id?: string;
      };

      if (!body?.measurement_id) {
        return sendError(reply, 400, 'INVALID_REQUEST', 'measurement_id is required');
      }

      const actorId = ((request as any).actor?.actor_person_id || (request as any).actor?.person_id || 'system:cms') as string;

      const result = cms.computeScorecard({
        session_id: id,
        measurement_id: body.measurement_id,
        metrics_pack_id: body.metrics_pack_id,
        created_by: actorId,
      });

      if (result.duplicate) {
        return sendOk(reply, { ...result.scorecard, duplicate: true });
      }
      return sendCreated(reply, result.scorecard);
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/admin/cms/sessions/:id/scorecards', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const items = cms.listScorecards(id);
      return sendOk(reply, { items });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/admin/cms/sessions/:id/scorecards/latest', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const scorecard = cms.getLatestScorecard(id);
      if (!scorecard) {
        return sendOk(reply, { scorecard: null });
      }
      return sendOk(reply, { scorecard });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Incidents ──────────────────────────────────────────────────────────

  fastify.post('/admin/incidents', async (request, reply) => {
    try {
      const body = request.body as {
        subject_type?: string;
        subject_id?: string;
        severity?: string;
        title?: string;
        details_json?: unknown;
      };

      const actorId = ((request as any).actor?.actor_person_id || (request as any).actor?.person_id || 'system:cms') as string;

      const incident = cms.createIncident({
        subject_type: body?.subject_type ?? '',
        subject_id: body?.subject_id ?? '',
        severity: body?.severity ?? '',
        title: body?.title ?? '',
        details_json: body?.details_json,
        created_by: actorId,
      });

      return sendCreated(reply, incident);
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/admin/incidents', async (request, reply) => {
    try {
      const query = request.query as {
        status?: string;
        severity?: string;
        subject_type?: string;
        subject_id?: string;
        cursor?: string;
        limit?: string;
      };

      const items = cms.listIncidents({
        status: query.status,
        severity: query.severity,
        subject_type: query.subject_type,
        subject_id: query.subject_id,
        cursor: query.cursor,
        limit: query.limit ? Number(query.limit) : undefined,
      });

      return sendOk(reply, { items });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/admin/incidents/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const incident = cms.getIncidentById(id);
      if (!incident) {
        return sendNotFound(reply, `Incident ${id} not found`);
      }
      return sendOk(reply, incident);
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.patch('/admin/incidents/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const body = request.body as { action?: string };
      const actorId = ((request as any).actor?.actor_person_id || (request as any).actor?.person_id || 'system:cms') as string;

      if (!body?.action || (body.action !== 'acknowledge' && body.action !== 'resolve')) {
        return sendError(reply, 400, 'INVALID_REQUEST', 'action must be "acknowledge" or "resolve"');
      }

      const updated = cms.updateIncident(id, { action: body.action, actor_id: actorId });
      return sendOk(reply, updated);
    } catch (error) {
      if (error instanceof CmsServiceError && error.statusCode === 409) {
        return sendConflict(reply, error.message);
      }
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Edit Recipes ──────────────────────────────────────────────────────────

  fastify.post('/admin/cms/sessions/:id/edit-recipes', async (request, reply) => {
    const { id: sessionId } = request.params as { id: string };
    try {
      const actorId = ((request as any).actor?.actor_person_id || (request as any).actor?.person_id || 'system:cms') as string;
      const recipe = cms.createEditRecipe(sessionId, actorId);
      return sendCreated(reply, recipe);
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.post('/admin/cms/edit-recipes/:id/commit', async (request, reply) => {
    const { id: recipeId } = request.params as { id: string };
    try {
      const actorId = ((request as any).actor?.actor_person_id || (request as any).actor?.person_id || 'system:cms') as string;
      const body = (request.body ?? {}) as { commit_message?: string };

      // commitEditRecipe now locks registry on the recipe row (immutable per-commit)
      const committed = await cms.commitEditRecipe(recipeId, actorId, body.commit_message);

      // Parse registry from committed recipe for response
      let registryLuts: any[] = [];
      if (committed.adjust_lut_registry_json) {
        try {
          const parsed = JSON.parse(committed.adjust_lut_registry_json);
          registryLuts = parsed?.luts ?? [];
        } catch { /* ignore */ }
      }

      return sendOk(reply, {
        ...committed,
        adjust_lut_registry_sha256: committed.adjust_lut_registry_sha256 ?? null,
        adjust_luts: registryLuts,
      });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/admin/cms/sessions/:id/edit-recipes', async (request, reply) => {
    const { id: sessionId } = request.params as { id: string };
    try {
      const recipes = cms.listEditRecipes(sessionId);
      return sendOk(reply, { recipes });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/admin/cms/edit-recipes/:id', async (request, reply) => {
    const { id: recipeId } = request.params as { id: string };
    try {
      const recipe = cms.getEditRecipeById(recipeId);
      if (!recipe) return sendNotFound(reply, `Recipe ${recipeId} not found`);

      return sendOk(reply, {
        ...recipe,
        recipe: recipe.recipe_json ? safeJsonParse(recipe.recipe_json) : null,
        adjust_lut_registry: recipe.adjust_lut_registry_json ? safeJsonParse(recipe.adjust_lut_registry_json) : null,
      });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Proof Renders ─────────────────────────────────────────────────────────

  fastify.post('/admin/cms/renders/proof', async (request, reply) => {
    try {
      const body = request.body as { session_id?: string; recipe_id?: string; notes?: string };
      if (!body?.session_id || !body?.recipe_id) {
        return sendError(reply, 400, 'INVALID_REQUEST', 'session_id and recipe_id are required');
      }

      // Ensure adjustment LUT registry is locked before creating a render (safety net)
      const actorId = ((request as any).actor?.actor_person_id || (request as any).actor?.person_id || 'system:cms') as string;
      try {
        await cms.lockAdjustLutRegistry({
          session_id: body.session_id,
          recipe_id: body.recipe_id,
          actor_id: actorId,
        });
      } catch {
        // Non-fatal: storage adapter may not be configured
      }

      const result = cms.queueProofRender({
        session_id: body.session_id,
        recipe_id: body.recipe_id,
        notes: body.notes,
      });

      // Get registry metadata for response (prefer recipe-level)
      const registryInfo = cms.getAdjustLutRegistry(body.session_id, body.recipe_id);
      const registryFields = {
        adjust_lut_registry_sha256: registryInfo?.registry_sha256 ?? null,
        adjust_luts: registryInfo?.registry.luts ?? [],
      };

      if (result.deduped) {
        return sendOk(reply, { render: mapRender(result.render), deduped: true, ...registryFields });
      }

      // Deterministic proof path: always render via async CMS worker kernel.
      return sendCreated(reply, { render: mapRender(result.render), deduped: false, ...registryFields });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Soft-proof 3D LUT ──────────────────────────────────────────────────
  // GET /admin/cms/softproof/lut
  //
  // Generates a 3D LUT via Sharp ICC transforms for GPU soft-proofing.
  // The LUT maps sRGB→sRGB, simulating how colors appear on the target
  // output profile when viewed on an sRGB display.
  //
  // Returns the LUT as a binary Float32Array response (application/octet-stream).
  // Cache key is SHA-256 of profile+size+intent+bpc.

  const softProofLutCache = new Map<string, { size: number; rgba: Float32Array }>();

  fastify.get('/admin/cms/softproof/lut', async (request, reply) => {
    try {
      const q = (request.query ?? {}) as Record<string, string>;
      const profileRef = String(q.profile_ref ?? 'srgb');
      const size = Math.max(8, Math.min(65, Number(q.size ?? 33)));
      const intent = String(q.intent ?? 'perceptual') as 'perceptual' | 'relative' | 'saturation' | 'absolute';
      const bpc = String(q.bpc ?? '1') !== '0';

      // Resolve the profile reference
      let resolved: string;
      try {
        resolved = resolveOutputIccProfileRef(profileRef);
      } catch (err: unknown) {
        return sendError(reply, 400, 'INVALID_PROFILE', (err as Error).message);
      }

      const { softProofCacheKey, generateSoftProofLut, generateIdentityLut } =
        await import('../cms/kernel/softProofLut3d.js');

      const spec = { profileRef: resolved, size, intent, bpc };
      const cacheKey = softProofCacheKey(spec);

      // Check in-memory cache
      const cached = softProofLutCache.get(cacheKey);
      if (cached) {
        const buf = Buffer.from(cached.rgba.buffer, cached.rgba.byteOffset, cached.rgba.byteLength);
        return reply
          .header('Content-Type', 'application/octet-stream')
          .header('X-Lut-Size', String(cached.size))
          .header('X-Lut-Format', 'RGBA32F')
          .header('X-Lut-Cache-Key', cacheKey)
          .header('Cache-Control', 'public, max-age=86400')
          .send(buf);
      }

      // Generate LUT
      let lut: { size: number; rgba: Float32Array };
      try {
        const result = await generateSoftProofLut(spec);
        lut = { size: result.size, rgba: result.rgba };
      } catch (genErr: unknown) {
        // Fall back to identity LUT if Sharp/ICC fails
        fastify.log.warn(
          { err: genErr, profileRef: resolved },
          'Soft-proof LUT generation failed; returning identity LUT',
        );
        const identityRgba = generateIdentityLut(size);
        lut = { size, rgba: identityRgba };
      }

      // Cache in memory
      softProofLutCache.set(cacheKey, lut);

      const buf = Buffer.from(lut.rgba.buffer, lut.rgba.byteOffset, lut.rgba.byteLength);
      return reply
        .header('Content-Type', 'application/octet-stream')
        .header('X-Lut-Size', String(lut.size))
        .header('X-Lut-Format', 'RGBA32F')
        .header('X-Lut-Cache-Key', cacheKey)
        .header('Cache-Control', 'public, max-age=86400')
        .send(buf);
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── HSL LUT Factory ─────────────────────────────────────────────────────
  // POST /admin/cms/luts/hsl — bake HSL 3D LUT, cache in object storage
  //
  // Process: params → canonical hash → check storage → bake if miss → return metadata
  //
  // Response includes object_key + params_hash for governance trail.

  fastify.post('/admin/cms/luts/hsl', async (request, reply) => {
    try {
      const body = request.body as { params?: unknown; size?: number };
      if (!body?.params || typeof body.params !== 'object') {
        return sendError(reply, 400, 'invalid_params', 'Body must contain { params: { ... } }');
      }

      const { bakeHslLutRGBA8, hslLutObjectKey } = await import('../cms/kernel/lutFactoryHsl.js');
      const mergedParams = { ...(body.params as any) };
      if (body.size != null) mergedParams.size = body.size;
      const baked = bakeHslLutRGBA8(mergedParams);
      const objectKey = hslLutObjectKey(baked.paramsHash, baked.size);

      // Check DB cache first
      const cached = db.prepare(
        'SELECT object_key, size_bytes FROM cms_adjustment_luts WHERE params_hash = ?',
      ).get(baked.paramsHash) as { object_key: string; size_bytes: number } | undefined;

      if (cached) {
        return sendOk(reply, {
          kind: baked.kind,
          size: baked.size,
          format: 'RGBA8_3DLUT_2D',
          object_key: cached.object_key,
          params_hash: baked.paramsHash,
        });
      }

      // Store LUT bytes in object storage (if derivativeEngine available)
      if (derivativeEngine) {
        try {
          await derivativeEngine.putObjectBytes(objectKey, baked.rgba, 'application/octet-stream');
        } catch (e) {
          fastify.log.warn({ err: e, objectKey }, 'hsl_lut_store_failed');
          // Continue — we can still serve from DB cache next time
        }
      }

      // Cache metadata in DB
      db.prepare(
        `INSERT OR IGNORE INTO cms_adjustment_luts
           (params_hash, kind, size, params_json, object_key, size_bytes)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        baked.paramsHash,
        baked.kind,
        baked.size,
        JSON.stringify(body.params),
        objectKey,
        baked.rgba.byteLength,
      );

      return sendOk(reply, {
        kind: baked.kind,
        size: baked.size,
        format: 'RGBA8_3DLUT_2D',
        object_key: objectKey,
        params_hash: baked.paramsHash,
      });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // GET /admin/cms/luts/hsl/:hash — fetch raw LUT bytes
  // Returns the RGBA8 2D-packed buffer for GPU upload.

  fastify.get('/admin/cms/luts/hsl/:hash', async (request, reply) => {
    try {
      const { hash } = request.params as { hash?: string };
      if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) {
        return sendError(reply, 400, 'invalid_hash', 'Hash must be a 64-char hex string');
      }

      const row = db.prepare(
        'SELECT kind, size, params_json, object_key FROM cms_adjustment_luts WHERE params_hash = ?',
      ).get(hash) as { kind: string; size: number; params_json: string; object_key: string } | undefined;

      if (!row) {
        return sendNotFound(reply, 'LUT not found');
      }

      // Try object storage first
      if (derivativeEngine) {
        try {
          const bytes = await derivativeEngine.getObjectBytes(row.object_key);
          return reply
            .header('Content-Type', 'application/octet-stream')
            .header('X-Lut-Size', String(row.size))
            .header('X-Lut-Kind', row.kind)
            .header('X-Lut-Format', 'RGBA8_3DLUT_2D')
            .header('X-Lut-Params-Hash', hash)
            .header('Cache-Control', 'public, max-age=86400')
            .send(bytes);
        } catch {
          // Fall through to re-bake
        }
      }

      // Fallback: re-bake from stored params
      const { bakeHslLutRGBA8 } = await import('../cms/kernel/lutFactoryHsl.js');
      const params = JSON.parse(row.params_json);
      const baked = bakeHslLutRGBA8(params);

      return reply
        .header('Content-Type', 'application/octet-stream')
        .header('X-Lut-Size', String(baked.size))
        .header('X-Lut-Kind', baked.kind)
        .header('X-Lut-Format', 'RGBA8_3DLUT_2D')
        .header('X-Lut-Params-Hash', hash)
        .header('Cache-Control', 'public, max-age=86400')
        .send(baked.rgba);
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Generic LUT object fetch (by object_key) ──────────────────────────
  // GET /cms/luts/object?object_key=<key>
  // Returns raw LUT bytes from object storage. Used by chroma portal for
  // fetching pinned LUT artifacts referenced in committed recipes.

  fastify.get('/cms/luts/object', async (request, reply) => {
    try {
      const { object_key } = request.query as { object_key?: string };
      if (!object_key || typeof object_key !== 'string') {
        return sendError(reply, 400, 'missing_object_key', 'object_key query parameter required');
      }

      // Validate key format: must start with luts/ to prevent arbitrary object reads
      if (!object_key.startsWith('luts/')) {
        return sendError(reply, 400, 'invalid_object_key', 'object_key must start with luts/');
      }

      if (!derivativeEngine) {
        return sendError(reply, 503, 'storage_unavailable', 'Object storage not configured');
      }

      const bytes = await derivativeEngine.getObjectBytes(object_key);
      return reply
        .header('Content-Type', 'application/octet-stream')
        .header('X-Lut-Object-Key', object_key)
        .header('Cache-Control', 'public, max-age=86400, immutable')
        .send(bytes);
    } catch (error: any) {
      if (error?.code === 'ENOENT' || error?.statusCode === 404 || error?.message?.includes('not found')) {
        return sendNotFound(reply, 'LUT object not found');
      }
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Curves LUT bake (draft preview → parity) ──────────────────────────
  // POST /cms/luts/curves
  // Deterministic, content-addressed, idempotent.
  // Bakes curve points into a 4096-sample LUT, stores in object storage,
  // returns object_key + sha256 for injection into draft graph ops.

  fastify.post('/cms/luts/curves', async (request, reply) => {
    try {
      const body = request.body as {
        schema?: string;
        points?: { rgb?: any[]; r?: any[]; g?: any[]; b?: any[] };
        size?: number;
      };
      if (!body?.points || typeof body.points !== 'object') {
        return sendError(reply, 400, 'invalid_body', 'Body must contain { points: { rgb?, r?, g?, b? } }');
      }

      const { bakeCurvesLut4096, curvesLutObjectKey, isCurvesIdentity } =
        await import('../color/curves/bakeCurvesLut4096.js');

      const toPoints = (raw: unknown) => {
        if (!Array.isArray(raw)) return undefined;
        return raw.map((pt: any) => {
          if (Array.isArray(pt)) return { x: Number(pt[0]), y: Number(pt[1]) };
          return { x: Number(pt.x), y: Number(pt.y) };
        });
      };

      const input = {
        rgb: toPoints(body.points.rgb),
        r: toPoints(body.points.r),
        g: toPoints(body.points.g),
        b: toPoints(body.points.b),
      };

      // Identity check — no LUT needed
      if (isCurvesIdentity(input)) {
        return sendOk(reply, {
          kind: 'curves_lut_v1',
          identity: true,
          size: 4096,
          format: 'u16le_rgb_4096',
          object_key: null,
          sha256: null,
        });
      }

      const baked = bakeCurvesLut4096(input);
      const objectKey = curvesLutObjectKey(baked.sha256);

      // Store bytes in object storage (idempotent — content-addressed)
      if (derivativeEngine) {
        try {
          await derivativeEngine.getObjectBytes(objectKey);
        } catch {
          await derivativeEngine.putObjectBytes(objectKey, baked.bytes, 'application/octet-stream');
        }
      }

      return sendOk(reply, {
        kind: 'curves_lut_v1',
        identity: false,
        size: baked.size,
        format: baked.format,
        object_key: objectKey,
        sha256: baked.sha256,
      });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── HSL LUT bake (portal-scoped mirror of admin endpoint) ─────────────
  // POST /cms/luts/hsl
  // Same semantics as /admin/cms/luts/hsl but accessible from chroma portal.

  fastify.post('/cms/luts/hsl', async (request, reply) => {
    try {
      const body = request.body as { params?: unknown; size?: number };
      if (!body?.params || typeof body.params !== 'object') {
        return sendError(reply, 400, 'invalid_params', 'Body must contain { params: { ... } }');
      }

      const { bakeHslLutRGBA8, hslLutObjectKey } = await import('../cms/kernel/lutFactoryHsl.js');
      const mergedParams = { ...(body.params as any) };
      if (body.size != null) mergedParams.size = body.size;
      const baked = bakeHslLutRGBA8(mergedParams);
      const objectKey = hslLutObjectKey(baked.paramsHash, baked.size);

      // Check DB cache first
      const cached = db.prepare(
        'SELECT object_key, size_bytes FROM cms_adjustment_luts WHERE params_hash = ?',
      ).get(baked.paramsHash) as { object_key: string; size_bytes: number } | undefined;

      if (cached) {
        return sendOk(reply, {
          kind: baked.kind,
          size: baked.size,
          format: 'RGBA8_3DLUT_2D',
          object_key: cached.object_key,
          params_hash: baked.paramsHash,
          width: baked.size * baked.size,
          height: baked.size,
        });
      }

      // Store in object storage
      if (derivativeEngine) {
        try {
          await derivativeEngine.putObjectBytes(objectKey, baked.rgba, 'application/octet-stream');
        } catch (e) {
          fastify.log.warn({ err: e, objectKey }, 'hsl_lut_store_failed');
        }
      }

      // Cache metadata in DB
      db.prepare(
        `INSERT OR IGNORE INTO cms_adjustment_luts
           (params_hash, kind, size, params_json, object_key, size_bytes)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        baked.paramsHash,
        baked.kind,
        baked.size,
        JSON.stringify(body.params),
        objectKey,
        baked.rgba.byteLength,
      );

      return sendOk(reply, {
        kind: baked.kind,
        size: baked.size,
        format: 'RGBA8_3DLUT_2D',
        object_key: objectKey,
        params_hash: baked.paramsHash,
        width: baked.size * baked.size,
        height: baked.size,
      });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Adjustment LUT 3D endpoint ─────────────────────────────────────────
  // GET /admin/cms/adjustment-lut?kind=hsl_v1|vibrance_v1|color_grade_v1&params=<json>&size=33
  // Returns binary Float32Array (RGBA32F, size³×4 floats)

  fastify.get('/admin/cms/adjustment-lut', async (request, reply) => {
    try {
      const q = request.query as {
        kind?: string;
        params?: string;
        size?: string;
      };

      const kind = String(q.kind ?? '').trim();
      if (!['hsl_v1', 'vibrance_v1', 'color_grade_v1'].includes(kind)) {
        return sendError(reply, 400, 'invalid_kind', 'Must be hsl_v1, vibrance_v1, or color_grade_v1');
      }

      let params: unknown;
      try {
        params = JSON.parse(q.params ?? '{}');
      } catch {
        return sendError(reply, 400, 'invalid_params', 'Invalid params JSON');
      }

      const size = Math.max(8, Math.min(65, parseInt(q.size ?? '33', 10) || 33));

      // Dynamic import to avoid circular dependencies
      const { generateAdjustmentLut3d, adjustmentLutHash } = await import('../cms/kernel/adjustmentLut3d.js');

      const cacheKey = adjustmentLutHash(kind as any, params, size);

      // Check DB cache
      const cached = db.prepare(
        'SELECT object_key, size_bytes FROM cms_adjustment_luts WHERE params_hash = ?',
      ).get(cacheKey) as { object_key: string; size_bytes: number } | undefined;

      if (cached) {
        // Cache hit — regenerate LUT (fast, avoids object store dependency)
        const lut = generateAdjustmentLut3d(kind as any, params, size);
        const buf = Buffer.from(lut.buffer, lut.byteOffset, lut.byteLength);
        return reply
          .header('Content-Type', 'application/octet-stream')
          .header('X-Lut-Size', String(size))
          .header('X-Lut-Kind', kind)
          .header('X-Lut-Format', 'RGBA32F')
          .header('X-Lut-Cache-Key', cacheKey)
          .header('Cache-Control', 'public, max-age=86400')
          .send(buf);
      }

      // Cache miss — generate and store
      const lut = generateAdjustmentLut3d(kind as any, params, size);
      const buf = Buffer.from(lut.buffer, lut.byteOffset, lut.byteLength);
      const objectKey = `cms/adjustment-luts/${cacheKey}.bin`;

      db.prepare(
        `INSERT OR IGNORE INTO cms_adjustment_luts
           (params_hash, kind, size, params_json, object_key, size_bytes)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(cacheKey, kind, size, JSON.stringify(params), objectKey, buf.byteLength);

      return reply
        .header('Content-Type', 'application/octet-stream')
        .header('X-Lut-Size', String(size))
        .header('X-Lut-Kind', kind)
        .header('X-Lut-Format', 'RGBA32F')
        .header('X-Lut-Cache-Key', cacheKey)
        .header('Cache-Control', 'public, max-age=86400')
        .send(buf);
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Adjustment LUT Registry ───────────────────────────────────────────
  //
  // POST /admin/cms/sessions/:id/adjust-lut-registry/lock — build & pin registry
  // GET  /admin/cms/sessions/:id/adjust-lut-registry      — read locked registry
  //
  // The registry is immutable once locked. It becomes the authoritative source
  // for which LUT artifacts the proof pipeline must use.

  fastify.post('/admin/cms/sessions/:id/adjust-lut-registry/lock', async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const { recipe_id } = (request.body ?? {}) as { recipe_id?: string };
      const actorId = (request as any).actor?.person_id ?? 'system';

      if (!recipe_id) {
        return sendError(reply, 400, 'cms.registry.recipe_required', 'recipe_id is required');
      }

      const result = await cms.lockAdjustLutRegistry({
        session_id: id,
        recipe_id,
        actor_id: actorId,
      });

      return sendOk(reply, {
        session_id: id,
        registry_sha256: result.registry_sha256,
        lut_count: result.registry.luts.length,
        luts: result.registry.luts,
        locked_at: result.registry.locked_at,
      });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  fastify.get('/admin/cms/sessions/:id/adjust-lut-registry', async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const { recipe_id } = (request.query as { recipe_id?: string }) || {};
      const result = cms.getAdjustLutRegistry(id, recipe_id);

      if (!result) {
        return sendOk(reply, { session_id: id, locked: false, registry: null });
      }

      return sendOk(reply, {
        session_id: id,
        locked: true,
        registry_sha256: result.registry_sha256,
        registry: result.registry,
      });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── Set Active Recipe ───────────────────────────────────────────────────

  fastify.post('/admin/cms/sessions/:id/active-recipe', async (request, reply) => {
    try {
      const { id: sessionId } = request.params as { id: string };
      const actorId = ((request as any).actor?.actor_person_id || (request as any).actor?.person_id || 'system:cms') as string;
      const body = (request.body ?? {}) as { recipe_id?: string };

      if (!body.recipe_id) {
        return sendError(reply, 400, 'INVALID_REQUEST', 'recipe_id is required');
      }

      const result = cms.setActiveRecipe(sessionId, body.recipe_id, actorId);
      return sendOk(reply, { ...result, set_at: new Date().toISOString() });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });

  // ── List Committed Recipes ──────────────────────────────────────────────

  fastify.get('/admin/cms/sessions/:id/committed-recipes', async (request, reply) => {
    try {
      const { id: sessionId } = request.params as { id: string };
      const query = (request.query ?? {}) as { limit?: string; offset?: string };
      const limit = Math.min(Math.max(parseInt(query.limit ?? '50', 10) || 50, 1), 200);
      const offset = Math.max(parseInt(query.offset ?? '0', 10) || 0, 0);

      const { recipes, total, active_recipe_id } = cms.listCommittedRecipes(sessionId, limit, offset);
      return sendOk(reply, {
        session_id: sessionId,
        active_recipe_id,
        recipes,
        paging: {
          total,
          limit,
          offset,
          has_prev: offset > 0,
          has_next: offset + recipes.length < total,
        },
      });
    } catch (error) {
      return handleCmsError(reply, error, fastify.log);
    }
  });
};

function handleCmsError(reply: any, error: unknown, logger: any) {
  if (error instanceof CmsServiceError) {
    return sendError(reply, error.statusCode, error.code, error.message, error.details);
  }

  logger.error({ err: error }, 'CMS route handler failed');
  return sendError(reply, 500, 'INTERNAL_ERROR', 'Unexpected CMS route failure');
}

function withParsedGraph(row: CmsGraphRow): CmsGraphRow & { graph: unknown } {
  return {
    ...row,
    graph: safeJsonParse(row.graph_json),
  };
}

function withParsedManifest(row: CmsManifestRow): CmsManifestRow & { manifest: unknown } {
  return {
    ...row,
    manifest: safeJsonParse(row.manifest_json),
  };
}

function safeJsonParse(input: string): unknown {
  try {
    return JSON.parse(input);
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Resolve the CMS session impacted by an evidence row.
 *
 * Mapping: evidence subject → session
 *   cms_session → direct
 *   cms_render  → render.session_id
 *   incident    → incident.subject → recurse
 *   else        → null (no quarantine possible)
 */
function resolveSessionIdForEvidence(
  db: import('better-sqlite3').Database,
  ev: { subject_type: string; subject_id: string },
): string | null {
  const st = String(ev.subject_type ?? '');
  const sid = ev.subject_id ? String(ev.subject_id) : null;
  if (!sid) return null;

  if (st === 'cms_session') return sid;

  if (st === 'cms_render') {
    const r = db.prepare('SELECT session_id FROM cms_renders WHERE id = ?').get(sid) as { session_id: string } | undefined;
    return r?.session_id ?? null;
  }

  if (st === 'incident') {
    try {
      const inc = db.prepare('SELECT subject_type, subject_id FROM cms_incidents WHERE id = ?').get(sid) as {
        subject_type: string; subject_id: string;
      } | undefined;
      if (!inc) return null;
      if (inc.subject_type === 'cms_session') return inc.subject_id;
      if (inc.subject_type === 'cms_render') {
        const r = db.prepare('SELECT session_id FROM cms_renders WHERE id = ?').get(inc.subject_id) as { session_id: string } | undefined;
        return r?.session_id ?? null;
      }
    } catch {
      // Table may not exist — return null
    }
  }

  return null;
}

export default chromaMasterStudioRoutes;
