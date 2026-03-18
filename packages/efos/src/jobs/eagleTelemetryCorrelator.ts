import cron from 'node-cron';
import { EagleEfosService, type EagleTelemetryCorrelationInput } from '../services/eagleEfos.js';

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

type CorrelationPendingJob = {
  job_id: string;
  job_version: number;
  dispatch_output_json: string | null;
};

export class EagleTelemetryCorrelatorWorker {
  private readonly db: any;
  private readonly logger: any;
  private readonly efos: EagleEfosService;
  private readonly cronExpr: string;
  private readonly workerId: string;
  private readonly batchSize: number;
  private readonly dispatchGraceMinutes: number;
  private job?: cron.ScheduledTask;

  constructor(
    db: any,
    logger?: any,
    opts?: {
      cron_expr?: string;
      worker_id?: string;
      batch_size?: number;
      dispatch_grace_minutes?: number;
    },
  ) {
    this.db = db;
    this.logger = logger || console;
    this.efos = new EagleEfosService(db, this.logger);
    this.cronExpr = opts?.cron_expr || process.env.EAGLE_TELEMETRY_CORRELATOR_CRON || '* * * * *';
    this.workerId = (opts?.worker_id || process.env.EAGLE_TELEMETRY_CORRELATOR_WORKER_ID || 'telemetry-correlator-01').trim();
    this.batchSize = opts?.batch_size
      ?? parseEnvInt(process.env.EAGLE_TELEMETRY_CORRELATOR_BATCH_SIZE, 25, 1, 200);
    this.dispatchGraceMinutes = opts?.dispatch_grace_minutes
      ?? parseEnvInt(process.env.EAGLE_TELEMETRY_CORRELATOR_DISPATCH_GRACE_MINUTES, 5, 0, 720);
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
        dispatch_grace_minutes: this.dispatchGraceMinutes,
      },
      'Eagle telemetry correlator worker started',
    );
  }

  stop(): void {
    if (this.job) {
      this.job.stop();
      this.job = undefined;
    }
    this.logger.info({ worker_id: this.workerId }, 'Eagle telemetry correlator worker stopped');
  }

  static isEnabledByEnv(): boolean {
    return parseEnvBool(process.env.EAGLE_TELEMETRY_CORRELATOR_ENABLED, false);
  }

  preview(): { pending: number; batch_size: number; dispatch_grace_minutes: number } {
    return {
      pending: this.collectPendingJobs().length,
      batch_size: this.batchSize,
      dispatch_grace_minutes: this.dispatchGraceMinutes,
    };
  }

  async run(): Promise<{
    scanned: number;
    correlated: number;
    blocked: number;
    errors: number;
  }> {
    const summary = {
      scanned: 0,
      correlated: 0,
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
        const outcome = this.correlateJob(item);
        if (outcome === 'correlated') summary.correlated += 1;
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
          'Telemetry correlator failed to process pending job',
        );
      }
    }

    this.logger.info(
      {
        worker_id: this.workerId,
        ...summary,
      },
      'Eagle telemetry correlator sweep completed',
    );
    return summary;
  }

  private collectPendingJobs(): CorrelationPendingJob[] {
    const where: string[] = [
      `s140.stage_run_id = (
        SELECT s2.stage_run_id
        FROM eagle_job_stage_runs s2
        WHERE s2.job_id = p.job_id
          AND s2.job_version = p.job_version
          AND s2.stage_name = 'JOB_140_PRINT_DISPATCH'
          AND s2.status = 'succeeded'
        ORDER BY COALESCE(s2.finished_at, s2.started_at, s2.created_at) DESC, s2.attempt_no DESC
        LIMIT 1
      )`,
      `NOT EXISTS (
        SELECT 1
        FROM eagle_job_stage_runs s150
        WHERE s150.job_id = p.job_id
          AND s150.job_version = p.job_version
          AND s150.stage_name = 'JOB_150_TELEMETRY_CORRELATE'
      )`,
    ];
    const params: unknown[] = [];

    if (this.dispatchGraceMinutes > 0) {
      const cutoffIso = new Date(Date.now() - (this.dispatchGraceMinutes * 60 * 1000)).toISOString();
      where.push(`COALESCE(s140.finished_at, s140.started_at, s140.created_at) <= ?`);
      params.push(cutoffIso);
    }

    params.push(this.batchSize);

    return this.db.prepare(
      `SELECT
          p.job_id,
          p.job_version,
          s140.output_json AS dispatch_output_json
       FROM eagle_job_packages p
       JOIN eagle_job_stage_runs s140
         ON s140.job_id = p.job_id
        AND s140.job_version = p.job_version
        AND s140.stage_name = 'JOB_140_PRINT_DISPATCH'
        AND s140.status = 'succeeded'
       WHERE ${where.join('\n         AND ')}
       ORDER BY COALESCE(s140.finished_at, s140.started_at, s140.created_at) ASC, p.job_id ASC, p.job_version ASC
       LIMIT ?`,
    ).all(...params) as CorrelationPendingJob[];
  }

  private correlateJob(job: CorrelationPendingJob): 'correlated' | 'blocked' {
    const input = this.buildCorrelationInput(job);
    const result = this.efos.correlateTelemetryToDispatch(input);

    if (!result.correlated) {
      this.logger.warn(
        {
          worker_id: this.workerId,
          job_id: job.job_id,
          job_version: job.job_version,
          warnings: result.warnings,
          exception_id: result.auto_exception_request?.exception_id ?? null,
        },
        'Telemetry correlator blocked job',
      );
      return 'blocked';
    }

    this.logger.info(
      {
        worker_id: this.workerId,
        job_id: job.job_id,
        job_version: job.job_version,
        printer_id: result.summary.printer_id ?? null,
        spool_hash: result.summary.spool_hash ?? null,
        event_count: result.summary.event_count ?? 0,
      },
      'Telemetry correlator completed job',
    );
    return 'correlated';
  }

  private buildCorrelationInput(job: CorrelationPendingJob): EagleTelemetryCorrelationInput {
    const dispatchOutput = this.parseJsonObject(job.dispatch_output_json);
    const metadata = this.parseJsonObject(dispatchOutput.metadata);
    const firmwareSnapshot = this.parseJsonObject(metadata.firmware_state_snapshot);

    let reservationId = this.firstText(dispatchOutput.reservation_id);
    let printerId = this.firstText(
      dispatchOutput.printer_id,
      metadata.printer_id,
      firmwareSnapshot.printer_id,
    );
    let spoolHash = this.firstText(
      dispatchOutput.spool_hash,
      metadata.spool_hash,
      firmwareSnapshot.spool_hash,
    );

    if (reservationId && !printerId) {
      const reservation = this.db.prepare(
        `SELECT printer_id
         FROM eagle_dispatch_reservations
         WHERE reservation_id = ?`,
      ).get(reservationId) as { printer_id: string } | undefined;
      if (reservation?.printer_id) {
        printerId = String(reservation.printer_id).trim();
      }
    }

    if (!spoolHash) {
      const spool = this.db.prepare(
        `SELECT artifact_hash
         FROM eagle_job_artifacts
         WHERE job_id = ?
           AND job_version = ?
           AND artifact_type = 'spool'
         ORDER BY created_at DESC
         LIMIT 1`,
      ).get(job.job_id, job.job_version) as { artifact_hash: string | null } | undefined;
      spoolHash = this.firstText(spool?.artifact_hash);
    }

    return {
      job_id: job.job_id,
      job_version: job.job_version,
      reservation_id: reservationId || null,
      printer_id: printerId || null,
      spool_hash: spoolHash || null,
    };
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
