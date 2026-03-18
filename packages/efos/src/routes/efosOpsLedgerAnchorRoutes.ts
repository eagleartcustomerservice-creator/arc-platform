/**
 * EFOS Ops Ledger Anchor — On-chain Commitment of the Global Hash Chain Head
 *
 * Routes (all under /v1 prefix):
 *
 *   POST  /efos/ops/ledger/anchors/batches
 *     → Create a new ops ledger anchor batch (snapshot head, compute leaf + root).
 *       Returns 201 on success, 409 if head unchanged since last anchor.
 *
 *   GET   /efos/ops/ledger/anchors/batches/latest
 *     → List recent anchor batches (cursor by window_end_at).
 *
 *   GET   /efos/ops/ledger/anchors/batches/:id
 *     → Batch detail (includes integrity status + incident link).
 *
 *   POST  /efos/ops/ledger/anchors/batches/:id/submit
 *     → Record tx_hash after submitting to chain; sets status='submitted'.
 *
 *   POST  /efos/ops/ledger/anchors/batches/:id/confirm
 *     → Confirm batch on chain; sets status='confirmed'.
 *
 *   POST  /efos/ops/ledger/anchors/batches/:id/verify-onchain
 *     → Parse tx receipt via chain adapter, compare extracted commitment.
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { Database } from 'better-sqlite3';
import type { VerifyContext, VerifyResult } from '../lib/chainAdapter.js';
import { EvmChainAdapter } from '../lib/chainAdapterEvm.js';
import { sendOk, sendBadRequest, sendNotFound } from '@arc/shared/utils/response';
import { nowIso, newId } from '../services/efosUtil.js';
import {
  opsLedgerLeafHash,
  newOpsAnchorBatchId,
  canonicalOpsAnchorPayload,
  payloadSha256,
} from '../lib/opsLedgerAnchor.js';
import {
  buildAnchorConfigSnapshot,
  type ChainRegistryForSnapshot,
} from '../lib/anchorConfigSnapshot.js';
import { getAnchorIntegrityStatus } from '../lib/anchorIntegrityStatus.js';
import {
  raiseAnchorImmutabilityIncident,
  type ImmutabilityFailure,
} from '../lib/incidentAnchorImmutability.js';
import {
  assertAnchorConfigImmutable,
  AnchorImmutabilityError,
} from '../lib/immutabilityGate.js';
import { anchorConfigHash as recomputeConfigHash } from '../lib/anchorConfigSnapshot.js';

// ── SQL ──────────────────────────────────────────────────────────

const SQL_GET_OPS_HEAD = `
  SELECT head_seq, head_event_hash
  FROM efos_ops_ledger_head
  WHERE head_id = 1
`;

const SQL_GET_CHAIN_REGISTRY = `
  SELECT anchor_contract_address, rpc_url, version
  FROM efos_chain_network_registry
  WHERE chain = ? AND network = ? AND is_enabled = 1
  LIMIT 1
`;

const SQL_GET_CHAIN_REGISTRY_FOR_VERIFY = `
  SELECT rpc_url, tx_hash_kind, anchor_contract_address
  FROM efos_chain_network_registry
  WHERE chain = ? AND network = ? AND is_enabled = 1
  LIMIT 1
`;

const SQL_LAST_BATCH_FOR_CHAIN = `
  SELECT batch_id, head_event_hash
  FROM efos_ops_ledger_anchor_batches
  WHERE chain_id = ? AND network = ? AND cadence = ?
  ORDER BY window_end_at DESC, created_at DESC
  LIMIT 1
`;

const SQL_HEAD_ALREADY_ANCHORED = `
  SELECT batch_id
  FROM efos_ops_ledger_anchor_batches
  WHERE chain_id = ? AND network = ? AND cadence = ? AND head_event_hash = ?
  LIMIT 1
`;

const SQL_INSERT_BATCH = `
  INSERT INTO efos_ops_ledger_anchor_batches
    (batch_id, head_seq, head_event_hash, leaf_hash, merkle_root,
     payload_json, payload_sha256, status,
     chain_id, network, cadence, window_end_at, created_at,
     anchor_mode, anchor_contract_address, anchor_event_sig, anchor_fn_sig,
     chain_registry_version, rpc_provider_key, anchor_config_json, anchor_config_hash)
  VALUES (?, ?, ?, ?, ?, ?, ?, 'created', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`;

const SQL_LIST_BATCHES = `
  SELECT batch_id, head_seq, head_event_hash, leaf_hash, merkle_root,
         payload_sha256, status, tx_hash, submitted_at, confirmed_at,
         chain_id, network, cadence, window_end_at, created_at,
         anchor_mode, anchor_config_json, anchor_config_hash,
         onchain_verified_ok, onchain_verified_at
  FROM efos_ops_ledger_anchor_batches
  WHERE chain_id = ? AND network = ?
  ORDER BY window_end_at DESC, created_at DESC
  LIMIT ?
`;

const SQL_LIST_BATCHES_CADENCE = `
  SELECT batch_id, head_seq, head_event_hash, leaf_hash, merkle_root,
         payload_sha256, status, tx_hash, submitted_at, confirmed_at,
         chain_id, network, cadence, window_end_at, created_at,
         anchor_mode, anchor_config_json, anchor_config_hash,
         onchain_verified_ok, onchain_verified_at
  FROM efos_ops_ledger_anchor_batches
  WHERE chain_id = ? AND network = ? AND cadence = ?
  ORDER BY window_end_at DESC, created_at DESC
  LIMIT ?
`;

const SQL_LIST_BATCHES_ALL = `
  SELECT batch_id, head_seq, head_event_hash, leaf_hash, merkle_root,
         payload_sha256, status, tx_hash, submitted_at, confirmed_at,
         chain_id, network, cadence, window_end_at, created_at,
         anchor_mode, anchor_config_json, anchor_config_hash,
         onchain_verified_ok, onchain_verified_at
  FROM efos_ops_ledger_anchor_batches
  ORDER BY window_end_at DESC, created_at DESC
  LIMIT ?
`;

const SQL_GET_BATCH = `
  SELECT *
  FROM efos_ops_ledger_anchor_batches
  WHERE batch_id = ?
`;

const SQL_UPDATE_SUBMIT = `
  UPDATE efos_ops_ledger_anchor_batches
  SET tx_hash = ?, status = 'submitted', submitted_at = ?
  WHERE batch_id = ?
`;

const SQL_UPDATE_CONFIRM = `
  UPDATE efos_ops_ledger_anchor_batches
  SET status = 'confirmed', confirmed_at = ?
  WHERE batch_id = ?
`;

const SQL_UPDATE_VERIFY = `
  UPDATE efos_ops_ledger_anchor_batches
  SET onchain_verified_ok = ?,
      onchain_verified_at = ?,
      onchain_verified_error = ?
  WHERE batch_id = ?
`;

const SQL_GET_EXPLORER_TEMPLATE = `
  SELECT explorer_tx_url_template
  FROM efos_chain_network_registry
  WHERE chain = ? AND network = ?
  LIMIT 1
`;

const SQL_INSERT_VERIFICATION = `
  INSERT INTO efos_chain_tx_verifications
    (verification_id, batch_id, chain_id, network, tx_hash,
     anchor_mode, anchor_contract_address, anchor_event_sig,
     expected_merkle_root, expected_payload_sha256,
     extracted_merkle_root, extracted_payload_sha256,
     ok, error_code, error_message, checked_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`;

// ── Helpers ──────────────────────────────────────────────────────

function floorToHour(d: Date): Date {
  const x = new Date(d);
  x.setMinutes(0, 0, 0);
  return x;
}

function strip0x(h: string): string {
  return h.startsWith('0x') ? h.slice(2) : h;
}

/** Lightweight integrity check for list views — re-hash JSON, compare to stored hash. */
function integrityOkFast(
  row: { anchor_config_json?: string | null; anchor_config_hash?: string | null },
): boolean {
  if (!row.anchor_config_json || !row.anchor_config_hash) return true; // legacy
  return recomputeConfigHash(row.anchor_config_json) === row.anchor_config_hash;
}

