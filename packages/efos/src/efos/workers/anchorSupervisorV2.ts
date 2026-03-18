/**
 * anchorSupervisorV2
 *
 * Unified 30-second supervisor that replaces stuckTxBumpWorker.
 * Runs alongside anchorConfirmWorker (15-second passive confirm poller).
 *
 * Per-cycle logic for each submitted anchor job:
 *
 *   1. Confirm scan — call confirmAnchorJobFromReceipt(); skip remaining steps if confirmed/failed.
 *   2. Pending age — compute from submitted_at.
 *   3. maxPendingSec — mark job failed if hard deadline exceeded.
 *   4. Incident thresholds — upsert warn/critical/severe incidents into efos_incidents.
 *   5. replacement_error_count gate — mark job failed if >= policy.incident.maxReplacementErrors.
 *   6. Mempool presence check — getTransactionByHash(current_tx_hash).
 *      a. If null (dropped): rebroadcast if within dropMaxRebroadcasts + time gate.
 *      b. If stuck (in mempool or past rebroadcast window): ladder-based replacement.
 *   7. Write last_anchor_decision_json + last_anchor_decision_at for ops visibility.
 */

import { nowIso } from '../../services/efosUtil.js';
import { EthersEvmRpc } from '../anchors/rpc/EthersEvmRpc.js';
import { DEFAULT_FEE_POLICY, type FeePolicy } from '../anchors/gas/FeePolicy.js';
import { computeLadderFees } from '../anchors/gas/ladder.js';
import { confirmAnchorJobFromReceipt } from '../anchors/confirm/confirmAnchorJobFromReceipt.js';
import { rebroadcastLatestAttempt } from '../anchors/rebroadcast/rebroadcastLatest.js';
import { replaceWithTargetFees } from '../anchors/submit/replaceWithTargetFees.js';
import crypto from 'node:crypto';

const POLL_INTERVAL_MS = 30_000;
const BATCH_LIMIT      = 25;

export interface AnchorSupervisorV2Handle {
  stop: () => void;
}

export function startAnchorSupervisorV2(db: any, log: any): AnchorSupervisorV2Handle {
  let stopped = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  const evm = new EthersEvmRpc();

  async function runOnce(): Promise<void> {
    let jobs: any[];
    try {
      jobs = db
        .prepare(
          `SELECT *,
                  COALESCE(current_tx_hash, tx_hash) AS poll_hash
           FROM efos_anchor_jobs
           WHERE status = 'submitted'
             AND (current_tx_hash IS NOT NULL OR tx_hash IS NOT NULL)
           ORDER BY submitted_at ASC
           LIMIT ?`,
        )
        .all(BATCH_LIMIT) as any[];
    } catch (err: any) {
      log.warn({ error: err.message }, 'anchorSupervisorV2: db query failed');
      return;
    }

    for (const job of jobs) {
      if (stopped) break;
      try {
        await superviseCycle(db, log, evm, job);
      } catch (err: any) {
        log.warn(
          { error: err.message, anchor_job_id: job.id },
          'anchorSupervisorV2: unexpected error processing job',
        );
      }
    }
  }

  timer = setInterval(() => {
    if (stopped) return;
    runOnce().catch((err: any) => {
      log.warn({ error: err.message }, 'anchorSupervisorV2: unexpected error in runOnce');
    });
  }, POLL_INTERVAL_MS);

  log.info('anchorSupervisorV2: started (polling every 30s)');

  return {
    stop() {
      stopped = true;
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      log.info('anchorSupervisorV2: stopped');
    },
  };
}

// ─── Per-job cycle ────────────────────────────────────────────────────────────

