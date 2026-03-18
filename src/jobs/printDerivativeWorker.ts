import ObjectStorageService from '../services/objectStorage.js';
import { PrintDerivativeRenderer, PRINT_RENDERER_VERSION } from '../services/printDerivativeRenderer.js';
import { PrintQaGate } from '../services/printQaGate.js';
import { RipHandoffAdapter } from '../services/ripHandoffAdapter.js';
import { DerivativeAdmissionControl } from '../services/derivativeAdmissionControl.js';
import { DerivativeDlqService } from '../services/derivativeDlqService.js';
import { EventEmitter, EventTypes } from '../services/eventEmitter.js';
import { fireAlert } from '../services/observability.js';
import type { DerivativeJob } from '../../packages/efos/src/types/derivativeEngine.js';
import type { PrintJobPayload, PrintSpecV1 } from '../types/printDerivativeEngine.js';

/* ── Constants ─────────────────────────────────────────────────────────────── */

const DEFAULT_POLL_MS = 15_000;
const DEFAULT_BATCH_SIZE = 2;
const BACKLOG_ALERT_THRESHOLD = 30;

/** Backoff base for print jobs (seconds) */
const BACKOFF_BASE = 90;

/**
 * Deterministic error codes — these will never succeed on retry.
 */
const DETERMINISTIC_ERROR_CODES: Set<string> = new Set([
  'decode_failed',
  'too_large',
  'integrity_failure',
  'profile_not_found',
]);

/* ── Worker Class ──────────────────────────────────────────────────────────── */

export class PrintDerivativeWorker {
  private db: any;
  private log: any;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private pollIntervalMs: number;
  private batchSize: number;
  private storage: ObjectStorageService;
  private printRenderer: PrintDerivativeRenderer;
  private qaGate: PrintQaGate;
  private ripAdapter: RipHandoffAdapter;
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
      || parseInt(process.env.PRINT_WORKER_POLL_MS || '', 10)
      || DEFAULT_POLL_MS;
    this.batchSize = opts?.batchSize
      || parseInt(process.env.PRINT_WORKER_BATCH_SIZE || '', 10)
      || DEFAULT_BATCH_SIZE;

