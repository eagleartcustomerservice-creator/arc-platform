import type { FastifyPluginAsync } from 'fastify';
import { requireCapability } from '../auth/guard.js';
import { CAPABILITIES } from '../auth/capabilities.js';
import { execScopeStateChange } from '../admin_actions/executors/scopeStateChange.js';
import {
  prepareUnfreezeBinding,
  commitUnfreezeBinding,
  decideUnfreezeApproval,
} from '../admin_actions/executors/unfreezeBinding.js';
import { prefixedId, nowIso, sha256HexUtf8, stableJson, evidenceSha } from '../admin_actions/executors/_shared.js';
import { findRecentUnfreezeProof, PROOF_WINDOW_HOURS, ACCEPTED_PROOF_KINDS } from '../admin_actions/gates/unfreezeProofGate.js';

const adminScopeActionsRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;

  // POST /v1/admin/scope/state-change — execute a scope state change (auto-incident on prod decomm)
  fastify.post(
    '/admin/scope/state-change',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        scope_table?: string;
        scope_id?: string;
        to_state?: string;
        ticket_id?: string;
        reason?: string;
      };

      if (!body.scope_table || !body.scope_id || !body.to_state || !body.ticket_id || !body.reason) {
        return reply.code(400).send({
          ok: false,
          error: 'MISSING_FIELDS',
          reason: 'Required: scope_table, scope_id, to_state, ticket_id, reason',
        });
      }

      const actionId = prefixedId('aa');
      const canonicalJson = JSON.stringify({
        action_version: 'scope.state.change.v1',
        scope_table: body.scope_table,
        scope_id: body.scope_id,
        to_state: body.to_state,
        ticket_id: body.ticket_id,
        reason: body.reason,
      });

      const actor = (request as any).actor?.sub ?? 'system';

      try {
        const result = execScopeStateChange(db, {
          id: actionId,
          canonical_json: canonicalJson,
          actor_user_id: actor,
        });

        const { ok: _ok, ...rest } = result;
        return reply.code(result.noop ? 200 : 201).send({
          ok: true,
          action_id: actionId,
          ...rest,
        });
      } catch (err: any) {
        const code = err.code ?? 'EXECUTOR_ERROR';
        const status =
          code === 'scope.not_found' ? 404
            : code === 'scope.table.invalid' || code === 'scope.state.invalid' ||
              code === 'scope.ticket.invalid' || code === 'scope.reason.too_short' ||
              code === 'scope.id.required'
              ? 400
              : 422;

        return reply.code(status).send({
          ok: false,
          error: code,
          reason: err.message,
        });
      }
    },
  );

  // ── Governed Unfreeze: Prepare → (Approve) → Commit ──────────────────

  // POST /v1/admin/scope/unfreeze/prepare — prepare unfreeze action (may require approval)
  fastify.post(
    '/admin/scope/unfreeze/prepare',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        scope_type?: string;
        scope_id?: string;
        ticket_id?: string;
        reason?: string;
      };

      if (!body.scope_type || !body.scope_id || !body.ticket_id || !body.reason) {
        return reply.code(400).send({
          ok: false,
          error: 'MISSING_FIELDS',
          reason: 'Required: scope_type, scope_id, ticket_id, reason',
        });
      }

      const actor = (request as any).actor?.sub ?? 'system';

      try {
        const result = prepareUnfreezeBinding(db, {
          scope_type: body.scope_type,
          scope_id: body.scope_id,
          ticket_id: body.ticket_id,
          reason: body.reason,
          actor_id: actor,
        });

        return reply.code(201).send({ ok: true, ...result });
      } catch (err: any) {
        return reply.code(mapUnfreezeErrorStatus(err.code)).send({
          ok: false,
          error: err.code ?? 'PREPARE_ERROR',
          reason: err.message,
        });
      }
    },
  );

  // POST /v1/admin/scope/unfreeze/commit — commit (execute) a prepared unfreeze action
  fastify.post(
    '/admin/scope/unfreeze/commit',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as { action_id?: string };

      if (!body.action_id) {
        return reply.code(400).send({
          ok: false,
          error: 'MISSING_FIELDS',
          reason: 'Required: action_id',
        });
      }

      const actor = (request as any).actor?.sub ?? 'system';

      try {
        const result = commitUnfreezeBinding(db, {
          action_id: body.action_id,
          actor_id: actor,
        });

        if (result.approval_pending) {
          return reply.code(202).send({
            ok: false,
            error: 'APPROVAL_PENDING',
            reason: 'Action requires approval before execution',
            scope_type: result.scope_type,
            scope_id: result.scope_id,
          });
        }

        const { ok: _ok, ...rest } = result;
        return reply.code(200).send({ ok: true, ...rest });
      } catch (err: any) {
        const response: Record<string, unknown> = {
          ok: false,
          error: err.code ?? 'COMMIT_ERROR',
          reason: err.message,
        };
        // Surface structured details for proof-required gate
        if (err.code === 'binding.unfreeze.proof_required' && err.details) {
          response.details = err.details;
        }
        return reply.code(mapUnfreezeErrorStatus(err.code)).send(response);
      }
    },
  );

  // POST /v1/admin/scope/unfreeze/approve — approve or reject an unfreeze approval request
  fastify.post(
    '/admin/scope/unfreeze/approve',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        approval_request_id?: string;
        decision?: string;
      };

      if (!body.approval_request_id || !body.decision) {
        return reply.code(400).send({
          ok: false,
          error: 'MISSING_FIELDS',
          reason: 'Required: approval_request_id, decision (approved|rejected)',
        });
      }

      if (body.decision !== 'approved' && body.decision !== 'rejected') {
        return reply.code(400).send({
          ok: false,
          error: 'INVALID_DECISION',
          reason: 'decision must be "approved" or "rejected"',
        });
      }

      const actor = (request as any).actor?.sub ?? 'system';

      try {
        const result = decideUnfreezeApproval(db, {
          approval_request_id: body.approval_request_id,
          decision: body.decision,
          decided_by: actor,
        });

        const { ok: _ok, ...rest } = result;
        return reply.send({ ok: true, ...rest });
      } catch (err: any) {
        const code = err.code ?? 'APPROVAL_ERROR';
        const status =
          code === 'unfreeze.approval_not_found' ? 404
            : code === 'unfreeze.self_approve' ? 403
              : code === 'unfreeze.approval_decided' ? 409
                : 422;

        return reply.code(status).send({
          ok: false,
          error: code,
          reason: err.message,
        });
      }
    },
  );

  // GET /v1/admin/scope/unfreeze/pending — list pending unfreeze approval requests
  fastify.get(
    '/admin/scope/unfreeze/pending',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as { limit?: string };
      const limit = Math.min(Number(query.limit) || 50, 200);

      try {
        const rows = db.prepare(`
          SELECT r.id AS approval_request_id, r.action_id, r.reason, r.status, r.created_at,
                 a.canonical_json, a.actor_id, a.subject_type, a.subject_id
          FROM ops_approval_requests r
          JOIN ops_admin_actions a ON a.id = r.action_id
          WHERE r.status = 'pending'
          ORDER BY r.created_at DESC
          LIMIT ?
        `).all(limit);

        return reply.send({ ok: true, count: rows.length, pending: rows });
      } catch {
        return reply.send({ ok: true, count: 0, pending: [] });
      }
    },
  );

  // GET /v1/admin/scope/actions/:id — get action detail
  fastify.get(
    '/admin/scope/actions/:id',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      try {
        const action = db.prepare('SELECT * FROM ops_admin_actions WHERE id = ?').get(id);
        if (!action) {
          return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Action not found' });
        }

        const approvals = db.prepare(
          'SELECT * FROM ops_approval_requests WHERE action_id = ? ORDER BY created_at',
        ).all(id);

        return reply.send({ ok: true, action, approvals });
      } catch {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Action not found' });
      }
    },
  );

  // ── Freeze status query ────────────────────────────────────────────────

  // GET /v1/admin/scope/freeze-status/:scope_type/:scope_id — check freeze status
  fastify.get(
    '/admin/scope/freeze-status/:scope_type/:scope_id',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { scope_type, scope_id } = request.params as { scope_type: string; scope_id: string };

      if (scope_type !== 'printer' && scope_type !== 'queue') {
        return reply.code(400).send({ ok: false, error: 'INVALID_SCOPE_TYPE' });
      }

      const tableName = scope_type === 'printer' ? 'scope_printers' : 'scope_queues';

      try {
        const row = db.prepare(
          `SELECT id, code, state, is_frozen, frozen_reason, frozen_action_id, frozen_at, frozen_incident_id FROM ${tableName} WHERE id = ?`,
        ).get(scope_id) as Record<string, unknown> | undefined;

        if (!row) {
          return reply.code(404).send({ ok: false, error: 'NOT_FOUND' });
        }

        return reply.send({
          ok: true,
          scope_type,
          scope_id,
          code: row.code,
          state: row.state,
          is_frozen: Number(row.is_frozen ?? 0) === 1,
          frozen_reason: row.frozen_reason ?? null,
          frozen_action_id: row.frozen_action_id ?? null,
          frozen_at: row.frozen_at ?? null,
          frozen_incident_id: row.frozen_incident_id ?? null,
        });
      } catch {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND' });
      }
    },
  );

  // ── Proof Gate: status + upload ────────────────────────────────────────

  // GET /v1/admin/scope/proof-status/:scope_type/:scope_id — check unfreeze proof status
  fastify.get(
    '/admin/scope/proof-status/:scope_type/:scope_id',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { scope_type, scope_id } = request.params as { scope_type: string; scope_id: string };

      if (scope_type !== 'printer' && scope_type !== 'queue') {
        return reply.code(400).send({ ok: false, error: 'INVALID_SCOPE_TYPE' });
      }

      const tableName = scope_type === 'printer' ? 'scope_printers' : 'scope_queues';

      let incidentId: string | null = null;
      try {
        const row = db.prepare(`SELECT frozen_incident_id FROM ${tableName} WHERE id = ?`).get(scope_id) as Record<string, unknown> | undefined;
        incidentId = row?.frozen_incident_id ? String(row.frozen_incident_id) : null;
      } catch {
        // column may not exist yet
      }

      const result = findRecentUnfreezeProof(db, {
        scope_type: scope_type as 'printer' | 'queue',
        scope_id,
        incident_id: incidentId,
        window_hours: PROOF_WINDOW_HOURS,
        accepted_kinds: ACCEPTED_PROOF_KINDS,
      });

      if (result.ok) {
        return reply.send({
          ok: true,
          proof: result.proof,
          source: result.source,
          incident_id: incidentId,
          accepted_kinds: Array.from(ACCEPTED_PROOF_KINDS),
          since: null,
        });
      }

      return reply.send({
        ok: false,
        proof: null,
        source: null,
        incident_id: incidentId,
        accepted_kinds: Array.from(ACCEPTED_PROOF_KINDS),
        since: result.since,
      });
    },
  );

  // POST /v1/admin/scope/proof/upload — upload proof evidence to ops_incident_evidence
  fastify.post(
    '/admin/scope/proof/upload',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        scope_type?: string;
        scope_id?: string;
        evidence_type?: string;
        evidence_json?: unknown;
      };

      if (!body.scope_type || !body.scope_id) {
        return reply.code(400).send({ ok: false, error: 'MISSING_FIELDS', reason: 'Required: scope_type, scope_id' });
      }

      const scopeType = String(body.scope_type);
      if (scopeType !== 'printer' && scopeType !== 'queue') {
        return reply.code(400).send({ ok: false, error: 'INVALID_SCOPE_TYPE' });
      }

      const evidenceType = body.evidence_type ?? 'cms_verify_bundle';
      if (!ACCEPTED_PROOF_KINDS.has(evidenceType)) {
        return reply.code(400).send({
          ok: false,
          error: 'INVALID_EVIDENCE_TYPE',
          reason: `Accepted: ${Array.from(ACCEPTED_PROOF_KINDS).join(', ')}`,
        });
      }

      // Resolve incident_id from the frozen binding
      const tableName = scopeType === 'printer' ? 'scope_printers' : 'scope_queues';
      let incidentId: string | null = null;
      try {
        const row = db.prepare(`SELECT frozen_incident_id FROM ${tableName} WHERE id = ?`).get(body.scope_id) as Record<string, unknown> | undefined;
        incidentId = row?.frozen_incident_id ? String(row.frozen_incident_id) : null;
      } catch {
        // column may not exist yet
      }

      if (!incidentId) {
        // No incident to attach to — create one on the fly
        incidentId = prefixedId('inc');
        const actor = (request as any).actor?.sub ?? 'system';
        const ts = nowIso();
        try {
          db.prepare(`
            INSERT INTO ops_incidents
              (id, status, severity, subject_type, subject_id, title, description, created_by, created_at, updated_at)
            VALUES (?, 'open', 'medium', ?, ?, ?, ?, ?, ?, ?)
          `).run(
            incidentId,
            scopeType === 'printer' ? 'scope_printer' : 'scope_queue',
            body.scope_id,
            `Unfreeze proof upload: ${scopeType}/${body.scope_id}`,
            'Auto-created incident for unfreeze proof evidence attachment',
            actor,
            ts,
            ts,
          );

          // Link incident back to binding
          db.prepare(`UPDATE ${tableName} SET frozen_incident_id = ? WHERE id = ?`).run(incidentId, body.scope_id);
        } catch {
          // tables may not exist
        }
      }

      // Build evidence payload
      const evidencePayload = body.evidence_json ?? {
        schema: 'cortex.unfreeze.proof_bundle.v1',
        scope: { type: scopeType, id: body.scope_id },
        created_at: nowIso(),
      };

      const ev = evidenceSha(evidencePayload);
      const evidenceId = prefixedId('iev');
      const ts = nowIso();

      try {
        db.prepare(`
          INSERT INTO ops_incident_evidence
            (id, incident_id, evidence_type, evidence_json, evidence_sha256, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(evidenceId, incidentId, evidenceType, ev.json, ev.sha256, ts);
      } catch (err: any) {
        return reply.code(422).send({ ok: false, error: 'EVIDENCE_INSERT_FAILED', reason: err.message });
      }

      return reply.code(201).send({
        ok: true,
        evidence_id: evidenceId,
        incident_id: incidentId,
        evidence_type: evidenceType,
        evidence_sha256: ev.sha256,
        created_at: ts,
      });
    },
  );

  // ── Proof Gate: candidates + bundle ───────────────────────────────────

  // GET /v1/admin/scope/proof/candidates/:scope_type/:scope_id — list real proof artifacts
  fastify.get(
    '/admin/scope/proof/candidates/:scope_type/:scope_id',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { scope_type, scope_id } = request.params as { scope_type: string; scope_id: string };

      if (scope_type !== 'printer' && scope_type !== 'queue') {
        return reply.code(400).send({ ok: false, error: 'INVALID_SCOPE_TYPE' });
      }

      const tableName = scope_type === 'printer' ? 'scope_printers' : 'scope_queues';
      const kinds = Array.from(ACCEPTED_PROOF_KINDS);
      const since = new Date(Date.now() - PROOF_WINDOW_HOURS * 3600 * 1000).toISOString();
      const placeholders = kinds.map(() => '?').join(',');

      // Resolve incident_id from frozen binding
      let incidentId: string | null = null;
      try {
        const row = db.prepare(`SELECT frozen_incident_id FROM ${tableName} WHERE id = ?`).get(scope_id) as Record<string, unknown> | undefined;
        incidentId = row?.frozen_incident_id ? String(row.frozen_incident_id) : null;
      } catch { /* column may not exist */ }

      const candidates: Array<{
        evidence_id: string;
        evidence_type: string;
        evidence_sha256: string;
        created_at: string;
        source: 'incident' | 'scope';
        incident_id: string | null;
      }> = [];
      const seenIds = new Set<string>();

      // Search 1: Evidence linked to the freeze incident
      if (incidentId) {
        try {
          const rows = db.prepare(`
            SELECT id AS evidence_id, evidence_type, evidence_sha256, created_at, incident_id
            FROM ops_incident_evidence
            WHERE incident_id = ?
              AND evidence_type IN (${placeholders})
              AND created_at >= ?
            ORDER BY created_at DESC
          `).all(incidentId, ...kinds, since) as Array<Record<string, unknown>>;

          for (const r of rows) {
            const eid = String(r.evidence_id);
            if (!seenIds.has(eid)) {
              seenIds.add(eid);
              candidates.push({
                evidence_id: eid,
                evidence_type: String(r.evidence_type),
                evidence_sha256: String(r.evidence_sha256),
                created_at: String(r.created_at),
                source: 'incident',
                incident_id: incidentId,
              });
            }
          }
        } catch { /* table may not exist */ }
      }

      // Search 2: Evidence on any incident for this scope
      try {
        const scopeSubjectType = scope_type === 'printer' ? 'scope_printer' : 'scope_queue';
        const rows = db.prepare(`
          SELECT ie.id AS evidence_id, ie.evidence_type, ie.evidence_sha256, ie.created_at, ie.incident_id
          FROM ops_incident_evidence ie
          JOIN ops_incidents i ON i.id = ie.incident_id
          WHERE i.subject_type = ? AND i.subject_id = ?
            AND ie.evidence_type IN (${placeholders})
            AND ie.created_at >= ?
          ORDER BY ie.created_at DESC
        `).all(scopeSubjectType, scope_id, ...kinds, since) as Array<Record<string, unknown>>;

        for (const r of rows) {
          const eid = String(r.evidence_id);
          if (!seenIds.has(eid)) {
            seenIds.add(eid);
            candidates.push({
              evidence_id: eid,
              evidence_type: String(r.evidence_type),
              evidence_sha256: String(r.evidence_sha256),
              created_at: String(r.created_at),
              source: 'scope',
              incident_id: r.incident_id ? String(r.incident_id) : null,
            });
          }
        }
      } catch { /* tables may not exist */ }

      return reply.send({
        ok: true,
        scope_type,
        scope_id,
        incident_id: incidentId,
        accepted_kinds: kinds,
        window_hours: PROOF_WINDOW_HOURS,
        since,
        candidates,
      });
    },
  );

  // POST /v1/admin/scope/proof/bundle — create proof bundle from selected real artifacts
  fastify.post(
    '/admin/scope/proof/bundle',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        scope_type?: string;
        scope_id?: string;
        selected_evidence_ids?: string[];
        note?: string;
      };

      if (!body.scope_type || !body.scope_id) {
        return reply.code(400).send({ ok: false, error: 'MISSING_FIELDS', reason: 'Required: scope_type, scope_id, selected_evidence_ids' });
      }

      const scopeType = String(body.scope_type);
      if (scopeType !== 'printer' && scopeType !== 'queue') {
        return reply.code(400).send({ ok: false, error: 'INVALID_SCOPE_TYPE' });
      }

      const selectedIds = body.selected_evidence_ids;
      if (!Array.isArray(selectedIds) || selectedIds.length === 0) {
        return reply.code(400).send({ ok: false, error: 'NO_ARTIFACTS_SELECTED', reason: 'Select at least one proof artifact' });
      }

      const kinds = Array.from(ACCEPTED_PROOF_KINDS);
      const since = new Date(Date.now() - PROOF_WINDOW_HOURS * 3600 * 1000).toISOString();

      // Validate each selected artifact: exists, accepted kind, within freshness window
      const artifacts: Array<{
        evidence_id: string;
        evidence_type: string;
        evidence_sha256: string;
        created_at: string;
      }> = [];

      for (const eid of selectedIds) {
        let row: Record<string, unknown> | undefined;
        try {
          row = db.prepare(
            `SELECT id AS evidence_id, evidence_type, evidence_sha256, created_at FROM ops_incident_evidence WHERE id = ?`,
          ).get(eid) as Record<string, unknown> | undefined;
        } catch {
          return reply.code(422).send({ ok: false, error: 'INFRA_MISSING', reason: 'ops_incident_evidence table not found' });
        }

        if (!row) {
          return reply.code(404).send({ ok: false, error: 'ARTIFACT_NOT_FOUND', reason: `Evidence ${eid} not found`, evidence_id: eid });
        }

        const evidenceType = String(row.evidence_type);
        if (!ACCEPTED_PROOF_KINDS.has(evidenceType)) {
          return reply.code(400).send({
            ok: false,
            error: 'ARTIFACT_KIND_REJECTED',
            reason: `Evidence ${eid} type "${evidenceType}" is not an accepted proof kind`,
            evidence_id: eid,
            accepted_kinds: kinds,
          });
        }

        const createdAt = String(row.created_at);
        if (createdAt < since) {
          return reply.code(400).send({
            ok: false,
            error: 'ARTIFACT_STALE',
            reason: `Evidence ${eid} created at ${createdAt} is outside the ${PROOF_WINDOW_HOURS}h freshness window`,
            evidence_id: eid,
            since,
          });
        }

        artifacts.push({
          evidence_id: String(row.evidence_id),
          evidence_type: evidenceType,
          evidence_sha256: String(row.evidence_sha256),
          created_at: createdAt,
        });
      }

      // Resolve incident_id from frozen binding
      const tableName = scopeType === 'printer' ? 'scope_printers' : 'scope_queues';
      let incidentId: string | null = null;
      try {
        const row = db.prepare(`SELECT frozen_incident_id FROM ${tableName} WHERE id = ?`).get(body.scope_id) as Record<string, unknown> | undefined;
        incidentId = row?.frozen_incident_id ? String(row.frozen_incident_id) : null;
      } catch { /* column may not exist */ }

      if (!incidentId) {
        // Auto-create incident for proof attachment
        incidentId = prefixedId('inc');
        const actor = (request as any).actor?.sub ?? 'system';
        const ts = nowIso();
        try {
          db.prepare(`
            INSERT INTO ops_incidents
              (id, status, severity, subject_type, subject_id, title, description, created_by, created_at, updated_at)
            VALUES (?, 'open', 'medium', ?, ?, ?, ?, ?, ?, ?)
          `).run(
            incidentId,
            scopeType === 'printer' ? 'scope_printer' : 'scope_queue',
            body.scope_id,
            `Unfreeze proof bundle: ${scopeType}/${body.scope_id}`,
            'Auto-created incident for unfreeze proof bundle attachment',
            actor,
            ts,
            ts,
          );
          db.prepare(`UPDATE ${tableName} SET frozen_incident_id = ? WHERE id = ?`).run(incidentId, body.scope_id);
        } catch { /* tables may not exist */ }
      }

      // Build canonical proof bundle v2
      const ts = nowIso();
      const canonicalBundle = {
        schema: 'cortex.unfreeze.proof_bundle.v2',
        created_at: ts,
        scope: {
          type: scopeType === 'printer' ? 'scope_printer' : 'scope_queue',
          id: body.scope_id,
        },
        incident_id: incidentId,
        artifacts: artifacts.map((a) => ({
          evidence_id: a.evidence_id,
          evidence_type: a.evidence_type,
          evidence_sha256: a.evidence_sha256,
          created_at: a.created_at,
        })),
        artifact_count: artifacts.length,
        note: body.note?.trim() || null,
      };

      const ev = evidenceSha(canonicalBundle);
      const evidenceId = prefixedId('iev');

      // Determine the bundle's evidence_type as the "most specific" kind from artifacts
      // If all same kind, use that; otherwise use 'cms_verify_bundle' as the composite type
      const uniqueKinds = new Set(artifacts.map((a) => a.evidence_type));
      const bundleType = uniqueKinds.size === 1 ? artifacts[0].evidence_type : 'cms_verify_bundle';

      try {
        db.prepare(`
          INSERT INTO ops_incident_evidence
            (id, incident_id, evidence_type, evidence_json, evidence_sha256, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(evidenceId, incidentId, bundleType, ev.json, ev.sha256, ts);
      } catch (err: any) {
        return reply.code(422).send({ ok: false, error: 'EVIDENCE_INSERT_FAILED', reason: err.message });
      }

      return reply.code(201).send({
        ok: true,
        evidence_id: evidenceId,
        incident_id: incidentId,
        evidence_type: bundleType,
        evidence_sha256: ev.sha256,
        bundle_schema: 'cortex.unfreeze.proof_bundle.v2',
        artifact_count: artifacts.length,
        artifacts: artifacts.map((a) => ({
          evidence_id: a.evidence_id,
          evidence_type: a.evidence_type,
          evidence_sha256: a.evidence_sha256,
        })),
        created_at: ts,
      });
    },
  );

  // ── EFOS Test Print: create + status + finalize evidence ──────────────

  // POST /v1/admin/scope/test-print — create scope-bound EFOS test print job
  fastify.post(
    '/admin/scope/test-print',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        scope_type?: string;
        scope_id?: string;
        transport_profile_id?: string;
        note?: string;
      };

      const scopeType = String(body.scope_type ?? '');
      const scopeId = String(body.scope_id ?? '');

      if ((scopeType !== 'printer' && scopeType !== 'queue') || !scopeId) {
        return reply.code(400).send({ ok: false, error: 'INVALID_SCOPE', reason: 'Required: scope_type (printer|queue), scope_id' });
      }

      // Resolve frozen_incident_id from binding
      const tableName = scopeType === 'printer' ? 'scope_printers' : 'scope_queues';
      let frozenIncidentId: string | null = null;
      try {
        const row = db.prepare(`SELECT frozen_incident_id FROM ${tableName} WHERE id = ?`).get(scopeId) as Record<string, unknown> | undefined;
        frozenIncidentId = row?.frozen_incident_id ? String(row.frozen_incident_id) : null;
      } catch { /* column may not exist */ }

      // Resolve transport profile: explicit or active binding
      let transportProfileId = body.transport_profile_id ? String(body.transport_profile_id) : null;
      if (!transportProfileId) {
        try {
          // Look up active transport profile for the scope's printer
          const printerId = scopeType === 'printer' ? scopeId : null;
          let resolvedPrinterId = printerId;

          if (!resolvedPrinterId && scopeType === 'queue') {
            const q = db.prepare(`SELECT bound_printer_id FROM scope_queues WHERE id = ?`).get(scopeId) as { bound_printer_id: string } | undefined;
            resolvedPrinterId = q?.bound_printer_id ?? null;
          }

          if (resolvedPrinterId) {
            // Find active transport profile via scope_printers → printer model → active profile
            const tp = db.prepare(`
              SELECT transport_profile_id FROM efos_transport_profiles
              WHERE status = 'active'
              ORDER BY created_at DESC LIMIT 1
            `).get() as { transport_profile_id: string } | undefined;
            transportProfileId = tp?.transport_profile_id ?? null;
          }
        } catch { /* tables may not exist */ }
      }

      const actor = (request as any).actor?.sub ?? 'system';
      const ts = nowIso();
      const jobId = prefixedId('tpj');

      // Insert test print job into efos_print_jobs with test_print kind
      try {
        db.prepare(`
          INSERT INTO efos_print_jobs
            (job_id, input_sha256, job_spec_hash, dpi_x, dpi_y, width_px, height_px, tile_size,
             screening_version, engine_build_id, status,
             transport_profile_id, source_file_path,
             job_kind, scope_type, scope_id, frozen_incident_id,
             title, created_by, created_at, updated_at)
          VALUES
            (?, 'test_target', 'test_print_spec', 360, 360, 1, 1, 512,
             'error_diffusion_v1', 'efos-test-print', 'queued',
             ?, 'builtin://test-target',
             'test_print', ?, ?, ?,
             ?, ?, ?, ?)
        `).run(
          jobId,
          transportProfileId,
          scopeType, scopeId, frozenIncidentId,
          `Test print: ${scopeType}/${scopeId}${body.note ? ' — ' + body.note : ''}`,
          actor, ts, ts,
        );
      } catch (err: any) {
        return reply.code(422).send({ ok: false, error: 'JOB_CREATE_FAILED', reason: err.message });
      }

      return reply.code(201).send({
        ok: true,
        job_id: jobId,
        scope_type: scopeType,
        scope_id: scopeId,
        frozen_incident_id: frozenIncidentId,
        status: 'queued',
      });
    },
  );

  // GET /v1/admin/scope/test-print/:job_id — get test print job status
  fastify.get(
    '/admin/scope/test-print/:job_id',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { job_id } = request.params as { job_id: string };

      try {
        const job = db.prepare(`
          SELECT job_id, status, job_kind, scope_type, scope_id, frozen_incident_id,
                 transport_profile_id, title, error_code, error_message,
                 created_by, created_at, updated_at, finished_at
          FROM efos_print_jobs
          WHERE job_id = ? AND job_kind = 'test_print'
        `).get(job_id) as Record<string, unknown> | undefined;

        if (!job) {
          return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Test print job not found' });
        }

        return reply.send({ ok: true, job });
      } catch {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Test print job not found' });
      }
    },
  );

  // POST /v1/admin/scope/test-print/:job_id/finalize — finalize test print + write evidence
  // Called by EFOS worker after successful render→preflight→spool, or manually by operator
  fastify.post(
    '/admin/scope/test-print/:job_id/finalize',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const { job_id } = request.params as { job_id: string };
      const body = (request.body ?? {}) as {
        raster_sha256?: string;
        pdf_sha256?: string;
        lp_args_sha256?: string;
        print_manifest_sha256?: string;
      };

      // Load job
      let job: Record<string, unknown> | undefined;
      try {
        job = db.prepare(`
          SELECT * FROM efos_print_jobs WHERE job_id = ? AND job_kind = 'test_print'
        `).get(job_id) as Record<string, unknown> | undefined;
      } catch {
        return reply.code(422).send({ ok: false, error: 'INFRA_MISSING' });
      }

      if (!job) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Test print job not found' });
      }

      const jobStatus = String(job.status);
      if (jobStatus === 'completed' || jobStatus === 'failed' || jobStatus === 'canceled') {
        return reply.code(409).send({ ok: false, error: 'ALREADY_FINALIZED', reason: `Job is already ${jobStatus}` });
      }

      const scopeType = String(job.scope_type ?? '');
      const scopeId = String(job.scope_id ?? '');
      const frozenIncidentId = job.frozen_incident_id ? String(job.frozen_incident_id) : null;
      const ts = nowIso();

      // Mark job completed
      db.prepare(`
        UPDATE efos_print_jobs SET status = 'completed', finished_at = ?, updated_at = ? WHERE job_id = ?
      `).run(ts, ts, job_id);

      // Build TestPrintManifest evidence
      const manifest = {
        schema: 'efos.test_print_manifest.v1',
        job_id,
        scope: {
          type: scopeType === 'printer' ? 'scope_printer' : 'scope_queue',
          id: scopeId,
        },
        transport_profile_id: job.transport_profile_id ?? null,
        raster_sha256: body.raster_sha256 ?? null,
        pdf_sha256: body.pdf_sha256 ?? null,
        lp_args_sha256: body.lp_args_sha256 ?? null,
        print_manifest_sha256: body.print_manifest_sha256 ?? null,
        finalized_at: ts,
      };

      const ev = evidenceSha(manifest);
      const evidenceId = prefixedId('iev');

      // Resolve or create incident for evidence attachment
      let incidentId = frozenIncidentId;

      if (!incidentId) {
        // Auto-create incident
        incidentId = prefixedId('inc');
        const actor = (request as any).actor?.sub ?? 'system';
        try {
          db.prepare(`
            INSERT INTO ops_incidents
              (id, status, severity, subject_type, subject_id, title, description, created_by, created_at, updated_at)
            VALUES (?, 'open', 'medium', ?, ?, ?, ?, ?, ?, ?)
          `).run(
            incidentId,
            scopeType === 'printer' ? 'scope_printer' : 'scope_queue',
            scopeId,
            `EFOS test print completed: ${scopeType}/${scopeId}`,
            `Auto-created incident for test print evidence (job: ${job_id})`,
            actor, ts, ts,
          );

          // Link incident back to binding if scope exists
          const tableName = scopeType === 'printer' ? 'scope_printers' : 'scope_queues';
          db.prepare(`UPDATE ${tableName} SET frozen_incident_id = ? WHERE id = ? AND frozen_incident_id IS NULL`).run(incidentId, scopeId);
        } catch { /* tables may not exist */ }
      }

      // Write evidence to ops_incident_evidence
      try {
        db.prepare(`
          INSERT INTO ops_incident_evidence
            (id, incident_id, evidence_type, evidence_json, evidence_sha256, created_at)
          VALUES (?, ?, 'efos_test_print_manifest', ?, ?, ?)
        `).run(evidenceId, incidentId, ev.json, ev.sha256, ts);
      } catch (err: any) {
        return reply.code(422).send({ ok: false, error: 'EVIDENCE_INSERT_FAILED', reason: err.message });
      }

      return reply.code(201).send({
        ok: true,
        job_id,
        evidence_id: evidenceId,
        incident_id: incidentId,
        evidence_type: 'efos_test_print_manifest',
        evidence_sha256: ev.sha256,
        finalized_at: ts,
      });
    },
  );

  // ── Incidents & Audit ──────────────────────────────────────────────────

  // GET /v1/admin/scope/incidents — list operational incidents
  fastify.get(
    '/admin/scope/incidents',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as { status?: string; limit?: string };
      const status = query.status ?? 'open';
      const limit = Math.min(Number(query.limit) || 50, 200);

      try {
        const rows = db.prepare(`
          SELECT * FROM ops_incidents
          WHERE status = ?
          ORDER BY created_at DESC
          LIMIT ?
        `).all(status, limit);

        return reply.send({ ok: true, incidents: rows });
      } catch {
        return reply.send({ ok: true, incidents: [] });
      }
    },
  );

  // GET /v1/admin/scope/incidents/:id — incident detail with evidence
  fastify.get(
    '/admin/scope/incidents/:id',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      try {
        const incident = db.prepare('SELECT * FROM ops_incidents WHERE id = ?').get(id);
        if (!incident) {
          return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Incident not found' });
        }

        const evidence = db.prepare(
          'SELECT * FROM ops_incident_evidence WHERE incident_id = ? ORDER BY created_at',
        ).all(id);

        return reply.send({ ok: true, incident, evidence });
      } catch {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Incident not found' });
      }
    },
  );

  // GET /v1/admin/scope/state-changes — audit log
  fastify.get(
    '/admin/scope/state-changes',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as { scope_table?: string; scope_id?: string; limit?: string };
      const limit = Math.min(Number(query.limit) || 50, 200);

      try {
        let sql = 'SELECT * FROM scope_state_changes';
        const params: unknown[] = [];

        if (query.scope_table && query.scope_id) {
          sql += ' WHERE scope_table = ? AND scope_id = ?';
          params.push(query.scope_table, query.scope_id);
        } else if (query.scope_table) {
          sql += ' WHERE scope_table = ?';
          params.push(query.scope_table);
        }

        sql += ' ORDER BY created_at DESC LIMIT ?';
        params.push(limit);

        const rows = db.prepare(sql).all(...params);
        return reply.send({ ok: true, changes: rows });
      } catch {
        return reply.send({ ok: true, changes: [] });
      }
    },
  );
};

function mapUnfreezeErrorStatus(code: string | undefined): number {
  switch (code) {
    case 'unfreeze.not_found':
    case 'unfreeze.action_not_found':
      return 404;
    case 'unfreeze.scope_type.invalid':
    case 'unfreeze.scope_id.required':
    case 'unfreeze.ticket.invalid':
    case 'unfreeze.reason.too_short':
      return 400;
    case 'unfreeze.not_frozen':
      return 409;
    case 'unfreeze.already_executed':
    case 'unfreeze.rejected':
      return 409;
    case 'unfreeze.expired':
      return 410;
    case 'binding.unfreeze.proof_required':
      return 403;
    default:
      return 422;
  }
}

export default adminScopeActionsRoutes;
