import { randomUUID, createHash } from 'crypto';
import { ANALYZER_VERSION } from './assetAnalyzer.js';
import type {
  DerivativeSpec,
  DerivativeJob,
  DerivativeQueueStats,
  AssetMasterFacts,
  AnalyzeJobPayload,
  PlanJobPayload,
  RenderJobPayload,
  ValidateJobPayload,
  RenderParams,
} from '../../packages/efos/src/types/derivativeEngine.js';
import type { TileRenderParams } from '../../packages/efos/src/types/tileEngine.js';
import type { PrintJobPayload } from '../types/printDerivativeEngine.js';
import { PRINT_RENDERER_VERSION } from './printDerivativeRenderer.js';

/* ── Service ───────────────────────────────────────────────────────────────── */

export class DerivativeRenderingEngine {
  private db: any;
  private storage: any;
  private logger: any;

  constructor(db: any, storage: any, logger?: any) {
    this.db = db;
    this.storage = storage;
    this.logger = logger || console;
  }

  /* ── Object Storage Passthrough ──────────────────────────────────────────── */

  async getObjectBytes(objectKey: string): Promise<Buffer> {
    return this.storage.getObjectBytes(objectKey);
  }

  async putObjectBytes(objectKey: string, data: Buffer, contentType?: string): Promise<void> {
    await this.storage.putObjectBytes({ objectKey, data, contentType });
  }

  /* ── Enqueue Methods ─────────────────────────────────────────────────────── */

  /**
   * Enqueue an analyze job for a newly uploaded master asset.
   */
  enqueueAnalyze(params: {
    masterId: string;
    fileId: string;
    objectKey: string;
    contentHashSha256: string;
    mimeType: string;
    originalFilename: string;
    triggeredBy?: string;
    correlationId?: string;
  }): string | null {
    const payload: AnalyzeJobPayload = {
      master_id: params.masterId,
      file_id: params.fileId,
      object_key: params.objectKey,
      content_hash_sha256: params.contentHashSha256,
      mime_type: params.mimeType,
      original_filename: params.originalFilename,
    };

    // Idempotency: asset_id + sha256 + analyzer_version
    const idempotencyKey = `analyze.v1:${params.masterId}:${params.contentHashSha256}:${ANALYZER_VERSION}`;

    return this.enqueueJob({
      jobType: 'analyze.v1',
      masterId: params.masterId,
      idempotencyKey,
      payload,
      priority: 3,
      maxAttempts: 2, // 1 transient retry only — deterministic failures skip retries entirely
      triggeredBy: params.triggeredBy || 'upload',
      correlationId: params.correlationId,
    });
  }

  /**
   * Enqueue a plan job after analysis completes.
   */
  enqueuePlan(params: {
    masterId: string;
    fileId: string;
    contentHashSha256: string;
    facts: PlanJobPayload['facts'];
    trigger: PlanJobPayload['trigger'];
    correlationId?: string;
  }): string | null {
    const payload: PlanJobPayload = {
      master_id: params.masterId,
      file_id: params.fileId,
      content_hash_sha256: params.contentHashSha256,
      facts: params.facts,
      trigger: params.trigger,
    };

    const catalogHash = this.getCatalogVersionHash();
    const idempotencyKey = `plan.v1:${params.masterId}:${params.contentHashSha256}:${catalogHash}`;

    return this.enqueueJob({
      jobType: 'plan.v1',
      masterId: params.masterId,
      idempotencyKey,
      payload,
      priority: 4,
      maxAttempts: 2,
      triggeredBy: params.trigger,
      correlationId: params.correlationId,
    });
  }

  /**
   * Enqueue a render job for a specific derivative spec.
   */
  enqueueRender(params: {
    masterId: string;
    fileId: string;
    objectKey: string;
    contentHashSha256: string;
    specKey: string;
    specVersion: number;
    renderParams: RenderParams;
    correlationId?: string;
  }): string | null {
    const payload: RenderJobPayload = {
      master_id: params.masterId,
      file_id: params.fileId,
      object_key: params.objectKey,
      content_hash_sha256: params.contentHashSha256,
      spec_key: params.specKey,
      spec_version: params.specVersion,
      render_params: params.renderParams,
    };

    const idempotencyKey = `render.v1:${params.masterId}:${params.contentHashSha256}:${params.specKey}:${params.specVersion}`;

    return this.enqueueJob({
      jobType: 'render.v1',
      masterId: params.masterId,
      idempotencyKey,
      payload,
      priority: 5,
      maxAttempts: 3,
      triggeredBy: 'plan',
      correlationId: params.correlationId,
    });
  }

