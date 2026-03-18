/**
 * stuckTxBumpWorker
 *
 * Polls submitted anchor jobs every 30 s.
 * If a job has been pending longer than policy.stuckAfterSec and no receipt exists,
 * and it hasn't been bumped too recently, it calls bumpFeeForAnchorJob().
 *
 * The anchorConfirmWorker is the authority on confirmed/failed state —
 * this worker only deals with stuck-pending jobs.
 */

import { bumpFeeForAnchorJob } from '../anchors/submit/bumpFeeForAnchorJob.js';
import { EthersEvmRpc } from '../anchors/rpc/EthersEvmRpc.js';
import { DEFAULT_FEE_POLICY } from '../anchors/gas/FeePolicy.js';

const POLL_INTERVAL_MS = 30_000;
const BATCH_LIMIT = 25;

export interface StuckTxBumpWorkerHandle {
  stop: () => void;
}

export function startStuckTxBumpWorker(db: any, log: any): StuckTxBumpWorkerHandle {
  let stopped = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  const evm = new EthersEvmRpc();

  async function runOnce(): Promise<void> {
    let jobs: any[];
    try {
      // COALESCE(current_tx_hash, tx_hash) so old rows without current_tx_hash still work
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
        .all(BATCH_LIMIT);
    } catch (err: any) {
      log.warn({ error: err.message }, 'stuckTxBumpWorker: db query failed');
      return;
    }

    for (const job of jobs) {
      if (stopped) break;
      try {
        await checkAndMaybeBump(db, log, evm, job);
      } catch (err: any) {
        log.warn(
          { error: err.message, anchor_job_id: job.id },
          'stuckTxBumpWorker: error processing job',
        );
      }
    }
  }

  timer = setInterval(() => {
    if (stopped) return;
    runOnce().catch((err: any) => {
      log.warn({ error: err.message }, 'stuckTxBumpWorker: unexpected error');
    });
  }, POLL_INTERVAL_MS);

  log.info('stuckTxBumpWorker: started (polling every 30s)');

  return {
    stop() {
      stopped = true;
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      log.info('stuckTxBumpWorker: stopped');
    },
  };
}

async function checkAndMaybeBump(
  db: any,
  log: any,
  evm: EthersEvmRpc,
  job: any,
): Promise<void> {
  const pollHash = job.poll_hash as string;

  // ── Load chain config for rpc_url + policy ─────────────────────────────────
  const [chain, network] = (job.chain_key as string).split(':');
  const chainRow = db
    .prepare(
      `SELECT rpc_url, fee_policy_json
       FROM efos_chain_network_registry
       WHERE chain = ? AND network = ? AND is_enabled = 1`,
    )
    .get(chain, network) as
    | { rpc_url: string | null; fee_policy_json: string | null }
    | undefined;

  if (!chainRow?.rpc_url) return; // not configured — skip silently

  const policy = {
    ...DEFAULT_FEE_POLICY,
    ...(chainRow.fee_policy_json ? JSON.parse(chainRow.fee_policy_json) : {}),
  };

  // ── Age gates ──────────────────────────────────────────────────────────────
  const submittedAt = job.submitted_at ?? job.created_at;
  const pendingAgeSec = (Date.now() - new Date(submittedAt).getTime()) / 1000;
  if (pendingAgeSec < policy.stuckAfterSec) return; // too young

  if (job.last_fee_bump_at) {
    const secSinceBump = (Date.now() - new Date(job.last_fee_bump_at).getTime()) / 1000;
    if (secSinceBump < policy.minBumpIntervalSec) return; // bumped too recently
  }

  const bumpCount = Number(job.bump_count ?? 0);
  if (bumpCount >= policy.maxBumps) return; // hit limit — confirm worker will handle terminal state

  // ── Check receipt — if already mined, confirm worker will handle it ────────
  try {
    const receipt = await evm.getTransactionReceipt(chainRow.rpc_url, pollHash);
    if (receipt !== null) return; // already in a block
  } catch {
    return; // RPC error — skip this cycle
  }

  // ── Tx is stuck — bump fee ─────────────────────────────────────────────────
  log.info(
    {
      anchor_job_id: job.id,
      bump_count: bumpCount,
      pending_age_sec: Math.round(pendingAgeSec),
      tx_hash: pollHash,
    },
    'stuckTxBumpWorker: tx stuck — bumping fee',
  );

  await bumpFeeForAnchorJob(db, job.id);
}
