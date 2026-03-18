import cron from 'node-cron';
import { EagleEfosService, type EagleDispatchCandidateInput } from '../services/eagleEfos.js';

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

type DispatchPendingJob = {
  job_id: string;
  job_version: number;
  site_id: string;
  lane: 'AQ' | 'SOL';
  printer_class: 'AQ24' | 'AQ44' | 'AQ60' | 'AQ64' | 'SOL64';
  media_sku: string;
  target_printer_id: string | null;
};

type PrinterTelemetrySnapshot = {
  status: 'READY' | 'BUSY' | 'ERROR' | 'MAINTENANCE';
  warning_count_last_n_minutes: number;
  sensed_media_id: string | null;
  calibration_age_hours: number | null;
};

export class EagleDispatchExecutorWorker {
  private readonly db: any;
  private readonly logger: any;
  private readonly efos: EagleEfosService;
  private readonly cronExpr: string;
  private readonly workerId: string;
  private readonly batchSize: number;
  private readonly telemetryWindowMinutes: number;
  private job?: cron.ScheduledTask;

  constructor(
    db: any,
    logger?: any,
    opts?: {
      cron_expr?: string;
      worker_id?: string;
      batch_size?: number;
      telemetry_window_minutes?: number;
    },
  ) {
    this.db = db;
    this.logger = logger || console;
    this.efos = new EagleEfosService(db, this.logger);
    this.cronExpr = opts?.cron_expr || process.env.EAGLE_DISPATCH_EXECUTOR_CRON || '* * * * *';
    this.workerId = (opts?.worker_id || process.env.EAGLE_DISPATCH_EXECUTOR_WORKER_ID || 'dispatch-executor-01').trim();
    this.batchSize = opts?.batch_size
      ?? parseEnvInt(process.env.EAGLE_DISPATCH_EXECUTOR_BATCH_SIZE, 25, 1, 200);
    this.telemetryWindowMinutes = opts?.telemetry_window_minutes
      ?? parseEnvInt(process.env.EAGLE_DISPATCH_TELEMETRY_WINDOW_MINUTES, 30, 1, 240);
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
      'Eagle dispatch executor worker started',
    );
  }

  stop(): void {
    if (this.job) {
      this.job.stop();
      this.job = undefined;
    }
    this.logger.info({ worker_id: this.workerId }, 'Eagle dispatch executor worker stopped');
  }

  static isEnabledByEnv(): boolean {
    return parseEnvBool(process.env.EAGLE_DISPATCH_EXECUTOR_ENABLED, false);
  }

  preview(): { pending: number; batch_size: number } {
    return {
      pending: this.collectPendingJobs().length,
      batch_size: this.batchSize,
    };
  }

  async run(): Promise<{
    scanned: number;
    dispatched: number;
    blocked: number;
    errors: number;
  }> {
    const summary = {
      scanned: 0,
      dispatched: 0,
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
        const outcome = this.dispatchJob(item);
        if (outcome === 'dispatched') summary.dispatched += 1;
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
          'Dispatch executor failed to process pending job',
        );
      }
    }

    this.logger.info(
      {
        worker_id: this.workerId,
        ...summary,
      },
      'Eagle dispatch executor sweep completed',
    );
    return summary;
  }

  private collectPendingJobs(): DispatchPendingJob[] {
    return this.db.prepare(
      `SELECT
          p.job_id,
          p.job_version,
          p.site_id,
          p.lane,
          p.printer_class,
          p.media_sku,
          p.target_printer_id
       FROM eagle_job_packages p
       WHERE p.status IN ('VALIDATED', 'SEALED')
         AND EXISTS (
           SELECT 1
           FROM eagle_job_stage_runs s130
           WHERE s130.job_id = p.job_id
             AND s130.job_version = p.job_version
             AND s130.stage_name = 'JOB_130_RIP_SPOOL'
             AND s130.status = 'succeeded'
         )
         AND NOT EXISTS (
           SELECT 1
           FROM eagle_job_stage_runs s140
           WHERE s140.job_id = p.job_id
             AND s140.job_version = p.job_version
             AND s140.stage_name = 'JOB_140_PRINT_DISPATCH'
             AND s140.status = 'succeeded'
         )
       ORDER BY p.created_at ASC, p.job_id ASC, p.job_version ASC
       LIMIT ?`,
    ).all(this.batchSize) as DispatchPendingJob[];
  }

  private dispatchJob(job: DispatchPendingJob): 'dispatched' | 'blocked' {
    // ── Dispatch Gate: check scope freeze before building candidates ──
    if (job.target_printer_id) {
      const gateResult = this.checkDispatchGate(job.target_printer_id);
      if (!gateResult.ok) {
        this.logger.warn(
          {
            worker_id: this.workerId,
            job_id: job.job_id,
            job_version: job.job_version,
            gate_code: gateResult.code,
            gate_detail: gateResult.detail,
          },
          'Dispatch gate blocked job — printer/queue frozen or inactive',
        );
        this.efos.executeExceptionCreate({
          job_id: job.job_id,
          job_version: job.job_version,
          reason_code: 'EXC_DISPATCH_GATE_BLOCKED',
          worker_id: this.workerId,
          idempotency_key: `dispatch-exec-exc:${job.job_id}:${job.job_version}:gate-blocked`,
          details: {
            source: 'dispatch_executor_worker',
            reason: `Dispatch gate: ${gateResult.code}`,
            gate_code: gateResult.code,
            ...gateResult.detail,
          },
        });
        return 'blocked';
      }
    }

    const candidates = this.buildCandidates(job);
    if (candidates.length === 0) {
      this.efos.executeExceptionCreate({
        job_id: job.job_id,
        job_version: job.job_version,
        reason_code: 'EXC_DISPATCH_NO_TARGET',
        worker_id: this.workerId,
        idempotency_key: `dispatch-exec-exc:${job.job_id}:${job.job_version}:no-target`,
        details: {
          source: 'dispatch_executor_worker',
          reason: 'no candidate printers available from active dispatch queues',
        },
      });
      return 'blocked';
    }

    const metadata = this.buildDispatchMetadata(job, candidates.length);
    const result = this.efos.executePrintDispatch({
      job_id: job.job_id,
      job_version: job.job_version,
      worker_id: this.workerId,
      candidates,
      require_device_sensed_media: true,
      dispatch_metadata: metadata,
    });

    if (!result.dispatched) {
      this.logger.warn(
        {
          worker_id: this.workerId,
          job_id: job.job_id,
          job_version: job.job_version,
          errors: result.errors,
          exception_id: result.auto_exception_request?.exception_id ?? null,
        },
        'Dispatch executor blocked job',
      );
      return 'blocked';
    }

    this.logger.info(
      {
        worker_id: this.workerId,
        job_id: job.job_id,
        job_version: job.job_version,
        printer_id: result.summary.printer_id ?? null,
        dispatch_queue_id: result.summary.dispatch_queue_id ?? null,
        reservation_id: result.summary.reservation_id ?? null,
      },
      'Dispatch executor dispatched job',
    );
    return 'dispatched';
  }

  private buildCandidates(job: DispatchPendingJob): EagleDispatchCandidateInput[] {
    const queueRows = this.db.prepare(
      `SELECT q.dispatch_queue_id, q.printer_id
       FROM eagle_dispatch_queues q
       JOIN eagle_site_printers p ON p.printer_id = q.printer_id
       WHERE q.site_id = ?
         AND q.lane = ?
         AND q.printer_class = ?
         AND q.state = 'active'
         AND p.enabled = 1
       ORDER BY q.dispatch_queue_id ASC`,
    ).all(job.site_id, job.lane, job.printer_class) as Array<{
      dispatch_queue_id: string;
      printer_id: string;
    }>;

    const filtered = job.target_printer_id
      ? queueRows.filter((row) => row.printer_id === job.target_printer_id)
      : queueRows;

    const out: EagleDispatchCandidateInput[] = [];
    const nowIso = new Date().toISOString();
    for (const row of filtered) {
      // Skip frozen printers (dispatch gate)
      const gate = this.checkDispatchGate(row.printer_id);
      if (!gate.ok) {
        this.logger.debug(
          { printer_id: row.printer_id, gate_code: gate.code },
          'Skipping frozen/inactive printer in candidate pool',
        );
        continue;
      }
      const snapshot = this.readPrinterTelemetrySnapshot(row.printer_id, nowIso);
      const queueDepth = this.db.prepare(
        `SELECT COUNT(*) AS cnt
         FROM eagle_dispatch_reservations
         WHERE printer_id = ?
           AND status = 'active'
           AND expires_at > ?`,
      ).get(row.printer_id, nowIso) as { cnt: number } | undefined;

      out.push({
        printer_id: row.printer_id,
        status: snapshot.status,
        queue_depth: Number(queueDepth?.cnt ?? 0),
        warning_count_last_n_minutes: snapshot.warning_count_last_n_minutes,
        sensed_media_id: snapshot.sensed_media_id,
        calibration_age_hours: snapshot.calibration_age_hours,
      });
    }

    return out;
  }

  private buildDispatchMetadata(job: DispatchPendingJob, candidateCount: number): Record<string, unknown> {
    const spool = this.db.prepare(
      `SELECT artifact_uri, artifact_hash
       FROM eagle_job_artifacts
       WHERE job_id = ?
         AND job_version = ?
         AND artifact_type = 'spool'
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get(job.job_id, job.job_version) as { artifact_uri: string; artifact_hash: string | null } | undefined;
    const ripLog = this.db.prepare(
      `SELECT artifact_uri, artifact_hash
       FROM eagle_job_artifacts
       WHERE job_id = ?
         AND job_version = ?
         AND artifact_type = 'rip_log'
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get(job.job_id, job.job_version) as { artifact_uri: string; artifact_hash: string | null } | undefined;

    return {
      source: 'dispatch_executor_worker',
      candidate_count: candidateCount,
      spool_uri: spool?.artifact_uri ?? null,
      spool_hash: spool?.artifact_hash ?? null,
      rip_log_uri: ripLog?.artifact_uri ?? null,
      rip_log_hash: ripLog?.artifact_hash ?? null,
    };
  }

  private readPrinterTelemetrySnapshot(printerId: string, nowIso: string): PrinterTelemetrySnapshot {
    const rows = this.db.prepare(
      `SELECT event_type, severity, event_ts, payload_json
       FROM eagle_telemetry_events
       WHERE printer_id = ?
       ORDER BY event_ts DESC, created_at DESC
       LIMIT 200`,
    ).all(printerId) as Array<{
      event_type: string;
      severity: 'info' | 'warn' | 'error' | 'critical';
      event_ts: string;
      payload_json: string | null;
    }>;

    const nowMs = Date.parse(nowIso);
    const cutoffMs = nowMs - (this.telemetryWindowMinutes * 60 * 1000);
    let warningCount = 0;
    let errorCount = 0;
    let latestStartMs: number | null = null;
    let latestEndMs: number | null = null;
    let sensedMediaId: string | null = null;
    let calibrationAgeHours: number | null = null;
    let lastCalibrationTs: string | null = null;
    let explicitStatus: 'READY' | 'BUSY' | 'ERROR' | 'MAINTENANCE' | null = null;

    for (const row of rows) {
      const eventTsMs = Date.parse(row.event_ts);
      if (Number.isFinite(eventTsMs) && eventTsMs >= cutoffMs) {
        if (row.severity === 'warn' || row.severity === 'error' || row.severity === 'critical') {
          warningCount += 1;
        }
        if (row.severity === 'error' || row.severity === 'critical') {
          errorCount += 1;
        }
      }

      const eventType = String(row.event_type ?? '').trim().toUpperCase();
      if (latestStartMs === null && (eventType === 'PRINT_START' || eventType === 'PRINT_STARTED')) {
        latestStartMs = Number.isFinite(eventTsMs) ? eventTsMs : null;
      }
      if (latestEndMs === null && (eventType === 'PRINT_END' || eventType === 'PRINT_COMPLETED')) {
        latestEndMs = Number.isFinite(eventTsMs) ? eventTsMs : null;
      }
      if (!lastCalibrationTs && eventType.includes('CALIBRATION')) {
        lastCalibrationTs = row.event_ts;
      }

      const payload = this.parseJsonObject(row.payload_json);
      if (!sensedMediaId) {
        sensedMediaId = this.firstText(
          payload.sensed_media_id,
          payload.media_loaded,
          payload.device_media_id,
          payload.media_id,
        );
      }
      if (calibrationAgeHours === null) {
        const fromPayload = Number(payload.calibration_age_hours);
        if (Number.isFinite(fromPayload) && fromPayload >= 0) {
          calibrationAgeHours = fromPayload;
        }
      }
      if (!lastCalibrationTs) {
        const payloadCalTs = this.firstText(payload.last_calibrated_at, payload.calibration_ts);
        if (payloadCalTs) {
          lastCalibrationTs = payloadCalTs;
        }
      }
      if (!explicitStatus) {
        const statusText = String(payload.status ?? '').trim().toUpperCase();
        if (statusText === 'READY' || statusText === 'BUSY' || statusText === 'ERROR' || statusText === 'MAINTENANCE') {
          explicitStatus = statusText;
        }
      }
    }

    if (calibrationAgeHours === null && lastCalibrationTs) {
      const calibrationTsMs = Date.parse(lastCalibrationTs);
      if (Number.isFinite(calibrationTsMs) && Number.isFinite(nowMs) && nowMs >= calibrationTsMs) {
        calibrationAgeHours = (nowMs - calibrationTsMs) / (60 * 60 * 1000);
      }
    }

    let status: PrinterTelemetrySnapshot['status'];
    if (explicitStatus) {
      status = explicitStatus;
    } else if (errorCount > 0) {
      status = 'ERROR';
    } else if (
      latestStartMs !== null
      && (latestEndMs === null || latestStartMs > latestEndMs)
    ) {
      status = 'BUSY';
    } else {
      status = 'READY';
    }

    return {
      status,
      warning_count_last_n_minutes: warningCount,
      sensed_media_id: sensedMediaId,
      calibration_age_hours: calibrationAgeHours,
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

  /**
   * Dispatch Gate — checks scope_printers/scope_queues freeze state.
   * Mirrors src/admin_actions/executors/dispatchGate.ts logic inline
   * to avoid cross-package imports.
   */
  private checkDispatchGate(printerId: string): { ok: boolean; code?: string; detail?: Record<string, unknown> } {
    try {
      const printer = this.db.prepare(
        `SELECT id, code, state, is_frozen, frozen_reason, frozen_action_id, frozen_at
         FROM scope_printers WHERE id = ?`,
      ).get(printerId) as Record<string, unknown> | undefined;

      if (!printer) {
        // Not in scope registry — pass through (legacy printers)
        return { ok: true };
      }

      if (String(printer.state) !== 'active') {
        return {
          ok: false,
          code: 'dispatch.printer.not_active',
          detail: { printer_id: printer.id, printer_code: printer.code, state: printer.state },
        };
      }

      if (Number(printer.is_frozen ?? 0) === 1) {
        return {
          ok: false,
          code: 'dispatch.printer.frozen',
          detail: {
            printer_id: printer.id,
            printer_code: printer.code,
            frozen_reason: printer.frozen_reason,
            frozen_action_id: printer.frozen_action_id,
            frozen_at: printer.frozen_at,
          },
        };
      }

      return { ok: true };
    } catch {
      // scope_printers table may not exist — pass through
      return { ok: true };
    }
  }
}