    this.storage = ObjectStorageService.fromEnv();
    this.printRenderer = new PrintDerivativeRenderer(db, this.storage, this.log);
    this.qaGate = new PrintQaGate(db, this.log);
    this.ripAdapter = new RipHandoffAdapter(db, this.log);
    this.admissionControl = new DerivativeAdmissionControl(db, this.log);
    this.dlqService = new DerivativeDlqService(db, this.log);
  }

  /**
   * Print worker defaults OFF. Set PRINT_WORKER_ENABLED=true to enable.
   */
  static isEnabledByEnv(): boolean {
    return process.env.PRINT_WORKER_ENABLED === 'true';
  }

  start(): void {
    if (this.timer) return;
    this.running = true;
    this.log.info?.(
      { poll_ms: this.pollIntervalMs, batch_size: this.batchSize },
      'Print derivative worker started',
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
    this.log.info?.('Print derivative worker stopped');
  }

  /* ── Poll Iteration ──────────────────────────────────────────────────────── */

  private async tick(): Promise<void> {
    if (!this.running) return;

    try {
      // Abandon stalled print jobs (>45 min in processing)
      this.abandonStalledPrintJobs(45);

      // Auto-DLQ for print jobs
      try {
        const dlqThreshold = parseInt(
          this.admissionControl.getGlobalConfig('dlq_auto_threshold') || '3', 10,
        );
        this.dlqService.autoMoveToDlq(dlqThreshold);
      } catch (_) { /* best-effort */ }

      // Check print backlog
      this.checkBacklog();

      // Fetch pending print.v1 jobs only — print poll index optimizes this
      const jobs = this.db.prepare(`
        SELECT *
        FROM derivative_job_queue
        WHERE state = 'pending'
          AND job_type = 'print.v1'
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

      // Process sequentially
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
            'Print job admission deferred',
          );
          continue;
        }

        await this.processJob(job);
      }
    } catch (err: any) {
      this.log.error?.({ error: err.message }, 'Print derivative worker tick failed');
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
      const result = await this.processPrint(job);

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

  private async processPrint(job: DerivativeJob): Promise<any> {
    const payload = JSON.parse(job.payload_json) as PrintJobPayload;

    // ── 1. Load spec + row from DB (single source of truth)
    const derivRow = this.db.prepare(
      'SELECT * FROM order_print_derivatives WHERE order_id = ?',
    ).get(payload.order_id) as any;

    if (!derivRow?.print_spec_json) {
      throw Object.assign(
        new Error(`No print spec found for order ${payload.order_id}`),
        { code: 'decode_failed' },
      );
    }

    const spec = JSON.parse(derivRow.print_spec_json) as PrintSpecV1;
    const masterSha256 = derivRow.master_sha256;

    // ── 1b. Resolve master object key from asset_master_facts → media_files
    let masterObjectKey: string | undefined;
    try {
      const facts = this.db.prepare(
        'SELECT file_id FROM asset_master_facts WHERE master_id = ?',
      ).get(payload.asset_id) as any;
      if (facts?.file_id) {
        const mediaFile = this.db.prepare(
          'SELECT object_key FROM media_files WHERE file_id = ?',
        ).get(facts.file_id) as any;
        masterObjectKey = mediaFile?.object_key;
      }
    } catch (_) { /* best-effort */ }

    if (!masterObjectKey) {
      throw Object.assign(
        new Error(`No object key found for asset ${payload.asset_id}`),
        { code: 'decode_failed' },
      );
    }

    // ── 2. Transition order_print_derivatives: queued → rendering
    try {
      this.db.prepare(`
        UPDATE order_print_derivatives
        SET status = 'rendering', updated_at = datetime('now')
        WHERE order_id = ? AND status IN ('queued', 'failed')
      `).run(payload.order_id);
    } catch (_) { /* best-effort */ }

    // Emit start event
    try {
      const emitter = new EventEmitter(this.db, this.log);
      await emitter.emit(
        EventTypes.PRINT_RENDER_STARTED,
        'print_derivative',
        payload.order_id,
        {
          order_id: payload.order_id,
          asset_id: payload.asset_id,
          print_spec_hash: derivRow.print_spec_hash,
        },
        { actorId: 'system', actorType: 'system' },
      );
    } catch (_) { /* best-effort */ }

    // ── 3. Execute print render
    const renderResult = await this.printRenderer.render({
      orderId: payload.order_id,
      masterObjectKey,
      masterSha256,
      spec,
    });

    // ── 4. Transition: rendering → qa, store render results
    try {
      this.db.prepare(`
        UPDATE order_print_derivatives
        SET status = 'qa',
            object_key = ?,
            manifest_key = ?,
            artifact_sha256 = ?,
            width_px = ?,
            height_px = ?,
            bytes = ?,
            profile_name = ?,
            profile_hash = ?,
            updated_at = datetime('now')
        WHERE order_id = ?
      `).run(
        renderResult.object_key,
        renderResult.manifest_key,
        renderResult.artifact_sha256,
        renderResult.width_px,
        renderResult.height_px,
        renderResult.bytes,
        renderResult.profile_name,
        renderResult.profile_hash,
        payload.order_id,
      );
    } catch (err: any) {
      this.log.warn?.({ error: err.message }, 'Failed to update print derivative to qa');
    }

    // ── 5. Run QA gate
    const qaReport = this.qaGate.validate({
      orderId: payload.order_id,
      spec,
      renderResult,
    });

    // Save QA report
    try {
      this.qaGate.saveReport(payload.order_id, qaReport);
    } catch (_) { /* best-effort */ }

    if (!qaReport.passed) {
      // ── 6a. QA failed → status = 'failed' with error_code = 'qa_failed'
      try {
        this.db.prepare(`
          UPDATE order_print_derivatives
          SET status = 'failed',
              error_code = 'qa_failed',
              error_detail = ?,
              updated_at = datetime('now')
          WHERE order_id = ?
        `).run(qaReport.failure_reason, payload.order_id);
      } catch (_) { /* best-effort */ }

      // Emit QA failure event
      try {
        const emitter = new EventEmitter(this.db, this.log);
        await emitter.emit(
          EventTypes.PRINT_QA_FAILED,
          'print_derivative',
          payload.order_id,
          {
            order_id: payload.order_id,
            master_id: payload.asset_id,
            failure_reason: qaReport.failure_reason,
          },
          { actorId: 'system', actorType: 'system' },
        );
      } catch (_) { /* best-effort */ }

      // Fire alert
      try {
        fireAlert('warning', 'print.qa_failed',
          `Print QA failed: order ${payload.order_id}`,
          { order_id: payload.order_id, master_id: payload.asset_id, reason: qaReport.failure_reason },
          this.log);
      } catch (_) { /* best-effort */ }

      // Still return success for the job — QA failure is recorded, not a job failure
      return {
        order_id: payload.order_id,
        qa_passed: false,
        failure_reason: qaReport.failure_reason,
        duration_ms: renderResult.duration_ms,
      };
    }

    // ── 6b. QA passed → RIP handoff → status = 'ready'
    try {
      const ripResult = this.ripAdapter.enqueuePrintJob(
        payload.order_id,
        renderResult.object_key,
        renderResult.manifest_key,
      );

      // Mark as ready
      this.db.prepare(`
        UPDATE order_print_derivatives
        SET status = 'ready',
            updated_at = datetime('now')
        WHERE order_id = ?
      `).run(payload.order_id);

      this.log.info?.({
        order_id: payload.order_id,
        rip_job_id: ripResult.rip_job_id,
      }, 'Print derivative ready');
    } catch (err: any) {
      this.log.warn?.({ error: err.message }, 'RIP handoff failed (print derivative still in qa status)');
    }

    // Emit completion event
    try {
      const emitter = new EventEmitter(this.db, this.log);
      await emitter.emit(
        EventTypes.PRINT_RENDER_COMPLETED,
        'print_derivative',
        payload.order_id,
        {
          order_id: payload.order_id,
          master_id: payload.asset_id,
          width_px: renderResult.width_px,
          height_px: renderResult.height_px,
          artifact_sha256: renderResult.artifact_sha256,
          duration_ms: renderResult.duration_ms,
        },
        { actorId: 'system', actorType: 'system' },
      );
    } catch (_) { /* best-effort */ }

    return {
      order_id: payload.order_id,
      qa_passed: true,
      object_key: renderResult.object_key,
      artifact_sha256: renderResult.artifact_sha256,
      width_px: renderResult.width_px,
      height_px: renderResult.height_px,
      duration_ms: renderResult.duration_ms,
    };
  }

  /* ── Failure Handling ────────────────────────────────────────────────────── */

  private handleFailure(job: DerivativeJob, err: Error & { code?: string }): void {
    const now = new Date().toISOString();
    const currentAttempts = (job.attempts || 0) + 1;
    const maxAttempts = job.max_attempts || 2;
    const errorMsg = (err.message || String(err)).slice(0, 500);

    const errorCode = err.code || '';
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
          ? `Print job failed (deterministic: ${errorCode})`
          : 'Print job failed permanently',
      );

      // Mark order_print_derivatives as failed
      try {
        const payload = JSON.parse(job.payload_json) as PrintJobPayload;
        this.db.prepare(`
          UPDATE order_print_derivatives
          SET status = 'failed', error_code = ?, error_detail = ?, updated_at = ?
          WHERE order_id = ?
        `).run(errorCode || 'render_failed', errorMsg.slice(0, 200), now, payload.order_id);
      } catch (_) { /* best-effort */ }

      // Fire alert
      try {
        const payload = JSON.parse(job.payload_json) as PrintJobPayload;
        fireAlert('warning', 'print.render_failed',
          `Print render failed: order ${payload.order_id}`,
          { order_id: payload.order_id, master_id: job.master_id, error: errorMsg },
          this.log);
      } catch (_) { /* best-effort */ }

      // Emit failure event
      try {
        const payload = JSON.parse(job.payload_json) as PrintJobPayload;
        const emitter = new EventEmitter(this.db, this.log);
        emitter.emit(
          EventTypes.PRINT_RENDER_FAILED,
          'print_derivative',
          payload.order_id,
          {
            order_id: payload.order_id,
            master_id: payload.asset_id,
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
        'Print job failed, will retry',
      );
    }
  }

  /* ── Backlog Alert ──────────────────────────────────────────────────────── */

  private checkBacklog(): void {
    try {
      const result = this.db.prepare(`
        SELECT COUNT(*) as pending FROM derivative_job_queue
        WHERE state = 'pending' AND job_type = 'print.v1'
      `).get() as { pending: number };

      if (result.pending > BACKLOG_ALERT_THRESHOLD) {
        try {
          fireAlert('warning', 'print.backlog',
            `Print queue backlog: ${result.pending} pending jobs`,
            { pending: result.pending }, this.log);
        } catch (_) { /* best-effort */ }
      }
    } catch (_) { /* best-effort */ }
  }

  /* ── Stalled Job Cleanup ────────────────────────────────────────────────── */

  private abandonStalledPrintJobs(thresholdMinutes: number): void {
    const now = new Date().toISOString();
    const threshold = new Date(Date.now() - thresholdMinutes * 60_000).toISOString();

    const result = this.db.prepare(`
      UPDATE derivative_job_queue
      SET state = 'abandoned', updated_at = ?, last_error = 'Abandoned: exceeded stalled threshold'
      WHERE state = 'processing' AND job_type = 'print.v1' AND started_at < ?
    `).run(now, threshold);

    if (result.changes > 0) {
      this.log.warn?.({ count: result.changes }, 'Abandoned stalled print jobs');
    }
  }
}

/* ── Factory ───────────────────────────────────────────────────────────────── */

export function startPrintDerivativeWorker(db: any, logger?: any): { stop: () => void } {
  const worker = new PrintDerivativeWorker(db, logger);
  worker.start();
  return { stop: () => worker.stop() };
}
