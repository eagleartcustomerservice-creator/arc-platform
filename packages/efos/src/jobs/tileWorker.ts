import { randomUUID, createHash } from 'crypto';
import ObjectStorageService from '../../../../src/services/objectStorage.js';
import { DeepZoomTileRenderer, TILE_RENDERER_VERSION } from '../../../../src/services/deepZoomTileRenderer.js';
import { DerivativeRenderingEngine } from '../../../../src/services/derivativeRenderingEngine.js';
import { DerivativeIdentityService } from '../../../../src/services/derivativeIdentity.js';
import { DerivativeAdmissionControl } from '../../../../src/services/derivativeAdmissionControl.js';
import { DerivativeDlqService } from '../../../../src/services/derivativeDlqService.js';
import { EventEmitter, EventTypes } from '../../../../src/services/eventEmitter.js';
import { fireAlert } from '../../../../src/services/observability.js';
import type { DerivativeJob } from '../types/derivativeEngine.js';
import type { TileJobPayload } from '../types/tileEngine.js';

/* ── Constants ─────────────────────────────────────────────────────────────── */

const DEFAULT_POLL_MS = 30_000;
const DEFAULT_BATCH_SIZE = 1;
const BACKLOG_ALERT_THRESHOLD = 20;

/** Backoff base for tile jobs (seconds) — tiles are heavy */
const BACKOFF_BASE = 120;

/**
 * Deterministic error codes — these will never succeed on retry.
 */
const DETERMINISTIC_ERROR_CODES: Set<string> = new Set([
  'decode_failed',
  'too_large',
  'integrity_failure',
]);

/* ── Worker Class ──────────────────────────────────────────────────────────── */

export class TileWorker {
  private db: any;
  private log: any;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private pollIntervalMs: number;
  private batchSize: number;
  private storage: ObjectStorageService;
  private tileRenderer: DeepZoomTileRenderer;
  private engine: DerivativeRenderingEngine;
  private identityService: DerivativeIdentityService;
  private admissionControl: DerivativeAdmissionControl;
  private dlqService: DerivativeDlqService;

  constructor(
    db: any,
    logger?: any,
    opts?: { pollIntervalMs?: number; batchSize?: number },
  ) {
    this.db = db;
    this.log = logger || console;
    this.pollIntervalMs = opts?.pollIntervalMs
      || parseInt(process.env.TILE_WORKER_POLL_MS || '', 10)
      || DEFAULT_POLL_MS;
    this.batchSize = opts?.batchSize
      || parseInt(process.env.TILE_WORKER_BATCH_SIZE || '', 10)
      || DEFAULT_BATCH_SIZE;

    this.storage = ObjectStorageService.fromEnv();
    this.tileRenderer = new DeepZoomTileRenderer(db, this.storage, this.log);
    this.engine = new DerivativeRenderingEngine(db, this.storage, this.log);
    this.identityService = new DerivativeIdentityService(db, this.log);
    this.admissionControl = new DerivativeAdmissionControl(db, this.log);
    this.dlqService = new DerivativeDlqService(db, this.log);
  }

  /**
   * Tile worker defaults OFF. Set TILE_WORKER_ENABLED=true to enable.
   */
  static isEnabledByEnv(): boolean {
    return process.env.TILE_WORKER_ENABLED === 'true';
  }

  start(): void {
    if (this.timer) return;
    this.running = true;
    this.log.info?.(
      { poll_ms: this.pollIntervalMs, batch_size: this.batchSize },
      'Tile worker started',
    );

    // Initial tick
    this.tick();

    this.timer = setInterval(() => this.tick(), this.pollIntervalMs);
    this.timer.unref();
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.log.info?.('Tile worker stopped');
  }

  /* ── Poll Iteration ──────────────────────────────────────────────────────── */

  private async tick(): Promise<void> {
    if (!this.running) return;

    try {
      // Abandon stalled tile jobs (>60 min in processing — tiles are heavy)
      this.abandonStalledTileJobs(60);

      // Auto-DLQ for tile jobs
      try {
        const dlqThreshold = parseInt(
          this.admissionControl.getGlobalConfig('dlq_auto_threshold') || '3', 10,
        );
        this.dlqService.autoMoveToDlq(dlqThreshold);
      } catch (_) { /* best-effort */ }

      // Check tile backlog
      this.checkBacklog();

      // Fetch pending tile.v1 jobs only — tile poll index optimizes this
      const jobs = this.db.prepare(`
        SELECT *
        FROM derivative_job_queue
        WHERE state = 'pending'
          AND job_type = 'tile.v1'
          AND (next_retry_at IS NULL OR next_retry_at <= datetime('now'))
          AND attempts < max_attempts
        ORDER BY
          CASE priority_class
            WHEN 'interactive' THEN 0
            WHEN 'standard' THEN 1
            WHEN 'backfill' THEN 2
            ELSE 1
          END ASC,
          priority ASC,
          created_at ASC
        LIMIT ?
      `).all(this.batchSize) as DerivativeJob[];

      if (jobs.length === 0) return;

      // Process sequentially (tile rendering is very CPU/memory heavy)
      for (const job of jobs) {
        if (!this.running) break;

        // Admission control check
        const admission = this.admissionControl.checkAdmission({
          priorityClass: job.priority_class || 'standard',
          jobType: job.job_type,
          masterId: job.master_id,
        });

        if (!admission.admitted) {
          this.log.info?.(
            { job_id: job.job_id, reason: admission.reason },
            'Tile job admission deferred',
          );
          continue;
        }

        await this.processJob(job);
      }
    } catch (err: any) {
      this.log.error?.({ error: err.message }, 'Tile worker tick failed');
    }
  }

