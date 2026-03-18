/**
 * verifyAnchorJobByKind
 *
 * Kind-aware on-chain verification dispatcher.
 *
 * Routes verification to the correct event decoder based on anchor job kind:
 *
 *   kind = 'critical_mismatch_anchor'
 *     → Anchored(bytes32 merkleRoot, bytes32 commitmentHash, bytes32 configHash)
 *       (three-arg event emitted by upgraded anchor contracts)
 *
 *   all other kinds
 *     → Commitment(bytes32 merkleRoot)
 *       (single-arg event used by ops_ledger_tail batch jobs)
 *
 * Returns a VerifyAnchorResult-compatible object that confirmAnchorJobFromReceipt
 * and the /verify-onchain route handler both consume.
 *
 * Callers pass the job row (from efos_anchor_jobs) with an explicit tx_hash
 * override so the caller controls which hash to check (primary vs. fallback):
 *
 *   await verifyAnchorJobByKind(db, { ...job, tx_hash: primaryHash });
 */

import { verifyAnchorJobOnchain } from './verifyAnchorJobOnchain.js';
import { verifyEvmAnchoredEvent } from '../../lib/chain/evm_anchor_verify.js';

// ── VerifyAnchorResult ────────────────────────────────────────────────────────
// Compatible with verifyAnchorJobOnchain's return shape.

export interface VerifyAnchorResult {
  ok: boolean;
  reason?: string;
  /** Observed commitment hash as a hex string (for idempotent DB back-fill). */
  observed_commitment_sha256?: string;
  explorer_href?: string;
}

// ── Main ──────────────────────────────────────────────────────────────────────

/**
 * Verify a submitted anchor job on-chain using the ABI appropriate for its kind.
 *
 * @param db   better-sqlite3 Database instance (typed `any` to match project convention)
 * @param job  efos_anchor_jobs row — must include:
 *               kind, chain_key, tx_hash, commitment_sha256, calldata_hex
 *             Pass `{ ...jobRow, tx_hash: chosenHash }` to override which hash
 *             to inspect (e.g. current_tx_hash ?? tx_hash for the primary check).
 */
export async function verifyAnchorJobByKind(
  db: any,
  job: {
    kind: string;
    chain_key: string;
    tx_hash: string;
    commitment_sha256: string;
    calldata_hex: string;
    [key: string]: unknown;
  },
): Promise<VerifyAnchorResult> {
  // ── critical_mismatch_anchor → three-arg Anchored event ───────────────────
  if (job.kind === 'critical_mismatch_anchor') {
    const [chain, network] = job.chain_key.split(':');

    const chainRow = db
      .prepare(
        `SELECT rpc_url, explorer_tx_url_template, anchor_contract_address
         FROM   efos_chain_network_registry
         WHERE  chain = ? AND network = ? AND is_enabled = 1`,
      )
      .get(chain, network) as
      | {
          rpc_url: string | null;
          explorer_tx_url_template: string | null;
          anchor_contract_address: string | null;
        }
      | undefined;

    if (!chainRow?.rpc_url) {
      return { ok: false, reason: 'rpc_not_configured' };
    }

    // calldata_hex is stored as "0x" + 64-char merkle_root hex.
    const merkle_root = job.calldata_hex.replace(/^0x/, '');

    const res = await verifyEvmAnchoredEvent({
      rpc_url:                    chainRow.rpc_url,
      tx_hash:                    job.tx_hash,
      anchor_contract_address:    chainRow.anchor_contract_address,
      explorer_tx_url_template:   chainRow.explorer_tx_url_template,
      expected_merkle_root:       merkle_root,
      expected_commitment_sha256: job.commitment_sha256,
    });

    return {
      ok:                         res.ok,
      reason:                     res.reason,
      observed_commitment_sha256: res.observed?.commitment_hash,
      explorer_href:              res.explorer_href,
    };
  }

  // ── all other kinds → legacy Commitment(bytes32) single-arg event ─────────
  return verifyAnchorJobOnchain(db, {
    chain_key:                  job.chain_key,
    tx_hash:                    job.tx_hash,
    expected_commitment_sha256: job.commitment_sha256,
  });
}
