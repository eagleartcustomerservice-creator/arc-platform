import { randomUUID } from 'crypto';
import { DerivativeRenderingEngine } from './derivativeRenderingEngine.js';
import { fireAlert } from './observability.js';
import type {
  BackfillType,
  BackfillStatus,
  BackfillProgress,
  BackfillConfig,
  BackfillResult,
} from '../../packages/efos/src/types/derivativeEngine.js';

/* ── Defaults ──────────────────────────────────────────────────────────────── */

const DEFAULT_BATCH_SIZE = 50;
const DEFAULT_DELAY_MS = 2_000;
const DEFAULT_MAX_ENQUEUE = 5_000;

/* ── Service ───────────────────────────────────────────────────────────────── */

/**
 * BackfillRunner — enumerates master assets missing facts or derivatives
 * and enqueues analyze/plan jobs in rate-limited batches with progress markers.
 *
 * Design:
 *  - Each run creates a backfill_progress row that tracks cursor, counters, status.
 *  - On restart, `resume()` picks up where a previous run left off.
 *  - Rate limiting: configurable batch_size + delay_between_batches_ms.
 *  - Idempotent: leverages engine idempotency keys — safe to stop/start.
 *  - Progress markers: cursor_master_id advances monotonically (lexicographic).
 *
 * Two backfill types:
 *  1. master_analyze — assets missing asset_master_facts → enqueue analyze.v1
 *  2. derivatives_plan — assets with facts=complete but missing full derivative set → enqueue plan.v1
 */
export class BackfillRunner {
  private db: any;
  private engine: DerivativeRenderingEngine;
  private log: any;
  private abortController: AbortController | null = null;

  constructor(db: any, engine: DerivativeRenderingEngine, logger?: any) {
    this.db = db;
    this.engine = engine;
    this.log = logger || console;
  }

  /* ── Public API ──────────────────────────────────────────────────────────── */

  /**
   * Start a new backfill run.
   * Returns a BackfillResult when the run completes, pauses, or errors.
   */
  async start(type: BackfillType, config?: BackfillConfig): Promise<BackfillResult> {
    const backfillId = randomUUID();
    const now = new Date().toISOString();
    const batchSize = config?.batchSize || DEFAULT_BATCH_SIZE;
    const delayMs = config?.delayBetweenBatchesMs || DEFAULT_DELAY_MS;
    const maxEnqueue = config?.maxEnqueuePerRun || DEFAULT_MAX_ENQUEUE;

    // Check for already-running backfill of same type
    const existing = this.db.prepare(`
      SELECT backfill_id FROM backfill_progress
      WHERE backfill_type = ? AND status = 'running'
    `).get(type) as { backfill_id: string } | undefined;

    if (existing) {
      throw new Error(`Backfill already running for type '${type}': ${existing.backfill_id}`);
    }

    // Create progress row
    this.db.prepare(`
      INSERT INTO backfill_progress (
        backfill_id, backfill_type, status,
        batch_size, delay_between_batches_ms, max_enqueue_per_run,
        triggered_by, started_at, created_at, updated_at
      ) VALUES (?, ?, 'running', ?, ?, ?, ?, ?, ?, ?)
    `).run(
      backfillId, type,
      batchSize, delayMs, maxEnqueue,
      config?.triggeredBy || 'manual',
      now, now, now,
    );

    this.log.info?.(
      { backfill_id: backfillId, type, batch_size: batchSize, delay_ms: delayMs, max_enqueue: maxEnqueue },
      `Backfill started: ${type}`,
    );

    return this.runLoop(backfillId, type);
  }