  /* ── Job Processing ──────────────────────────────────────────────────────── */

  private async processJob(job: DerivativeJob): Promise<void> {
    const now = new Date().toISOString();

    // Mark as processing
    this.db.prepare(`
      UPDATE derivative_job_queue
      SET state = 'processing', started_at = ?, attempts = attempts + 1,
          last_attempt_at = ?, updated_at = ?
      WHERE job_id = ?
    `).run(now, now, now, job.job_id);

    try {
      const result = await this.processTile(job);

      // Mark as completed
      const completedAt = new Date().toISOString();
      this.db.prepare(`
        UPDATE derivative_job_queue
        SET state = 'completed', result_json = ?, completed_at = ?, updated_at = ?
        WHERE job_id = ?
      `).run(JSON.stringify(result), completedAt, completedAt, job.job_id);
    } catch (err: any) {
      this.handleFailure(job, err);
    }
  }

  private async processTile(job: DerivativeJob): Promise<any> {
    const payload = JSON.parse(job.payload_json) as TileJobPayload;

    // ── Transition asset_derivatives: queued → rendering
    try {
      this.db.prepare(`
        UPDATE asset_derivatives
        SET status = 'rendering', render_job_id = ?, updated_at = datetime('now')
        WHERE derivative_id = ? AND status IN ('queued', 'failed')
      `).run(job.job_id, payload.derivative_id);
    } catch (_) { /* best-effort */ }

    // Emit start event
    try {
      const emitter = new EventEmitter(this.db, this.log);
      await emitter.emit(
        EventTypes.TILE_RENDER_STARTED,
        'derivative_tile',
        payload.derivative_id,
        {
          master_id: payload.master_id,
          spec_key: payload.spec_key,
          spec_version: payload.spec_version,
        },
        { actorId: 'system', actorType: 'system' },
      );
    } catch (_) { /* best-effort */ }

    // Execute tile render
    const result = await this.tileRenderer.render(payload);

    // ── Transition asset_derivatives: rendering → ready
    try {
      this.db.prepare(`
        UPDATE asset_derivatives
        SET status = 'ready',
            object_key = ?,
            output_sha256 = ?,
            width_px = ?,
            height_px = ?,
            file_size_bytes = ?,
            format = ?,
            colorspace = 'srgb',
            rendered_at = datetime('now'),
            validated_at = datetime('now'),
            updated_at = datetime('now')
        WHERE derivative_id = ?
      `).run(
        result.manifest_object_key,
        result.manifest.identity_hash,
        result.manifest.width_px,
        result.manifest.height_px,
        result.total_size_bytes,
        result.manifest.format,
        payload.derivative_id,
      );
    } catch (err: any) {
      this.log.warn?.({ error: err.message }, 'Failed to update asset_derivatives to ready for tiles');
    }

    // ── Stamp identity hash + versioned object key
    try {
      const identityInput = {
        master_sha256: payload.content_hash_sha256,
        spec_key: payload.spec_key,
        spec_version: payload.spec_version,
        renderer_version: TILE_RENDERER_VERSION,
        watermark_template_hash: null,
        policy_hash: null,
      };

      const identityHash = this.identityService.computeIdentityHash(identityInput);

      this.identityService.stampIdentity(
        payload.derivative_id,
        identityInput,
        result.manifest_object_key,
      );
    } catch (_) { /* best-effort — don't fail the tile render for identity stamping */ }

    // Emit completion event
    try {
      const emitter = new EventEmitter(this.db, this.log);
      await emitter.emit(
        EventTypes.TILE_RENDER_COMPLETED,
        'derivative_tile',
        payload.derivative_id,
        {
          master_id: payload.master_id,
          spec_key: payload.spec_key,
          total_tiles: result.total_tiles,
          total_size_bytes: result.total_size_bytes,
          max_zoom: result.manifest.max_zoom,
          duration_ms: result.duration_ms,
          manifest_key: result.manifest_object_key,
        },
        { actorId: 'system', actorType: 'system' },
      );
    } catch (_) { /* best-effort */ }

    return {
      manifest_object_key: result.manifest_object_key,
      total_tiles: result.total_tiles,
      total_size_bytes: result.total_size_bytes,
      max_zoom: result.manifest.max_zoom,
      duration_ms: result.duration_ms,
    };
  }

  /* ── Failure Handling ────────────────────────────────────────────────────── */

