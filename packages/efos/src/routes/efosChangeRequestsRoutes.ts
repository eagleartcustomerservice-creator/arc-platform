/**
 * EFOS Change Requests v1 — Route Handlers
 *
 * Policy-gated Change Request workflow.
 * Only approved CRs can be applied; every transition is logged to the
 * Ops Ledger (global hash chain) and the CR event log.
 *
 * Routes (all under /v1 prefix from server.ts):
 *
 *   GET  /efos/change-requests
 *     → List CRs (filter: status, limit).
 *
 *   GET  /efos/change-requests/:id
 *     → Full CR detail including proposed_change_json + event log.
 *
 *   POST /efos/change-requests
 *     → Propose a new CR. Validates against guardrails. Optionally links to
 *       a recommendation (auto-accepts it).
 *
 *   POST /efos/change-requests/:id/approve
 *     → Approve a proposed CR (proposed → approved).
 *
 *   POST /efos/change-requests/:id/apply
 *     → Apply an approved CR. Runs bounded patch executor against the active
 *       policy bundle and records the new version + hash.
 *
 *   POST /efos/change-requests/:id/reject
 *     → Reject a proposed or approved CR (→ rejected).
 *
 *   POST /efos/change-requests/:id/cancel
 *     → Cancel a proposed or approved CR (→ cancelled).
 */

import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { canonicalStringify, sha256Hex } from '../lib/canonical_json.js';
import {
  validateChangeRequestAgainstGuardrails,
  applyPatch,
  type JsonPatchOp,
} from '../lib/policy_gate.js';
import { appendOpsLedgerEvent } from '../lib/opsLedger.js';

function nowIso(): string {
  return new Date().toISOString();
}

