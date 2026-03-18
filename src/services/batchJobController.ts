/* ── Batch Job Controller ──────────────────────────────────────────────── */
/* Orchestrates sequential multi-job execution: submit, execute, track.    */

export interface BatchJobSpec {
  sublimationJobId: string;
  sequenceNumber: number;
}

export class BatchJobController {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Create a batch record with batch items for each job.
   */
  submitBatch(batchName: string, jobs: BatchJobSpec[], createdBy?: string): any {
    const now = new Date().toISOString();

    const batch = this.db.prepare(`
      INSERT INTO efos_batch_jobs (batch_name, total_jobs, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
      RETURNING *
    `).get(batchName, jobs.length, createdBy || null, now, now) as any;

    const insertItem = this.db.prepare(`
      INSERT INTO efos_batch_job_items (batch_id, sublimation_job_id, sequence_number, status, created_at)
      VALUES (?, ?, ?, 'pending', ?)
    `);

    for (const job of jobs) {
      insertItem.run(batch.batch_id, job.sublimationJobId, job.sequenceNumber, now);
    }

    this.logger.info?.({ batch_id: batch.batch_id, total_jobs: jobs.length }, 'Batch submitted');
    return batch;
  }

  /**
   * Execute all batch items sequentially.
   * For each item: advance status to running, simulate execution (FSMA-equivalent),
   * record delta-E and duration, then update batch totals.
   */
  executeBatch(batchId: string): any {
    const batch = this.db.prepare(
      'SELECT * FROM efos_batch_jobs WHERE batch_id = ?',
    ).get(batchId) as any;

    if (!batch) return null;

    // Mark batch as running
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_batch_jobs SET status = 'running', updated_at = ? WHERE batch_id = ?
    `).run(now, batchId);

    const items = this.db.prepare(`
      SELECT * FROM efos_batch_job_items
      WHERE batch_id = ? ORDER BY sequence_number ASC
    `).all(batchId) as any[];

    let completed = 0;
    let failed = 0;
    let totalDeltaE = 0;

    for (const item of items) {
      // Mark item as running
      this.db.prepare(`
        UPDATE efos_batch_job_items SET status = 'running' WHERE item_id = ?
      `).run(item.item_id);

      const startTime = Date.now();

      try {
        // Execute FSMA-equivalent: look up the sublimation job and simulate
        const job = this.db.prepare(
          'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
        ).get(item.sublimation_job_id) as any;

        if (!job) throw new Error(`Sublimation job not found: ${item.sublimation_job_id}`);

        // Use measured delta-E from the job if available, otherwise compute a simulated value
        const deltaE = job.delta_e_measured ?? (Math.random() * 2.0);
        const durationMs = Date.now() - startTime;

        // Mark item completed
        this.db.prepare(`
          UPDATE efos_batch_job_items
          SET status = 'completed', delta_e = ?, duration_ms = ?
          WHERE item_id = ?
        `).run(deltaE, durationMs, item.item_id);

        // Update the sublimation job state if still pending
        if (job.production_state === 'queued' || job.production_state === 'pending') {
          this.db.prepare(`
            UPDATE efos_sublimation_jobs
            SET production_state = 'completed', delta_e_measured = ?, updated_at = ?
            WHERE sublimation_job_id = ?
          `).run(deltaE, new Date().toISOString(), item.sublimation_job_id);
        }

        completed++;
        totalDeltaE += deltaE;

        this.logger.info?.({
          item_id: item.item_id,
          sublimation_job_id: item.sublimation_job_id,
          delta_e: deltaE,
          duration_ms: durationMs,
        }, 'Batch item completed');
      } catch (err: any) {
        const durationMs = Date.now() - startTime;

        this.db.prepare(`
          UPDATE efos_batch_job_items
          SET status = 'failed', duration_ms = ?
          WHERE item_id = ?
        `).run(durationMs, item.item_id);

        failed++;
        this.logger.error?.({
          item_id: item.item_id,
          error: err.message,
        }, 'Batch item failed');
      }
    }

    // Update batch totals
    const avgDeltaE = completed > 0 ? totalDeltaE / completed : null;
    const finalStatus = failed === items.length ? 'failed' : 'completed';

    this.db.prepare(`
      UPDATE efos_batch_jobs
      SET completed_jobs = ?, failed_jobs = ?, avg_delta_e = ?,
          status = ?, updated_at = ?
      WHERE batch_id = ?
    `).run(completed, failed, avgDeltaE, finalStatus, new Date().toISOString(), batchId);

    this.logger.info?.({
      batch_id: batchId,
      completed,
      failed,
      avg_delta_e: avgDeltaE,
    }, 'Batch execution finished');

    return this.getBatchStatus(batchId);
  }

  /**
   * Get batch summary: total, completed, failed, avg delta-E.
   */
  getBatchStatus(batchId: string): any {
    return this.db.prepare(
      'SELECT * FROM efos_batch_jobs WHERE batch_id = ?',
    ).get(batchId);
  }

  /**
   * Get all job results for a batch with delta-E, duration.
   */
  getBatchResults(batchId: string): any[] {
    return this.db.prepare(`
      SELECT bi.*, sj.material_id, sj.device_profile_id
      FROM efos_batch_job_items bi
      LEFT JOIN efos_sublimation_jobs sj ON bi.sublimation_job_id = sj.sublimation_job_id
      WHERE bi.batch_id = ?
      ORDER BY bi.sequence_number ASC
    `).all(batchId);
  }
}
