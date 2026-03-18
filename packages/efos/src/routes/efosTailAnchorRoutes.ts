/**
 * EFOS Tail Anchor Routes — Periodic Merkle Batch Commitment
 *
 * Routes:
 *   POST /efos/anchors/tail/batches                        — create batch (or dry_run preview)
 *   GET  /efos/anchors/tail/batches                        — list batches (paginated)
 *   GET  /efos/anchors/tail/batches/:id                    — get batch detail + leaves
 *   POST /efos/anchors/tail/batches/:id/submit             — record chain tx_hash
 *   POST /efos/anchors/tail/batches/:id/confirm            — confirm + update immutability gate
 *   POST /efos/anchors/tail/batches/:id/verify-onchain     — deterministic on-chain verification
 *   GET  /efos/anchors/tail/batches/:id/verifications      — verification audit trail
 *   POST /efos/anchors/tail/run-hourly                     — convenience endpoint for cron
 *
 * Lifecycle: created → submitted → confirmed
 *
 * Each batch commits N attestation event-chain tails via a single
 * Merkle root, providing batch cost efficiency and tamper-evidence.
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { Database } from 'better-sqlite3';
import {
  sendOk,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendConflict,
} from '@arc/shared/utils/response';
import {
  createBatch,
  submitBatch,
  confirmBatch,
  getBatch,
  listBatches,
  getBatchProof,
  listLatestBatches,
} from '../services/efosTailAnchorService.js';
import { renderExplorerTxUrl } from '../lib/explorer.js';
import {
  verifyBatchOnchain,
  listVerifications,
} from '../services/efosTailAnchorVerifyService.js';
import {
  getAnchorIntegrityStatus,
  type AnchorIntegrityStatus,
} from '../lib/anchorIntegrityStatus.js';
import {
  raiseAnchorImmutabilityIncident,
} from '../lib/incidentAnchorImmutability.js';
import { anchorConfigHash } from '../lib/anchorConfigSnapshot.js';
import {
  createBatchBodySchema,
  listBatchesQuerySchema,
  batchIdParamsSchema,
  submitBatchBodySchema,
  confirmBatchBodySchema,
  runHourlyBodySchema,
  proofQuerySchema,
  latestBatchesQuerySchema,
} from '../schemas/efosTailAnchor.js';

// ── Helpers ──────────────────────────────────────────────────────

const IMMUTABILITY_ERROR_MARKERS = [
  'anchor_config_hash mismatch',
  'anchor_config snapshot',
  'anchor_config_json',
  'immutability',
] as const;

/** Detect whether a service-level error reason is an immutability failure */
function isImmutabilityError(reason: string): boolean {
  const lower = reason.toLowerCase();
  return IMMUTABILITY_ERROR_MARKERS.some((m) => lower.includes(m.toLowerCase()));
}

/** Parse error code from an immutability error message (best-effort) */
function parseImmutabilityCode(reason: string): string {
  if (reason.includes('mismatch')) return 'anchor.snapshot_tampered';
  if (reason.includes('missing')) return 'anchor.snapshot_missing';
  if (reason.includes('invalid JSON')) return 'anchor.snapshot_invalid_json';
  if (reason.includes('canonical') || reason.includes('drifted')) return 'anchor.snapshot_noncanonical';
  return 'anchor.snapshot_tampered';
}

/** Reply with a 409 that includes auto-raised incident + integrity status */
function replyWithIncident(
  db: Database,
  reply: FastifyReply,
  batchId: string,
  reason: string,
  request: FastifyRequest,
  explicitCode?: string,
): ReturnType<FastifyReply['send']> {
  const code = explicitCode ?? parseImmutabilityCode(reason);

  const raised = raiseAnchorImmutabilityIncident(db, {
    code,
    message: reason,
    batch_id: batchId,
    endpoint: (request as any).routerPath ?? request.url,
  });

  return reply.code(409).send({
    ok: false,
    error: { code, message: reason },
    incident: {
      incident_id: raised.incident_id,
      drilldown_href: raised.drilldown_href,
    },
    anchor_integrity: {
      ok: false,
      error_code: code,
      error_message: reason,
    } satisfies AnchorIntegrityStatus,
  });
}

/**
 * Fast integrity check for list views — re-hash stored JSON and compare.
 * No JSON parse needed (avoids per-row overhead in paginated lists).
 */
function integrityOkFast(
  row: { anchor_config_json?: string | null; anchor_config_hash?: string | null },
): boolean {
  if (!row.anchor_config_json || !row.anchor_config_hash) return true; // no snapshot = legacy = ok
  return anchorConfigHash(row.anchor_config_json) === row.anchor_config_hash;
}

// ── Plugin ───────────────────────────────────────────────────────

