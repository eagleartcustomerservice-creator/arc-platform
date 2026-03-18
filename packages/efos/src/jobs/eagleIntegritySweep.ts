/**
 * Eagle Integrity Sweep
 *
 * Hourly anti-corruption sweep for EFOS.
 * Writes findings to eagle_integrity_findings with open-finding dedupe.
 *
 * Checks:
 * 1) Completed print package without QC record
 * 2) Dispatched/printing package without telemetry correlation
 * 3) Spool hash drift (nondeterminism)
 * 4) Cross-lane telemetry/package mismatch
 * 5) Cross-lane RIP queue execution mismatch
 * 6) Printer high error rate in rolling window
 * 7) Submitted queue backlog exceeds SLO
 */

import cron from 'node-cron';
import { randomUUID } from 'crypto';

const DEFAULT_ERROR_WINDOW_MINUTES = 30;
const DEFAULT_WARNING_RATE_THRESHOLD_PERCENT = 5;
const DEFAULT_CRITICAL_ERRORS_THRESHOLD = 2;
const DEFAULT_QUEUE_WAIT_SLO_MINUTES = 30;
const DEFAULT_QUEUE_DEPTH_ALERT_THRESHOLD = 5;

export class EagleIntegritySweep {
  private job?: cron.ScheduledTask;
  private readonly db: any;
  private readonly logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  start(): void {
    if (this.job) {
      return;
    }
    this.job = cron.schedule('0 * * * *', async () => {
      await this.run();
    });
    this.logger.info('Eagle integrity sweep started (hourly)');
  }

  stop(): void {
    if (this.job) {
      this.job.stop();
      this.job = undefined;
    }
    this.logger.info('Eagle integrity sweep stopped');
  }

  async run(): Promise<{
    checksRun: number;
    findingsRaised: number;
    queuesQuarantined: number;
    quarantinedPrinters: string[];
    issues: string[];
  }> {
    const startTime = Date.now();
    let checksRun = 0;
    let findingsRaised = 0;
    let queuesQuarantined = 0;
    const quarantinedPrinters = new Set<string>();
    const issues: string[] = [];

    this.logger.info('Eagle integrity sweep starting');

    if (!this.hasRequiredTables()) {
      this.logger.warn('Eagle integrity sweep skipped: EFOS tables not found');
      return {
        checksRun,
        findingsRaised,
        queuesQuarantined,
        quarantinedPrinters: Array.from(quarantinedPrinters).sort((a, b) => a.localeCompare(b)),
        issues,
      };
    }

    try {
      checksRun++;
      const missingQc = this.checkMissingQcRecords();
      findingsRaised += missingQc;
      if (missingQc > 0) issues.push(`${missingQc} completed jobs missing QC records`);

      checksRun++;
      const missingTelemetry = this.checkMissingTelemetryCorrelation();
      findingsRaised += missingTelemetry;
      if (missingTelemetry > 0) issues.push(`${missingTelemetry} dispatched jobs missing telemetry correlation`);

      checksRun++;
      const spoolDrift = this.checkSpoolHashDrift();
      findingsRaised += spoolDrift;
      if (spoolDrift > 0) issues.push(`${spoolDrift} jobs with spool hash drift`);

      checksRun++;
      const laneMismatch = this.checkLaneMismatch();
      findingsRaised += laneMismatch.findings;
      queuesQuarantined += laneMismatch.queues_quarantined;
      for (const printerId of laneMismatch.printers_quarantined) {
        quarantinedPrinters.add(printerId);
      }
      if (laneMismatch.findings > 0) issues.push(`${laneMismatch.findings} cross-lane telemetry mismatches`);

      checksRun++;
      const ripLaneMismatch = this.checkCrossLaneRipQueueMismatch();
      findingsRaised += ripLaneMismatch.findings;
      queuesQuarantined += ripLaneMismatch.queues_quarantined;
      for (const printerId of ripLaneMismatch.printers_quarantined) {
        quarantinedPrinters.add(printerId);
      }
      if (ripLaneMismatch.findings > 0) issues.push(`${ripLaneMismatch.findings} cross-lane RIP queue mismatches`);

      checksRun++;
      const highErrorRate = this.checkPrinterErrorRates();
      findingsRaised += highErrorRate.findings;
      queuesQuarantined += highErrorRate.queues_quarantined;
      for (const printerId of highErrorRate.printers_quarantined) {
        quarantinedPrinters.add(printerId);
      }
      if (highErrorRate.findings > 0) issues.push(`${highErrorRate.findings} printers over error-rate threshold`);

      checksRun++;
      const backlogBreach = this.checkQueueBacklogSlo();
      findingsRaised += backlogBreach;
      if (backlogBreach > 0) issues.push(`${backlogBreach} printer queues breaching backlog SLO`);

      if (queuesQuarantined > 0) {
        issues.push(`${queuesQuarantined} dispatch queues auto-quarantined`);
      }

      const durationMs = Date.now() - startTime;
      this.logger.info(
        {
          checksRun,
          findingsRaised,
          queuesQuarantined,
          quarantined_printers: Array.from(quarantinedPrinters).sort((a, b) => a.localeCompare(b)),
          issues,
          durationMs,
        },
        'Eagle integrity sweep completed',
      );
    } catch (err: any) {
      this.logger.error({ error: err.message }, 'Eagle integrity sweep failed');
    }

    return {
      checksRun,
      findingsRaised,
      queuesQuarantined,
      quarantinedPrinters: Array.from(quarantinedPrinters).sort((a, b) => a.localeCompare(b)),
      issues,
    };
  }

