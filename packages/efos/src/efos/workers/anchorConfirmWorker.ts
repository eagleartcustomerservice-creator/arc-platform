import { confirmAnchorJobFromReceipt } from '../anchors/confirm/confirmAnchorJobFromReceipt.js';

const POLL_INTERVAL_MS = 15_000;
const BATCH_LIMIT = 25;

export interface AnchorConfirmWorkerHandle {
  stop: () => void;
}

export function startAnchorConfirmWorker(
  db: any,
  log: any
): AnchorConfirmWorkerHandle {
  let stopped = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  async function runOnce(): Promise<void> {
    let jobs: any[];
    try {
      jobs = db
        .prepare(
          `SELECT id, kind, chain_key, commitment_sha256, calldata_hex,
                  tx_hash, current_tx_hash, submitted_at, bump_count, last_fee_bump_at
           FROM efos_anchor_jobs
           WHERE status = 'submitted'
             AND (current_tx_hash IS NOT NULL OR tx_hash IS NOT NULL)
           ORDER BY submitted_at ASC
           LIMIT ?`
        )
        .all(BATCH_LIMIT);
    } catch (err: any) {
      log.warn({ error: err.message }, 'anchorConfirmWorker: db query failed');
      return;
    }

    for (const job of jobs) {
      if (stopped) break;
      try {
        await processJob(db, log, job);
      } catch (err: any) {
        log.warn(
          { error: err.message, anchor_job_id: job.id },
          'anchorConfirmWorker: transient error processing job'
        );
      }
    }
  }

  timer = setInterval(() => {
    if (stopped) return;
    runOnce().catch((err: any) => {
      log.warn({ error: err.message }, 'anchorConfirmWorker: unexpected error in runOnce');
    });
  }, POLL_INTERVAL_MS);

  log.info('anchorConfirmWorker: started (polling every 15s)');

  return {
    stop() {
      stopped = true;
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      log.info('anchorConfirmWorker: stopped');
    },
  };
}

async function processJob(db: any, log: any, job: any): Promise<void> {
  const result = await confirmAnchorJobFromReceipt(db, log, job);

  if (result.outcome === 'pending' && result.reason !== 'no_tx_hash') {
    // Transient: receipt_not_found, rpc_fetch_error, etc. — retry on next poll.
    log.warn(
      { anchor_job_id: job.id, reason: result.reason },
      'anchorConfirmWorker: transient verify result — will retry',
    );
  }
}
