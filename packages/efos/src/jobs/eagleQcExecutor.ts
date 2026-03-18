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

type QcPendingJob = {
  job_id: string;
  job_version: number;
  target_printer_id: string | null;
  media_sku: string;
  printer_class: string | null;
  lane: string | null;
  telemetry_output_json: string | null;
};

type QcDecision = {
  qc_result: 'PASS' | 'FAIL';
  reason_codes: string[];
  notes: string;
};

export class EagleQcExecutorWorker {
  private readonly db: any;
  private readonly logger: any;
  private readonly efos: EagleEfosService;
  private readonly cronExpr: string;
  private readonly workerId: string;
  private readonly batchSize: number;
  private readonly warningFailThreshold: number;
  private job?: cron.ScheduledTask;

  constructor(
    db: any,
    logger?: any,
    opts?: {
      cron_expr?: string;
      worker_id?: string;
      batch_size?: number;
      warning_fail_threshold?: number;
    },
  ) {
    this.db = db;
    this.logger = logger || console;
    this.efos = new EagleEfosService(db, this.logger);
    this.cronExpr = opts?.cron_expr || process.env.EAGLE_QC_EXECUTOR_CRON || '* * * * *';
    this.workerId = (opts?.worker_id || process.env.EAGLE_QC_EXECUTOR_WORKER_ID || 'qc-executor-01').trim();
    this.batchSize = opts?.batch_size
      ?? parseEnvInt(process.env.EAGLE_QC_EXECUTOR_BATCH_SIZE, 25, 1, 200);
    this.warningFailThreshold = opts?.warning_fail_threshold
      ?? parseEnvInt(process.env.EAGLE_QC_EXECUTOR_WARNING_FAIL_THRESHOLD, 5, 0, 1000);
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
        warning_fail_threshold: this.warningFailThreshold,
      },
      'Eagle QC executor worker started',
    );
  }

  stop(): void {
    if (this.job) {
      this.job.stop();
      this.job = undefined;
    }
    this.logger.info({ worker_id: this.workerId }, 'Eagle QC executor worker stopped');
  }

  static isEnabledByEnv(): boolean {
    return parseEnvBool(process.env.EAGLE_QC_EXECUTOR_ENABLED, false);
  }

  preview(): { pending: number; batch_size: number } {
    return {
      pending: this.collectPendingJobs().length,
      batch_size: this.batchSize,
    };
  }

  async run(): Promise<{
    scanned: number;
    passed: number;
    failed: number;
    blocked: number;
    errors: number;
  }> {
    const summary = {
      scanned: 0,
      passed: 0,
      failed: 0,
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
        const outcome = this.executeQcForJob(item);
        if (outcome === 'pass') summary.passed += 1;
        else if (outcome === 'fail') summary.failed += 1;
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
          'QC executor failed to process pending job',
        );
      }
    }

    this.logger.info(
      {
        worker_id: this.workerId,
        ...summary,
      },
      'Eagle QC executor sweep completed',
    );
    return summary;
  }

  private collectPendingJobs(): QcPendingJob[] {
    return this.db.prepare(
      `SELECT
          p.job_id,
          p.job_version,
          p.target_printer_id,
          p.media_sku,
          p.printer_class,
          p.lane,
          s150.output_json AS telemetry_output_json
       FROM eagle_job_packages p
       JOIN eagle_job_stage_runs s150
         ON s150.job_id = p.job_id
        AND s150.job_version = p.job_version
        AND s150.stage_name = 'JOB_150_TELEMETRY_CORRELATE'
        AND s150.status = 'succeeded'
       WHERE s150.stage_run_id = (
           SELECT s2.stage_run_id
           FROM eagle_job_stage_runs s2
           WHERE s2.job_id = p.job_id
             AND s2.job_version = p.job_version
             AND s2.stage_name = 'JOB_150_TELEMETRY_CORRELATE'
             AND s2.status = 'succeeded'
           ORDER BY COALESCE(s2.finished_at, s2.started_at, s2.created_at) DESC, s2.attempt_no DESC
           LIMIT 1
         )
         AND NOT EXISTS (
           SELECT 1
           FROM eagle_job_stage_runs s160
           WHERE s160.job_id = p.job_id
             AND s160.job_version = p.job_version
             AND s160.stage_name = 'JOB_160_QC_GATE'
         )
         AND EXISTS (
           SELECT 1
           FROM eagle_telemetry_events t
           WHERE t.job_id = p.job_id
             AND t.job_version = p.job_version
             AND UPPER(t.event_type) IN ('PRINT_COMPLETED', 'PRINT_END')
         )
       ORDER BY COALESCE(s150.finished_at, s150.started_at, s150.created_at) ASC, p.job_id ASC, p.job_version ASC
       LIMIT ?`,
    ).all(this.batchSize) as QcPendingJob[];
  }

  private executeQcForJob(job: QcPendingJob): 'pass' | 'fail' | 'blocked' {
    const decision = this.decideQcOutcome(job.telemetry_output_json, job);
    const idempotencyKey = `qc:${job.job_id}:${job.job_version}:auto`;

    const result = this.efos.executeQcGate({
      job_id: job.job_id,
      job_version: job.job_version,
      worker_id: this.workerId,
      operator_id: this.workerId,
      printer_id: job.target_printer_id,
      media_sku: job.media_sku,
      qc_result: decision.qc_result,
      reason_codes: decision.reason_codes,
      notes: decision.notes,
      idempotency_key: idempotencyKey,
    });

    if (!result.completed) {
      this.logger.warn(
        {
          worker_id: this.workerId,
          job_id: job.job_id,
          job_version: job.job_version,
          warnings: result.warnings,
        },
        'QC executor blocked job',
      );
      return 'blocked';
    }

    this.logger.info(
      {
        worker_id: this.workerId,
        job_id: job.job_id,
        job_version: job.job_version,
        qc_result: decision.qc_result,
        qc_record_id: result.summary.qc_record_id ?? null,
        exception_id: result.auto_exception_request?.exception_id ?? null,
      },
      'QC executor completed job',
    );
    return decision.qc_result === 'PASS' ? 'pass' : 'fail';
  }

  private resolveQcPolicy(printerClass: string | null, lane: string | null): {
    warn_fail_threshold: number;
    error_fail_threshold: number;
    critical_fail_threshold: number;
  } {
    // Precedence: exact match (class+lane) > lane wildcard > global wildcard > constructor default
    const rows = this.db.prepare(
      `SELECT warn_fail_threshold, error_fail_threshold, critical_fail_threshold,
              printer_class, lane
       FROM eagle_qc_policy_rules
       WHERE (printer_class = ? AND lane = ?)
          OR (printer_class = '*' AND lane = ?)
          OR (printer_class = '*' AND lane = '*')
       ORDER BY
         CASE WHEN printer_class = ? AND lane = ? THEN 0
              WHEN printer_class = '*' AND lane = ? THEN 1
              ELSE 2 END ASC
       LIMIT 1`,
    ).get(
      printerClass ?? '*', lane ?? '*',
      lane ?? '*',
      printerClass ?? '*', lane ?? '*',
      lane ?? '*',
    ) as { warn_fail_threshold: number; error_fail_threshold: number; critical_fail_threshold: number } | undefined;

    if (rows) {
      return {
        warn_fail_threshold: rows.warn_fail_threshold,
        error_fail_threshold: rows.error_fail_threshold,
        critical_fail_threshold: rows.critical_fail_threshold,
      };
    }
    // Fallback to constructor-level global threshold
    return {
      warn_fail_threshold: this.warningFailThreshold,
      error_fail_threshold: 1,
      critical_fail_threshold: 1,
    };
  }

  private decideQcOutcome(telemetryOutputJson: string | null, job: QcPendingJob): QcDecision {
    const output = this.parseJsonObject(telemetryOutputJson);
    const severityCounts = this.parseJsonObject(output.severity_counts);

    const warnCount = this.toSafeInt(severityCounts.warn);
    const errorCount = this.toSafeInt(severityCounts.error);
    const criticalCount = this.toSafeInt(severityCounts.critical);

    const policy = this.resolveQcPolicy(job.printer_class, job.lane);

    if (criticalCount > 0 && policy.critical_fail_threshold > 0 && criticalCount >= policy.critical_fail_threshold) {
      return {
        qc_result: 'FAIL',
        reason_codes: ['QC_AUTO_FAIL_TELEMETRY_CRITICAL'],
        notes: `Auto QC fail: telemetry critical=${criticalCount} meets policy threshold=${policy.critical_fail_threshold} (class=${job.printer_class ?? '*'}, lane=${job.lane ?? '*'})`,
      };
    }

    if (errorCount > 0 && policy.error_fail_threshold > 0 && errorCount >= policy.error_fail_threshold) {
      return {
        qc_result: 'FAIL',
        reason_codes: ['QC_AUTO_FAIL_TELEMETRY_ERROR'],
        notes: `Auto QC fail: telemetry error=${errorCount} meets policy threshold=${policy.error_fail_threshold} (class=${job.printer_class ?? '*'}, lane=${job.lane ?? '*'})`,
      };
    }

    if (policy.warn_fail_threshold > 0 && warnCount >= policy.warn_fail_threshold) {
      return {
        qc_result: 'FAIL',
        reason_codes: ['QC_AUTO_FAIL_WARNING_THRESHOLD'],
        notes: `Auto QC fail: warn count ${warnCount} meets policy threshold ${policy.warn_fail_threshold} (class=${job.printer_class ?? '*'}, lane=${job.lane ?? '*'})`,
      };
    }

    return {
      qc_result: 'PASS',
      reason_codes: ['QC_AUTO_PASS_TELEMETRY_CLEAN'],
      notes: `Auto QC pass: telemetry critical=${criticalCount}, error=${errorCount}, warn=${warnCount} (class=${job.printer_class ?? '*'}, lane=${job.lane ?? '*'})`,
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

  private toSafeInt(value: unknown): number {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  }
}
