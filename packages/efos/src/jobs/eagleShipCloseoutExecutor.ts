import cron from 'node-cron';
import { EagleEfosService } from '../services/eagleEfos.js';

function parseEnvBool(value: string | undefined, defaultValue: boolean): boolean {
  const normalized = String(value ?? '').trim().toLowerCase();
  if (!normalized) return defaultValue;
  return ['1', 'true', 'yes', 'on'].includes(normalized);
}

function parseEnvInt(value: string | undefined, defaultValue: number, min: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return defaultValue;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

type ShipPendingJob = {
  job_id: string;
  job_version: number;
  manifest_json: string;
  dispatch_output_json: string | null;
};

export class EagleShipCloseoutExecutorWorker {
  private readonly db: any;
  private readonly logger: any;
  private readonly efos: EagleEfosService;
  private readonly cronExpr: string;
  private readonly workerId: string;
  private readonly batchSize: number;
  private readonly labelUriPrefix: string;
  private readonly defaultCarrier: string;
  private readonly defaultServiceLevel: string;
  private job?: cron.ScheduledTask;

  constructor(
    db: any,
    logger?: any,
    opts?: {
      cron_expr?: string;
      worker_id?: string;
      batch_size?: number;
      label_uri_prefix?: string;
      default_carrier?: string;
      default_service_level?: string;
    },
  ) {
    this.db = db;
    this.logger = logger || console;
    this.efos = new EagleEfosService(db, this.logger);
    this.cronExpr = opts?.cron_expr || process.env.EAGLE_SHIP_CLOSEOUT_EXECUTOR_CRON || '* * * * *';
    this.workerId = (opts?.worker_id || process.env.EAGLE_SHIP_CLOSEOUT_EXECUTOR_WORKER_ID || 'ship-closeout-executor-01').trim();
    this.batchSize = opts?.batch_size
      ?? parseEnvInt(process.env.EAGLE_SHIP_CLOSEOUT_EXECUTOR_BATCH_SIZE, 25, 1, 200);
    this.labelUriPrefix = String(
      opts?.label_uri_prefix
      ?? process.env.EAGLE_SHIP_EXECUTOR_LABEL_URI_PREFIX
      ?? 'ship://labels',
    ).trim().replace(/\/+$/, '');
    this.defaultCarrier = String(
      opts?.default_carrier
      ?? process.env.EAGLE_SHIP_EXECUTOR_DEFAULT_CARRIER
      ?? 'UPS',
    ).trim();
    this.defaultServiceLevel = String(
      opts?.default_service_level
      ?? process.env.EAGLE_SHIP_EXECUTOR_DEFAULT_SERVICE
      ?? 'GROUND',
    ).trim();
  }

  start(): void {
    if (this.job) {
      return;
    }
    this.job = cron.schedule(this.cronExpr, async () => {
      await this.run();
    });
    this.logger.info(
      {
        worker_id: this.workerId,
        cron: this.cronExpr,
        batch_size: this.batchSize,
      },
      'Eagle ship closeout executor worker started',
    );
  }

  stop(): void {
    if (this.job) {
      this.job.stop();
      this.job = undefined;
    }
    this.logger.info({ worker_id: this.workerId }, 'Eagle ship closeout executor worker stopped');
  }

  static isEnabledByEnv(): boolean {
    return parseEnvBool(process.env.EAGLE_SHIP_CLOSEOUT_EXECUTOR_ENABLED, false);
  }

  preview(): { pending: number; batch_size: number } {
    return {
      pending: this.collectPendingJobs().length,
      batch_size: this.batchSize,
    };
  }

  async run(): Promise<{
    scanned: number;
    closed: number;
    blocked: number;
    errors: number;
  }> {
    const summary = {
      scanned: 0,
      closed: 0,
      blocked: 0,
      errors: 0,
    };

    const pending = this.collectPendingJobs();
    summary.scanned = pending.length;
    if (pending.length === 0) {
      return summary;
    }

    for (const item of pending) {
      try {
        const closed = this.executeCloseout(item);
        if (closed) summary.closed += 1;
        else summary.blocked += 1;
      } catch (err: any) {
        summary.errors += 1;
        this.logger.error(
          {
            worker_id: this.workerId,
            job_id: item.job_id,
            job_version: item.job_version,
            error: err?.message || String(err),
          },
          'Ship closeout executor failed to process pending job',
        );
      }
    }

    this.logger.info(
      {
        worker_id: this.workerId,
        ...summary,
      },
      'Eagle ship closeout executor sweep completed',
    );
    return summary;
  }

  private collectPendingJobs(): ShipPendingJob[] {
    return this.db.prepare(
      `SELECT
          p.job_id,
          p.job_version,
          p.manifest_json,
          s140.output_json AS dispatch_output_json
       FROM eagle_job_packages p
       JOIN eagle_job_stage_runs s160
         ON s160.job_id = p.job_id
        AND s160.job_version = p.job_version
        AND s160.stage_name = 'JOB_160_QC_GATE'
        AND s160.status = 'succeeded'
       LEFT JOIN eagle_job_stage_runs s140
         ON s140.job_id = p.job_id
        AND s140.job_version = p.job_version
        AND s140.stage_name = 'JOB_140_PRINT_DISPATCH'
        AND s140.status = 'succeeded'
       WHERE s160.stage_run_id = (
           SELECT s2.stage_run_id
           FROM eagle_job_stage_runs s2
           WHERE s2.job_id = p.job_id
             AND s2.job_version = p.job_version
             AND s2.stage_name = 'JOB_160_QC_GATE'
             AND s2.status = 'succeeded'
           ORDER BY COALESCE(s2.finished_at, s2.started_at, s2.created_at) DESC, s2.attempt_no DESC
           LIMIT 1
         )
         AND s160.output_json LIKE '%"qc_result":"PASS"%'
         AND (
           s140.stage_run_id IS NULL
           OR s140.stage_run_id = (
             SELECT s3.stage_run_id
             FROM eagle_job_stage_runs s3
             WHERE s3.job_id = p.job_id
               AND s3.job_version = p.job_version
               AND s3.stage_name = 'JOB_140_PRINT_DISPATCH'
               AND s3.status = 'succeeded'
             ORDER BY COALESCE(s3.finished_at, s3.started_at, s3.created_at) DESC, s3.attempt_no DESC
             LIMIT 1
           )
         )
         AND NOT EXISTS (
           SELECT 1
           FROM eagle_job_stage_runs s170
           WHERE s170.job_id = p.job_id
             AND s170.job_version = p.job_version
             AND s170.stage_name = 'JOB_170_SHIP_CLOSEOUT'
         )
       ORDER BY COALESCE(s160.finished_at, s160.started_at, s160.created_at) ASC, p.job_id ASC, p.job_version ASC
       LIMIT ?`,
    ).all(this.batchSize) as ShipPendingJob[];
  }

  private executeCloseout(job: ShipPendingJob): boolean {
    const manifest = this.parseJsonObject(job.manifest_json);
    const production = this.parseJsonObject(manifest.production);
    const shipping = this.parseJsonObject(production.shipping);
    const dispatchOutput = this.parseJsonObject(job.dispatch_output_json);

    const carrier = this.firstText(shipping.carrier) || this.defaultCarrier;
    const serviceLevel = this.firstText(shipping.service) || this.defaultServiceLevel;
    const trackingNumber = this.buildTrackingNumber(job.job_id, job.job_version);
    const labelUri = `${this.labelUriPrefix}/${job.job_id}_v${job.job_version}.pdf`;
    const dispatchReservationId = this.firstText(dispatchOutput.reservation_id);

    const result = this.efos.completeShipCloseout({
      job_id: job.job_id,
      job_version: job.job_version,
      closed_by: this.workerId,
      idempotency_key: `ship:${job.job_id}:${job.job_version}:auto`,
      tracking_number: trackingNumber,
      label_uri: labelUri,
      carrier,
      service_level: serviceLevel,
      dispatch_reservation_id: dispatchReservationId || null,
      metadata: {
        source: 'ship_closeout_executor_worker',
      },
    });

    if (!result.closed) {
      this.logger.warn(
        {
          worker_id: this.workerId,
          job_id: job.job_id,
          job_version: job.job_version,
          warnings: result.warnings,
        },
        'Ship closeout executor blocked job',
      );
      return false;
    }

    this.logger.info(
      {
        worker_id: this.workerId,
        job_id: job.job_id,
        job_version: job.job_version,
        tracking_number: trackingNumber,
        label_uri: labelUri,
      },
      'Ship closeout executor closed job',
    );
    return true;
  }

  private buildTrackingNumber(jobId: string, jobVersion: number): string {
    const token = String(jobId).trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
    return `EGL${token}V${jobVersion}`;
  }

  private parseJsonObject(value: unknown): Record<string, unknown> {
    if (!value) return {};
    if (typeof value === 'object') return value as Record<string, unknown>;
    if (typeof value !== 'string' || value.trim().length === 0) return {};
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === 'object') {
        return parsed as Record<string, unknown>;
      }
      return {};
    } catch {
      return {};
    }
  }

  private firstText(...values: unknown[]): string | null {
    for (const value of values) {
      const normalized = String(value ?? '').trim();
      if (normalized) return normalized;
    }
    return null;
  }
}
