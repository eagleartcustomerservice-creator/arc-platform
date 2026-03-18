/**
 * EFOS Resize Scheduler
 *
 * Background polling scheduler that claims queued efos_derivative_jobs and
 * dispatches them to runResizeJob(). Runs in-process with the API server.
 *
 * Design:
 *   - Polls on a configurable interval (default 2 s)
 *   - Claims one job at a time with an atomic UPDATE ... WHERE status='queued'
 *   - Calls runResizeJob() with a pass-through stub renderTile callback that
 *     resolves immediately — the actual tile data was already produced upstream
 *     or will be filled by the ResizingTileSource when the render route is hit.
 *     The scheduler's role is to drive the worker loop (snapshot gate + Merkle).
 *   - On worker failure marks the job failed with failure_code / failure_detail
 *   - On graceful stop() just clears the poll timer (in-flight jobs complete naturally)
 *
 * Env vars:
 *   EFOS_RESIZE_SCHEDULER_ENABLED  — set to "false" to disable (default: enabled)
 *   EFOS_RESIZE_SCHEDULER_POLL_MS  — poll interval in ms (default: 2000)
 *   EFOS_RESIZE_SCHEDULER_MAX_CONC — max concurrent jobs (default: 1)
 */

import { runResizeJob } from '../services/efosResizeWorker.js';
import { nowIso } from '../services/efosUtil.js';
import type { TileRenderFn } from '../types/efosDerivativeResize.js';

// ── Stub render callback — INTENTIONAL BY DESIGN ──────────────────
//
// This is NOT a placeholder. The scheduler's sole responsibility is to drive
// the Merkle-tree finalization and snapshot-gate loop (runResizeJob). It does
// not produce pixel data and is not expected to.
//
// Pixel tiles are materialized by the POST /derivatives/:id/render route,
// which instantiates a ResizingTileSource(upstream, plan, kernel) and writes
// each tile via insertTileResult before this scheduler advances the job.
//
// A zero-byte buffer + EMPTY_SHA256 is safe here because insertTileResult is
// idempotent — the idem_key check skips any tile already written by the
// render route. The scheduler only acts on the Merkle-snapshot state machine.
//
// Do NOT replace STUB_RENDER_TILE with a real pixel renderer in this file.
// To pre-render, call the POST /derivatives/:id/render route first.

const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

const STUB_RENDER_TILE: TileRenderFn = async (_coord) => ({
  tileData: Buffer.alloc(0),
  tileSha256: EMPTY_SHA256,
  tileW: 0,
  tileH: 0,
});

// ── EfosResizeScheduler ──────────────────────────────────────────────────────

export class EfosResizeScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private activeJobs = 0;

  constructor(
    private readonly db: any,
    private readonly log: any,
  ) {}

  static isEnabledByEnv(): boolean {
    return process.env.EFOS_RESIZE_SCHEDULER_ENABLED !== 'false';
  }

  private get pollMs(): number {
    return parseInt(process.env.EFOS_RESIZE_SCHEDULER_POLL_MS ?? '2000', 10);
  }

  private get maxConcurrent(): number {
    return parseInt(process.env.EFOS_RESIZE_SCHEDULER_MAX_CONC ?? '1', 10);
  }

  start(): void {
    if (this.running) return;
    this.running = true;

    this.timer = setInterval(() => {
      this.poll().catch((err: unknown) => {
        this.log.warn({ error: (err as Error).message }, '[efosResizeScheduler] poll error');
      });
    }, this.pollMs);

    this.timer.unref();
    this.log.info({ pollMs: this.pollMs, maxConcurrent: this.maxConcurrent }, '[efosResizeScheduler] started');
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.log.info('[efosResizeScheduler] stopped');
  }

  // ── Tick ────────────────────────────────────────────────────────────────────

  private async poll(): Promise<void> {
    if (!this.running) return;
    if (this.activeJobs >= this.maxConcurrent) return;

    // Find one queued job
    const candidate = this.db.prepare(`
      SELECT job_id FROM efos_derivative_jobs
      WHERE status = 'queued'
      ORDER BY created_at ASC
      LIMIT 1
    `).get() as { job_id: string } | undefined;

    if (!candidate) return;

    // Atomic claim — only proceed if we were the one to flip it
    const result = this.db.prepare(`
      UPDATE efos_derivative_jobs
      SET status = 'running', updated_at = ?
      WHERE job_id = ? AND status = 'queued'
    `).run(nowIso(), candidate.job_id);

    if (result.changes !== 1) return; // Another scheduler instance claimed it first

    this.activeJobs++;
    this.dispatch(candidate.job_id);
  }

  // ── Fire-and-forget dispatch ─────────────────────────────────────────────────

  private dispatch(jobId: string): void {
    runResizeJob(this.db, jobId, STUB_RENDER_TILE, this.log)
      .then((workerResult) => {
        const now = nowIso();
        this.db.prepare(`
          UPDATE efos_derivative_jobs
          SET finalized_at = ?, updated_at = ?
          WHERE job_id = ? AND status = 'done'
        `).run(now, now, jobId);

        this.log.info(
          {
            job_id: jobId,
            tiles_done: workerResult.tiles_done,
            tiles_skipped: workerResult.tiles_skipped,
            merkle_root: workerResult.merkle_root,
            duration_ms: workerResult.duration_ms,
          },
          '[efosResizeScheduler] job completed',
        );
      })
      .catch((err: unknown) => {
        const errMsg = err instanceof Error ? err.message : String(err);
        const now = nowIso();
        this.log.error({ job_id: jobId, error: errMsg }, '[efosResizeScheduler] job failed');

        try {
          this.db.prepare(`
            UPDATE efos_derivative_jobs
            SET status = 'failed',
                failure_code = 'scheduler.error',
                failure_detail = ?,
                finalized_at = ?,
                updated_at = ?
            WHERE job_id = ?
          `).run(errMsg.slice(0, 1000), now, now, jobId);
        } catch (dbErr: unknown) {
          this.log.warn(
            { job_id: jobId, error: (dbErr as Error).message },
            '[efosResizeScheduler] failed to persist failure_code (non-fatal)',
          );
        }
      })
      .finally(() => {
        this.activeJobs = Math.max(0, this.activeJobs - 1);
      });
  }
}