  private hasRequiredTables(): boolean {
    const requiredTables = [
      'eagle_job_packages',
      'eagle_qc_records',
      'eagle_telemetry_events',
      'eagle_job_stage_runs',
      'eagle_dispatch_queues',
      'eagle_integrity_findings',
    ];
    for (const table of requiredTables) {
      const row = this.db.prepare(
        `SELECT 1 as ok
         FROM sqlite_master
         WHERE type = 'table' AND name = ?
         LIMIT 1`,
      ).get(table) as { ok: 1 } | undefined;
      if (!row) {
        return false;
      }
    }
    return true;
  }

  private checkMissingQcRecords(): number {
    const rows = this.db.prepare(
      `SELECT
          p.site_id,
          p.job_id,
          p.job_version,
          p.target_printer_id AS printer_id,
          p.status
       FROM eagle_job_packages p
       WHERE p.status IN ('QC', 'CLOSED')
         AND NOT EXISTS (
           SELECT 1
           FROM eagle_qc_records q
           WHERE q.job_id = p.job_id
             AND q.job_version = p.job_version
         )`,
    ).all() as Array<{
      site_id: string;
      job_id: string;
      job_version: number;
      printer_id: string | null;
      status: string;
    }>;

    let inserted = 0;
    for (const row of rows) {
      const created = this.raiseFinding({
        finding_type: 'MISSING_QC_RECORD',
        severity: 'error',
        site_id: row.site_id,
        job_id: row.job_id,
        job_version: row.job_version,
        printer_id: row.printer_id,
        lane: null,
        details_json: {
          package_status: row.status,
          reason: 'Completed package has no QC record',
        },
      });
      if (created) inserted += 1;
    }
    return inserted;
  }

  private checkMissingTelemetryCorrelation(): number {
    const rows = this.db.prepare(
      `SELECT
          p.site_id,
          p.job_id,
          p.job_version,
          p.target_printer_id AS printer_id,
          p.status,
          p.lane
       FROM eagle_job_packages p
       WHERE p.status IN ('DISPATCHED', 'PRINTING', 'QC', 'CLOSED', 'FAILED')
         AND NOT EXISTS (
           SELECT 1
           FROM eagle_job_stage_runs s
           WHERE s.job_id = p.job_id
             AND s.job_version = p.job_version
             AND s.stage_name = 'JOB_150_TELEMETRY_CORRELATE'
             AND s.status IN ('succeeded', 'skipped')
         )`,
    ).all() as Array<{
      site_id: string;
      job_id: string;
      job_version: number;
      printer_id: string | null;
      status: string;
      lane: 'AQ' | 'SOL';
    }>;

    let inserted = 0;
    for (const row of rows) {
      const severity = row.status === 'DISPATCHED' ? 'warn' : 'error';
      const created = this.raiseFinding({
        finding_type: 'MISSING_TELEMETRY_CORRELATION',
        severity,
        site_id: row.site_id,
        job_id: row.job_id,
        job_version: row.job_version,
        printer_id: row.printer_id,
        lane: row.lane,
        details_json: {
          package_status: row.status,
          reason: 'JOB_150 telemetry correlation stage has not succeeded',
        },
      });
      if (created) inserted += 1;
    }
    return inserted;
  }

