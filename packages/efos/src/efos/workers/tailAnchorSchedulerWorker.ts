/**
 * EFOS Tail Anchor Scheduler Worker
 *
 * Runs a 60-second tick that fires createBatch() once per hour boundary.
 *
 * Deduplication:
 *   - Reads `tail_anchor_last_hour_end_at` from efos_scheduler_state
 *   - Only runs if the current floored-hour differs from the stored value
 *   - Persists the new hour end immediately (before the batch attempt)
 *     so that a crash during batch creation doesn't cause a retry storm
 *
 * Configuration (env vars):
 *   TAIL_ANCHOR_SCHEDULER_ENABLED   — "false" to disable (default: enabled)
 *   TAIL_ANCHOR_CHAIN_ID            — chain id for batches (default: "polygon")
 *   TAIL_ANCHOR_NETWORK             — network for batches (default: "mainnet")
 *   TAIL_ANCHOR_TICK_MS             — tick interval in ms (default: 60000)
 */

import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';
import { createBatch } from '../../services/efosTailAnchorService.js';

// ── Config ────────────────────────────────────────────────────────

const SCHEDULER_KEY = 'tail_anchor_last_hour_end_at';

function floorToHour(d: Date): Date {
  const x = new Date(d);
  x.setMinutes(0, 0, 0);
  return x;
}

function isEnabled(): boolean {
  return (process.env.TAIL_ANCHOR_SCHEDULER_ENABLED ?? 'true').toLowerCase() !== 'false';
}

// ── Tick ──────────────────────────────────────────────────────────

function runTick(db: Database, log: FastifyBaseLogger): void {
  const now = new Date();
  const hourEnd = floorToHour(now);
  const hourEndIso = hourEnd.toISOString();

  // Read last processed hour
  const row = db
    .prepare(`SELECT value FROM efos_scheduler_state WHERE key = ?`)
    .get(SCHEDULER_KEY) as { value: string } | undefined;

  if (row?.value === hourEndIso) {
    // Already processed this hour boundary — nothing to do
    return;
  }

  // Mark this hour as in-progress immediately to prevent duplicate runs
  db.prepare(`
    INSERT INTO efos_scheduler_state (key, value, updated_at)
    VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(SCHEDULER_KEY, hourEndIso);

  const chainId = process.env.TAIL_ANCHOR_CHAIN_ID ?? 'polygon';
  const network = process.env.TAIL_ANCHOR_NETWORK ?? 'mainnet';

  const result = createBatch(db, {
    chain_id: chainId,
    network,
    cadence: 'hourly',
    window_end_at: hourEndIso,
    dry_run: false,
  });

  if (!result.ok) {
    if (result.reason.includes('No attestation tails')) {
      // Normal — no changes this hour
      log.debug({ hour_end_at: hourEndIso }, '[tailAnchorScheduler] No tail changes this hour');
    } else {
      log.warn(
        { hour_end_at: hourEndIso, reason: result.reason },
        '[tailAnchorScheduler] Batch creation failed',
      );
    }
    return;
  }

  if ('dry_run' in result.result) return; // shouldn't happen but guard

  const r = result.result;
  log.info(
    {
      batch_id: r.batch_id,
      leaf_count: r.leaf_count,
      merkle_root: r.merkle_root,
      hour_end_at: hourEndIso,
    },
    '[tailAnchorScheduler] Hourly tail anchor batch created',
  );
}

// ── Worker ────────────────────────────────────────────────────────

export interface TailAnchorSchedulerWorker {
  stop: () => void;
}

export function startTailAnchorSchedulerWorker(
  db: Database,
  log: FastifyBaseLogger,
): TailAnchorSchedulerWorker {
  const tickMs = Number(process.env.TAIL_ANCHOR_TICK_MS ?? 60_000);

  // Run once immediately in case we missed a boundary during restart
  try {
    runTick(db, log);
  } catch (err: any) {
    log.warn({ error: err.message }, '[tailAnchorScheduler] Initial tick failed (non-fatal)');
  }

  const timer = setInterval(() => {
    try {
      runTick(db, log);
    } catch (err: any) {
      log.warn({ error: err.message }, '[tailAnchorScheduler] Tick failed (non-fatal)');
    }
  }, tickMs);

  timer.unref();

  log.info({ tick_ms: tickMs }, '[tailAnchorScheduler] Started');

  return {
    stop: () => {
      clearInterval(timer);
      log.info('[tailAnchorScheduler] Stopped');
    },
  };
}

export { isEnabled as isTailAnchorSchedulerEnabled };