/**
 * If an immutability failure is detected, auto-raise an incident
 * and reply with 409 Conflict.
 */
function replyWithIncident(
  db: Database,
  reply: FastifyReply,
  batchId: string,
  reason: string,
  code: string,
  endpoint: string,
): FastifyReply {
  const raised = raiseAnchorImmutabilityIncident(db, {
    code,
    message: reason,
    batch_id: batchId,
    endpoint,
  });

  return reply.code(409).send({
    ok: false,
    error: { code, message: reason },
    incident: raised,
  });
}

// ── Plugin ──────────────────────────────────────────────────────

export default async function efosOpsLedgerAnchorRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db as Database;

  // ── POST /efos/ops/ledger/anchors/batches ───────────────────
  fastify.post(
    '/efos/ops/ledger/anchors/batches',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const chainId = String(body.chain_id ?? '').trim();
      const network = String(body.network ?? '').trim();
      const cadence = String(body.cadence ?? 'hourly').trim();
      const dryRun = !!body.dry_run;

      if (!chainId || !network) {
        return sendBadRequest(reply, 'chain_id and network are required');
      }

      // Round window_end_at for cadence
      const endRaw = body.window_end_at ? new Date(body.window_end_at as string) : new Date();
      if (Number.isNaN(endRaw.getTime())) {
        return sendBadRequest(reply, 'window_end_at is invalid');
      }
      const windowEndAt =
        cadence === 'hourly' ? floorToHour(endRaw).toISOString() : endRaw.toISOString();

      // Load ops ledger head
      const head = db.prepare(SQL_GET_OPS_HEAD).get() as
        | { head_seq: number; head_event_hash: string }
        | undefined;

      if (!head) {
        return reply.code(500).send({
          ok: false,
          error: { code: 'ops.head_missing', message: 'Ops ledger head not initialized.' },
        });
      }

      const headSeq = Number(head.head_seq);
      const headEventHash = head.head_event_hash;

      if (headSeq === 0 && headEventHash === 'GENESIS') {
        return reply.code(409).send({
          ok: false,
          error: {
            code: 'ops.anchor.empty_ledger',
            message: 'Ops ledger is empty — nothing to anchor.',
          },
        });
      }

      // Compute single-leaf Merkle root
      const leafHash = opsLedgerLeafHash(headSeq, headEventHash);
      const merkleRoot = leafHash;

      // No-change gate: don't re-anchor the same head hash for this chain/cadence
      const alreadyAnchored = db.prepare(SQL_HEAD_ALREADY_ANCHORED).get(
        chainId,
        network,
        cadence,
        headEventHash,
      ) as { batch_id: string } | undefined;

      if (alreadyAnchored) {
        return reply.code(409).send({
          ok: false,
          error: {
            code: 'ops.anchor.no_changes',
            message: 'Ops ledger head unchanged — already anchored.',
          },
          existing_batch_id: alreadyAnchored.batch_id,
        });
      }

      // Snapshot chain registry for anchor config
      const reg = db.prepare(SQL_GET_CHAIN_REGISTRY).get(chainId, network) as
        | ChainRegistryForSnapshot
        | undefined;

      // Registry is optional for dry_run but required for actual insert
      if (!reg && !dryRun) {
        return reply.code(409).send({
          ok: false,
          error: {
            code: 'anchor.no_chain_registry',
            message: `No enabled chain registry for ${chainId}/${network}.`,
          },
        });
      }

      const { snapshot, json: anchorConfigJson, hash: anchorConfigHash } =
        buildAnchorConfigSnapshot(chainId, network, reg ?? null);

      const batchId = newOpsAnchorBatchId();
      const createdAt = nowIso();

      const payload = canonicalOpsAnchorPayload({
        kind: 'efos.ops_ledger_anchor_batch',
        schema_version: 1,
        batch_id: batchId,
        head_seq: headSeq,
        head_event_hash: headEventHash,
        leaf_hash: leafHash,
        merkle_root: merkleRoot,
        created_at: windowEndAt,
      });
      const payloadHash = payloadSha256(payload);

      if (dryRun) {
        return sendOk(reply, {
          dry_run: true,
          batch_preview: {
            batch_id: batchId,
            head_seq: headSeq,
            head_event_hash: headEventHash,
            leaf_hash: leafHash,
            merkle_root: merkleRoot,
            payload_sha256: payloadHash,
            anchor_config_hash: anchorConfigHash,
            chain_id: chainId,
            network,
            cadence,
            window_end_at: windowEndAt,
          },
        });
      }

      db.prepare(SQL_INSERT_BATCH).run(
        batchId,
        headSeq,
        headEventHash,
        leafHash,
        merkleRoot,
        payload,
        payloadHash,
        chainId,
        network,
        cadence,
        windowEndAt,
        createdAt,
        snapshot.anchor_mode,
        snapshot.anchor_contract_address,
        snapshot.anchor_event_sig,
        snapshot.anchor_fn_sig,
        snapshot.chain_registry_version,
        snapshot.rpc_provider_key,
        anchorConfigJson,
        anchorConfigHash,
      );

      return reply.code(201).send({
        ok: true,
        batch_id: batchId,
        merkle_root: merkleRoot,
        payload_sha256: payloadHash,
        head_seq: headSeq,
        head_event_hash: headEventHash,
      });
    },
  );

  // ── GET /efos/ops/ledger/anchors/batches/latest ─────────────
  fastify.get(
    '/efos/ops/ledger/anchors/batches/latest',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const q = req.query as Record<string, string | undefined>;
      const chainId = q.chain_id?.trim();
      const network = q.network?.trim();
      const cadence = q.cadence?.trim();
      const limit = Math.min(Math.max(Number(q.limit ?? 25), 1), 100);

      type BatchRow = Record<string, unknown>;
      let rows: BatchRow[];

      if (chainId && network && cadence) {
        rows = db.prepare(SQL_LIST_BATCHES_CADENCE).all(chainId, network, cadence, limit) as BatchRow[];
      } else if (chainId && network) {
        rows = db.prepare(SQL_LIST_BATCHES).all(chainId, network, limit) as BatchRow[];
      } else {
        rows = db.prepare(SQL_LIST_BATCHES_ALL).all(limit) as BatchRow[];
      }

      // Enrich with lightweight integrity flag for UI badges
      const enriched = rows.map((r) => ({
        ...r,
        anchor_integrity_ok: integrityOkFast(r as { anchor_config_json?: string | null; anchor_config_hash?: string | null }) ? 1 : 0,
      }));

      return sendOk(reply, { batches: enriched });
    },
  );

  // ── GET /efos/ops/ledger/anchors/batches/:id ────────────────
  fastify.get(
    '/efos/ops/ledger/anchors/batches/:id',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id } = req.params as { id: string };
      const batch = db.prepare(SQL_GET_BATCH).get(id) as Record<string, unknown> | undefined;

      if (!batch) {
        return sendNotFound(reply, 'Ops ledger anchor batch not found');
      }

      // Explorer URL from chain registry
      const regExp = db.prepare(SQL_GET_EXPLORER_TEMPLATE).get(
        batch.chain_id as string,
        batch.network as string,
      ) as { explorer_tx_url_template: string | null } | undefined;

      const explorerTemplate = regExp?.explorer_tx_url_template ?? null;
      const explorerUrl =
        batch.tx_hash && explorerTemplate
          ? explorerTemplate.replaceAll('{tx_hash}', batch.tx_hash as string)
          : null;

      // Compute integrity status
      const integrity = getAnchorIntegrityStatus({
        anchor_config_json: (batch.anchor_config_json as string) ?? null,
        anchor_config_hash: (batch.anchor_config_hash as string) ?? null,
      });

      // Look up related incident if integrity failed
      let incident: { incident_id: string; drilldown_href: string } | null = null;
      if (!integrity.ok) {
        const inc = db
          .prepare(
            `SELECT incident_id, drilldown_href
             FROM efos_incidents
             WHERE incident_key = ?
             LIMIT 1`,
          )
          .get(`anchor.immutability:${id}`) as
          | { incident_id: string; drilldown_href: string }
          | undefined;
        if (inc) incident = inc;
      }

      return sendOk(reply, {
        batch: {
          ...batch,
          explorer_tx_url_template: explorerTemplate,
          explorer_tx_url: explorerUrl,
        },
        anchor_integrity: integrity,
        anchor_integrity_incident: incident,
      });
    },
  );

  // ── POST /efos/ops/ledger/anchors/batches/:id/submit ────────
  fastify.post(
    '/efos/ops/ledger/anchors/batches/:id/submit',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id } = req.params as { id: string };
      const body = (req.body ?? {}) as Record<string, unknown>;
      const txHash = String(body.tx_hash ?? '').trim();

      if (!txHash) return sendBadRequest(reply, 'tx_hash is required');

      const batch = db.prepare(SQL_GET_BATCH).get(id) as Record<string, unknown> | undefined;
      if (!batch) return sendNotFound(reply, 'Ops ledger anchor batch not found');

      if (batch.status !== 'created') {
        return reply.code(409).send({
          ok: false,
          error: {
            code: 'ops.anchor.invalid_status',
            message: `Cannot submit — batch is "${batch.status}", expected "created".`,
          },
        });
      }

      // Immutability gate
      if (batch.anchor_config_json && batch.anchor_config_hash) {
        try {
          assertAnchorConfigImmutable({
            anchor_config_json: batch.anchor_config_json as string,
            anchor_config_hash: batch.anchor_config_hash as string,
          });
        } catch (e: unknown) {
          if (e instanceof AnchorImmutabilityError) {
            return replyWithIncident(
              db,
              reply,
              id,
              e.message,
              e.code,
              (req as any).routerPath ?? req.url,
            );
          }
        }
      }

      db.prepare(SQL_UPDATE_SUBMIT).run(txHash, nowIso(), id);

      const updated = db.prepare(SQL_GET_BATCH).get(id);
      return sendOk(reply, updated);
    },
  );

  // ── POST /efos/ops/ledger/anchors/batches/:id/confirm ───────
  fastify.post(
    '/efos/ops/ledger/anchors/batches/:id/confirm',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id } = req.params as { id: string };
      const body = (req.body ?? {}) as Record<string, unknown>;

      const batch = db.prepare(SQL_GET_BATCH).get(id) as Record<string, unknown> | undefined;
      if (!batch) return sendNotFound(reply, 'Ops ledger anchor batch not found');

      if (batch.status !== 'submitted') {
        return reply.code(409).send({
          ok: false,
          error: {
            code: 'ops.anchor.invalid_status',
            message: `Cannot confirm — batch is "${batch.status}", expected "submitted".`,
          },
        });
      }

      // Immutability gate
      if (batch.anchor_config_json && batch.anchor_config_hash) {
        try {
          assertAnchorConfigImmutable({
            anchor_config_json: batch.anchor_config_json as string,
            anchor_config_hash: batch.anchor_config_hash as string,
          });
        } catch (e: unknown) {
          if (e instanceof AnchorImmutabilityError) {
            return replyWithIncident(
              db,
              reply,
              id,
              e.message,
              e.code,
              (req as any).routerPath ?? req.url,
            );
          }
        }
      }

      const confirmedAt = body.confirmed_at
        ? String(body.confirmed_at)
        : nowIso();

      db.prepare(SQL_UPDATE_CONFIRM).run(confirmedAt, id);

      const updated = db.prepare(SQL_GET_BATCH).get(id);
      return sendOk(reply, updated);
    },
  );

  // ── POST /efos/ops/ledger/anchors/batches/:id/verify-onchain ─
  fastify.post(
    '/efos/ops/ledger/anchors/batches/:id/verify-onchain',
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { id } = req.params as { id: string };
      const batch = db.prepare(SQL_GET_BATCH).get(id) as Record<string, unknown> | undefined;

      if (!batch) return sendNotFound(reply, 'Ops ledger anchor batch not found');

      if (!batch.tx_hash) {
        return reply.code(409).send({
          ok: false,
          error: { code: 'verify.no_tx_hash', message: 'Batch has no tx_hash to verify.' },
        });
      }

      // Immutability gate + auto-raise incident
      if (batch.anchor_config_json && batch.anchor_config_hash) {
        try {
          assertAnchorConfigImmutable({
            anchor_config_json: batch.anchor_config_json as string,
            anchor_config_hash: batch.anchor_config_hash as string,
          });
        } catch (e: unknown) {
          if (e instanceof AnchorImmutabilityError) {
            return replyWithIncident(
              db,
              reply,
              id,
              e.message,
              e.code,
              (req as any).routerPath ?? req.url,
            );
          }
        }
      }

      // Load chain registry for live RPC URL
      const reg = db.prepare(SQL_GET_CHAIN_REGISTRY_FOR_VERIFY).get(
        batch.chain_id as string,
        batch.network as string,
      ) as { rpc_url: string | null; tx_hash_kind: string; anchor_contract_address: string | null } | undefined;

      if (!reg) {
        return reply.code(409).send({
          ok: false,
          error: {
            code: 'verify.no_chain_registry',
            message: `No chain registry for ${batch.chain_id}/${batch.network}.`,
          },
        });
      }

      if (reg.tx_hash_kind !== 'evm') {
        return reply.code(409).send({
          ok: false,
          error: {
            code: 'verify.unsupported_chain',
            message: `Unsupported chain type: ${reg.tx_hash_kind}. Only EVM chains supported.`,
          },
        });
      }

      if (!reg.rpc_url) {
        return reply.code(409).send({
          ok: false,
          error: {
            code: 'verify.rpc_missing',
            message: `RPC URL not configured for ${batch.chain_id}/${batch.network}.`,
          },
        });
      }

      // Resolve anchor mode from batch snapshot
      const anchorContract =
        (batch.anchor_contract_address as string) ?? reg.anchor_contract_address ?? null;
      const anchorEventSig =
        (batch.anchor_event_sig as string) ??
        'TailAnchorBatchCommitted(bytes32,bytes32,string,address,uint256)';

      let anchorMode: 'evm.event' | 'evm.calldata';
      if (batch.anchor_mode === 'evm.event' || batch.anchor_mode === 'evm.calldata') {
        anchorMode = batch.anchor_mode;
      } else if (anchorContract) {
        anchorMode = 'evm.event';
      } else {
        anchorMode = 'evm.calldata';
      }

      const ctx: VerifyContext = {
        chain_id: batch.chain_id as string,
        network: batch.network as string,
        rpc_url: reg.rpc_url,
        tx_hash: batch.tx_hash as string,
        anchor_mode: anchorMode,
        anchor_contract_address: anchorContract,
        anchor_event_sig: anchorEventSig,
        expected_merkle_root: strip0x(batch.merkle_root as string),
        expected_payload_sha256: strip0x(batch.payload_sha256 as string),
        batch_id: id,
      };

      // Execute chain adapter
      const adapter = new EvmChainAdapter();
      let result: VerifyResult;
      try {
        result = await adapter.verifyCommitment(ctx);
      } catch (e: unknown) {
        result = {
          onchain_ok: false,
          error_code: 'rpc_error',
          error_message: e instanceof Error ? e.message : 'RPC communication error',
        };
      }

      // Persist audit record
      const checkedAt = nowIso();
      const verificationId = `vfy_${newId()}`;

      db.prepare(SQL_INSERT_VERIFICATION).run(
        verificationId,
        id,
        batch.chain_id as string,
        batch.network as string,
        batch.tx_hash as string,
        anchorMode,
        anchorContract,
        anchorEventSig,
        batch.merkle_root as string,
        batch.payload_sha256 as string,
        result.extracted_merkle_root ?? null,
        result.extracted_payload_sha256 ?? null,
        result.onchain_ok ? 1 : 0,
        result.error_code ?? null,
        result.error_message ?? null,
        checkedAt,
      );

      // Update batch verification columns
      db.prepare(SQL_UPDATE_VERIFY).run(
        result.onchain_ok ? 1 : 0,
        checkedAt,
        result.onchain_ok
          ? null
          : `${result.error_code ?? 'error'}: ${result.error_message ?? 'failed'}`,
        id,
      );

      return sendOk(reply, {
        batch_id: id,
        tx_hash: batch.tx_hash as string,
        verification_id: verificationId,
        anchor_mode: anchorMode,
        result: {
          onchain_ok: result.onchain_ok,
          extracted_merkle_root: result.extracted_merkle_root ?? null,
          extracted_payload_sha256: result.extracted_payload_sha256 ?? null,
          error_code: result.error_code ?? null,
          error_message: result.error_message ?? null,
          checked_at: checkedAt,
        },
      });
    },
  );
}