  /**
   * Enqueue a validate job for a rendered derivative.
   */
  enqueueValidate(params: {
    masterId: string;
    derivativeFileId: string;
    objectKey: string;
    expectedSha256: string;
    expectedWidth: number;
    expectedHeight: number;
    specKey: string;
    specVersion: number;
    correlationId?: string;
  }): string | null {
    const payload: ValidateJobPayload = {
      master_id: params.masterId,
      derivative_file_id: params.derivativeFileId,
      object_key: params.objectKey,
      expected_sha256: params.expectedSha256,
      expected_width: params.expectedWidth,
      expected_height: params.expectedHeight,
      spec_key: params.specKey,
      spec_version: params.specVersion,
    };

    const idempotencyKey = `validate.v1:${params.derivativeFileId}:${params.expectedSha256}`;

    return this.enqueueJob({
      jobType: 'validate.v1',
      masterId: params.masterId,
      idempotencyKey,
      payload,
      priority: 6,
      maxAttempts: 2,
      triggeredBy: 'render',
      correlationId: params.correlationId,
    });
  }

  /**
   * Enqueue a tile job for a specific tile spec.
   */
  enqueueTile(params: {
    masterId: string;
    fileId: string;
    objectKey: string;
    contentHashSha256: string;
    specKey: string;
    specVersion: number;
    tileParams: TileRenderParams;
    derivativeId: string;
    correlationId?: string;
  }): string | null {
    const payload = {
      master_id: params.masterId,
      file_id: params.fileId,
      object_key: params.objectKey,
      content_hash_sha256: params.contentHashSha256,
      spec_key: params.specKey,
      spec_version: params.specVersion,
      tile_params: params.tileParams,
      derivative_id: params.derivativeId,
    };

    const idempotencyKey = `tile.v1:${params.masterId}:${params.contentHashSha256}:${params.specKey}:${params.specVersion}`;

    return this.enqueueJob({
      jobType: 'tile.v1',
      masterId: params.masterId,
      idempotencyKey,
      payload,
      priority: 7,
      maxAttempts: 2,
      triggeredBy: 'plan',
      correlationId: params.correlationId,
    });
  }

  /**
   * Enqueue a print job for an order-specific print derivative.
   */
  enqueuePrint(params: {
    orderId: string;
    assetId: string;
    printSpecHash?: string;
    rendererVersion?: string;
    correlationId?: string;
  }): string | null {
    const rv = params.rendererVersion || PRINT_RENDERER_VERSION;

    const payload: PrintJobPayload = {
      order_id: params.orderId,
      asset_id: params.assetId,
    };

    // Idempotency: orderId + specHash + rendererVersion
    const idempotencyKey = params.printSpecHash
      ? `${params.orderId}:${params.printSpecHash}:${rv}`
      : `${params.orderId}:${rv}`;

    return this.enqueueJob({
      jobType: 'print.v1',
      masterId: params.assetId, // queue column stays master_id (FK to master_assets)
      idempotencyKey,
      payload,
      priority: 6,
      maxAttempts: 2,
      triggeredBy: 'order',
      correlationId: params.correlationId,
    });
  }

  /* ── Spec Catalog ────────────────────────────────────────────────────────── */

  /**
   * Get all active derivative specs, ordered by sort_order.
   */
  getActiveSpecs(): DerivativeSpec[] {
    const rows = this.db.prepare(`
      SELECT * FROM derivative_spec_catalog
      WHERE is_active = 1
      ORDER BY sort_order ASC
    `).all() as any[];

    return rows.map((r: any) => ({
      spec_key: r.spec_key,
      spec_version: r.spec_version,
      display_name: r.display_name,
      description: r.description,
      family: r.family,
      render_params: JSON.parse(r.render_params_json),
      render_params_json: r.render_params_json,
      min_source_px: r.min_source_px,
      requires_format_class: r.requires_format_class,
      is_active: !!r.is_active,
      sort_order: r.sort_order,
    }));
  }

  /**
   * Get a single spec by key.
   */
  getSpec(specKey: string): DerivativeSpec | null {
    const r = this.db.prepare(`
      SELECT * FROM derivative_spec_catalog WHERE spec_key = ?
    `).get(specKey) as any;

    if (!r) return null;

    return {
      spec_key: r.spec_key,
      spec_version: r.spec_version,
      display_name: r.display_name,
      description: r.description,
      family: r.family,
      render_params: JSON.parse(r.render_params_json),
      render_params_json: r.render_params_json,
      min_source_px: r.min_source_px,
      requires_format_class: r.requires_format_class,
      is_active: !!r.is_active,
      sort_order: r.sort_order,
    };
  }

