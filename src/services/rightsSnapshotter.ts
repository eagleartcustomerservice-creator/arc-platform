/**
 * Rights Snapshotter — Sprint 3
 *
 * Scheduled job that pre-computes rights_now snapshots for all passports
 * that have an active rights policy, so the public /verify/rights-now
 * endpoint can return cached data instead of computing on every request.
 *
 * Also dispatches rights.snapshot.updated partner webhook events when a
 * snapshot hash changes (meaning rights changed since last run).
 *
 * Run modes:
 *   - Scheduled (cron-style): call run() on a timer (e.g. every 15 minutes)
 *   - Manual: call run('manual') from admin endpoint
 *   - Startup: call run('startup') during server init for warmup
 *
 * Concurrency: single-instance lock via rights_snapshotter_runs.
 * If a run is already in progress (no completed_at), skip and log.
 */

import { RightsEngine } from './rightsEngine.js';
import { PartnerKeyService } from './partnerKeyService.js';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SnapshotterRunResult {
  run_id: string;
  passports_processed: number;
  snapshots_written: number;
  snapshots_changed: number;
  errors: number;
  duration_ms: number;
  trigger: 'scheduled' | 'manual' | 'startup';
}

export interface SnapshotterStats {
  total_runs: number;
  last_run_at: string | null;
  last_run_passports: number;
  last_run_snapshots: number;
  last_run_errors: number;
}

// ── Service ───────────────────────────────────────────────────────────────────

export class RightsSnapshotter {
  private rightsEngine: RightsEngine;
  private partnerKeyService: PartnerKeyService;
  private intervalHandle: ReturnType<typeof setInterval> | null = null;

  constructor(private db: any, private logger?: any) {
    this.rightsEngine = new RightsEngine(db);
    this.partnerKeyService = new PartnerKeyService(db, logger);
  }

  // ── Run ────────────────────────────────────────────────────────────────────

  /**
   * Execute a full snapshot pass.
   * Iterates all passports with active rights policies, computes fresh snapshots,
   * and fires partner webhooks for any changed hashes.
   */
  run(trigger: 'scheduled' | 'manual' | 'startup' = 'scheduled'): SnapshotterRunResult {
    const startMs = Date.now();

    // Insert run record (concurrency guard: check for in-progress run)
    const inProgress: any = this.db
      .prepare(
        `SELECT run_id FROM rights_snapshotter_runs
         WHERE completed_at IS NULL
         ORDER BY started_at DESC LIMIT 1`,
      )
      .get();

    if (inProgress) {
      this.logger?.warn({ run_id: inProgress.run_id }, 'Snapshotter already running — skipping');
      return {
        run_id: inProgress.run_id,
        passports_processed: 0,
        snapshots_written: 0,
        snapshots_changed: 0,
        errors: 0,
        duration_ms: 0,
        trigger,
      };
    }

    const runRow: any = this.db
      .prepare(
        `INSERT INTO rights_snapshotter_runs (trigger)
         VALUES (?)
         RETURNING run_id, started_at`,
      )
      .get(trigger);

    const runId: string = runRow.run_id;
    let processed = 0;
    let written = 0;
    let changed = 0;
    let errors = 0;

    try {
      // Find all passports with an active rights policy
      const passports: Array<{ passport_id: string; master_asset_id: string }> = this.db
        .prepare(
          `SELECT p.passport_id, p.master_asset_id
           FROM passports p
           INNER JOIN rights_policies rp ON rp.master_asset_id = p.master_asset_id
           WHERE p.status IN ('valid', 'disputed')
             AND rp.status = 'active'
           ORDER BY p.created_at ASC`,
        )
        .all();

      for (const { passport_id, master_asset_id } of passports) {
        processed++;
        try {
          // Get the previous snapshot hash (if any) to detect changes
          const prevSnapshot: any = this.rightsEngine.getLatestSnapshot(passport_id);
          const prevHash = prevSnapshot?.rights_now_hash ?? null;

          // Compute fresh snapshot
          const snapshot = this.rightsEngine.computeSnapshot(passport_id, master_asset_id);
          if (snapshot) {
            written++;

            // Dispatch webhook if hash changed
            if (prevHash !== null && snapshot.rights_now_hash !== prevHash) {
              changed++;
              this.partnerKeyService.dispatchPassportEvent(
                'rights.snapshot.updated',
                passport_id,
                {
                  master_asset_id,
                  previous_hash: prevHash,
                  current_hash: snapshot.rights_now_hash,
                  computed_at: snapshot.computed_at,
                },
              );
              this.logger?.info(
                { passport_id, previous_hash: prevHash, current_hash: snapshot.rights_now_hash },
                'Rights snapshot changed — webhook dispatched',
              );
            }
          }
        } catch (err: any) {
          errors++;
          this.logger?.warn({ passport_id, err: err?.message }, 'Snapshotter error processing passport');
        }
      }
    } finally {
      const durationMs = Date.now() - startMs;

      // Mark run as complete
      this.db
        .prepare(
          `UPDATE rights_snapshotter_runs
           SET completed_at = ?, passports_processed = ?, snapshots_written = ?, errors = ?
           WHERE run_id = ?`,
        )
        .run(new Date().toISOString(), processed, written, errors, runId);

      this.logger?.info(
        { run_id: runId, trigger, processed, written, changed, errors, duration_ms: durationMs },
        'Rights snapshotter run complete',
      );
    }

    return {
      run_id: runId,
      passports_processed: processed,
      snapshots_written: written,
      snapshots_changed: changed,
      errors,
      duration_ms: Date.now() - startMs,
      trigger,
    };
  }

