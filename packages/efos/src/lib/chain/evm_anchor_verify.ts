/**
 * EVM Anchored Event Verifier
 *
 * Checks a submitted transaction receipt for the three-argument on-chain event:
 *
 *   event Anchored(bytes32 merkleRoot, bytes32 commitmentHash, bytes32 configHash)
 *
 * Used by `critical_mismatch_anchor` jobs created by tail_anchor_critical.ts.
 * The existing `verifyAnchorJobOnchain.ts` handles the older single-arg
 * `Commitment(bytes32)` event used by `ops_ledger_tail` jobs.
 *
 * Both verifiers return a VerifyAnchorResult-compatible shape so that
 * `verifyAnchorJobByKind` can dispatch and upstream code remains unchanged.
 */

import { ethers, Interface } from 'ethers';
import { renderExplorerTxUrl } from '../explorer.js';

// ── ABI + topic0 ─────────────────────────────────────────────────────────────

const ANCHORED_ABI = [
  'event Anchored(bytes32 merkleRoot, bytes32 commitmentHash, bytes32 configHash)',
];

const ANCHORED_IFACE = new Interface(ANCHORED_ABI);

// topicHash is the keccak256 of the event signature — e.g.
//   keccak256("Anchored(bytes32,bytes32,bytes32)")
const ANCHORED_TOPIC0 = ANCHORED_IFACE.getEvent('Anchored')!.topicHash;

// ── Types ─────────────────────────────────────────────────────────────────────

export type EvmAnchorVerifyReason =
  | 'confirmed'
  | 'receipt_not_found'
  | 'tx_failed'
  | 'event_not_found'
  | 'commitment_mismatch'
  | 'rpc_not_configured'
  | 'rpc_fetch_error';

export interface EvmAnchorVerifyResult {
  ok: boolean;
  reason: EvmAnchorVerifyReason;
  /** Decoded event fields when the log was found (present even on mismatch). */
  observed?: {
    merkle_root: string;      // normalised lowercase 64-char hex (no 0x)
    commitment_hash: string;  // normalised lowercase 64-char hex (no 0x)
    config_hash: string;      // normalised lowercase 64-char hex (no 0x)
  };
  blockNumber?: number;
  explorer_href?: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Normalise a bytes32 value (with or without 0x) to lowercase 64-char hex. */
function normB32(v: string): string {
  return v.replace(/^0x/, '').toLowerCase().padStart(64, '0');
}

// ── Main ──────────────────────────────────────────────────────────────────────

/**
 * Fetch a transaction receipt from the chain and look for an
 * `Anchored(bytes32,bytes32,bytes32)` log that matches the expected values.
 *
 * @param args.rpc_url                    JSON-RPC endpoint URL.
 * @param args.tx_hash                    Transaction hash to inspect.
 * @param args.anchor_contract_address    Optional — filter logs by emitter.
 * @param args.explorer_tx_url_template   Optional — template for explorer link.
 * @param args.expected_merkle_root       Expected merkleRoot (64-char hex).
 * @param args.expected_commitment_sha256 Expected commitmentHash (64-char hex).
 */
export async function verifyEvmAnchoredEvent(args: {
  rpc_url: string;
  tx_hash: string;
  anchor_contract_address?: string | null;
  explorer_tx_url_template?: string | null;
  expected_merkle_root: string;
  expected_commitment_sha256: string;
}): Promise<EvmAnchorVerifyResult> {
  // Build explorer href eagerly — useful even on failure for the operator link.
  const explorer_href =
    args.explorer_tx_url_template
      ? renderExplorerTxUrl(args.explorer_tx_url_template, args.tx_hash)
      : undefined;

  // ── 1. Connect to RPC ─────────────────────────────────────────────────────
  let provider: ethers.JsonRpcProvider;
  try {
    provider = new ethers.JsonRpcProvider(args.rpc_url);
  } catch {
    return { ok: false, reason: 'rpc_not_configured', explorer_href };
  }

  // ── 2. Fetch receipt ──────────────────────────────────────────────────────
  let receipt: ethers.TransactionReceipt | null;
  try {
    receipt = await provider.getTransactionReceipt(args.tx_hash);
  } catch {
    return { ok: false, reason: 'rpc_fetch_error', explorer_href };
  }

  if (!receipt) {
    return { ok: false, reason: 'receipt_not_found', explorer_href };
  }

  // ── 3. Check tx status ────────────────────────────────────────────────────
  if (receipt.status !== 1) {
    return {
      ok: false,
      reason: 'tx_failed',
      blockNumber: receipt.blockNumber,
      explorer_href,
    };
  }

  // ── 4. Find Anchored log ──────────────────────────────────────────────────
  const contractFilter = args.anchor_contract_address?.toLowerCase() ?? null;

  const anchorLogs = receipt.logs.filter((log) => {
    if (log.topics[0] !== ANCHORED_TOPIC0) return false;
    if (contractFilter && log.address.toLowerCase() !== contractFilter) return false;
    return true;
  });

  if (!anchorLogs.length) {
    return {
      ok: false,
      reason: 'event_not_found',
      blockNumber: receipt.blockNumber,
      explorer_href,
    };
  }

  // ── 5. Decode first matching log ─────────────────────────────────────────
  const log = anchorLogs[0]!;
  let decoded: ethers.Result;
  try {
    decoded = ANCHORED_IFACE.decodeEventLog('Anchored', log.data, log.topics);
  } catch {
    return {
      ok: false,
      reason: 'event_not_found',
      blockNumber: receipt.blockNumber,
      explorer_href,
    };
  }

  const observed = {
    merkle_root:     normB32(decoded[0] as string),
    commitment_hash: normB32(decoded[1] as string),
    config_hash:     normB32(decoded[2] as string),
  };

  // ── 6. Compare to expected values ────────────────────────────────────────
  const expectedMerkle      = normB32(args.expected_merkle_root);
  const expectedCommitment  = normB32(args.expected_commitment_sha256);

  const ok =
    observed.merkle_root     === expectedMerkle &&
    observed.commitment_hash === expectedCommitment;

  return {
    ok,
    reason: ok ? 'confirmed' : 'commitment_mismatch',
    observed,
    blockNumber: receipt.blockNumber,
    explorer_href,
  };
}