  /**
   * Resume a paused or interrupted backfill run.
   */
  async resume(backfillId: string): Promise<BackfillResult> {
    const row = this.db.prepare(`
      SELECT * FROM backfill_progress WHERE backfill_id = ?
    `).get(backfillId) as BackfillProgress | undefined;

    if (!row) {
      throw new Error(`Backfill not found: ${backfillId}`);
    }

    if (row.status !== 'paused' && row.status !== 'running') {
      throw new Error(`Cannot resume backfill in status '${row.status}' — only 'paused' or 'running' allowed`);
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE backfill_progress
      SET status = 'running', paused_at = NULL, updated_at = ?
      WHERE backfill_id = ?
    `).run(now, backfillId);

    this.log.info?.(
      { backfill_id: backfillId, cursor: row.cursor_master_id, enqueued_so_far: row.total_enqueued },
      `Backfill resumed: ${row.backfill_type}`,
    );

    return this.runLoop(backfillId, row.backfill_type as BackfillType);
  }

  /**
   * Pause an in-progress backfill. It can be resumed later.
   */
  pause(backfillId: string): void {
    if (this.abortController) {
      this.abortController.abort();
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE backfill_progress
      SET status = 'paused', paused_at = ?, updated_at = ?
      WHERE backfill_id = ? AND status = 'running'
    `).run(now, now, backfillId);

    this.log.info?.({ backfill_id: backfillId }, 'Backfill paused');
  }

