/**
 * EFOS Recommendations v1 — Route Handlers
 *
 * Advisory-first: AI, rules engine, or operators create recommendation objects.
 * Only a gated Change Request can change EFOS behavior.
 *
 * Routes (all under /v1 prefix from server.ts):
 *
 *   GET  /efos/recommendations
 *     → List recommendations (filter: status, kind, limit).
 *
 *   POST /efos/recommendations
 *     → Create a new recommendation (AI/rules/operator).
 *
 *   GET  /efos/recommendations/counts
 *     → Actionable / runbook / total counts.
 *
 *   GET  /efos/recommendations/:id
 *     → Single recommendation detail (including full JSON payloads).
 *
 *   POST /efos/recommendations/:id/dismiss
 *     → Mark recommendation dismissed (operator action).
 *
 *   POST /efos/recommendations/:id/accept
 *     → Mark recommendation accepted without creating a CR yet.
 *
 *   POST /efos/recommendations/:id/attest
 *     → Emit a forensic attestation snapshot of the recommendation.
 *
 *   GET  /efos/recommendations/:id/attestations
 *     → List attestations for a recommendation.
 *
 *   GET  /efos/recommendations/:id/attestations/:attestation_id/verify
 *     → Recompute and verify an attestation against live data.
 *
 *   POST /efos/recommendations/attestations/verify-bulk
 *     → Verify up to 200 attestations in one request.
 *     → Returns per-item matches + expected/stored hashes.
 *     → Mismatches are logged as immutability_breach ops-ledger events.
 */

import { randomUUID } from 'node:crypto';
import Ajv from 'ajv';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { canonicalStringify, sha256Hex } from '../lib/canonical_json.js';
import { appendOpsLedgerEvent } from '../lib/opsLedger.js';
import {
  buildRecommendationAttestationEnvelope,
  newAttestationId,
} from '../lib/recommendation_attestation.js';
import { validateChangeRequestAgainstGuardrails } from '../lib/policy_gate.js';
import {
  validateRecommendationWriterV1,
  toFieldErrors,
} from '../lib/validate_recommendation_writer_v1.js';
import {
  VerifyBulkSchema,
  VerifyBulkSchemaId,
} from '../schemas/verify_bulk.schema.js';
import { raiseIncidentIfNeeded } from '../lib/incidents_raise.js';
import { insertRecVerification } from '../lib/recommendation_verification_write.js';
import {
  createCriticalTailAnchor,
  type CriticalTailAnchorResult,
} from '../lib/tail_anchor_critical.js';
import { renderExplorerTxUrl } from '../lib/explorer.js';
import { requireCapability } from '@arc/shared/auth/guard';
import { CAPABILITIES } from '@arc/shared/auth/capabilities';

// Compile verify-bulk schema once at module load.
const _ajvBulk = new Ajv({ allErrors: true, strict: false });
_ajvBulk.addSchema(VerifyBulkSchema, VerifyBulkSchemaId);
const _validateBulk = _ajvBulk.getSchema(VerifyBulkSchemaId)!;

function nowIso(): string {
  return new Date().toISOString();
}