  private handleFailure(job: DerivativeJob, err: Error & { errorCode?: string }): void {
    const now = new Date().toISOString();
    const currentAttempts = (job.attempts || 0) + 1;
    const maxAttempts = job.max_attempts || 2;
    const errorMsg = (err.message || String(err)).slice(0, 500);

    const errorCode = err.errorCode || '';
    const isDeterministic = DETERMINISTIC_ERROR_CODES.has(errorCode);
    const errorCategory = isDeterministic
      ? 'deterministic'
      : DerivativeDlqService.classifyError(errorMsg);

    if (isDeterministic || currentAttempts >= maxAttempts) {
      // Mark as failed permanently
      this.db.prepare(`
        UPDATE derivative_job_queue
        SET state = 'failed', last_error = ?, error_category = ?, updated_at = ?
        WHERE job_id = ?
      `).run(errorMsg, errorCategory, now, job.job_id);

      this.log.error?.(
        {
          job_id: job.job_id, master_id: job.master_id,
          attempts: currentAttempts, error: errorMsg, error_category: errorCategory,
          deterministic: isDeterministic, error_code: errorCode || null,
        },
        isDeterministic
          ? `Tile job failed (deterministic: ${errorCode})`
          : 'Tile job failed permanently',
      );

      // Mark asset_derivatives as failed
      try {
        const payload = JSON.parse(job.payload_json) as TileJobPayload;
        this.db.prepare(`
          UPDATE asset_derivatives
          SET status = 'failed', error_code = 'tile_render_failed', error_detail = ?, updated_at = ?
          WHERE derivative_id = ?
        `).run(errorMsg.slice(0, 200), now, payload.derivative_id);
      } catch (_) { /* best-effort */ }

      // Fire alert for permanent tile failure
      try {
        const payload = JSON.parse(job.payload_json) as TileJobPayload;
        fireAlert('warning', 'tile.render_failed',
          `Tile render failed permanently: ${job.master_id}`,
          { master_id: job.master_id, spec_key: payload.spec_key, error: errorMsg },
          this.log);
      } catch (_) { /* best-effort */ }

      // Emit failure event
      try {
        const payload = JSON.parse(job.payload_json) as TileJobPayload;
        const emitter = new EventEmitter(this.db, this.log);
        emitter.emit(
          EventTypes.TILE_RENDER_FAILED,
          'derivative_tile',
          payload.derivative_id,
          {
            master_id: payload.master_id,
            spec_key: payload.spec_key,
            error: errorMsg,
            error_category: errorCategory,
          },
          { actorId: 'system', actorType: 'system' },
        ).catch(() => {});
      } catch (_) { /* best-effort */ }
    } else {
      // Transient failure → retry with exponential backoff
      const backoffSeconds = BACKOFF_BASE * Math.pow(3, currentAttempts - 1);
      const nextRetryAt = new Date(Date.now() + backoffSeconds * 1000).toISOString();

      this.db.prepare(`
        UPDATE derivative_job_queue
        SET state = 'pending', last_error = ?, error_category = ?, next_retry_at = ?, updated_at = ?
        WHERE job_id = ?
      `).run(errorMsg, errorCategory, nextRetryAt, now, job.job_id);

      this.log.warn?.(
        { job_id: job.job_id, attempts: currentAttempts, next_retry_at: nextRetryAt, error: errorMsg },
        'Tile job failed, will retry',
      );
    }
  }

  /* ── Backlog Alert ──────────────────────────────────────────────────────── */

  private checkBacklog(): void {
    try {
      const result = this.db.prepare(`
        SELECT COUNT(*) as pending FROM derivative_job_queue
        WHERE state = 'pending' AND job_type = 'tile.v1'
      `).get() as { pending: number };

      if (result.pending > BACKLOG_ALERT_THRESHOLD) {
        try {
          fireAlert('warning', 'tile.backlog',
            `Tile queue backlog: ${result.pending} pending jobs`,
            { pending: result.pending }, this.log);
        } catch (_) { /* best-effort */ }
      }
    } catch (_) { /* best-effort */ }
  }

  /* ── Stalled Job Cleanup ────────────────────────────────────────────────── */

  private abandonStalledTileJobs(thresholdMinutes: number): void {
    const now = new Date().toISOString();
    const threshold = new Date(Date.now() - thresholdMinutes * 60_000).toISOString();

    const result = this.db.prepare(`
      UPDATE derivative_job_queue
      SET state = 'abandoned', updated_at = ?, last_error = 'Abandoned: exceeded stalled threshold'
      WHERE state = 'processing' AND job_type = 'tile.v1' AND started_at < ?
    `).run(now, threshold);

    if (result.changes > 0) {
      this.log.warn?.({ count: result.changes }, 'Abandoned stalled tile jobs');
    }
  }
}

/* ── Factory ───────────────────────────────────────────────────────────────── */

export function startTileWorker(db: any, logger?: any): { stop: () => void } {
  const worker = new TileWorker(db, logger);
  worker.start();
  return { stop: () => worker.stop() };
}