  /**
   * Compute a hash of the current active spec catalog (for idempotency).
   */
  getCatalogVersionHash(): string {
    const specs = this.db.prepare(`
      SELECT spec_key, spec_version FROM derivative_spec_catalog
      WHERE is_active = 1 ORDER BY spec_key
    `).all() as any[];

    const data = specs.map((s: any) => `${s.spec_key}:${s.spec_version}`).join('|');
    return createHash('sha256').update(data).digest('hex').slice(0, 16);
  }

  /* ── Facts ───────────────────────────────────────────────────────────────── */

  /**
   * Get analyzed facts for a master asset.
   */
  getFacts(masterId: string): AssetMasterFacts | null {
    return this.db.prepare(`
      SELECT * FROM asset_master_facts WHERE master_id = ?
    `).get(masterId) as AssetMasterFacts | null;
  }

  /* ── Queue Queries ───────────────────────────────────────────────────────── */

  /**
   * Get queue statistics.
   */
  getQueueStats(): DerivativeQueueStats {
    const rows = this.db.prepare(`
      SELECT job_type, state, COUNT(*) as count
      FROM derivative_job_queue
      GROUP BY job_type, state
    `).all() as any[];

    const stats: DerivativeQueueStats = {
      pending: 0,
      processing: 0,
      completed: 0,
      failed: 0,
      by_type: {},
    };

    for (const row of rows) {
      const s = row.state as string;
      if (s === 'pending') stats.pending += row.count;
      else if (s === 'processing') stats.processing += row.count;
      else if (s === 'completed') stats.completed += row.count;
      else if (s === 'failed') stats.failed += row.count;

      if (!stats.by_type[row.job_type]) {
        stats.by_type[row.job_type] = { pending: 0, processing: 0, completed: 0, failed: 0 };
      }
      if (s in stats.by_type[row.job_type]) {
        (stats.by_type[row.job_type] as any)[s] += row.count;
      }
    }

    return stats;
  }

  /**
   * Get all jobs for a master asset.
   */
  getJobsByMaster(masterId: string): DerivativeJob[] {
    return this.db.prepare(`
      SELECT * FROM derivative_job_queue
      WHERE master_id = ?
      ORDER BY created_at DESC
    `).all(masterId) as DerivativeJob[];
  }

  /**
   * Abandon jobs that have been processing for too long.
   */
  abandonStalledJobs(stalledThresholdMinutes = 30): number {
    const now = new Date().toISOString();
    const threshold = new Date(Date.now() - stalledThresholdMinutes * 60_000).toISOString();

    const result = this.db.prepare(`
      UPDATE derivative_job_queue
      SET state = 'abandoned', updated_at = ?, last_error = 'Abandoned: exceeded stalled threshold'
      WHERE state = 'processing' AND started_at < ?
    `).run(now, threshold);

    if (result.changes > 0) {
      this.logger.warn?.({ count: result.changes }, 'Abandoned stalled derivative jobs');
    }

    return result.changes;
  }

  /* ── Private ─────────────────────────────────────────────────────────────── */

  private enqueueJob(params: {
    jobType: string;
    masterId: string;
    idempotencyKey: string;
    payload: unknown;
    priority: number;
    maxAttempts: number;
    triggeredBy: string;
    correlationId?: string;
  }): string | null {
    const jobId = randomUUID();
    const now = new Date().toISOString();

    try {
      this.db.prepare(`
        INSERT INTO derivative_job_queue (
          job_id, job_type, master_id, priority, state,
          idempotency_key, payload_json, max_attempts,
          triggered_by, correlation_id,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?)
      `).run(
        jobId,
        params.jobType,
        params.masterId,
        params.priority,
        params.idempotencyKey,
        JSON.stringify(params.payload),
        params.maxAttempts,
        params.triggeredBy,
        params.correlationId || null,
        now,
        now,
      );

      this.logger.info?.(
        { job_id: jobId, job_type: params.jobType, master_id: params.masterId },
        `Derivative job enqueued: ${params.jobType}`,
      );

      return jobId;
    } catch (err: any) {
      // UNIQUE constraint violation = job already exists (idempotent)
      if (err.message?.includes('UNIQUE constraint failed') || err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        this.logger.info?.(
          { job_type: params.jobType, master_id: params.masterId, idempotency_key: params.idempotencyKey },
          'Derivative job already exists (idempotent skip)',
        );
        return null;
      }
      throw err;
    }
  }
}
