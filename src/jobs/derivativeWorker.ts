import { randomUUID, createHash } from 'crypto';
import ObjectStorageService, { computeBufferHashes } from '../services/objectStorage.js';
import { handleFleetDispatch } from './handlers/fleetDispatchHandler.js';
import { AssetAnalyzer } from '../services/assetAnalyzer.js';
import { DerivativeRenderer } from '../services/derivativeRenderer.js';
import { DerivativeRenderingEngine } from '../services/derivativeRenderingEngine.js';
import { DerivativeIdentityService } from '../services/derivativeIdentity.js';
import { DerivativeImpactAnalyzer } from '../services/derivativeImpactAnalyzer.js';
import { DerivativeAdmissionControl } from '../services/derivativeAdmissionControl.js';
import { DerivativeDlqService } from '../services/derivativeDlqService.js';
import { EventEmitter, EventTypes } from '../services/eventEmitter.js';
import { fireAlert } from '../services/observability.js';
import type {
  DerivativeJob,
  AnalyzeJobPayload,
  PlanJobPayload,
  RenderJobPayload,
  ValidateJobPayload,
  ReplanJobPayload,
  AnalyzeErrorCode,
} from '../../packages/efos/src/types/derivativeEngine.js';

/* ── Constants ─────────────────────────────────────────────────────────────── */

const DEFAULT_POLL_MS = 10_000;
const DEFAULT_BATCH_SIZE = 5;
const BACKLOG_ALERT_THRESHOLD = 50;

/** Backoff base per job type (seconds) */
const BACKOFF_BASE: Record<string, number> = {
  'analyze.v1': 30,
  'plan.v1': 15,
  'render.v1': 60,
  'validate.v1': 10,
  'replan.v1': 30,
  'tile.v1': 120,
  'print.v1': 90,
  'fleet.v1': 30,
};

/**
 * Deterministic error codes — these will never succeed on retry.
 * On detection, immediately mark the job as failed (no retry).
 */
const DETERMINISTIC_ERROR_CODES: Set<string> = new Set([
  'spoof_detected',
  'decode_failed',
  'too_large',
]);

/* ── Worker Class ──────────────────────────────────────────────────────────── */

export class DerivativeWorker {
  private db: any;
  private log: any;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private pollIntervalMs: number;
  private batchSize: number;
  private storage: ObjectStorageService;
  private analyzer: AssetAnalyzer;
  private renderer: DerivativeRenderer;
  private engine: DerivativeRenderingEngine;
  private identityService: DerivativeIdentityService;
  private impactAnalyzer: DerivativeImpactAnalyzer;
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
      || parseInt(process.env.DERIVATIVE_WORKER_POLL_MS || '', 10)
      || DEFAULT_POLL_MS;
    this.batchSize = opts?.batchSize
      || parseInt(process.env.DERIVATIVE_WORKER_BATCH_SIZE || '', 10)
      || DEFAULT_BATCH_SIZE;

