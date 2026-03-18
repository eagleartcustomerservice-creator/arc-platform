/**
 * EFOS Tail Anchor Verify Service — On-chain Commitment Verification
 *
 * Orchestrates the verification of tail anchor batch commitments against
 * their on-chain transactions. Uses pluggable chain adapters (today: EVM)
 * to extract commitments from tx data and compare against expected values.
 *
 * Produces:
 *   1. An immutable audit row in efos_chain_tx_verifications
 *   2. Updated verification status on the batch row itself
 *
 * Functions:
 *   verifyBatchOnchain()   — run a full verification cycle
 *   listVerifications()    — fetch audit trail for a batch
 */

import type { Database } from 'better-sqlite3';
import type { VerifyContext, VerifyResult } from '../lib/chainAdapter.js';
import { EvmChainAdapter } from '../lib/chainAdapterEvm.js';
import { nowIso, newId } from './efosUtil.js';
import {
  assertAnchorConfigImmutable,
  AnchorImmutabilityError,
} from '../lib/immutabilityGate.js';

// ── Types ───────────────────────────────────────────────────

export interface BatchForVerify {
  batch_id: string;
  chain_id: string;
  network: string;
  merkle_root: string;
  payload_sha256: string;
  tx_hash: string | null;
  anchor_mode: string | null;
  anchor_contract_address: string | null;
  anchor_event_sig: string | null;
  anchor_config_json: string | null;
  anchor_config_hash: string | null;
}

export interface ChainRegistryRow {
  rpc_url: string | null;
  tx_hash_kind: string;
  anchor_contract_address: string | null;
}

export interface VerificationRecord {
  verification_id: string;
  batch_id: string;
  chain_id: string;
  network: string;
  tx_hash: string;
  anchor_mode: string;
  anchor_contract_address: string | null;
  anchor_event_sig: string | null;
  expected_merkle_root: string;
  expected_payload_sha256: string;
  extracted_merkle_root: string | null;
  extracted_payload_sha256: string | null;
  ok: number;
  error_code: string | null;
  error_message: string | null;
  checked_at: string;
}

export interface VerifyBatchResult {
  ok: true;
  batch_id: string;
  tx_hash: string;
  verification_id: string;
  anchor_mode: 'evm.event' | 'evm.calldata';
  result: {
    onchain_ok: boolean;
    extracted_merkle_root: string | null;
    extracted_payload_sha256: string | null;
    error_code: string | null;
    error_message: string | null;
    checked_at: string;
  };
}

export type VerifyBatchError = {
  ok: false;
  reason: string;
  code: string;
  status: number;
};

// ── SQL ─────────────────────────────────────────────────────

const SQL_GET_BATCH_FOR_VERIFY = `
  SELECT batch_id, chain_id, network, merkle_root, payload_sha256, tx_hash,
         anchor_mode, anchor_contract_address, anchor_event_sig,
         anchor_config_json, anchor_config_hash
  FROM efos_tail_anchor_batches
  WHERE batch_id = ?
`;

const SQL_GET_CHAIN_REGISTRY = `
  SELECT rpc_url, tx_hash_kind, anchor_contract_address
  FROM efos_chain_network_registry
  WHERE chain = ? AND network = ? AND is_enabled = 1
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

const SQL_UPDATE_BATCH_VERIFY = `
  UPDATE efos_tail_anchor_batches
  SET onchain_verified_ok = ?,
      onchain_verified_at = ?,
      onchain_verified_error = ?
  WHERE batch_id = ?
`;

const SQL_LIST_VERIFICATIONS = `
  SELECT *
  FROM efos_chain_tx_verifications
  WHERE batch_id = ?
  ORDER BY checked_at DESC
  LIMIT ?