export default async function efosTailAnchorRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db as Database;

  // ── POST /efos/anchors/tail/batches — create batch ──

  fastify.post(
    '/efos/anchors/tail/batches',
    { schema: { body: createBatchBodySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const body = request.body as {
        chain_id: string;
        network: string;
        cadence?: string;
        window_end_at?: string;
        dry_run?: boolean;
      };

      const result = createBatch(db, {
        chain_id: body.chain_id,
        network: body.network,
        cadence: (body.cadence ?? 'hourly') as 'hourly' | 'daily' | 'manual',
        window_end_at: body.window_end_at,
        dry_run: body.dry_run ?? false,
      });

      if (!result.ok) {
        // "No changes" → 409; other errors → 400
        if (result.reason.includes('No attestation tails')) {
          return sendConflict(reply, result.reason);
        }
        return sendBadRequest(reply, result.reason);
      }

      // Dry run returns 200, real creation returns 201
      if ('dry_run' in result.result && result.result.dry_run) {
        return sendOk(reply, result.result);
      }

      return sendCreated(reply, result.result);
    },
  );

  // ── GET /efos/anchors/tail/batches — list batches ──

  fastify.get(
    '/efos/anchors/tail/batches',
    { schema: { querystring: listBatchesQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as {
        limit?: number;
        offset?: number;
        status?: string;
      };

      const data = listBatches(db, {
        limit: query.limit,
        offset: query.offset,
        status: query.status,
      });

      // Compute anchor_integrity_ok per row (fast: hash compare only, no JSON parse)
      const batches = data.batches.map((r) => ({
        ...r,
        anchor_integrity_ok: integrityOkFast(r) ? 1 : 0,
      }));

      return sendOk(reply, { ...data, batches });
    },
  );

  // ── GET /efos/anchors/tail/batches/latest — filtered latest batches ──
  // Must be registered before /batches/:id so Fastify's static-first routing resolves correctly.

  fastify.get(
    '/efos/anchors/tail/batches/latest',
    { schema: { querystring: latestBatchesQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const q = request.query as {
        chain_id: string;
        network: string;
        cadence?: string;
        limit?: number;
      };

      const rows = listLatestBatches(db, {
        chain_id: q.chain_id,
        network: q.network,
        cadence: q.cadence,
        limit: q.limit,
      });

      return sendOk(reply, { rows });
    },
  );

  // ── GET /efos/anchors/tail/batches/:id — batch detail ──
  //
  // Enriches the response with explorer_tx_url_template and resolved
  // explorer_tx_url by joining with efos_chain_network_registry.

  fastify.get(
    '/efos/anchors/tail/batches/:id',
    { schema: { params: batchIdParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { id } = request.params as { id: string };
      const data = getBatch(db, id);

      if (!data) {
        return sendNotFound(reply, 'Batch not found');
      }

      // Resolve explorer URL from chain registry
      let explorer_tx_url_template: string | null = null;
      let explorer_tx_url: string | null = null;

      try {
        const reg = db
          .prepare(
            `SELECT explorer_tx_url_template
             FROM efos_chain_network_registry
             WHERE chain = ? AND network = ? AND is_enabled = 1
             LIMIT 1`,
          )
          .get(data.batch.chain_id, data.batch.network) as
          | { explorer_tx_url_template: string | null }
          | undefined;

        if (reg?.explorer_tx_url_template) {
          explorer_tx_url_template = reg.explorer_tx_url_template;
          if (data.batch.tx_hash) {
            explorer_tx_url = renderExplorerTxUrl(
              reg.explorer_tx_url_template,
              data.batch.tx_hash,
            );
          }
        }
      } catch {
        // Non-critical — explorer link is a convenience, not a requirement
      }

      // Compute anchor integrity status for UI badge
      const anchor_integrity = getAnchorIntegrityStatus(data.batch);

      // Look up related incident (if integrity failed and incident was raised)
      let anchor_integrity_incident: { incident_id: string; drilldown_href: string } | null = null;
      if (!anchor_integrity.ok) {
        try {
          const inc = db
            .prepare(
              `SELECT incident_id, drilldown_href
               FROM efos_incidents
               WHERE batch_id = ? AND kind = 'anchor.immutability'
                 AND status IN ('open', 'acknowledged')
               ORDER BY created_at DESC
               LIMIT 1`,
            )
            .get(data.batch.batch_id) as { incident_id: string; drilldown_href: string | null } | undefined;

          if (inc) {
            anchor_integrity_incident = {
              incident_id: inc.incident_id,
              drilldown_href: inc.drilldown_href ?? '',
            };
          }
        } catch {
          // Non-critical — incident lookup failure shouldn't block batch detail
        }
      }

      return sendOk(reply, {
        batch: {
          ...data.batch,
          explorer_tx_url_template,
          explorer_tx_url,
          anchor_integrity,
          anchor_integrity_incident,
        },
        leaves: data.leaves,
      });
    },
  );

  // ── POST /efos/anchors/tail/batches/:id/submit — record tx_hash ──

  fastify.post(
    '/efos/anchors/tail/batches/:id/submit',
    { schema: { params: batchIdParamsSchema, body: submitBatchBodySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { id } = request.params as { id: string };
      const { tx_hash } = request.body as { tx_hash: string };

      const result = submitBatch(db, id, tx_hash);

      if (!result.ok) {
        // Auto-raise incident if immutability failure
        if (result.status === 409 && isImmutabilityError(result.reason)) {
          return replyWithIncident(db, reply, id, result.reason, request);
        }
        if (result.status === 404) return sendNotFound(reply, result.reason);
        if (result.status === 409) return sendConflict(reply, result.reason);
        return sendBadRequest(reply, result.reason);
      }

      return sendOk(reply, { submitted: true });
    },
  );

  // ── POST /efos/anchors/tail/batches/:id/confirm — confirm batch ──

  fastify.post(
    '/efos/anchors/tail/batches/:id/confirm',
    { schema: { params: batchIdParamsSchema, body: confirmBatchBodySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { id } = request.params as { id: string };
      const body = request.body as { confirmed_at?: string } | undefined;

      const result = confirmBatch(db, id, body?.confirmed_at);

      if (!result.ok) {
        // Auto-raise incident if immutability failure
        if (result.status === 409 && isImmutabilityError(result.reason)) {
          return replyWithIncident(db, reply, id, result.reason, request);
        }
        if (result.status === 404) return sendNotFound(reply, result.reason);
        if (result.status === 409) return sendConflict(reply, result.reason);
        return sendBadRequest(reply, result.reason);
      }

      return sendOk(reply, {
        confirmed: true,
        updated_attestations: result.updated_attestations,
      });
    },
  );

  // ── GET /efos/anchors/tail/proof — Merkle inclusion proof ──

  fastify.get(
    '/efos/anchors/tail/proof',
    { schema: { querystring: proofQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { batch_id, attestation_id } = request.query as {
        batch_id: string;
        attestation_id: string;
      };

      const result = getBatchProof(db, batch_id, attestation_id);

      if (!result.ok) {
        if (result.status === 404) return sendNotFound(reply, result.reason);
        if (result.status === 500) {
          return reply.code(500).send({
            ok: false,
            error: { code: 'anchor.integrity', message: result.reason },
          });
        }
        return sendBadRequest(reply, result.reason);
      }

      return sendOk(reply, result.result);
    },
  );

  // ── POST /efos/anchors/tail/batches/:id/verify-onchain ──
  //
  // Deterministic on-chain verification: fetch tx receipt via RPC,
  // extract commitment (event logs or calldata), compare against
  // expected merkle_root/payload_sha256. Produces an immutable
  // audit record in efos_chain_tx_verifications.

  fastify.post(
    '/efos/anchors/tail/batches/:id/verify-onchain',
    { schema: { params: batchIdParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { id } = request.params as { id: string };

      const result = await verifyBatchOnchain(db, id);

      if (!result.ok) {
        // Auto-raise incident if immutability failure
        if (result.status === 409 && result.code && result.code.startsWith('anchor.snapshot')) {
          return replyWithIncident(db, reply, id, result.reason, request, result.code);
        }
        if (result.status === 404) return sendNotFound(reply, result.reason);
        if (result.status === 409) return sendConflict(reply, result.reason);
        return reply.code(result.status).send({
          ok: false,
          error: { code: result.code, message: result.reason },
        });
      }

      return sendOk(reply, {
        batch_id: result.batch_id,
        tx_hash: result.tx_hash,
        verification_id: result.verification_id,
        anchor_mode: result.anchor_mode,
        result: result.result,
      });
    },
  );

  // ── GET /efos/anchors/tail/batches/:id/verifications ──
  //
  // Returns the verification audit trail for a batch (most recent first).

  fastify.get(
    '/efos/anchors/tail/batches/:id/verifications',
    { schema: { params: batchIdParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { id } = request.params as { id: string };
      const limit = Math.min(
        Number((request.query as Record<string, unknown>)?.limit ?? 20),
        100,
      );

      const rows = listVerifications(db, id, limit);
      return sendOk(reply, { rows });
    },
  );

  // ── POST /efos/anchors/tail/run-hourly — cron convenience ──

  fastify.post(
    '/efos/anchors/tail/run-hourly',
    { schema: { body: runHourlyBodySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const body = request.body as {
        chain_id?: string;
        network?: string;
      } | undefined;

      // Round end time to the current hour
      const now = new Date();
      now.setMinutes(0, 0, 0);

      const result = createBatch(db, {
        chain_id: body?.chain_id ?? 'polygon',
        network: body?.network ?? 'mainnet',
        cadence: 'hourly',
        window_end_at: now.toISOString(),
        dry_run: false,
      });

      if (!result.ok) {
        if (result.reason.includes('No attestation tails')) {
          return sendConflict(reply, result.reason);
        }
        return sendBadRequest(reply, result.reason);
      }

      return sendCreated(reply, result.result);
    },
  );
}