  // ── Scheduling ─────────────────────────────────────────────────────────────

  /**
   * Start the periodic snapshotter on a fixed interval.
   * Default: every 15 minutes.
   * Call stop() to cancel the interval (e.g. on server shutdown).
   */
  start(intervalMs: number = 15 * 60 * 1000): void {
    if (this.intervalHandle) {
      this.logger?.warn('Snapshotter already started — call stop() first');
      return;
    }
    this.logger?.info({ interval_ms: intervalMs }, 'Rights snapshotter started');
    this.intervalHandle = setInterval(() => {
      this.run('scheduled');
    }, intervalMs);
    // Unref so the interval doesn't prevent Node from exiting
    if (this.intervalHandle?.unref) {
      this.intervalHandle.unref();
    }
  }

  /**
   * Stop the periodic snapshotter.
   */
  stop(): void {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
      this.logger?.info('Rights snapshotter stopped');
    }
  }

  /**
   * True if the snapshotter interval is running.
   */
  get isRunning(): boolean {
    return this.intervalHandle !== null;
  }

  // ── Stats ──────────────────────────────────────────────────────────────────

  getStats(): SnapshotterStats {
    const total: any = this.db
      .prepare(`SELECT COUNT(*) as c FROM rights_snapshotter_runs`)
      .get();

    const last: any = this.db
      .prepare(
        `SELECT started_at, passports_processed, snapshots_written, errors
         FROM rights_snapshotter_runs
         WHERE completed_at IS NOT NULL
         ORDER BY completed_at DESC LIMIT 1`,
      )
      .get();

    return {
      total_runs: total?.c ?? 0,
      last_run_at: last?.started_at ?? null,
      last_run_passports: last?.passports_processed ?? 0,
      last_run_snapshots: last?.snapshots_written ?? 0,
      last_run_errors: last?.errors ?? 0,
    };
  }

  /**
   * Get the most recent N runs.
   */
  getRecentRuns(limit: number = 10): any[] {
    return this.db
      .prepare(
        `SELECT * FROM rights_snapshotter_runs
         ORDER BY started_at DESC LIMIT ?`,
      )
      .all(limit);
  }
}