export default async function efosChangeRequestsRoutes(
  app: FastifyInstance,
): Promise<void> {
  const db = () => (app as any).db;

  // ── GET /efos/change-requests ──────────────────────────────────────────────
  app.get(
    '/efos/change-requests',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const q = req.query as Record<string, string>;
      const status = (q.status ?? 'proposed').toString();
      const limit = Math.min(Number(q.limit ?? 50), 200);
      const offset = Math.max(Number(q.offset ?? 0), 0);

      const rows = db()
        .prepare(
          `SELECT change_request_id, recommendation_id, kind, status,
                  title, rationale, proposed_change_hash,
                  policy_snapshot_version, policy_snapshot_hash,
                  proposed_by, approved_by, applied_by,
                  proposed_at, approved_at, applied_at,
                  rejected_at, reject_reason
           FROM efos_change_requests
           WHERE status = ?
           ORDER BY proposed_at DESC
           LIMIT ? OFFSET ?`,
        )
        .all(status, limit, offset);

      return reply.send({ ok: true, rows });
    },
  );

  // ── GET /efos/change-requests/:id ─────────────────────────────────────────
  app.get(
    '/efos/change-requests/:id',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id } = req.params as { id: string };

      const cr = db()
        .prepare(
          `SELECT * FROM efos_change_requests WHERE change_request_id = ?`,
        )
        .get(id) as Record<string, unknown> | undefined;

      if (!cr) {
        return reply.code(404).send({
          ok: false,
          error: { code: 'not_found', message: 'Change request not found.' },
        });
      }

      const events = db()
        .prepare(
          `SELECT event_id, kind, actor, details_json, created_at
           FROM efos_change_request_events
           WHERE change_request_id = ?
           ORDER BY created_at ASC`,
        )
        .all(id);

      return reply.send({ ok: true, change_request: cr, events });
    },
  );

  // ── POST /efos/change-requests ────────────────────────────────────────────
  app.post(
    '/efos/change-requests',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const body = (req.body as Record<string, unknown>) ?? {};
      const t = nowIso();

      const change_request_id = `cr_${randomUUID()}`;
      const recommendation_id = body.recommendation_id
        ? String(body.recommendation_id)
        : null;

      const kind = String(body.kind ?? 'policy_bundle_update');
      const title =
        String(body.title ?? '').trim() || `Change Request: ${kind}`;
      const rationale = String(body.rationale ?? '').trim() || '—';

      // Accept either `proposed_change` or `proposed_change_json`
      const proposed =
        (body.proposed_change as Record<string, unknown> | null) ??
        (body.proposed_change_json as Record<string, unknown> | null);

      if (!proposed) {
        return reply.code(422).send({
          ok: false,
          error: { code: 'validation', message: 'Missing proposed_change.' },
        });
      }

      // Guardrail validation (hard boundary)
      const gate = validateChangeRequestAgainstGuardrails(proposed);
      if (!gate.ok) {
        return reply.code(409).send({
          ok: false,
          error: { code: gate.code, message: gate.message },
        });
      }

      const proposed_change_json = canonicalStringify(proposed);
      const proposed_change_hash = sha256Hex(proposed_change_json);

      const policy_snapshot_version =
        body.policy_snapshot_version != null
          ? Number(body.policy_snapshot_version)
          : null;
      const policy_snapshot_hash = body.policy_snapshot_hash
        ? String(body.policy_snapshot_hash)
        : null;
      const proposed_by = String(body.proposed_by ?? 'system');

      const tx = db().transaction(() => {
        db()
          .prepare(
            `INSERT INTO efos_change_requests
               (change_request_id, recommendation_id, kind, status,
                title, rationale, proposed_change_json, proposed_change_hash,
                policy_snapshot_version, policy_snapshot_hash,
                proposed_by, proposed_at)
             VALUES (?, ?, ?, 'proposed', ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            change_request_id,
            recommendation_id,
            kind,
            title,
            rationale,
            proposed_change_json,
            proposed_change_hash,
            policy_snapshot_version,
            policy_snapshot_hash,
            proposed_by,
            t,
          );

        db()
          .prepare(
            `INSERT INTO efos_change_request_events
               (event_id, change_request_id, kind, actor, details_json, created_at)
             VALUES (?, ?, 'proposed', ?, ?, ?)`,
          )
          .run(
            `crev_${randomUUID()}`,
            change_request_id,
            proposed_by,
            JSON.stringify({ proposed_change_hash }),
            t,
          );

        appendOpsLedgerEvent(db(), {
          kind: 'change_request.proposed',
          ref_type: 'change_request',
          ref_id: change_request_id,
          incident: null,
          source: {
            endpoint: '/v1/efos/change-requests',
            actor: proposed_by,
          },
        });

        // Auto-accept the linked recommendation
        if (recommendation_id) {
          db()
            .prepare(
              `UPDATE efos_recommendations
               SET status = 'accepted', updated_at = ?
               WHERE recommendation_id = ? AND status = 'open'`,
            )
            .run(t, recommendation_id);
        }
      });

      tx();

      return reply.code(201).send({
        ok: true,
        change_request_id,
        proposed_change_hash,
      });
    },
  );

  // ── POST /efos/change-requests/:id/approve ────────────────────────────────
  app.post(
    '/efos/change-requests/:id/approve',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id } = req.params as { id: string };
      const body = (req.body as Record<string, unknown>) ?? {};
      const actor = String(body.actor ?? 'user:admin');
      const t = nowIso();

      const cr = db()
        .prepare(
          `SELECT change_request_id, status FROM efos_change_requests
           WHERE change_request_id = ?`,
        )
        .get(id) as { change_request_id: string; status: string } | undefined;

      if (!cr) {
        return reply.code(404).send({
          ok: false,
          error: { code: 'not_found', message: 'Change request not found.' },
        });
      }

      if (cr.status !== 'proposed') {
        return reply.code(409).send({
          ok: false,
          error: {
            code: 'cr.bad_state',
            message: `Cannot approve from status "${cr.status}". Expected "proposed".`,
          },
        });
      }

      const tx = db().transaction(() => {
        db()
          .prepare(
            `UPDATE efos_change_requests
             SET status = 'approved', approved_by = ?, approved_at = ?
             WHERE change_request_id = ?`,
          )
          .run(actor, t, id);

        db()
          .prepare(
            `INSERT INTO efos_change_request_events
               (event_id, change_request_id, kind, actor, details_json, created_at)
             VALUES (?, ?, 'approved', ?, ?, ?)`,
          )
          .run(
            `crev_${randomUUID()}`,
            id,
            actor,
            JSON.stringify({}),
            t,
          );

        appendOpsLedgerEvent(db(), {
          kind: 'change_request.approved',
          ref_type: 'change_request',
          ref_id: id,
          incident: null,
          source: {
            endpoint: `/v1/efos/change-requests/${id}/approve`,
            actor,
          },
        });
      });

      tx();
      return reply.send({ ok: true });
    },
  );

  // ── POST /efos/change-requests/:id/apply ─────────────────────────────────
  app.post(
    '/efos/change-requests/:id/apply',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id } = req.params as { id: string };
      const body = (req.body as Record<string, unknown>) ?? {};
      const actor = String(body.actor ?? 'user:admin');
      const t = nowIso();

      const cr = db()
        .prepare(
          `SELECT * FROM efos_change_requests WHERE change_request_id = ?`,
        )
        .get(id) as
        | {
            change_request_id: string;
            status: string;
            proposed_change_json: string;
          }
        | undefined;

      if (!cr) {
        return reply.code(404).send({
          ok: false,
          error: { code: 'not_found', message: 'Change request not found.' },
        });
      }

      if (cr.status !== 'approved') {
        return reply.code(409).send({
          ok: false,
          error: {
            code: 'cr.bad_state',
            message: `Cannot apply from status "${cr.status}". Expected "approved".`,
          },
        });
      }

      const proposed = JSON.parse(
        cr.proposed_change_json,
      ) as Record<string, unknown>;

      // Defense-in-depth: re-validate at apply time
      const gate = validateChangeRequestAgainstGuardrails(proposed);
      if (!gate.ok) {
        return reply.code(409).send({
          ok: false,
          error: { code: gate.code, message: gate.message },
        });
      }

      // Load active policy bundle
      const pb = db()
        .prepare(
          `SELECT bundle_id, bundle_json, version
           FROM efos_policy_bundles
           WHERE bundle_id = 'active' LIMIT 1`,
        )
        .get() as
        | { bundle_id: string; bundle_json: string; version: number }
        | undefined;

      if (!pb) {
        return reply.code(500).send({
          ok: false,
          error: {
            code: 'policy.missing',
            message:
              'Active policy bundle missing. Ensure migration 188 has run.',
          },
        });
      }

      const policy = JSON.parse(pb.bundle_json) as Record<string, unknown>;

      // Apply bounded patch
      const patch = (proposed.patch as JsonPatchOp[]) ?? [];
      applyPatch(policy, patch);

      const new_json = JSON.stringify(policy);
      const new_hash = sha256Hex(new_json);
      const new_version = Number(pb.version ?? 0) + 1;
      const prev_hash = sha256Hex(pb.bundle_json);

      const tx = db().transaction(() => {
        db()
          .prepare(
            `UPDATE efos_policy_bundles
             SET bundle_json = ?, bundle_hash = ?, version = ?,
                 source_cr_id = ?, parent_hash = ?, updated_at = ?
             WHERE bundle_id = 'active'`,
          )
          .run(new_json, new_hash, new_version, id, prev_hash, t);

        db()
          .prepare(
            `UPDATE efos_change_requests
             SET status = 'applied', applied_by = ?, applied_at = ?,
                 policy_snapshot_version = ?, policy_snapshot_hash = ?
             WHERE change_request_id = ?`,
          )
          .run(actor, t, new_version, new_hash, id);

        db()
          .prepare(
            `INSERT INTO efos_change_request_events
               (event_id, change_request_id, kind, actor, details_json, created_at)
             VALUES (?, ?, 'applied', ?, ?, ?)`,
          )
          .run(
            `crev_${randomUUID()}`,
            id,
            actor,
            JSON.stringify({
              new_policy_version: new_version,
              new_policy_hash: new_hash,
            }),
            t,
          );

        appendOpsLedgerEvent(db(), {
          kind: 'change_request.applied',
          ref_type: 'change_request',
          ref_id: id,
          incident: null,
          source: {
            endpoint: `/v1/efos/change-requests/${id}/apply`,
            actor,
          },
        });
      });

      tx();

      return reply.send({
        ok: true,
        policy_version: new_version,
        policy_hash: new_hash,
      });
    },
  );

  // ── POST /efos/change-requests/:id/reject ────────────────────────────────
  app.post(
    '/efos/change-requests/:id/reject',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id } = req.params as { id: string };
      const body = (req.body as Record<string, unknown>) ?? {};
      const actor = String(body.actor ?? 'user:admin');
      const reject_reason = body.reason ? String(body.reason) : null;
      const t = nowIso();

      const cr = db()
        .prepare(
          `SELECT status FROM efos_change_requests WHERE change_request_id = ?`,
        )
        .get(id) as { status: string } | undefined;

      if (!cr) {
        return reply.code(404).send({
          ok: false,
          error: { code: 'not_found', message: 'Change request not found.' },
        });
      }

      if (!['proposed', 'approved'].includes(cr.status)) {
        return reply.code(409).send({
          ok: false,
          error: {
            code: 'cr.bad_state',
            message: `Cannot reject from status "${cr.status}".`,
          },
        });
      }

      const tx = db().transaction(() => {
        db()
          .prepare(
            `UPDATE efos_change_requests
             SET status = 'rejected', rejected_at = ?, reject_reason = ?
             WHERE change_request_id = ?`,
          )
          .run(t, reject_reason, id);

        db()
          .prepare(
            `INSERT INTO efos_change_request_events
               (event_id, change_request_id, kind, actor, details_json, created_at)
             VALUES (?, ?, 'rejected', ?, ?, ?)`,
          )
          .run(
            `crev_${randomUUID()}`,
            id,
            actor,
            JSON.stringify({ reason: reject_reason }),
            t,
          );

        appendOpsLedgerEvent(db(), {
          kind: 'change_request.rejected',
          ref_type: 'change_request',
          ref_id: id,
          incident: null,
          source: {
            endpoint: `/v1/efos/change-requests/${id}/reject`,
            actor,
          },
        });
      });

      tx();
      return reply.send({ ok: true });
    },
  );

  // ── POST /efos/change-requests/:id/cancel ────────────────────────────────
  app.post(
    '/efos/change-requests/:id/cancel',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id } = req.params as { id: string };
      const body = (req.body as Record<string, unknown>) ?? {};
      const actor = String(body.actor ?? 'user:admin');
      const t = nowIso();

      const cr = db()
        .prepare(
          `SELECT status FROM efos_change_requests WHERE change_request_id = ?`,
        )
        .get(id) as { status: string } | undefined;

      if (!cr) {
        return reply.code(404).send({
          ok: false,
          error: { code: 'not_found', message: 'Change request not found.' },
        });
      }

      if (!['proposed', 'approved'].includes(cr.status)) {
        return reply.code(409).send({
          ok: false,
          error: {
            code: 'cr.bad_state',
            message: `Cannot cancel from status "${cr.status}".`,
          },
        });
      }

      const tx = db().transaction(() => {
        db()
          .prepare(
            `UPDATE efos_change_requests
             SET status = 'cancelled'
             WHERE change_request_id = ?`,
          )
          .run(id);

        db()
          .prepare(
            `INSERT INTO efos_change_request_events
               (event_id, change_request_id, kind, actor, details_json, created_at)
             VALUES (?, ?, 'cancelled', ?, ?, ?)`,
          )
          .run(
            `crev_${randomUUID()}`,
            id,
            actor,
            JSON.stringify({}),
            t,
          );

        appendOpsLedgerEvent(db(), {
          kind: 'change_request.cancelled',
          ref_type: 'change_request',
          ref_id: id,
          incident: null,
          source: {
            endpoint: `/v1/efos/change-requests/${id}/cancel`,
            actor,
          },
        });
      });

      tx();
      return reply.send({ ok: true });
    },
  );
}