async function superviseCycle(
  db: any,
  log: any,
  evm: EthersEvmRpc,
  job: any,
): Promise<void> {
  const pollHash = job.poll_hash as string;

  // ── Load chain config + merge policy ─────────────────────────────────────
  const [chain, network] = (job.chain_key as string).split(':');
  const chainRow = db
    .prepare(
      `SELECT rpc_url, fee_policy_json
       FROM efos_chain_network_registry
       WHERE chain = ? AND network = ? AND is_enabled = 1`,
    )
    .get(chain, network) as { rpc_url: string | null; fee_policy_json: string | null } | undefined;

  if (!chainRow?.rpc_url) return; // chain not configured — skip silently

  const policy: FeePolicy = {
    ...DEFAULT_FEE_POLICY,
    ...(chainRow.fee_policy_json ? JSON.parse(chainRow.fee_policy_json) : {}),
  };

  // ── 1. Confirm scan ───────────────────────────────────────────────────────
  const confirmResult = await confirmAnchorJobFromReceipt(db, log, job);
  if (confirmResult.outcome === 'confirmed' || confirmResult.outcome === 'failed') {
    writeDecision(db, job.id, { action: 'confirmed', outcome: confirmResult.outcome });
    return;
  }

  // ── 2. Pending age ────────────────────────────────────────────────────────
  const submittedAt    = job.submitted_at ?? job.created_at;
  const pendingAgeSec  = (Date.now() - new Date(submittedAt).getTime()) / 1_000;
  const bumpCount      = Number(job.bump_count      ?? 0);
  const rebroadcastCnt = Number(job.rebroadcast_count ?? 0);
  const replacErrCnt   = Number(job.replacement_error_count ?? 0);

  // ── 3. maxPendingSec hard deadline ────────────────────────────────────────
  if (pendingAgeSec >= policy.maxPendingSec) {
    db.prepare(
      `UPDATE efos_anchor_jobs
       SET status         = 'failed',
           failure_code   = 'anchor.max_pending_exceeded',
           failure_detail = ?
       WHERE id = ? AND status = 'submitted'`,
    ).run(
      JSON.stringify({ pendingAgeSec: Math.round(pendingAgeSec), maxPendingSec: policy.maxPendingSec }),
      job.id,
    );
    log.warn(
      { anchor_job_id: job.id, pending_age_sec: Math.round(pendingAgeSec) },
      'anchorSupervisorV2: max pending time exceeded — marking job failed',
    );
    writeDecision(db, job.id, { action: 'max_pending_exceeded', pendingAgeSec });
    return;
  }

  // ── 4. Incident thresholds ─────────────────────────────────────────────
  maybeUpsertIncident(db, log, job, pendingAgeSec, policy);

  // ── 5. replacement_error_count gate ──────────────────────────────────────
  if (replacErrCnt >= policy.incident.maxReplacementErrors) {
    db.prepare(
      `UPDATE efos_anchor_jobs
       SET status         = 'failed',
           failure_code   = 'anchor.replacement_error_limit',
           failure_detail = ?
       WHERE id = ? AND status = 'submitted'`,
    ).run(
      JSON.stringify({ replacement_error_count: replacErrCnt }),
      job.id,
    );
    log.warn(
      { anchor_job_id: job.id, replacement_error_count: replacErrCnt },
      'anchorSupervisorV2: replacement error limit reached — marking job failed',
    );
    writeDecision(db, job.id, { action: 'replacement_error_limit', replacErrCnt });
    return;
  }

  // ── 6. Check mempool presence ─────────────────────────────────────────────
  let inMempool: boolean;
  try {
    const txObj = await evm.getTransactionByHash(chainRow.rpc_url, pollHash);
    inMempool = txObj !== null;
  } catch {
    // RPC error — skip this cycle conservatively
    writeDecision(db, job.id, { action: 'skipped', reason: 'rpc_error_mempool_check' });
    return;
  }

  if (!inMempool) {
    // ── 6a. Dropped from mempool ────────────────────────────────────────────
    const lastRebroadcast = job.last_rebroadcast_at
      ? (Date.now() - new Date(job.last_rebroadcast_at as string).getTime()) / 1_000
      : Infinity;

    if (
      rebroadcastCnt < policy.dropMaxRebroadcasts &&
      lastRebroadcast >= policy.dropRebroadcastAfterSec
    ) {
      try {
        const rb = await rebroadcastLatestAttempt(db, chainRow.rpc_url, job.id);
        log.info(
          { anchor_job_id: job.id, tx_hash: rb.tx_hash, rebroadcast_count: rebroadcastCnt + 1 },
          'anchorSupervisorV2: tx dropped from mempool — rebroadcasted',
        );
        writeDecision(db, job.id, {
          action: 'rebroadcast',
          tx_hash: rb.tx_hash,
          rebroadcast_count: rebroadcastCnt + 1,
        });
      } catch (err: any) {
        log.warn(
          { anchor_job_id: job.id, error: err.message },
          'anchorSupervisorV2: rebroadcast failed',
        );
        incrementReplacementErrors(db, job.id);
        writeDecision(db, job.id, { action: 'rebroadcast_failed', error: err.message });
      }
      return;
    }
    // Fall through to ladder bump if rebroadcasts exhausted
  }

  // ── 6b. Ladder-based fee replacement ─────────────────────────────────────
  // Gate: stuck long enough + bump interval elapsed + bumps remaining
  if (pendingAgeSec < policy.stuckAfterSec) {
    writeDecision(db, job.id, { action: 'waiting', pendingAgeSec, stuckAfterSec: policy.stuckAfterSec });
    return;
  }

  if (bumpCount >= policy.maxBumps) {
    writeDecision(db, job.id, { action: 'bump_limit_reached', bumpCount, maxBumps: policy.maxBumps });
    return;
  }

  if (job.last_fee_bump_at) {
    const secSinceBump = (Date.now() - new Date(job.last_fee_bump_at as string).getTime()) / 1_000;
    if (secSinceBump < policy.minBumpIntervalSec) {
      writeDecision(db, job.id, { action: 'waiting', secSinceBump, minBumpIntervalSec: policy.minBumpIntervalSec });
      return;
    }
  }

  // Compute ladder fees from live baseFee
  let baseFeeWei: string;
  try {
    const feeData = await evm.getBaseFeeAndTip(chainRow.rpc_url);
    baseFeeWei = feeData.baseFeeWei;
  } catch {
    writeDecision(db, job.id, { action: 'skipped', reason: 'rpc_error_basefee_fetch' });
    return;
  }

  const fees = computeLadderFees({
    bumpCount,
    baseFeeWei,
    ladder:               policy.ladder,
    maxFeeCapWei:         policy.maxFeeCapWei,
    maxPriorityFeeCapWei: policy.maxPriorityFeeCapWei,
  });

  log.info(
    {
      anchor_job_id:          job.id,
      bump_count:             bumpCount,
      ladder_stage:           fees.stage,
      pending_age_sec:        Math.round(pendingAgeSec),
      new_tip_gwei:           (BigInt(fees.maxPriorityFeePerGasWei) / 1_000_000_000n).toString(),
      new_max_fee_gwei:       (BigInt(fees.maxFeePerGasWei) / 1_000_000_000n).toString(),
    },
    'anchorSupervisorV2: tx stuck — replacing with ladder fees',
  );

  try {
    const result = await replaceWithTargetFees(
      db,
      job.id,
      fees.maxPriorityFeePerGasWei,
      fees.maxFeePerGasWei,
    );
    writeDecision(db, job.id, {
      action: 'ladder_replace',
      stage:            fees.stage,
      tx_hash:          result.tx_hash,
      bump_count:       bumpCount + 1,
      baseFeeWei,
      maxPriorityFeePerGasWei: fees.maxPriorityFeePerGasWei,
      maxFeePerGasWei:         fees.maxFeePerGasWei,
    });
  } catch (err: any) {
    log.warn(
      { anchor_job_id: job.id, error: err.message },
      'anchorSupervisorV2: ladder replacement failed',
    );
    incrementReplacementErrors(db, job.id);
    writeDecision(db, job.id, { action: 'ladder_replace_failed', error: err.message });
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function writeDecision(db: any, jobId: string, decision: Record<string, unknown>): void {
  db.prepare(
    `UPDATE efos_anchor_jobs
     SET last_anchor_decision_json = ?,
         last_anchor_decision_at   = ?
     WHERE id = ?`,
  ).run(JSON.stringify(decision), nowIso(), jobId);
}

function incrementReplacementErrors(db: any, jobId: string): void {
  db.prepare(
    `UPDATE efos_anchor_jobs
     SET replacement_error_count = replacement_error_count + 1
     WHERE id = ?`,
  ).run(jobId);
}

/**
 * Upsert a warn / critical / severe incident into efos_incidents based on
 * how long the job has been pending.
 *
 * Uses incident_key = `anchor:{jobId}:{tier}` so each tier only fires once.
 */
function maybeUpsertIncident(
  db: any,
  log: any,
  job: any,
  pendingAgeSec: number,
  policy: FeePolicy,
): void {
  type Tier = { key: string; severity: string; threshold: number };
  const tiers: Tier[] = [
    { key: 'warn',     severity: 'warning',  threshold: policy.incident.warnAfterSec     },
    { key: 'critical', severity: 'critical',  threshold: policy.incident.criticalAfterSec },
    { key: 'page',     severity: 'severe',    threshold: policy.incident.pageAfterSec     },
  ];

  for (const tier of tiers) {
    if (pendingAgeSec < tier.threshold) continue;

    const incidentKey = `anchor:${job.id}:${tier.key}`;

    const existing = db
      .prepare(`SELECT incident_id FROM efos_incidents WHERE incident_key = ?`)
      .get(incidentKey);

    const now = nowIso();

    if (existing) {
      // Bump detection count + last_detected_at
      db.prepare(
        `UPDATE efos_incidents
         SET last_detected_at = ?,
             detected_count   = detected_count + 1,
             updated_at       = ?
         WHERE incident_key = ? AND status != 'resolved'`,
      ).run(now, now, incidentKey);
    } else {
      const incidentId = `inc_${crypto.randomUUID()}`;
      const message    = `Anchor job ${job.id} has been pending for ${Math.round(pendingAgeSec)}s (threshold: ${tier.threshold}s)`;
      try {
        db.prepare(
          `INSERT INTO efos_incidents
           (incident_id, incident_key, kind, severity, status,
            job_id, chain,    network,
            first_detected_at, last_detected_at, detected_count,
            message, details_json,
            created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, '{}', ?, ?)`,
        ).run(
          incidentId, incidentKey,
          'anchor_stuck', tier.severity, 'open',
          job.id,
          (job.chain_key as string).split(':')[0],
          (job.chain_key as string).split(':')[1] ?? null,
          now, now, message, now, now,
        );
        log.warn(
          { anchor_job_id: job.id, tier: tier.key, pending_age_sec: Math.round(pendingAgeSec) },
          `anchorSupervisorV2: opened ${tier.severity} incident for stuck job`,
        );
      } catch {
        // Ignore unique-constraint races (two workers firing simultaneously).
      }
    }
  }
}
