import type { DerivativeJob, DlqResolution, ErrorCategory } from '../../packages/efos/src/types/derivativeEngine.js';

/**
 * Derivative Dead Letter Queue Service
 *
 * Manages jobs that have exceeded max retries or hit deterministic failures.
 * Provides admin triage interface with typed error categories and resolution tracking.
 */
export class DerivativeDlqService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Move a failed job to the DLQ with a classified error category.
   */
  moveToDlq(jobId: string, reason: string, category: ErrorCategory): void {
    const now = new Date().toISOString();

    const result = this.db.prepare(`
      UPDATE derivative_job_queue
      SET state = 'dead_letter',
          dlq_at = ?,
          dlq_reason = ?,
          error_category = ?,
          updated_at = ?
      WHERE job_id = ? AND state IN ('failed', 'abandoned')
    `).run(now, reason, category, now, jobId);

    if (result.changes === 0) {
      throw new Error('Job not found or not in failed/abandoned state');
    }

    this.logger.info?.({ job_id: jobId, category }, 'Job moved to DLQ');
  }

  /**
   * Auto-DLQ: move failed jobs that have exceeded the configured threshold.
   * Called by the worker after each failure handling cycle.
   */
  autoMoveToDlq(threshold: number): number {
    const now = new Date().toISOString();

    const result = this.db.prepare(`
      UPDATE derivative_job_queue
      SET state = 'dead_letter',
          dlq_at = ?,
          dlq_reason = 'Auto-DLQ: exceeded failure threshold',
          error_category = CASE
            WHEN last_error LIKE '%spoof%' OR last_error LIKE '%decode_failed%' OR last_error LIKE '%too_large%'
              THEN 'deterministic'
            WHEN last_error LIKE '%integrity%' OR last_error LIKE '%hash%mismatch%'
              THEN 'integrity_failure'
            ELSE 'unknown'
          END,
          updated_at = ?
      WHERE state = 'failed' AND attempts >= ?
    `).run(now, now, threshold);

    if (result.changes > 0) {
      this.logger.info?.({ count: result.changes, threshold }, 'Auto-DLQ: moved failed jobs');
    }

    return result.changes;
  }

  /**
   * Resolve a DLQ job by retrying it.
   */
  retryFromDlq(jobId: string, resolvedBy: string): void {
    const now = new Date().toISOString();

    this.db.transaction(() => {
      // Reset the job for retry
      this.db.prepare(`
        UPDATE derivative_job_queue
        SET state = 'pending',
            dlq_resolved_at = ?,
            dlq_resolved_by = ?,
            dlq_resolution = 'retried',
            attempts = 0,
            last_error = NULL,
            next_retry_at = NULL,
            updated_at = ?
        WHERE job_id = ? AND state = 'dead_letter'
      `).run(now, resolvedBy, now, jobId);
    })();

    this.logger.info?.({ job_id: jobId, resolved_by: resolvedBy }, 'DLQ job retried');
  }

  /**
   * Resolve a DLQ job by skipping it (no retry).
   */
  skipFromDlq(jobId: string, resolvedBy: string): void {
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE derivative_job_queue
      SET dlq_resolved_at = ?,
          dlq_resolved_by = ?,
          dlq_resolution = 'skipped',
          updated_at = ?
      WHERE job_id = ? AND state = 'dead_letter'
    `).run(now, resolvedBy, now, jobId);

    this.logger.info?.({ job_id: jobId, resolved_by: resolvedBy }, 'DLQ job skipped');
  }

  /**
   * Resolve a DLQ job after manual fix.
   */
  resolveManual(jobId: string, resolvedBy: string): void {
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE derivative_job_queue
      SET dlq_resolved_at = ?,
          dlq_resolved_by = ?,
          dlq_resolution = 'manual_fix',
          updated_at = ?
      WHERE job_id = ? AND state = 'dead_letter'
    `).run(now, resolvedBy, now, jobId);

    this.logger.info?.({ job_id: jobId, resolved_by: resolvedBy }, 'DLQ job resolved manually');
  }

  /**
   * List DLQ jobs with optional filters.
   */
  listDlqJobs(opts?: {
    errorCategory?: ErrorCategory;
    jobType?: string;
    resolved?: boolean;
    limit?: number;
    offset?: number;
  }): DerivativeJob[] {
    let query = `SELECT * FROM derivative_job_queue WHERE state = 'dead_letter'`;
    const params: any[] = [];

    if (opts?.errorCategory) {
      query += ' AND error_category = ?';
      params.push(opts.errorCategory);
    }
    if (opts?.jobType) {
      query += ' AND job_type = ?';
      params.push(opts.jobType);
    }
    if (opts?.resolved === true) {
      query += ' AND dlq_resolved_at IS NOT NULL';
    } else if (opts?.resolved === false) {
      query += ' AND dlq_resolved_at IS NULL';
    }

    query += ' ORDER BY dlq_at DESC LIMIT ? OFFSET ?';
    params.push(opts?.limit || 50);
    params.push(opts?.offset || 0);

    return this.db.prepare(query).all(...params) as DerivativeJob[];
  }

  /**
   * Get DLQ statistics.
   */
  getDlqStats(): {
    total: number;
    unresolved: number;
    by_category: Record<string, number>;
    by_resolution: Record<string, number>;
  } {
    const rows = this.db.prepare(`
      SELECT
        error_category,
        dlq_resolution,
        COUNT(*) as count
      FROM derivative_job_queue
      WHERE state = 'dead_letter'
      GROUP BY error_category, dlq_resolution
    `).all() as any[];

    const stats = {
      total: 0,
      unresolved: 0,
      by_category: {} as Record<string, number>,
      by_resolution: {} as Record<string, number>,
    };

    for (const row of rows) {
      stats.total += row.count;
      const cat = row.error_category || 'unknown';
      stats.by_category[cat] = (stats.by_category[cat] || 0) + row.count;

      if (row.dlq_resolution) {
        stats.by_resolution[row.dlq_resolution] = (stats.by_resolution[row.dlq_resolution] || 0) + row.count;
      } else {
        stats.unresolved += row.count;
      }
    }

    return stats;
  }

  /**
   * Get a single DLQ job by ID.
   */
  getDlqJob(jobId: string): DerivativeJob | null {
    const row = this.db.prepare(
      `SELECT * FROM derivative_job_queue WHERE job_id = ? AND state = 'dead_letter'`,
    ).get(jobId) as DerivativeJob | undefined;
    return row || null;
  }

  /**
   * Classify an error message into an error category.
   */
  static classifyError(errorMessage: string): ErrorCategory {
    const msg = (errorMessage || '').toLowerCase();

    if (msg.includes('spoof') || msg.includes('decode_failed') || msg.includes('too_large') || msg.includes('unsupported')) {
      return 'deterministic';
    }
    if (msg.includes('integrity') || msg.includes('hash') || msg.includes('mismatch') || msg.includes('sha256')) {
      return 'integrity_failure';
    }
    if (msg.includes('quota') || msg.includes('limit') || msg.includes('throttle')) {
      return 'quota_exceeded';
    }
    if (msg.includes('timeout') || msg.includes('econnreset') || msg.includes('econnrefused') || msg.includes('network')) {
      return 'transient';
    }
    return 'unknown';
  }
}