  private checkSpoolHashDrift(): number {
    const rows = this.db.prepare(
      `SELECT
          site_id,
          job_id,
          job_version,
          COUNT(DISTINCT spool_hash) AS spool_hash_count,
          GROUP_CONCAT(DISTINCT spool_hash) AS spool_hashes
       FROM eagle_telemetry_events
       WHERE job_id IS NOT NULL
         AND job_version IS NOT NULL
         AND spool_hash IS NOT NULL
         AND TRIM(spool_hash) != ''
       GROUP BY site_id, job_id, job_version
       HAVING COUNT(DISTINCT spool_hash) > 1`,
    ).all() as Array<{
      site_id: string;
      job_id: string;
      job_version: number;
      spool_hash_count: number;
      spool_hashes: string | null;
    }>;

    let inserted = 0;
    for (const row of rows) {
      const created = this.raiseFinding({
        finding_type: 'SPOOL_HASH_DRIFT',
        severity: 'critical',
        site_id: row.site_id,
        job_id: row.job_id,
        job_version: row.job_version,
        printer_id: null,
        lane: null,
        details_json: {
          spool_hash_count: row.spool_hash_count,
          spool_hashes: (row.spool_hashes || '')
            .split(',')
            .map((value) => value.trim())
            .filter(Boolean),
          reason: 'Reruns produced different spool hashes for the same job version',
        },
      });
      if (created) inserted += 1;
    }
    return inserted;
  }

  private checkCrossLaneRipQueueMismatch(): {
    findings: number;
    queues_quarantined: number;
    printers_quarantined: string[];
  } {
    const rows = this.db.prepare(
      `SELECT DISTINCT
          p.site_id,
          p.job_id,
          p.job_version,
          p.lane AS package_lane,
          p.target_printer_id AS printer_id,
          s.stage_name,
          s.worker_id
       FROM eagle_job_packages p
       JOIN eagle_job_stage_runs s
         ON s.job_id = p.job_id
        AND s.job_version = p.job_version
       WHERE s.stage_name IN ('JOB_120_RENDER_DERIVATIVE', 'JOB_130_RIP_SPOOL')
         AND s.status = 'succeeded'
         AND s.worker_id IS NOT NULL
         AND (
           (UPPER(s.worker_id) LIKE 'RIP_AQ%' AND p.lane != 'AQ')
           OR (UPPER(s.worker_id) LIKE 'RIP_SOL%' AND p.lane != 'SOL')
         )`,
    ).all() as Array<{
      site_id: string;
      job_id: string;
      job_version: number;
      package_lane: 'AQ' | 'SOL';
      printer_id: string | null;
      stage_name: string;
      worker_id: string;
    }>;

    let inserted = 0;
    let queuesQuarantined = 0;
    const printersQuarantined = new Set<string>();
    for (const row of rows) {
      const created = this.raiseFinding({
        finding_type: 'CROSS_LANE_RIP_QUEUE_MISMATCH',
        severity: 'critical',
        site_id: row.site_id,
        job_id: row.job_id,
        job_version: row.job_version,
        printer_id: row.printer_id,
        lane: row.package_lane,
        details_json: {
          package_lane: row.package_lane,
          stage_name: row.stage_name,
          worker_id: row.worker_id,
          reason: 'RIP stage succeeded on a queue lane that does not match package lane',
        },
      });
      if (created) inserted += 1;

      const printerId = row.printer_id ? String(row.printer_id).trim() : '';
      if (printerId) {
        queuesQuarantined += this.quarantineDispatchQueuesForPrinter(printerId);
        printersQuarantined.add(printerId);
      }
    }

    return {
      findings: inserted,
      queues_quarantined: queuesQuarantined,
      printers_quarantined: Array.from(printersQuarantined).sort((a, b) => a.localeCompare(b)),
    };
  }