    this.storage = ObjectStorageService.fromEnv();
    this.analyzer = new AssetAnalyzer(db, this.storage, this.log);
    this.renderer = new DerivativeRenderer(db, this.storage, this.log);
    this.engine = new DerivativeRenderingEngine(db, this.storage, this.log);
    this.identityService = new DerivativeIdentityService(db, this.log);
    this.impactAnalyzer = new DerivativeImpactAnalyzer(db, this.engine, this.log);
    this.admissionControl = new DerivativeAdmissionControl(db, this.log);
    this.dlqService = new DerivativeDlqService(db, this.log);
  }

  static isEnabledByEnv(): boolean {
    return process.env.DERIVATIVE_WORKER_ENABLED !== 'false';
  }

  start(): void {
    if (this.timer) return;
    this.running = true;
    this.log.info?.(
      { poll_ms: this.pollIntervalMs, batch_size: this.batchSize },
      'Derivative worker started',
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
    this.log.info?.('Derivative worker stopped');
  }

  /* ── Poll Iteration ──────────────────────────────────────────────────────── */

  private async tick(): Promise<void> {
    if (!this.running) return;

    try {
      // Abandon stalled jobs (>30 min in processing)
      this.engine.abandonStalledJobs(30);

      // Auto-DLQ: move failed jobs exceeding threshold
      try {
        const dlqThreshold = parseInt(
          this.admissionControl.getGlobalConfig('dlq_auto_threshold') || '3', 10,
        );
        this.dlqService.autoMoveToDlq(dlqThreshold);
      } catch (_) { /* best-effort */ }

      // Check backlog
      this.checkBacklog();

      // Fetch pending jobs — ordered by priority_class then priority then age
      // tile.v1 and print.v1 jobs are excluded — they are handled by dedicated workers
      const jobs = this.db.prepare(`
        SELECT *
        FROM derivative_job_queue
        WHERE state = 'pending'
          AND job_type != 'tile.v1'
          AND job_type != 'print.v1'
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

      // Process sequentially (image ops are CPU-heavy)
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
            'Job admission deferred',
          );
          continue;
        }

        await this.processJob(job);
      }
    } catch (err: any) {
      this.log.error?.({ error: err.message }, 'Derivative worker tick failed');
    }
  }

  /* ── Job Dispatcher ──────────────────────────────────────────────────────── */

  private async processJob(job: DerivativeJob): Promise<void> {
    const now = new Date().toISOString();

    // Atomic claim: only proceed if this worker wins the race.
    // Multiple instances (or a tight poll + re-fetch) could have the same job
    // in their batch. The WHERE state='pending' guard ensures exactly one
    // winner — the others see changes===0 and skip cleanly.
    const claim = this.db.prepare(`
      UPDATE derivative_job_queue
      SET state = 'processing', started_at = ?, attempts = attempts + 1,
          last_attempt_at = ?, updated_at = ?
      WHERE job_id = ? AND state = 'pending'
    `).run(now, now, now, job.job_id);

    if (claim.changes !== 1) {
      // Another worker instance claimed this slot first — skip silently.
      return;
    }

    try {
      let result: any;

      switch (job.job_type) {
        case 'analyze.v1':
          result = await this.processAnalyze(job);
          break;
        case 'plan.v1':
          result = await this.processPlan(job);
          break;
        case 'render.v1':
          result = await this.processRender(job);
          break;
        case 'validate.v1':
          result = await this.processValidate(job);
          break;
        case 'replan.v1':
          result = await this.processReplan(job);
          break;
        case 'fleet.v1':
          result = await handleFleetDispatch(job, this.db, this.log);
          break;
        default:
          throw new Error(`Unknown job type: ${job.job_type}`);
      }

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

  /* ── Job Processors ──────────────────────────────────────────────────────── */

  private async processAnalyze(job: DerivativeJob): Promise<any> {
    const payload = JSON.parse(job.payload_json) as AnalyzeJobPayload;

    const facts = await this.analyzer.analyze(payload);

    // ── Gate: if analysis produced a deterministic error, propagate it
    // The worker's handleFailure will detect the error_code and skip retries.
    if (facts.error_code) {
      const err = new Error(facts.analyze_error || `Analyze failed: ${facts.error_code}`);
      (err as any).analyzeErrorCode = facts.error_code;
      throw err;
    }

    // ── Gate: analysis completed but not eligible (skipped)
    if (facts.analyze_status === 'skipped') {
      // Emit MASTER_ANALYZED with status=skipped (file is not derivative-eligible)
      try {
        const emitter = new EventEmitter(this.db, this.log);
        await emitter.emit(
          EventTypes.MASTER_ANALYZED,
          'master_asset',
          payload.master_id,
          {
            analyze_status: 'skipped',
            format_class: facts.format_class,
            format_family: facts.format_family,
            sniffed_mime: facts.sniffed_mime,
          },
          { actorId: 'system', actorType: 'system' },
        );
      } catch (_) { /* best-effort */ }

      return {
        analyze_status: facts.analyze_status,
        format_class: facts.format_class,
        format_family: facts.format_family,
        sniffed_mime: facts.sniffed_mime,
      };
    }

    // ── Emit MASTER_ANALYZED — the event boundary that unlocks downstream
    try {
      const emitter = new EventEmitter(this.db, this.log);
      await emitter.emit(
        EventTypes.MASTER_ANALYZED,
        'master_asset',
        payload.master_id,
        {
          analyze_status: 'complete',
          format_class: facts.format_class,
          format_family: facts.format_family,
          width_px: facts.width_px,
          height_px: facts.height_px,
          sniffed_mime: facts.sniffed_mime,
          icc_profile_name: facts.icc_profile_name,
          icc_profile_hash: facts.icc_profile_hash,
          decode_safe: facts.decode_safe,
          total_pixels: facts.total_pixels,
        },
        { actorId: 'system', actorType: 'system' },
      );
    } catch (_) { /* best-effort */ }

    // ── If derivative-eligible and decode-safe → enqueue plan
    if (facts.format_class === 'derivative_eligible' && facts.decode_safe) {
      this.engine.enqueuePlan({
        masterId: payload.master_id,
        fileId: payload.file_id,
        contentHashSha256: payload.content_hash_sha256,
        facts: {
          width_px: facts.width_px,
          height_px: facts.height_px,
          format_class: facts.format_class,
          bit_depth: facts.bit_depth,
          icc_profile_name: facts.icc_profile_name,
        },
        trigger: 'analyze_complete',
        correlationId: job.correlation_id || job.job_id,
      });
    }

    return {
      analyze_status: facts.analyze_status,
      format_class: facts.format_class,
      format_family: facts.format_family,
      width_px: facts.width_px,
      height_px: facts.height_px,
      sniffed_mime: facts.sniffed_mime,
      spoof_detected: facts.spoof_detected,
      icc_profile_hash: facts.icc_profile_hash,
    };
  }

  private async processPlan(job: DerivativeJob): Promise<any> {
    const payload = JSON.parse(job.payload_json) as PlanJobPayload;
    const correlationId = job.correlation_id || job.job_id;

    // 1. Load active specs
    const specs = this.engine.getActiveSpecs();

    const specsPlanned: string[] = [];
    const specsSkipped: string[] = [];

    // 2. Determine the source object key from media_files
    const mediaFile = this.db.prepare(`
      SELECT object_key FROM media_files WHERE file_id = ?
    `).get(payload.file_id) as { object_key: string } | undefined;

    if (!mediaFile?.object_key) {
      throw new Error(`Media file not found for file_id: ${payload.file_id}`);
    }

    // 3. For each spec, check eligibility and existing completions
    for (const spec of specs) {
      // Skip if source too small
      const minPx = spec.min_source_px;
      if (minPx > 0 && payload.facts.width_px < minPx && payload.facts.height_px < minPx) {
        specsSkipped.push(spec.spec_key);
        continue;
      }

      // Skip if format class doesn't match
      if (spec.requires_format_class !== payload.facts.format_class) {
        specsSkipped.push(spec.spec_key);
        continue;
      }

      // Determine job type prefix based on spec family
      const isTileSpec = spec.family === 'tiles';
      const jobTypePrefix = isTileSpec ? 'tile.v1' : 'render.v1';

      // Check if job already exists for this (master, content, spec, version)
      const existingRender = this.db.prepare(`
        SELECT job_id FROM derivative_job_queue
        WHERE idempotency_key = ?
          AND state IN ('completed', 'pending', 'processing')
      `).get(`${jobTypePrefix}:${payload.master_id}:${payload.content_hash_sha256}:${spec.spec_key}:${spec.spec_version}`);

      if (existingRender) {
        specsSkipped.push(spec.spec_key);
        continue;
      }

      // Create asset_derivatives registry row (status=queued)
      const derivativeId = randomUUID();
      const renderParamsHash = createHash('sha256')
        .update(spec.render_params_json || JSON.stringify(spec.render_params))
        .digest('hex').slice(0, 16);

      try {
        this.db.prepare(`
          INSERT INTO asset_derivatives (
            derivative_id, master_id, spec_key, spec_version, status,
            source_file_id, source_sha256, render_params_hash,
            plan_job_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'queued', ?, ?, ?, ?, datetime('now'), datetime('now'))
          ON CONFLICT(master_id, spec_key) DO UPDATE SET
            spec_version = excluded.spec_version,
            status = CASE WHEN asset_derivatives.status IN ('failed') THEN 'queued' ELSE asset_derivatives.status END,
            source_sha256 = excluded.source_sha256,
            render_params_hash = excluded.render_params_hash,
            plan_job_id = excluded.plan_job_id,
            updated_at = datetime('now')
        `).run(
          derivativeId, payload.master_id, spec.spec_key, spec.spec_version,
          payload.file_id, payload.content_hash_sha256, renderParamsHash,
          job.job_id,
        );
      } catch (err: any) {
        this.log.warn?.({ error: err.message, spec_key: spec.spec_key }, 'Failed to create asset_derivatives row');
      }

      // Route: tile specs → enqueueTile, render specs → enqueueRender
      if (isTileSpec) {
        this.engine.enqueueTile({
          masterId: payload.master_id,
          fileId: payload.file_id,
          objectKey: mediaFile.object_key,
          contentHashSha256: payload.content_hash_sha256,
          specKey: spec.spec_key,
          specVersion: spec.spec_version,
          tileParams: spec.render_params as any,
          derivativeId,
          correlationId,
        });
      } else {
        this.engine.enqueueRender({
          masterId: payload.master_id,
          fileId: payload.file_id,
          objectKey: mediaFile.object_key,
          contentHashSha256: payload.content_hash_sha256,
          specKey: spec.spec_key,
          specVersion: spec.spec_version,
          renderParams: spec.render_params,
          correlationId,
        });
      }

      specsPlanned.push(spec.spec_key);
    }

    return {
      specs_planned: specsPlanned,
      specs_skipped: specsSkipped,
      render_jobs_enqueued: specsPlanned.length,
    };
  }

  private async processRender(job: DerivativeJob): Promise<any> {
    const payload = JSON.parse(job.payload_json) as RenderJobPayload;

    // ── Transition asset_derivatives: queued → rendering
    try {
      this.db.prepare(`
        UPDATE asset_derivatives
        SET status = 'rendering', render_job_id = ?, updated_at = datetime('now')
        WHERE master_id = ? AND spec_key = ? AND status IN ('queued', 'failed')
      `).run(job.job_id, payload.master_id, payload.spec_key);
    } catch (_) { /* best-effort */ }

    const result = await this.renderer.render(payload);

    // ── Transition asset_derivatives: rendering → ready (fuse validate for MVP)
    try {
      this.db.prepare(`
        UPDATE asset_derivatives
        SET status = 'ready',
            output_file_id = ?,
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
        WHERE master_id = ? AND spec_key = ?
      `).run(
        result.derivative_file_id,
        result.object_key,
        result.output_sha256,
        result.width,
        result.height,
        result.file_size_bytes,
        payload.render_params.format,
        payload.master_id,
        payload.spec_key,
      );
    } catch (err: any) {
      this.log.warn?.({ error: err.message }, 'Failed to update asset_derivatives to ready');
    }

    // ── Stamp identity hash + versioned object key
    try {
      const rendererCommit = this.identityService.getRendererCommit();
      const policyHash = this.identityService.getDefaultPolicyHash();

      // Get watermark hash from spec catalog
      const specRow = this.db.prepare(
        `SELECT watermark_template_hash FROM derivative_spec_catalog WHERE spec_key = ?`,
      ).get(payload.spec_key) as any;

      const identityInput = {
        master_sha256: payload.content_hash_sha256,
        spec_key: payload.spec_key,
        spec_version: payload.spec_version,
        renderer_version: rendererCommit || 'sharp-v1',
        watermark_template_hash: specRow?.watermark_template_hash || null,
        policy_hash: policyHash || null,
      };

      const identityHash = this.identityService.computeIdentityHash(identityInput);
      const versionedKey = this.identityService.buildVersionedObjectKey(
        identityHash, payload.spec_key, payload.render_params.format,
      );

      this.identityService.stampIdentity(
        // Find the derivative_id for this master+spec
        (() => {
          const row = this.db.prepare(
            `SELECT derivative_id FROM asset_derivatives WHERE master_id = ? AND spec_key = ? AND is_active = 1`,
          ).get(payload.master_id, payload.spec_key) as any;
          return row?.derivative_id || '';
        })(),
        identityInput,
        versionedKey,
      );
    } catch (_) { /* best-effort — don't fail the render for identity stamping */ }

    // Emit domain event
    try {
      const emitter = new EventEmitter(this.db, this.log);
      await emitter.emit(
        EventTypes.MEDIA_DERIVATIVE_CREATED,
        'media_derivative',
        result.derivative_file_id,
        {
          master_id: payload.master_id,
          spec_key: payload.spec_key,
          spec_version: payload.spec_version,
          width: result.width,
          height: result.height,
          output_sha256: result.output_sha256,
        },
        { actorId: 'system', actorType: 'system' },
      );
    } catch (_) { /* best-effort */ }

    // Enqueue validate
    this.engine.enqueueValidate({
      masterId: payload.master_id,
      derivativeFileId: result.derivative_file_id,
      objectKey: result.object_key,
      expectedSha256: result.output_sha256,
      expectedWidth: result.width,
      expectedHeight: result.height,
      specKey: payload.spec_key,
      specVersion: payload.spec_version,
      correlationId: job.correlation_id || job.job_id,
    });

    return result;
  }

  private async processValidate(job: DerivativeJob): Promise<any> {
    const payload = JSON.parse(job.payload_json) as ValidateJobPayload;

    // 1. Read derivative buffer
    const buffer = await this.storage.readObjectBuffer({ objectKey: payload.object_key });

    // 2. Verify hash
    const hashes = computeBufferHashes(buffer);
    const sha256Match = hashes.sha256 === payload.expected_sha256;

    // 3. Verify dimensions
    const sharp = (await import('sharp')).default;
    const meta = await sharp(buffer).metadata();
    const widthMatch = Math.abs((meta.width || 0) - payload.expected_width) <= 1;
    const heightMatch = Math.abs((meta.height || 0) - payload.expected_height) <= 1;

    const valid = sha256Match && widthMatch && heightMatch;

    if (!valid) {
      const reasons: string[] = [];
      if (!sha256Match) reasons.push(`SHA-256 mismatch: expected ${payload.expected_sha256}, got ${hashes.sha256}`);
      if (!widthMatch) reasons.push(`Width mismatch: expected ${payload.expected_width}, got ${meta.width}`);
      if (!heightMatch) reasons.push(`Height mismatch: expected ${payload.expected_height}, got ${meta.height}`);

      this.log.warn?.(
        { derivative_file_id: payload.derivative_file_id, reasons },
        'Derivative validation failed',
      );

      throw new Error(`Validation failed: ${reasons.join('; ')}`);
    }

    return {
      valid: true,
      sha256_verified: sha256Match,
      dimensions_verified: widthMatch && heightMatch,
      spec_key: payload.spec_key,
    };
  }

  private async processReplan(job: DerivativeJob): Promise<any> {
    const payload = JSON.parse(job.payload_json) as ReplanJobPayload;

    const result = this.impactAnalyzer.executeReplan(payload.replan_id);

    // Emit replan completed event
    try {
      const emitter = new EventEmitter(this.db, this.log);
      await emitter.emit(
        EventTypes.DERIVATIVE_REPLAN_COMPLETED,
        'derivative_replan',
        payload.replan_id,
        {
          trigger_type: payload.trigger_type,
          jobs_enqueued: result.jobs_enqueued,
          errors: result.errors,
        },
        { actorId: 'system', actorType: 'system' },
      );
    } catch (_) { /* best-effort */ }

    return result;
  }

  /* ── Failure Handling ────────────────────────────────────────────────────── */

  private handleFailure(job: DerivativeJob, err: Error & { analyzeErrorCode?: string }): void {
    const now = new Date().toISOString();
    const currentAttempts = (job.attempts || 0) + 1; // Already incremented in processJob
    const maxAttempts = job.max_attempts || 3;
    const errorMsg = (err.message || String(err)).slice(0, 500);

    // Deterministic failures: spoof_detected, decode_failed, too_large
    // These will never succeed on retry — fail immediately.
    const errorCode = err.analyzeErrorCode || '';
    const isDeterministic = DETERMINISTIC_ERROR_CODES.has(errorCode);
    const errorCategory = isDeterministic
      ? 'deterministic'
      : DerivativeDlqService.classifyError(errorMsg);

    if (isDeterministic || currentAttempts >= maxAttempts) {
      // Mark as failed permanently with error category
      this.db.prepare(`
        UPDATE derivative_job_queue
        SET state = 'failed', last_error = ?, error_category = ?, updated_at = ?
        WHERE job_id = ?
      `).run(errorMsg, errorCategory, now, job.job_id);

      this.log.error?.(
        {
          job_id: job.job_id, job_type: job.job_type, master_id: job.master_id,
          attempts: currentAttempts, error: errorMsg, error_category: errorCategory,
          deterministic: isDeterministic, error_code: errorCode || null,
        },
        isDeterministic
          ? `Derivative job failed (deterministic: ${errorCode})`
          : 'Derivative job failed permanently',
      );

      // Mark asset_derivatives as failed for render jobs
      if (job.job_type === 'render.v1') {
        try {
          const payload = JSON.parse(job.payload_json) as RenderJobPayload;
          this.db.prepare(`
            UPDATE asset_derivatives
            SET status = 'failed', error_code = 'render_failed', error_detail = ?, updated_at = ?
            WHERE master_id = ? AND spec_key = ?
          `).run(errorMsg.slice(0, 200), now, payload.master_id, payload.spec_key);
        } catch (_) { /* best-effort */ }

        try {
          fireAlert('warning', 'derivative.render_failed',
            `Derivative render failed permanently: ${job.master_id}`,
            { master_id: job.master_id, error: errorMsg }, this.log);
        } catch (_) { /* best-effort */ }
      }
    } else {
      // Transient failure → retry with exponential backoff
      const base = BACKOFF_BASE[job.job_type] || 30;
      const backoffSeconds = base * Math.pow(3, currentAttempts - 1);
      const nextRetryAt = new Date(Date.now() + backoffSeconds * 1000).toISOString();

      this.db.prepare(`
        UPDATE derivative_job_queue
        SET state = 'pending', last_error = ?, error_category = ?, next_retry_at = ?, updated_at = ?
        WHERE job_id = ?
      `).run(errorMsg, errorCategory, nextRetryAt, now, job.job_id);

      this.log.warn?.(
        { job_id: job.job_id, job_type: job.job_type, attempts: currentAttempts, next_retry_at: nextRetryAt, error: errorMsg },
        'Derivative job failed, will retry',
      );
    }
  }

  /* ── Backlog Alert ───────────────────────────────────────────────────────── */

  private checkBacklog(): void {
    try {
      const result = this.db.prepare(`
        SELECT COUNT(*) as pending FROM derivative_job_queue WHERE state = 'pending'
      `).get() as { pending: number };

      if (result.pending > BACKLOG_ALERT_THRESHOLD) {
        try {
          fireAlert('warning', 'derivative.backlog',
            `Derivative queue backlog: ${result.pending} pending jobs`,
            { pending: result.pending }, this.log);
        } catch (_) { /* best-effort */ }
      }
    } catch (_) { /* best-effort */ }
  }
}

/* ── Factory ───────────────────────────────────────────────────────────────── */

export function startDerivativeWorker(db: any, logger?: any): { stop: () => void } {
  const worker = new DerivativeWorker(db, logger);
  worker.start();
  return { stop: () => worker.stop() };
}
