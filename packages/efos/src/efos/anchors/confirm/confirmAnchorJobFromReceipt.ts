/**
 * confirmAnchorJobFromReceipt
 *
 * Race-proof, multi-attempt receipt scanner shared by both
 * anchorConfirmWorker (passive 15-second poller) and anchorSupervisorV2
 * (active 30-second supervisor).
 *
 * Logic:
 *   1. Check the primary hash (current_tx_hash ?? tx_hash).
 *   2. On receipt_not_found scan every efos_tx_attempts row newest→oldest —
 *      handles the race where an earlier replacement was mined before the
 *      latest one was seen by the node.
 *   3. Write verify_checked_at every call (idempotent).
 *   4. On confirm: write status='confirmed', back-fill attestation tx_hash.
 *   5. On permanent failure: write status='failed'.
 *   6. On transient: leave status='submitted', return outcome='pending'.
 */

import { nowIso } from '../../../services/efosUtil.js';
import { verifyAnchorJobByKind } from '../verifyAnchorJobByKind.js';

const PERMANENT_FAIL_REASONS = new Set(['tx_failed', 'commitment_mismatch']);

export type ConfirmOutcome = 'confirmed' | 'failed' | 'pending';

export interface ConfirmResult {
  outcome: ConfirmOutcome;
  confirmedHash?: string;
  reason?: string;
}

export async function confirmAnchorJobFromReceipt(
  db: any,
  log: any,
  job: any,
): Promise<ConfirmResult> {
  const primaryHash = (job.current_tx_hash ?? job.tx_hash) as string | null;
  if (!primaryHash) return { outcome: 'pending', reason: 'no_tx_hash' };

  let res = await verifyAnchorJobByKind(db, { ...job, tx_hash: primaryHash });

  let confirmedHash = primaryHash;

  // ── Scan older attempts when the primary hash has no receipt yet ────────────
  // An earlier replacement tx may have been mined while the latest was pending.
  if (!res.ok && res.reason === 'receipt_not_found') {
    const olderAttempts = db
      .prepare(
        `SELECT tx_hash FROM efos_tx_attempts
         WHERE anchor_job_id = ? AND tx_hash != ?
         ORDER BY created_at DESC
         LIMIT 10`,
      )
      .all(job.id, primaryHash) as { tx_hash: string }[];

    for (const attempt of olderAttempts) {
      const altRes = await verifyAnchorJobByKind(db, { ...job, tx_hash: attempt.tx_hash });

      if (altRes.ok || PERMANENT_FAIL_REASONS.has(altRes.reason ?? '')) {
        res          = altRes;
        confirmedHash = attempt.tx_hash;
        break;
      }
    }
  }

  const now = nowIso();

  // Always stamp the last check time + observed commitment (idempotent).
  db.prepare(
    `UPDATE efos_anchor_jobs
     SET verified_commitment_sha256 = ?,
         verify_checked_at          = ?
     WHERE id = ?`,
  ).run(res.observed_commitment_sha256 ?? null, now, job.id);

  if (res.ok) {
    db.prepare(
      `UPDATE efos_anchor_jobs
       SET status           = 'confirmed',
           confirmed_at     = ?,
           current_tx_hash  = ?,
           tx_hash          = ?
       WHERE id = ? AND status = 'submitted'`,
    ).run(now, confirmedHash, confirmedHash, job.id);

    // Back-fill tx_hash onto linked attestations (idempotent).
    db.prepare(
      `UPDATE efos_derivative_verify_attestations
       SET tx_hash = ?
       WHERE anchor_job_id = ? AND (tx_hash IS NULL OR tx_hash != ?)`,
    ).run(confirmedHash, job.id, confirmedHash);

    log.info(
      { anchor_job_id: job.id, chain_key: job.chain_key, tx_hash: confirmedHash },
      'confirmAnchorJobFromReceipt: job confirmed on-chain',
    );

    return { outcome: 'confirmed', confirmedHash };
  }

  if (PERMANENT_FAIL_REASONS.has(res.reason ?? '')) {
    db.prepare(
      `UPDATE efos_anchor_jobs
       SET status         = 'failed',
           failure_code   = ?,
           failure_detail = ?
       WHERE id = ? AND status = 'submitted'`,
    ).run(`anchor.${res.reason}`, JSON.stringify(res), job.id);

    log.warn(
      { anchor_job_id: job.id, reason: res.reason, observed: res.observed_commitment_sha256 },
      'confirmAnchorJobFromReceipt: job permanently failed',
    );

    return { outcome: 'failed', reason: res.reason };
  }

  // Transient: receipt_not_found, rpc_fetch_error, etc.
  return { outcome: 'pending', reason: res.reason };
}