  private checkLaneMismatch(): {
    findings: number;
    queues_quarantined: number;
    printers_quarantined: string[];
  } {
    const rows = this.db.prepare(
      `SELECT DISTINCT
          p.site_id,
          p.job_id,
          p.job_version,
          p.lane AS package_lane,
          t.lane AS telemetry_lane,
          t.printer_id
       FROM eagle_job_packages p
       JOIN eagle_telemetry_events t
         ON t.job_id = p.job_id
        AND (t.job_version = p.job_version OR t.job_version IS NULL)
       WHERE t.lane IS NOT NULL
         AND t.lane != p.lane`,
    ).all() as Array<{
      site_id: string;
      job_id: string;
      job_version: number;
      package_lane: 'AQ' | 'SOL';
      telemetry_lane: 'AQ' | 'SOL';
      printer_id: string | null;
    }>;

    let inserted = 0;
    let queuesQuarantined = 0;
    const printersQuarantined = new Set<string>();
    for (const row of rows) {
      const created = this.raiseFinding({
        finding_type: 'CROSS_LANE_TELEMETRY_MISMATCH',
        severity: 'critical',
        site_id: row.site_id,
        job_id: row.job_id,
        job_version: row.job_version,
        printer_id: row.printer_id,
        lane: row.package_lane,
        details_json: {
          package_lane: row.package_lane,
          telemetry_lane: row.telemetry_lane,
          reason: 'Telemetry lane differs from job package lane',
        },
      });
      if (created) inserted += 1;

      const printerId = row.printer_id ? String(row.printer_id).trim() : '';
      if (printerId) {
        const quarantined = this.quarantineDispatchQueuesForPrinter(printerId);
        if (quarantined > 0) {
          queuesQuarantined += quarantined;
          printersQuarantined.add(printerId);
        }
      }
    }
    return {
      findings: inserted,
      queues_quarantined: queuesQuarantined,
      printers_quarantined: Array.from(printersQuarantined).sort((a, b) => a.localeCompare(b)),
    };
  }

  private checkPrinterErrorRates(): {
    findings: number;
    queues_quarantined: number;
    printers_quarantined: string[];
  } {
    const now = Date.now();
    const windowMinutes = this.parseEnvInt('EAGLE_ERROR_RATE_WINDOW_MINUTES', DEFAULT_ERROR_WINDOW_MINUTES);
    const warningRateThreshold = this.parseEnvInt(
      'EAGLE_WARNING_RATE_THRESHOLD_PERCENT',
      DEFAULT_WARNING_RATE_THRESHOLD_PERCENT,
    );
    const criticalErrorsThreshold = this.parseEnvInt(
      'EAGLE_CRITICAL_ERRORS_THRESHOLD',
      DEFAULT_CRITICAL_ERRORS_THRESHOLD,
    );
    const cutoffIso = new Date(now - windowMinutes * 60 * 1000).toISOString();

    const rows = this.db.prepare(
      `SELECT
          site_id,
          printer_id,
          COUNT(*) AS total_events,
          SUM(CASE WHEN severity = 'critical' THEN 1 ELSE 0 END) AS critical_events,
          SUM(CASE WHEN severity IN ('warn', 'error', 'critical') THEN 1 ELSE 0 END) AS warning_or_error_events
       FROM eagle_telemetry_events
       WHERE printer_id IS NOT NULL
         AND event_ts >= ?
       GROUP BY site_id, printer_id`,
    ).all(cutoffIso) as Array<{
      site_id: string;
      printer_id: string;
      total_events: number;
      critical_events: number;
      warning_or_error_events: number;
    }>;

    let inserted = 0;
    let queuesQuarantined = 0;
    const printersQuarantined = new Set<string>();
    for (const row of rows) {
      const totalEvents = Number(row.total_events || 0);
      if (totalEvents <= 0) continue;

      const warningOrErrorEvents = Number(row.warning_or_error_events || 0);
      const criticalEvents = Number(row.critical_events || 0);
      const warningRatePercent = (warningOrErrorEvents / totalEvents) * 100;

      let severity: 'warn' | 'critical' | null = null;
      if (criticalEvents >= criticalErrorsThreshold) {
        severity = 'critical';
      } else if (totalEvents >= 20 && warningRatePercent >= warningRateThreshold) {
        severity = 'warn';
      }

      if (!severity) continue;

      const created = this.raiseFinding({
        finding_type: 'PRINTER_HIGH_ERROR_RATE',
        severity,
        site_id: row.site_id,
        job_id: null,
        job_version: null,
        printer_id: row.printer_id,
        lane: null,
        details_json: {
          window_minutes: windowMinutes,
          total_events: totalEvents,
          warning_or_error_events: warningOrErrorEvents,
          critical_events: criticalEvents,
          warning_rate_percent: Number(warningRatePercent.toFixed(2)),
          warning_rate_threshold_percent: warningRateThreshold,
          critical_errors_threshold: criticalErrorsThreshold,
        },
      });
      if (created) inserted += 1;

      if (severity === 'critical') {
        const printerId = String(row.printer_id || '').trim();
        if (printerId) {
          const quarantined = this.quarantineDispatchQueuesForPrinter(printerId);
          if (quarantined > 0) {
            queuesQuarantined += quarantined;
            printersQuarantined.add(printerId);
          }
        }
      }
    }
    return {
      findings: inserted,
      queues_quarantined: queuesQuarantined,
      printers_quarantined: Array.from(printersQuarantined).sort((a, b) => a.localeCompare(b)),
    };
  }