export default async function efosRecommendationsRoutes(
  app: FastifyInstance,
): Promise<void> {
  const db = () => (app as any).db;

  // ── GET /efos/recommendations ──────────────────────────────────────────────
  app.get(
    '/efos/recommendations',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_ADVISORY_READ)] },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const q = req.query as Record<string, string>;
      const status = (q.status ?? 'open').toString();
      const kind = q.kind ? q.kind.toString() : null;
      const limit = Math.min(Number(q.limit ?? 50), 200);
      const offset = Math.max(Number(q.offset ?? 0), 0);
      const actionableOnly = (q.actionable_only ?? 'false').toString() === 'true';
      // Push actionable_only filter into SQL — O(1) index seek on
      // idx_recs_status_actionable_created instead of JS post-filter.
      const andActionable = actionableOnly ? ' AND r.has_proposed_change = 1' : '';

      type RecRow = {
        recommendation_id: string;
        kind: string;
        status: string;
        severity: string;
        confidence: number;
        title: string;
        summary: string;
        source: string;
        model_name: string | null;
        dedupe_key: string | null;
        has_proposed_change: number; // SQLite INTEGER 0/1
        created_at: string;
        updated_at: string;
        // Latest attestation (NULL when none exist yet)
        latest_attestation_id: string | null;
        latest_payload_sha256: string | null;
        latest_attested_at: string | null;
        // Latest verification (NULL when never verified)
        latest_verify_matches: number | null;  // 1=pass, 0=mismatch, null=unverified
        latest_verified_at: string | null;
        latest_mismatch_incident_id: string | null;
        // Latest critical anchor job (NULL when no mismatch has ever been anchored).
        // Joined via ref_kind='incident' on the incident raised at mismatch time.
        anchor_job_id: string | null;
        anchor_job_status: string | null;     // prepared|submitted|confirmed|failed
        anchor_chain_id: string | null;        // chain_key, e.g. "polygon:mainnet"
        anchor_commitment_hash: string | null;
        anchor_tx_hash: string | null;
        anchor_calldata_json: string | null;   // only non-null when status=prepared
        anchor_explorer_tx_url_template: string | null;  // from chain registry
      };

      // LEFT JOINs pull the most recent attestation, verification, and critical
      // anchor per recommendation using correlated MAX subqueries — safe for SQLite.
      const baseSelect = `
        SELECT
          r.recommendation_id, r.kind, r.status, r.severity, r.confidence,
          r.title, r.summary, r.source, r.model_name, r.dedupe_key,
          r.has_proposed_change,
          r.created_at, r.updated_at,
          a.attestation_id  AS latest_attestation_id,
          a.payload_sha256  AS latest_payload_sha256,
          a.created_at      AS latest_attested_at,
          v.matches         AS latest_verify_matches,
          v.verified_at     AS latest_verified_at,
          v.incident_id     AS latest_mismatch_incident_id,
          aj.id             AS anchor_job_id,
          aj.status         AS anchor_job_status,
          aj.chain_key      AS anchor_chain_id,
          aj.commitment_sha256 AS anchor_commitment_hash,
          aj.tx_hash        AS anchor_tx_hash,
          CASE WHEN aj.status = 'prepared' THEN aj.calldata_hex ELSE NULL END AS anchor_calldata_json,
          cnr.explorer_tx_url_template AS anchor_explorer_tx_url_template
        FROM efos_recommendations r
        LEFT JOIN efos_recommendation_attestations a
          ON  a.recommendation_id = r.recommendation_id
          AND a.created_at = (
            SELECT MAX(created_at)
            FROM   efos_recommendation_attestations
            WHERE  recommendation_id = r.recommendation_id
          )
        LEFT JOIN efos_recommendation_attestation_verifications v
          ON  v.recommendation_id = r.recommendation_id
          AND v.verified_at = (
            SELECT MAX(verified_at)
            FROM   efos_recommendation_attestation_verifications
            WHERE  recommendation_id = r.recommendation_id
          )
        LEFT JOIN efos_anchor_jobs aj
          ON  aj.ref_kind = 'incident'
          AND aj.ref_id   = v.incident_id
          AND v.incident_id IS NOT NULL
          AND aj.created_at = (
            SELECT MAX(created_at)
            FROM   efos_anchor_jobs
            WHERE  ref_kind = 'incident' AND ref_id = v.incident_id
          )
        LEFT JOIN efos_chain_network_registry cnr
          ON  aj.chain_key IS NOT NULL
          AND cnr.chain   = substr(aj.chain_key, 1, instr(aj.chain_key, ':') - 1)
          AND cnr.network = substr(aj.chain_key, instr(aj.chain_key, ':') + 1)
          AND cnr.is_enabled = 1
      `;

      let rows: RecRow[];
      if (kind) {
        rows = db()
          .prepare(
            `${baseSelect}
             WHERE r.status = ? AND r.kind = ?${andActionable}
             ORDER BY r.created_at DESC
             LIMIT ? OFFSET ?`,
          )
          .all(status, kind, limit, offset) as RecRow[];
      } else {
        rows = db()
          .prepare(
            `${baseSelect}
             WHERE r.status = ?${andActionable}
             ORDER BY r.created_at DESC
             LIMIT ? OFFSET ?`,
          )
          .all(status, limit, offset) as RecRow[];
      }

      // Normalise SQLite INTEGER 0/1 to boolean for API consumers.
      // Compute anchor_tx_href from explorer template + tx_hash (server-side
      // so the UI doesn't need to store/format templates).
      return reply.send({
        ok: true,
        rows: rows.map((r) => {
          const { anchor_explorer_tx_url_template, ...rest } = r;
          return {
            ...rest,
            has_proposed_change: r.has_proposed_change === 1,
            latest_verify_matches: r.latest_verify_matches === null ? null : r.latest_verify_matches === 1,
            anchor_tx_href:
              r.anchor_tx_hash && anchor_explorer_tx_url_template
                ? renderExplorerTxUrl(anchor_explorer_tx_url_template, r.anchor_tx_hash)
                : null,
          };
        }),
      });
    },
  );

  // ── GET /efos/recommendations/counts ──────────────────────────────────────
  //
  // Returns actionable / runbook / total counts for the given status+kind filter.
  // Uses SQLite JSON1 json_extract when available; falls back to JS scan.
  app.get(
    '/efos/recommendations/counts',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_ADVISORY_READ)] },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const q = req.query as Record<string, string>;
      const status = (q.status ?? 'open').toString();
      const kind = q.kind ? q.kind.toString() : null;

      // Pure column query — O(1) index seeks on idx_recs_status_actionable_created.
      // No JSON1 probing, no JS scan fallback needed after migration 189.
      const where = kind
        ? 'WHERE status = ? AND kind = ?'
        : 'WHERE status = ?';
      const args: unknown[] = kind ? [status, kind] : [status];

      const totalRow = db()
        .prepare(`SELECT COUNT(*) AS n FROM efos_recommendations ${where}`)
        .get(...args) as { n: number } | undefined;

      const actionableRow = db()
        .prepare(
          `SELECT COUNT(*) AS n FROM efos_recommendations
           ${where} AND has_proposed_change = 1`,
        )
        .get(...args) as { n: number } | undefined;

      const open_total = Number(totalRow?.n ?? 0);
      const open_actionable = Number(actionableRow?.n ?? 0);

      return reply.send({
        ok: true, status, kind,
        open_total,
        open_actionable,
        open_runbook: open_total - open_actionable,
        method: 'column',
      });
    },
  );

  // ── GET /efos/recommendations/:id ─────────────────────────────────────────
  app.get(
    '/efos/recommendations/:id',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_ADVISORY_READ)] },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id } = req.params as { id: string };

      const row = db()
        .prepare(
          `SELECT * FROM efos_recommendations WHERE recommendation_id = ?`,
        )
        .get(id) as Record<string, unknown> | undefined;

      if (!row) {
        return reply.code(404).send({
          ok: false,
          error: { code: 'not_found.recommendation', message: 'Recommendation not found.' },
        });
      }

      // Parse JSON blob fields for client convenience
      let recommendation_obj: unknown = null;
      let evidence_obj: unknown = null;
      try { recommendation_obj = JSON.parse(row.recommendation_json as string); } catch { /* leave null */ }
      try { evidence_obj = JSON.parse(row.evidence_json as string); } catch { /* leave null */ }

      return reply.send({
        ok: true,
        recommendation: {
          ...row,
          recommendation_obj,
          evidence_obj,
          // has_proposed_change comes from the stored column (SELECT *)
          // after migration 189; normalise SQLite INTEGER to boolean.
          has_proposed_change: Boolean(row.has_proposed_change),
        },
      });
    },
  );

  // ── POST /efos/recommendations ────────────────────────────────────────────
  //
  // preValidation: enforce RecommendationWriterV1 schema (Ajv, compiled once).
  // Any writer — AI model, rules engine, operator — must conform.
  // On failure: 422 with normalised field_errors suitable for UI rendering.
  app.post(
    '/efos/recommendations',
    {
      preHandler: [requireCapability(CAPABILITIES.EFOS_ADVISORY_ADMIN)],
      preValidation: async (
        req: FastifyRequest,
        reply: FastifyReply,
      ): Promise<void> => {
        // ── Step 1: Ajv structural/contract validation ────────────────────
        const result = validateRecommendationWriterV1(req.body);
        if (!result.ok) {
          reply.code(422).send({
            ok: false,
            error: {
              code: 'validation.recommendation_writer_v1',
              message: 'RecommendationWriterV1 schema validation failed.',
              details: {
                type: 'validation',
                errors: result.errors,
                field_errors: toFieldErrors(result.errors),
              },
            },
          });
          return;
        }

        // ── Step 2: Policy gate — enforce patch path scoping ─────────────
        // Spec §5: if proposed_change is present, every patch path must be
        // within allowed prefixes and not in the canonical deny list.
        // This runs at recommendation-creation time (defense in depth) so
        // a writer cannot store a recommendation with invalid paths that
        // would later fail silently at CR-apply time.
        const body = req.body as Record<string, unknown>;
        if (body?.proposed_change) {
          const gate = validateChangeRequestAgainstGuardrails(body.proposed_change);
          if (!gate.ok) {
            reply.code(422).send({
              ok: false,
              error: {
                code: `policy_gate.${gate.code}`,
                message: gate.message,
                details: { type: 'policy_gate' },
              },
            });
          }
        }
      },
    },
    async (req: FastifyRequest, reply: FastifyReply) => {
      // Body is guaranteed valid by preValidation above.
      const body = (req.body as Record<string, unknown>) ?? {};
      const t = nowIso();

      const recommendation_id = `rec_${randomUUID()}`;

      // Top-level fields (all present + typed by schema)
      const kind = String(body.kind);
      const severity = String(body.severity);
      const confidence = Number(body.confidence);
      const title = String(body.title).trim();
      const summary = String(body.summary).trim();
      const action_type = String(body.action_type);

      const source = String(body.source ?? 'rules');
      const model_name = body.model_name ? String(body.model_name) : null;

      // recommendation_json: full validated v1 body (signals, hypotheses,
      // proposed_change, evidence_refs, etc.) — canonical for provenance.
      // evidence_json: evidence_refs sub-object isolated for fast querying.
      const recommendation_json = canonicalStringify(body);
      const evidence_json = canonicalStringify(
        (body.evidence_refs as object | null) ?? {},
      );

      // Compute has_proposed_change at write time (body is already validated).
      // Stored as INTEGER 0/1 — never needs to be re-derived from JSON.
      const has_proposed_change = body.proposed_change ? 1 : 0;

      // Optional dedupe
      const dedupe_key = body.dedupe_key ? String(body.dedupe_key) : null;
      if (dedupe_key) {
        const existing = db()
          .prepare(
            `SELECT recommendation_id FROM efos_recommendations
             WHERE dedupe_key = ? LIMIT 1`,
          )
          .get(dedupe_key) as { recommendation_id: string } | undefined;

        if (existing?.recommendation_id) {
          return reply.send({
            ok: true,
            recommendation_id: existing.recommendation_id,
            deduped: true,
          });
        }
      }

      // ── Atomic transaction: insert recommendation + auto-attest + ops ledger ──
      //
      // Every recommendation is "born attested" — the attestation envelope is
      // computed from the canonical JSON blobs and inserted in the same txn.
      // This guarantees the attestation snapshot matches the initial state
      // exactly, with zero window for mutation.

      const envelope = buildRecommendationAttestationEnvelope(
        recommendation_id,
        recommendation_json,
        evidence_json,
      );

      const attestation_id = newAttestationId();
      const created_by = source === 'ai' ? 'system:ai' : 'system';

      const tx = db().transaction(() => {
        // 1) Insert recommendation
        db()
          .prepare(
            `INSERT INTO efos_recommendations
               (recommendation_id, kind, status, severity, confidence,
                title, summary, recommendation_json, evidence_json,
                source, model_name, dedupe_key,
                has_proposed_change,
                created_at, updated_at)
             VALUES (?, ?, 'open', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            recommendation_id, kind, severity, confidence,
            title, summary, recommendation_json, evidence_json,
            source, model_name, dedupe_key,
            has_proposed_change,
            t, t,
          );

        // 2) Auto-attest (deterministic envelope — idempotent via UNIQUE)
        db()
          .prepare(
            `INSERT INTO efos_recommendation_attestations
               (attestation_id, recommendation_id, schema_version,
                rec_sha256, evidence_sha256, payload_json, payload_sha256,
                created_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            attestation_id,
            recommendation_id,
            envelope.schema_version,
            envelope.rec_sha256,
            envelope.evidence_sha256,
            envelope.payload_json,
            envelope.payload_sha256,
            created_by,
            t,
          );

        // 3) Ops ledger: recommendation.created
        appendOpsLedgerEvent(db(), {
          kind: 'recommendation.created',
          ref_type: 'recommendation',
          ref_id: recommendation_id,
          source: { endpoint: '/v1/efos/recommendations', actor: source },
        });

        // 4) Ops ledger: recommendation.attested
        appendOpsLedgerEvent(db(), {
          kind: 'recommendation.attested',
          ref_type: 'recommendation',
          ref_id: recommendation_id,
          source: { endpoint: '/v1/efos/recommendations', actor: created_by },
        });
      });

      tx();

      return reply.code(201).send({
        ok: true,
        recommendation_id,
        action_type,
        attestation_id,
        attestation_payload_sha256: envelope.payload_sha256,
      });
    },
  );

  // ── POST /efos/recommendations/:id/dismiss ────────────────────────────────
  app.post(
    '/efos/recommendations/:id/dismiss',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_ADVISORY_ADMIN)] },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id } = req.params as { id: string };
      const t = nowIso();

      const result = db()
        .prepare(
          `UPDATE efos_recommendations
           SET status = 'dismissed', updated_at = ?
           WHERE recommendation_id = ? AND status NOT IN ('dismissed','superseded')`,
        )
        .run(t, id);

      if (result.changes === 0) {
        const exists = db()
          .prepare(`SELECT status FROM efos_recommendations WHERE recommendation_id = ?`)
          .get(id) as { status: string } | undefined;

        if (!exists) {
          return reply.code(404).send({
            ok: false,
            error: { code: 'not_found', message: 'Recommendation not found.' },
          });
        }
        // Already dismissed/superseded — idempotent
      }

      return reply.send({ ok: true });
    },
  );

  // ── POST /efos/recommendations/:id/accept ─────────────────────────────────
  app.post(
    '/efos/recommendations/:id/accept',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_ADVISORY_ADMIN)] },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id } = req.params as { id: string };
      const t = nowIso();

      const result = db()
        .prepare(
          `UPDATE efos_recommendations
           SET status = 'accepted', updated_at = ?
           WHERE recommendation_id = ? AND status = 'open'`,
        )
        .run(t, id);

      if (result.changes === 0) {
        const exists = db()
          .prepare(`SELECT status FROM efos_recommendations WHERE recommendation_id = ?`)
          .get(id) as { status: string } | undefined;

        if (!exists) {
          return reply.code(404).send({
            ok: false,
            error: { code: 'not_found', message: 'Recommendation not found.' },
          });
        }
        // Already accepted or non-open — idempotent
      }

      return reply.send({ ok: true });
    },
  );

  // ── POST /efos/recommendations/:id/attest ─────────────────────────────────
  //
  // Emit a forensic attestation snapshot.
  // Deterministic: same rec_json + evidence_json → same payload_sha256.
  // UNIQUE(recommendation_id, payload_sha256) → idempotent insert.
  app.post(
    '/efos/recommendations/:id/attest',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_ADVISORY_OPERATE)] },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id } = req.params as { id: string };
      const body = (req.body as Record<string, string | undefined>) ?? {};
      const created_by = String(body.created_by ?? 'system');
      const t = nowIso();

      // Load the recommendation
      const rec = db()
        .prepare(
          `SELECT recommendation_id, recommendation_json, evidence_json
           FROM efos_recommendations
           WHERE recommendation_id = ?`,
        )
        .get(id) as {
        recommendation_id: string;
        recommendation_json: string;
        evidence_json: string;
      } | undefined;

      if (!rec) {
        return reply.code(404).send({
          ok: false,
          error: { code: 'not_found.recommendation', message: 'Recommendation not found.' },
        });
      }

      // Build deterministic envelope
      const envelope = buildRecommendationAttestationEnvelope(
        rec.recommendation_id,
        rec.recommendation_json,
        rec.evidence_json,
      );

      // Idempotency: check if this exact attestation already exists
      const existing = db()
        .prepare(
          `SELECT attestation_id FROM efos_recommendation_attestations
           WHERE recommendation_id = ? AND payload_sha256 = ?`,
        )
        .get(id, envelope.payload_sha256) as { attestation_id: string } | undefined;

      if (existing) {
        return reply.send({
          ok: true,
          attestation_id: existing.attestation_id,
          payload_sha256: envelope.payload_sha256,
          deduped: true,
        });
      }

      // Insert atomically with ops ledger event
      const attestation_id = newAttestationId();

      const tx = db().transaction(() => {
        db()
          .prepare(
            `INSERT INTO efos_recommendation_attestations
               (attestation_id, recommendation_id, schema_version,
                rec_sha256, evidence_sha256, payload_json, payload_sha256,
                created_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            attestation_id,
            rec.recommendation_id,
            envelope.schema_version,
            envelope.rec_sha256,
            envelope.evidence_sha256,
            envelope.payload_json,
            envelope.payload_sha256,
            created_by,
            t,
          );

        appendOpsLedgerEvent(db(), {
          kind: 'recommendation.attested',
          ref_type: 'recommendation',
          ref_id: rec.recommendation_id,
          source: {
            endpoint: `/v1/efos/recommendations/${id}/attest`,
            actor: created_by,
          },
        });
      });

      tx();

      return reply.code(201).send({
        ok: true,
        attestation_id,
        payload_sha256: envelope.payload_sha256,
      });
    },
  );

  // ── GET /efos/recommendations/:id/attestations ────────────────────────────
  //
  // List all attestation snapshots for a recommendation, newest first.
  app.get(
    '/efos/recommendations/:id/attestations',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_ADVISORY_READ)] },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id } = req.params as { id: string };
      const q = req.query as Record<string, string>;
      const limit = Math.min(Number(q.limit ?? 50), 200);

      // Verify the recommendation exists
      const exists = db()
        .prepare(
          `SELECT 1 FROM efos_recommendations WHERE recommendation_id = ?`,
        )
        .get(id);

      if (!exists) {
        return reply.code(404).send({
          ok: false,
          error: { code: 'not_found.recommendation', message: 'Recommendation not found.' },
        });
      }

      const rows = db()
        .prepare(
          `SELECT attestation_id, recommendation_id, schema_version,
                  rec_sha256, evidence_sha256, payload_sha256,
                  created_by, created_at
           FROM efos_recommendation_attestations
           WHERE recommendation_id = ?
           ORDER BY created_at DESC
           LIMIT ?`,
        )
        .all(id, limit) as Array<{
        attestation_id: string;
        recommendation_id: string;
        schema_version: number;
        rec_sha256: string;
        evidence_sha256: string;
        payload_sha256: string;
        created_by: string;
        created_at: string;
      }>;

      return reply.send({ ok: true, rows });
    },
  );

  // ── GET /efos/recommendations/:id/attestations/:attestation_id/verify ─────
  //
  // Recompute the attestation envelope from current recommendation data
  // and compare against the stored hashes. Returns match/mismatch status
  // for each component (rec_sha256, evidence_sha256, payload_sha256).
  app.get(
    '/efos/recommendations/:id/attestations/:attestation_id/verify',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_ADVISORY_OPERATE)] },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id, attestation_id } = req.params as {
        id: string;
        attestation_id: string;
      };

      // Load the attestation
      const att = db()
        .prepare(
          `SELECT * FROM efos_recommendation_attestations
           WHERE attestation_id = ? AND recommendation_id = ?`,
        )
        .get(attestation_id, id) as Record<string, unknown> | undefined;

      if (!att) {
        return reply.code(404).send({
          ok: false,
          error: { code: 'not_found.attestation', message: 'Attestation not found.' },
        });
      }

      // Load current recommendation data
      const rec = db()
        .prepare(
          `SELECT recommendation_json, evidence_json
           FROM efos_recommendations
           WHERE recommendation_id = ?`,
        )
        .get(id) as {
        recommendation_json: string;
        evidence_json: string;
      } | undefined;

      if (!rec) {
        return reply.code(404).send({
          ok: false,
          error: { code: 'not_found.recommendation', message: 'Recommendation not found.' },
        });
      }

      // Recompute envelope from current data
      const recomputed = buildRecommendationAttestationEnvelope(
        id,
        rec.recommendation_json,
        rec.evidence_json,
      );

      const rec_match = recomputed.rec_sha256 === att.rec_sha256;
      const evidence_match = recomputed.evidence_sha256 === att.evidence_sha256;
      const payload_match = recomputed.payload_sha256 === att.payload_sha256;
      const verified = rec_match && evidence_match && payload_match;

      // ── Write immutable verification audit row ──
      let incident_id: string | null = null;
      let criticalAnchor: CriticalTailAnchorResult | null = null;

      if (!verified) {
        // Auto-raise incident on mismatch (idempotent via incident_key)
        const incResult = raiseIncidentIfNeeded(db(), {
          incident_key: `rec_attestation_mismatch:${id}:${attestation_id}`,
          kind: 'immutability_breach',
          severity: 'critical',
          job_id: id,
          message:
            `Attestation mismatch for recommendation ${id}, attestation ${attestation_id}. ` +
            `Stored payload_sha256=${att.payload_sha256}, expected=${recomputed.payload_sha256}.`,
          details_json: JSON.stringify({
            recommendation_id: id,
            attestation_id,
            stored: {
              rec_sha256: att.rec_sha256 as string,
              evidence_sha256: att.evidence_sha256 as string,
              payload_sha256: att.payload_sha256 as string,
            },
            expected: {
              rec_sha256: recomputed.rec_sha256,
              evidence_sha256: recomputed.evidence_sha256,
              payload_sha256: recomputed.payload_sha256,
            },
          }),
          drilldown_href: `/admin/efos/recommendations?highlight=${id}`,
        });
        incident_id = incResult.incident_id;

        // Ops ledger event for mismatch (advances head pointer)
        appendOpsLedgerEvent(db(), {
          kind: 'immutability_breach',
          ref_type: 'recommendation',
          ref_id: id,
          source: {
            endpoint: `/v1/efos/recommendations/${id}/attestations/${attestation_id}/verify`,
            actor: 'api',
          },
        });

        // Critical tail anchor — commit ops-ledger head to on-chain (panic-anchor pattern).
        // Non-fatal: anchor failure must never prevent the verify response from returning.
        try {
          criticalAnchor = createCriticalTailAnchor(db(), {
            recommendation_id: id,
            attestation_id,
            incident_id: incident_id!,
            reason: 'recommendation.attestation_mismatch',
          });
        } catch (anchorErr) {
          console.error(
            '[createCriticalTailAnchor] failed (non-fatal):',
            anchorErr instanceof Error ? anchorErr.message : String(anchorErr),
          );
        }
      }

      // Always write audit row
      const verified_at = insertRecVerification(db(), {
        recommendation_id: id,
        attestation_id,
        stored_payload_sha256: att.payload_sha256 as string,
        stored_rec_sha256: att.rec_sha256 as string,
        stored_evidence_sha256: att.evidence_sha256 as string,
        expected_payload_sha256: recomputed.payload_sha256,
        expected_rec_sha256: recomputed.rec_sha256,
        expected_evidence_sha256: recomputed.evidence_sha256,
        matches: verified ? 1 : 0,
        verifier: 'api',
        incident_id,
      });

      return reply.send({
        ok: true,
        matches: verified,
        verified_at,
        incident_id,
        critical_anchor: criticalAnchor,
        expected: {
          rec_sha256: recomputed.rec_sha256,
          evidence_sha256: recomputed.evidence_sha256,
          payload_sha256: recomputed.payload_sha256,
        },
        stored: {
          rec_sha256: att.rec_sha256,
          evidence_sha256: att.evidence_sha256,
          payload_sha256: att.payload_sha256,
        },
      });
    },
  );

  // ── POST /efos/recommendations/attestations/verify-bulk ──────────────────
  //
  // Verify up to 200 {recommendation_id, attestation_id} pairs in one call.
  // Recomputes the deterministic envelope for each pair and compares against
  // the stored hashes. Any mismatch emits an immutability_breach ops-ledger
  // event for incident tracking.
  app.post(
    '/efos/recommendations/attestations/verify-bulk',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_ADVISORY_OPERATE)] },
    async (req: FastifyRequest, reply: FastifyReply) => {
      // ── Ajv validation ────────────────────────────────────────────
      const valid = _validateBulk(req.body) as boolean;
      if (!valid) {
        return reply.code(422).send({
          ok: false,
          error: {
            code: 'validation.verify_bulk',
            message: 'Request body failed verify-bulk schema validation.',
            details: _validateBulk.errors,
          },
        });
      }

      type BulkItem = { recommendation_id: string; attestation_id: string };
      const items = ((req.body as Record<string, unknown>).items as BulkItem[]);

      // Prepare statements once outside the loop (SQLite: reuse compiled stmt).
      const getAtt = db().prepare(
        `SELECT attestation_id, recommendation_id,
                payload_sha256, rec_sha256, evidence_sha256
         FROM   efos_recommendation_attestations
         WHERE  attestation_id = ? AND recommendation_id = ?
         LIMIT  1`,
      );
      const getRec = db().prepare(
        `SELECT recommendation_json, evidence_json
         FROM   efos_recommendations
         WHERE  recommendation_id = ?
         LIMIT  1`,
      );

      type AttRow = {
        attestation_id: string;
        recommendation_id: string;
        payload_sha256: string;
        rec_sha256: string;
        evidence_sha256: string;
      };
      type RecRow = {
        recommendation_json: string;
        evidence_json: string;
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const results: any[] = [];
      let mismatchCount = 0;

      for (const it of items) {
        const recommendation_id = String(it.recommendation_id);
        const attestation_id    = String(it.attestation_id);

        try {
          const att = getAtt.get(attestation_id, recommendation_id) as AttRow | undefined;
          if (!att) {
            results.push({
              recommendation_id, attestation_id,
              ok: false,
              error: { code: 'not_found.attestation', message: 'Attestation not found.' },
            });
            continue;
          }

          const rec = getRec.get(recommendation_id) as RecRow | undefined;
          if (!rec) {
            results.push({
              recommendation_id, attestation_id,
              ok: false,
              error: { code: 'not_found.recommendation', message: 'Recommendation not found.' },
            });
            continue;
          }

          // Recompute envelope from current raw DB strings (same path as single verify).
          const recomputed = buildRecommendationAttestationEnvelope(
            recommendation_id,
            rec.recommendation_json,
            rec.evidence_json,
          );

          const matches =
            recomputed.rec_sha256      === att.rec_sha256      &&
            recomputed.evidence_sha256 === att.evidence_sha256 &&
            recomputed.payload_sha256  === att.payload_sha256;

          let item_incident_id: string | null = null;
          let item_critical_anchor: CriticalTailAnchorResult | null = null;

          if (!matches) {
            mismatchCount++;
            // Auto-raise incident on mismatch (idempotent via incident_key)
            const incResult = raiseIncidentIfNeeded(db(), {
              incident_key: `rec_attestation_mismatch:${recommendation_id}:${attestation_id}`,
              kind: 'immutability_breach',
              severity: 'critical',
              job_id: recommendation_id,
              message: `Attestation mismatch for recommendation ${recommendation_id}, attestation ${attestation_id}.`,
              details_json: JSON.stringify({
                recommendation_id,
                attestation_id,
                stored: { rec_sha256: att.rec_sha256, evidence_sha256: att.evidence_sha256, payload_sha256: att.payload_sha256 },
                expected: { rec_sha256: recomputed.rec_sha256, evidence_sha256: recomputed.evidence_sha256, payload_sha256: recomputed.payload_sha256 },
              }),
              drilldown_href: `/admin/efos/recommendations?highlight=${recommendation_id}`,
            });
            item_incident_id = incResult.incident_id;

            // Ops ledger event for mismatch (advances head pointer)
            appendOpsLedgerEvent(db(), {
              kind: 'immutability_breach',
              ref_type: 'recommendation',
              ref_id: recommendation_id,
              source: { endpoint: '/v1/efos/recommendations/attestations/verify-bulk', actor: 'system' },
            });

            // Critical tail anchor — commit ops-ledger head (non-fatal)
            try {
              item_critical_anchor = createCriticalTailAnchor(db(), {
                recommendation_id,
                attestation_id,
                incident_id: item_incident_id!,
                reason: 'recommendation.attestation_mismatch',
              });
            } catch (anchorErr) {
              console.error(
                '[createCriticalTailAnchor] bulk item failed (non-fatal):',
                anchorErr instanceof Error ? anchorErr.message : String(anchorErr),
              );
            }
          }

          // Always write verification audit row
          const item_verified_at = insertRecVerification(db(), {
            recommendation_id,
            attestation_id,
            stored_payload_sha256: att.payload_sha256,
            stored_rec_sha256: att.rec_sha256,
            stored_evidence_sha256: att.evidence_sha256,
            expected_payload_sha256: recomputed.payload_sha256,
            expected_rec_sha256: recomputed.rec_sha256,
            expected_evidence_sha256: recomputed.evidence_sha256,
            matches: matches ? 1 : 0,
            verifier: 'api:bulk',
            incident_id: item_incident_id,
          });

          results.push({
            recommendation_id,
            attestation_id,
            ok: true,
            matches,
            verified_at: item_verified_at,
            incident_id: item_incident_id,
            critical_anchor: item_critical_anchor,
            expected: {
              rec_sha256:      recomputed.rec_sha256,
              evidence_sha256: recomputed.evidence_sha256,
              payload_sha256:  recomputed.payload_sha256,
            },
            stored: {
              rec_sha256:      att.rec_sha256,
              evidence_sha256: att.evidence_sha256,
              payload_sha256:  att.payload_sha256,
            },
          });
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : 'Verify failed.';
          results.push({
            recommendation_id, attestation_id,
            ok: false,
            error: { code: 'verify.exception', message: msg },
          });
        }
      }

      if (mismatchCount > 0) {
        console.error(
          `[verify-bulk] ${mismatchCount}/${items.length} attestation mismatch(es) detected. ` +
          'Immutability_breach events emitted to ops ledger.',
        );
      }

      return reply.send({ ok: true, results, mismatch_count: mismatchCount });
    },
  );
}
