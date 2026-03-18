/**
 * rebroadcastLatestAttempt
 *
 * Mempool-drop detector action: re-sends the latest signed transaction bytes
 * to the network WITHOUT re-signing.  Because the payload is identical the
 * tx_hash does not change, so no new efos_tx_attempts row is inserted.
 *
 * Use-case:
 *   Some nodes prune their mempool during sustained congestion.  The tx is
 *   valid and correctly priced, it simply needs to be re-injected so miners
 *   can see it again.
 *
 * Called by anchorSupervisorV2 when getTransactionByHash() returns null for
 * the current_tx_hash but no receipt has been found yet.
 */

import { nowIso } from '../../../services/efosUtil.js';
import { EthersEvmRpc } from '../rpc/EthersEvmRpc.js';

export interface RebroadcastResult {
  /** The (unchanged) tx_hash of the rebroadcasted transaction. */
  tx_hash: string;
  /** Same as tx_hash — provided for symmetry with replaceWithTargetFees. */
  original_tx_hash: string;
}

export async function rebroadcastLatestAttempt(
  db: any,
  chainRpcUrl: string,
  jobId: string,
): Promise<RebroadcastResult> {
  // ── 1. Load latest attempt that has raw_tx_hex ────────────────────────────
  const attempt = db
    .prepare(
      `SELECT tx_hash, raw_tx_hex
       FROM efos_tx_attempts
       WHERE anchor_job_id = ? AND raw_tx_hex IS NOT NULL
       ORDER BY created_at DESC
       LIMIT 1`,
    )
    .get(jobId) as { tx_hash: string; raw_tx_hex: string } | undefined;

  if (!attempt?.raw_tx_hex) {
    throw Object.assign(
      new Error('no signed attempt with raw_tx_hex found for this anchor job'),
      { code: 'efos.anchor_job.no_raw_tx', status: 400 },
    );
  }

  // ── 2. Re-broadcast (same bytes → same hash) ──────────────────────────────
  const evm = new EthersEvmRpc();

  // sendRawTx may throw if the tx is already known (already in mempool / mined)
  // or return the same hash.  Both outcomes are acceptable.
  let broadcastedHash: string;
  try {
    broadcastedHash = await evm.sendRawTx(chainRpcUrl, attempt.raw_tx_hex);
  } catch (err: any) {
    // "known transaction" / "already known" is benign — it means the node still
    // has it; update counters anyway so the supervisor doesn't keep retrying.
    const msg: string = err?.message ?? '';
    const isKnown =
      msg.toLowerCase().includes('already known') ||
      msg.toLowerCase().includes('known transaction') ||
      msg.toLowerCase().includes('nonce too low');

    if (!isKnown) throw err;

    broadcastedHash = attempt.tx_hash;
  }

  // ── 3. Update job counters ─────────────────────────────────────────────────
  db.prepare(
    `UPDATE efos_anchor_jobs
     SET rebroadcast_count    = rebroadcast_count + 1,
         last_rebroadcast_at  = ?
     WHERE id = ? AND status = 'submitted'`,
  ).run(nowIso(), jobId);

  return { tx_hash: broadcastedHash, original_tx_hash: attempt.tx_hash };
}