  private checkQueueBacklogSlo(): number {
    const now = Date.now();
    const queueWaitSloMinutes = this.parseEnvInt('EAGLE_QUEUE_WAIT_SLO_MINUTES', DEFAULT_QUEUE_WAIT_SLO_MINUTES);
    const queueDepthThreshold = this.parseEnvInt(
      'EAGLE_QUEUE_DEPTH_ALERT_THRESHOLD',
      DEFAULT_QUEUE_DEPTH_ALERT_THRESHOLD,
    );

    const rows = this.db.prepare(
      `SELECT
          p.site_id,
          j.printer_id,
          COUNT(*) AS queue_depth,
          MIN(j.created_at) AS oldest_created_at
       FROM eagle_print_jobs j
       JOIN eagle_job_packages p ON p.job_id = j.eagle_print_job_id
       WHERE j.status = 'SUBMITTED'
       GROUP BY p.site_id, j.printer_id`,
    ).all() as Array<{
      site_id: string;
      printer_id: string;
      queue_depth: number;
      oldest_created_at: string | null;
    }>;

    let inserted = 0;
    for (const row of rows) {
      const queueDepth = Number(row.queue_depth || 0);
      const oldestCreatedAt = row.oldest_created_at ? Date.parse(row.oldest_created_at) : NaN;
      const oldestAgeMinutes = Number.isFinite(oldestCreatedAt)
        ? (now - oldestCreatedAt) / (60 * 1000)
        : 0;

      if (queueDepth < queueDepthThreshold && oldestAgeMinutes <= queueWaitSloMinutes) {
        continue;
      }

      const created = this.raiseFinding({
        finding_type: 'QUEUE_BACKLOG_SLO_BREACH',
        severity: 'warn',
        site_id: row.site_id,
        job_id: null,
        job_version: null,
        printer_id: row.printer_id,
        lane: null,
        details_json: {
          queue_depth: queueDepth,
          queue_depth_threshold: queueDepthThreshold,
          oldest_wait_minutes: Number(oldestAgeMinutes.toFixed(2)),
          wait_slo_minutes: queueWaitSloMinutes,
        },
      });
      if (created) inserted += 1;
    }
    return inserted;
  }

  private raiseFinding(params: {
    finding_type: string;
    severity: 'warn' | 'error' | 'critical';
    site_id: string;
    job_id: string | null;
    job_version: number | null;
    printer_id: string | null;
    lane: 'AQ' | 'SOL' | null;
    details_json: Record<string, unknown>;
  }): boolean {
    const existing = this.db.prepare(
      `SELECT finding_id
       FROM eagle_integrity_findings
       WHERE finding_type = ?
         AND site_id = ?
         AND COALESCE(job_id, '') = COALESCE(?, '')
         AND COALESCE(job_version, -1) = COALESCE(?, -1)
         AND COALESCE(printer_id, '') = COALESCE(?, '')
         AND status = 'open'
       LIMIT 1`,
    ).get(
      params.finding_type,
      params.site_id,
      params.job_id,
      params.job_version,
      params.printer_id,
    ) as { finding_id: string } | undefined;

    if (existing) {
      return false;
    }

    this.db.prepare(
      `INSERT INTO eagle_integrity_findings (
        finding_id,
        finding_type,
        severity,
        site_id,
        job_id,
        job_version,
        printer_id,
        lane,
        details_json,
        status,
        created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
    ).run(
      randomUUID(),
      params.finding_type,
      params.severity,
      params.site_id,
      params.job_id,
      params.job_version,
      params.printer_id,
      params.lane,
      JSON.stringify(params.details_json),
      new Date().toISOString(),
    );

    return true;
  }

  private parseEnvInt(key: string, defaultValue: number): number {
    const raw = Number(process.env[key]);
    if (!Number.isFinite(raw) || raw <= 0) return defaultValue;
    return Math.floor(raw);
  }

  private quarantineDispatchQueuesForPrinter(printerId: string): number {
    const normalizedPrinterId = String(printerId ?? '').trim();
    if (!normalizedPrinterId) return 0;
    const result = this.db.prepare(
      `UPDATE eagle_dispatch_queues
       SET state = 'quarantined'
       WHERE printer_id = ?
         AND state != 'quarantined'`,
    ).run(normalizedPrinterId) as { changes?: number } | undefined;
    return Number(result?.changes ?? 0);
  }
}