`;

// ── Service ─────────────────────────────────────────────────

/**
 * Run on-chain verification for a tail anchor batch.
 *
 * 1. Load batch
 * 2. Immutability gate — validate anchor config snapshot
 * 3. Load chain registry (RPC URL only — anchor config from snapshot)
 * 4. Resolve anchor mode from snapshot
 * 5. Execute chain adapter to extract + compare commitment
 * 6. Persist audit record
 * 7. Update batch verification columns
 */
export async function verifyBatchOnchain(
  db: Database,
  batchId: string,
): Promise<VerifyBatchResult | VerifyBatchError> {
  // ── 1. Load batch ──────────────────────────────────────
  const batch = db.prepare(SQL_GET_BATCH_FOR_VERIFY).get(batchId) as
    | BatchForVerify
    | undefined;

  if (!batch) {
    return {
      ok: false,
      reason: 'Batch not found.',
      code: 'not_found.batch',
      status: 404,
    };
  }

  if (!batch.tx_hash) {
    return {
      ok: false,
      reason: 'Batch has no tx_hash to verify.',
      code: 'verify.no_tx_hash',
      status: 409,
    };
  }

  // ── 2. Immutability gate ───────────────────────────────
  // If the batch has a snapshot, validate it before proceeding.
  // This prevents verifying a batch whose config was tampered with.
  if (batch.anchor_config_json && batch.anchor_config_hash) {
    try {
      assertAnchorConfigImmutable(batch);
    } catch (e: unknown) {
      if (e instanceof AnchorImmutabilityError) {
        return {
          ok: false,
          reason: e.message,
          code: e.code,
          status: 409,
        };
      }
    }
  }

  // ── 3. Load chain registry (for RPC URL only) ────────
  // Anchor config comes from the batch snapshot (immutable).
  // The registry is only needed for the live RPC URL endpoint.
  const reg = db.prepare(SQL_GET_CHAIN_REGISTRY).get(
    batch.chain_id,
    batch.network,
  ) as ChainRegistryRow | undefined;

  if (!reg) {
    return {
      ok: false,
      reason: `No chain registry config for ${batch.chain_id}/${batch.network}.`,
      code: 'verify.no_chain_registry',
      status: 409,
    };
  }

  if (reg.tx_hash_kind !== 'evm') {
    return {
      ok: false,
      reason: `Unsupported chain type: ${reg.tx_hash_kind}. Only EVM chains supported.`,
      code: 'verify.unsupported_chain',
      status: 409,
    };
  }

  if (!reg.rpc_url) {
    return {
      ok: false,
      reason: `RPC URL not configured for ${batch.chain_id}/${batch.network}.`,
      code: 'verify.rpc_missing',
      status: 409,
    };
  }

  // ── 4. Resolve anchor mode from snapshot ──────────────
  //
  // Gold standard: evm.event — parse event logs from the anchor contract.
  // Fallback only: evm.calldata — parse tx input for marker string.
  //
  // Batch-level config (snapshotted at creation) is the source of truth.
  // Registry is only used as fallback for legacy batches without snapshots.

  const anchorContract =
    batch.anchor_contract_address ?? reg.anchor_contract_address ?? null;
  const anchorEventSig =
    batch.anchor_event_sig ??
    'TailAnchorBatchCommitted(bytes32,bytes32,string,address,uint256)';

  let anchorMode: 'evm.event' | 'evm.calldata';

  if (batch.anchor_mode === 'evm.event' || batch.anchor_mode === 'evm.calldata') {
    // Explicit batch-level config (snapshotted at creation) — highest priority
    anchorMode = batch.anchor_mode;
  } else if (anchorContract) {
    // Anchor contract configured → use event mode (gold standard)
    anchorMode = 'evm.event';
  } else {
    // No contract → fall back to calldata parsing
    anchorMode = 'evm.calldata';
  }

  // Strip 0x prefix from expected hashes for consistent comparison
  const strip0x = (h: string) => (h.startsWith('0x') ? h.slice(2) : h);

  const ctx: VerifyContext = {
    chain_id: batch.chain_id,
    network: batch.network,
    rpc_url: reg.rpc_url,
    tx_hash: batch.tx_hash,
    anchor_mode: anchorMode,
    anchor_contract_address: anchorContract,
    anchor_event_sig: anchorEventSig,
    expected_merkle_root: strip0x(batch.merkle_root),
    expected_payload_sha256: strip0x(batch.payload_sha256),
    batch_id: batch.batch_id,
  };

  // ── 5. Execute chain adapter ───────────────────────────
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

  // ── 6. Persist audit record ────────────────────────────
  const checkedAt = nowIso();
  const verificationId = `vfy_${newId()}`;

  db.prepare(SQL_INSERT_VERIFICATION).run(
    verificationId,
    batch.batch_id,
    batch.chain_id,
    batch.network,
    batch.tx_hash,
    anchorMode,
    anchorContract,
    anchorEventSig,
    batch.merkle_root,
    batch.payload_sha256,
    result.extracted_merkle_root ?? null,
    result.extracted_payload_sha256 ?? null,
    result.onchain_ok ? 1 : 0,
    result.error_code ?? null,
    result.error_message ?? null,
    checkedAt,
  );

  // ── 7. Update batch verification columns ───────────────
  db.prepare(SQL_UPDATE_BATCH_VERIFY).run(
    result.onchain_ok ? 1 : 0,
    checkedAt,
    result.onchain_ok
      ? null
      : `${result.error_code ?? 'error'}: ${result.error_message ?? 'failed'}`,
    batch.batch_id,
  );

  return {
    ok: true,
    batch_id: batch.batch_id,
    tx_hash: batch.tx_hash,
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
  };
}

/**
 * List verification audit records for a batch.
 */
export function listVerifications(
  db: Database,
  batchId: string,
  limit = 20,
): VerificationRecord[] {
  const cap = Math.min(limit, 100);
  return db
    .prepare(SQL_LIST_VERIFICATIONS)
    .all(batchId, cap) as VerificationRecord[];
}