  /**
   * Cancel a backfill run permanently.
   */
  cancel(backfillId: string): void {
    if (this.abortController) {
      this.abortController.abort();
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE backfill_progress
      SET status = 'cancelled', updated_at = ?
      WHERE backfill_id = ? AND status IN ('running', 'paused', 'pending')
    `).run(now, backfillId);

    this.log.info?.({ backfill_id: backfillId }, 'Backfill cancelled');
  }

  /**
   * Get progress for a specific backfill run.
   */
  getProgress(backfillId: string): BackfillProgress | null {
    return this.db.prepare(`
      SELECT * FROM backfill_progress WHERE backfill_id = ?
    `).get(backfillId) as BackfillProgress | null;
  }

  /**
   * List all backfill runs, optionally filtered by type and/or status.
   */
  listRuns(opts?: { type?: BackfillType; status?: BackfillStatus; limit?: number }): BackfillProgress[] {
    let sql = 'SELECT * FROM backfill_progress WHERE 1=1';
    const params: any[] = [];

    if (opts?.type) {
      sql += ' AND backfill_type = ?';
      params.push(opts.type);
    }
    if (opts?.status) {
      sql += ' AND status = ?';
      params.push(opts.status);
    }
    sql += ' ORDER BY created_at DESC LIMIT ?';
    params.push(opts?.limit || 50);

    return this.db.prepare(sql).all(...params) as BackfillProgress[];
  }

  /**
   * Get a summary of backfill coverage — how many masters have facts vs derivatives.
   */
  getCoverageStats(): {
    total_masters: number;
    with_facts: number;
    facts_complete: number;
    facts_failed: number;
    facts_skipped: number;
    missing_facts: number;
    with_all_derivatives: number;
    with_some_derivatives: number;
    missing_all_derivatives: number;
    active_spec_count: number;
  } {
    const totalMasters = (this.db.prepare(
      'SELECT COUNT(*) as c FROM master_assets',
    ).get() as any)?.c || 0;

    const withFacts = (this.db.prepare(
      'SELECT COUNT(*) as c FROM asset_master_facts',
    ).get() as any)?.c || 0;

    const factsComplete = (this.db.prepare(
      "SELECT COUNT(*) as c FROM asset_master_facts WHERE analyze_status = 'complete'",
    ).get() as any)?.c || 0;

    const factsFailed = (this.db.prepare(
      "SELECT COUNT(*) as c FROM asset_master_facts WHERE analyze_status = 'failed'",
    ).get() as any)?.c || 0;

    const factsSkipped = (this.db.prepare(
      "SELECT COUNT(*) as c FROM asset_master_facts WHERE analyze_status = 'skipped'",
    ).get() as any)?.c || 0;

    const activeSpecCount = (this.db.prepare(
      'SELECT COUNT(*) as c FROM derivative_spec_catalog WHERE is_active = 1',
    ).get() as any)?.c || 0;

    // Masters with all derivatives ready (4/4 for 4 active specs)
    const withAllDerivatives = activeSpecCount > 0 ? (this.db.prepare(`
      SELECT COUNT(*) as c FROM (
        SELECT master_id FROM asset_derivatives
        WHERE status = 'ready'
        GROUP BY master_id
        HAVING COUNT(*) >= ?
      )
    `).get(activeSpecCount) as any)?.c || 0 : 0;

    // Masters with at least one derivative (any status)
    const withSomeDerivatives = (this.db.prepare(
      'SELECT COUNT(DISTINCT master_id) as c FROM asset_derivatives',
    ).get() as any)?.c || 0;

    return {
      total_masters: totalMasters,
      with_facts: withFacts,
      facts_complete: factsComplete,
      facts_failed: factsFailed,
      facts_skipped: factsSkipped,
      missing_facts: totalMasters - withFacts,
      with_all_derivatives: withAllDerivatives,
      with_some_derivatives: withSomeDerivatives,
      missing_all_derivatives: totalMasters - withSomeDerivatives,
      active_spec_count: activeSpecCount,
    };
  }

  /* ── Core Loop ───────────────────────────────────────────────────────────── */

  private async runLoop(backfillId: string, type: BackfillType): Promise<BackfillResult> {
    this.abortController = new AbortController();
    const startTime = Date.now();

    // Read persisted config
    const progress = this.db.prepare(`
      SELECT * FROM backfill_progress WHERE backfill_id = ?
    `).get(backfillId) as BackfillProgress;

    const batchSize = progress.batch_size;
    const delayMs = progress.delay_between_batches_ms;
    const maxEnqueue = progress.max_enqueue_per_run;

    let cursor = progress.cursor_master_id;
    let scanned = progress.total_scanned;
    let enqueued = progress.total_enqueued;
    let skipped = progress.total_skipped;
    let errors = progress.total_errors;
    let finalStatus: BackfillStatus = 'completed';

    try {
      let batchCount = 0;
      // eslint-disable-next-line no-constant-condition
      while (true) {
        // Check abort signal
        if (this.abortController.signal.aborted) {
          finalStatus = 'paused';
          break;
        }

        // Check enqueue cap
        if (enqueued >= maxEnqueue) {
          this.log.info?.(
            { backfill_id: backfillId, enqueued, max: maxEnqueue },
            'Backfill reached max enqueue limit',
          );
          finalStatus = 'paused';
          break;
        }

        // Fetch + process batch (type-specific dispatch)
        let batchLength = 0;

        if (type === 'master_analyze') {
          const batch = this.fetchAnalyzeBatch(cursor, batchSize);
          batchLength = batch.length;
          if (batchLength === 0) { finalStatus = 'completed'; break; }

          for (const asset of batch) {
            if (this.abortController.signal.aborted) break;
            if (enqueued >= maxEnqueue) break;
            scanned++;
            try {
              if (this.enqueueAnalyzeForAsset(asset)) { enqueued++; } else { skipped++; }
            } catch (err: any) {
              errors++;
              this.log.warn?.({ master_id: asset.master_id, error: err.message }, 'Backfill enqueue error');
            }
            cursor = asset.master_id;
          }
        } else {
          const batch = this.fetchDerivativesPlanBatch(cursor, batchSize);
          batchLength = batch.length;
          if (batchLength === 0) { finalStatus = 'completed'; break; }

          for (const asset of batch) {
            if (this.abortController.signal.aborted) break;
            if (enqueued >= maxEnqueue) break;
            scanned++;
            try {
              if (this.enqueuePlanForAsset(asset)) { enqueued++; } else { skipped++; }
            } catch (err: any) {
              errors++;
              this.log.warn?.({ master_id: asset.master_id, error: err.message }, 'Backfill enqueue error');
            }
            cursor = asset.master_id;
          }
        }

        // Update progress atomically after each batch
        const batchNow = new Date().toISOString();
        this.db.prepare(`
          UPDATE backfill_progress
          SET cursor_master_id = ?, total_scanned = ?, total_enqueued = ?,
              total_skipped = ?, total_errors = ?,
              last_batch_at = ?, updated_at = ?
          WHERE backfill_id = ?
        `).run(cursor, scanned, enqueued, skipped, errors, batchNow, batchNow, backfillId);

        batchCount++;

        this.log.info?.(
          {
            backfill_id: backfillId, batch: batchCount, scanned, enqueued, skipped, errors,
            cursor, batch_items: batchLength,
          },
          `Backfill batch ${batchCount} processed`,
        );

        // Rate limit: delay between batches (skip delay on last batch)
        if (batchLength === batchSize && delayMs > 0) {
          await this.sleep(delayMs);
        }
      }
    } catch (err: any) {
      finalStatus = 'failed';
      const now = new Date().toISOString();
      this.db.prepare(`
        UPDATE backfill_progress
        SET status = 'failed', error_message = ?,
            cursor_master_id = ?, total_scanned = ?, total_enqueued = ?,
            total_skipped = ?, total_errors = ?, updated_at = ?
        WHERE backfill_id = ?
      `).run(
        (err.message || String(err)).slice(0, 500),
        cursor, scanned, enqueued, skipped, errors, now,
        backfillId,
      );

      this.log.error?.(
        { backfill_id: backfillId, error: err.message },
        'Backfill run failed',
      );

      // Fire alert for backfill failures
      try {
        fireAlert('warning', 'backfill.failed',
          `Backfill run failed: ${type} (${backfillId})`,
          { backfill_id: backfillId, type, error: err.message, enqueued, errors }, this.log);
      } catch (_) { /* best-effort */ }
    }

    // Finalize
    const now = new Date().toISOString();
    if (finalStatus !== 'failed') {
      this.db.prepare(`
        UPDATE backfill_progress
        SET status = ?,
            cursor_master_id = ?, total_scanned = ?, total_enqueued = ?,
            total_skipped = ?, total_errors = ?,
            completed_at = CASE WHEN ? = 'completed' THEN ? ELSE completed_at END,
            paused_at = CASE WHEN ? = 'paused' THEN ? ELSE paused_at END,
            updated_at = ?
        WHERE backfill_id = ?
      `).run(
        finalStatus,
        cursor, scanned, enqueued, skipped, errors,
        finalStatus, now,
        finalStatus, now,
        now,
        backfillId,
      );
    }

    this.abortController = null;

    const result: BackfillResult = {
      backfill_id: backfillId,
      backfill_type: type,
      status: finalStatus,
      total_scanned: scanned,
      total_enqueued: enqueued,
      total_skipped: skipped,
      total_errors: errors,
      cursor_master_id: cursor,
      duration_ms: Date.now() - startTime,
    };

    this.log.info?.(result, `Backfill ${finalStatus}: ${type}`);

    return result;
  }

  /* ── Batch Queries ───────────────────────────────────────────────────────── */

  /**
   * Fetch masters missing asset_master_facts, ordered by master_id for cursor pagination.
   */
  private fetchAnalyzeBatch(cursor: string | null, limit: number): Array<{
    master_id: string;
    file_id: string;
    object_key: string;
    content_hash_sha256: string;
    mime_type: string;
    original_filename: string;
  }> {
    const sql = cursor
      ? `
        SELECT
          ma.master_id,
          mf.file_id,
          mf.object_key,
          mf.content_hash_sha256,
          mf.mime_type,
          COALESCE(mf.original_filename, 'unknown') AS original_filename
        FROM master_assets ma
        JOIN master_asset_media mam ON ma.master_id = mam.master_id AND mam.media_role = 'primary'
        JOIN media_files mf ON mam.file_id = mf.file_id
        LEFT JOIN asset_master_facts amf ON ma.master_id = amf.master_id
        WHERE amf.master_id IS NULL
          AND ma.master_id > ?
        ORDER BY ma.master_id ASC
        LIMIT ?
      `
      : `
        SELECT
          ma.master_id,
          mf.file_id,
          mf.object_key,
          mf.content_hash_sha256,
          mf.mime_type,
          COALESCE(mf.original_filename, 'unknown') AS original_filename
        FROM master_assets ma
        JOIN master_asset_media mam ON ma.master_id = mam.master_id AND mam.media_role = 'primary'
        JOIN media_files mf ON mam.file_id = mf.file_id
        LEFT JOIN asset_master_facts amf ON ma.master_id = amf.master_id
        WHERE amf.master_id IS NULL
        ORDER BY ma.master_id ASC
        LIMIT ?
      `;

    const params = cursor ? [cursor, limit] : [limit];
    return this.db.prepare(sql).all(...params) as any[];
  }

  /**
   * Fetch masters that have facts=complete but are missing derivatives for the current spec set.
   * Only eligible masters (derivative_eligible + decode_safe) are included.
   */
  private fetchDerivativesPlanBatch(cursor: string | null, limit: number): Array<{
    master_id: string;
    file_id: string;
    content_hash_sha256: string;
    width_px: number;
    height_px: number;
    format_class: string;
    bit_depth: number | null;
    icc_profile_name: string | null;
  }> {
    // Get active spec count to know what "complete" means
    const activeSpecCount = (this.db.prepare(
      'SELECT COUNT(*) as c FROM derivative_spec_catalog WHERE is_active = 1',
    ).get() as any)?.c || 0;

    if (activeSpecCount === 0) return [];

    const sql = cursor
      ? `
        SELECT
          amf.master_id,
          amf.file_id,
          mf.content_hash_sha256,
          amf.width_px,
          amf.height_px,
          amf.format_class,
          amf.bit_depth,
          amf.icc_profile_name
        FROM asset_master_facts amf
        JOIN media_files mf ON amf.file_id = mf.file_id
        WHERE amf.analyze_status = 'complete'
          AND amf.format_class = 'derivative_eligible'
          AND amf.decode_safe = 1
          AND amf.master_id > ?
          AND (
            SELECT COUNT(*) FROM asset_derivatives ad
            WHERE ad.master_id = amf.master_id AND ad.status = 'ready'
          ) < ?
        ORDER BY amf.master_id ASC
        LIMIT ?
      `
      : `
        SELECT
          amf.master_id,
          amf.file_id,
          mf.content_hash_sha256,
          amf.width_px,
          amf.height_px,
          amf.format_class,
          amf.bit_depth,
          amf.icc_profile_name
        FROM asset_master_facts amf
        JOIN media_files mf ON amf.file_id = mf.file_id
        WHERE amf.analyze_status = 'complete'
          AND amf.format_class = 'derivative_eligible'
          AND amf.decode_safe = 1
          AND (
            SELECT COUNT(*) FROM asset_derivatives ad
            WHERE ad.master_id = amf.master_id AND ad.status = 'ready'
          ) < ?
        ORDER BY amf.master_id ASC
        LIMIT ?
      `;

    const params = cursor
      ? [cursor, activeSpecCount, limit]
      : [activeSpecCount, limit];

    return this.db.prepare(sql).all(...params) as any[];
  }

  /* ── Enqueue Helpers ─────────────────────────────────────────────────────── */

  /**
   * Enqueue analyze.v1 for a single asset. Returns true if a new job was created.
   */
  private enqueueAnalyzeForAsset(asset: {
    master_id: string;
    file_id: string;
    object_key: string;
    content_hash_sha256: string;
    mime_type: string;
    original_filename: string;
  }): boolean {
    const jobId = this.engine.enqueueAnalyze({
      masterId: asset.master_id,
      fileId: asset.file_id,
      objectKey: asset.object_key,
      contentHashSha256: asset.content_hash_sha256,
      mimeType: asset.mime_type,
      originalFilename: asset.original_filename,
      triggeredBy: 'backfill',
    });

    return jobId !== null;
  }

  /**
   * Enqueue plan.v1 for a single asset. Returns true if a new job was created.
   */
  private enqueuePlanForAsset(asset: {
    master_id: string;
    file_id: string;
    content_hash_sha256: string;
    width_px: number;
    height_px: number;
    format_class: string;
    bit_depth: number | null;
    icc_profile_name: string | null;
  }): boolean {
    const jobId = this.engine.enqueuePlan({
      masterId: asset.master_id,
      fileId: asset.file_id,
      contentHashSha256: asset.content_hash_sha256,
      facts: {
        width_px: asset.width_px,
        height_px: asset.height_px,
        format_class: asset.format_class as any,
        bit_depth: asset.bit_depth,
        icc_profile_name: asset.icc_profile_name,
      },
      trigger: 'manual',
    });

    return jobId !== null;
  }

  /* ── Utility ─────────────────────────────────────────────────────────────── */

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      // Allow abort to interrupt sleep
      if (this.abortController) {
        this.abortController.signal.addEventListener('abort', () => {
          clearTimeout(timer);
          resolve();
        }, { once: true });
      }
    });
  }
}
