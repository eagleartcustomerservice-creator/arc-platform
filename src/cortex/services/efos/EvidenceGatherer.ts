import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';

export interface EpisEvidenceRef {
  type: string;
  id: string;
  label: string;
  timestamp: string;
}

export interface DriftSnapshot {
  printerId: string;
  driftDeltaE: number | null;
  lastMeasuredAt: string | null;
  profileId: string | null;
  driftStatus: string | null;
}

export interface CalibrationSnapshot {
  printerId: string;
  calibrationId: string | null;
  status: string | null;
  calibratedAt: string | null;
  ageDays: number;
}

export interface IncidentSummary {
  incidentId: string;
  jobId: string | null;
  severity: string;
  kind: string;
  message: string;
  createdAt: string;
  resolvedAt: string | null;
}

export interface PrintJobFact {
  jobId: string;
  printerFamily: string | null;
  status: string;
  manifestId: string | null;
  createdAt: string;
}

export interface DiagnosticBundle {
  printerId: string;
  drift: DriftSnapshot;
  calibration: CalibrationSnapshot;
  recentIncidents: IncidentSummary[];
  recentJobs: PrintJobFact[];
  evidenceRefs: EpisEvidenceRef[];
  gatheredAt: string;
}

export class EvidenceGatherer {
  constructor(
    private readonly db: Database,
    private readonly logger: FastifyBaseLogger,
  ) {}

  getDriftSnapshot(printerId: string): DriftSnapshot {
    try {
      const row = this.db.prepare(`
        SELECT printer_device_id, last_delta_e_mean, last_qa_at, profile_id, drift_status
        FROM efos_drift_state
        WHERE printer_device_id = ?
        ORDER BY last_qa_at DESC
        LIMIT 1
      `).get(printerId) as {
        printer_device_id: string;
        last_delta_e_mean: number | null;
        last_qa_at: string | null;
        profile_id: string | null;
        drift_status: string | null;
      } | undefined;

      if (!row) {
        return { printerId, driftDeltaE: null, lastMeasuredAt: null, profileId: null, driftStatus: null };
      }

      return {
        printerId: row.printer_device_id,
        driftDeltaE: row.last_delta_e_mean,
        lastMeasuredAt: row.last_qa_at,
        profileId: row.profile_id,
        driftStatus: row.drift_status,
      };
    } catch {
      return { printerId, driftDeltaE: null, lastMeasuredAt: null, profileId: null, driftStatus: null };
    }
  }

  getCalibrationSnapshot(printerId: string): CalibrationSnapshot {
    try {
      const row = this.db.prepare(`
        SELECT cal_id, status, approved_at, created_at
        FROM efos_calibration_states
        WHERE printer_id = ?
        ORDER BY created_at DESC
        LIMIT 1
      `).get(printerId) as {
        cal_id: string;
        status: string;
        approved_at: string | null;
        created_at: string;
      } | undefined;

      if (!row) {
        return { printerId, calibrationId: null, status: null, calibratedAt: null, ageDays: Infinity };
      }

      const calDate = new Date(row.approved_at ?? row.created_at);
      const ageDays = Math.max(0, (Date.now() - calDate.getTime()) / (1000 * 60 * 60 * 24));

      return {
        printerId,
        calibrationId: row.cal_id,
        status: row.status,
        calibratedAt: row.approved_at ?? row.created_at,
        ageDays: +ageDays.toFixed(2),
      };
    } catch {
      return { printerId, calibrationId: null, status: null, calibratedAt: null, ageDays: Infinity };
    }
  }

  getRecentIncidents(printerId: string, limit = 10): IncidentSummary[] {
    try {
      // efos_incidents doesn't have printer_id — search by job_id via efos_print_jobs
      // For broader search, also check incident_key patterns
      const rows = this.db.prepare(`
        SELECT i.incident_id, i.job_id, i.severity, i.kind, i.message,
               i.created_at, i.resolved_at
        FROM efos_incidents i
        LEFT JOIN efos_print_jobs j ON i.job_id = j.job_id
        WHERE j.printer_family = ? OR i.incident_key LIKE ?
        ORDER BY i.created_at DESC
        LIMIT ?
      `).all(printerId, `%${printerId}%`, limit) as Array<{
        incident_id: string;
        job_id: string | null;
        severity: string;
        kind: string;
        message: string;
        created_at: string;
        resolved_at: string | null;
      }>;

      return rows.map((r) => ({
        incidentId: r.incident_id,
        jobId: r.job_id,
        severity: r.severity,
        kind: r.kind,
        message: r.message,
        createdAt: r.created_at,
        resolvedAt: r.resolved_at,
      }));
    } catch {
      return [];
    }
  }

  getRecentPrintJobs(printerId: string, limit = 10): PrintJobFact[] {
    try {
      const rows = this.db.prepare(`
        SELECT job_id, printer_family, status, manifest_id, created_at
        FROM efos_print_jobs
        WHERE printer_family = ? OR job_id LIKE ?
        ORDER BY created_at DESC
        LIMIT ?
      `).all(printerId, `%${printerId}%`, limit) as Array<{
        job_id: string;
        printer_family: string | null;
        status: string;
        manifest_id: string | null;
        created_at: string;
      }>;

      return rows.map((r) => ({
        jobId: r.job_id,
        printerFamily: r.printer_family,
        status: r.status,
        manifestId: r.manifest_id,
        createdAt: r.created_at,
      }));
    } catch {
      return [];
    }
  }

  gatherFullDiagnosticBundle(printerId: string): DiagnosticBundle {
    const drift = this.getDriftSnapshot(printerId);
    const calibration = this.getCalibrationSnapshot(printerId);
    const recentIncidents = this.getRecentIncidents(printerId, 10);
    const recentJobs = this.getRecentPrintJobs(printerId, 10);
    const gatheredAt = new Date().toISOString();

    const evidenceRefs: EpisEvidenceRef[] = [];

    if (drift.lastMeasuredAt) {
      evidenceRefs.push({
        type: 'drift_snapshot',
        id: `drift:${printerId}`,
        label: `Drift ΔE=${drift.driftDeltaE ?? 'unknown'}`,
        timestamp: drift.lastMeasuredAt,
      });
    }

    if (calibration.calibrationId) {
      evidenceRefs.push({
        type: 'calibration_state',
        id: `cal:${calibration.calibrationId}`,
        label: `Calibration status=${calibration.status}`,
        timestamp: calibration.calibratedAt ?? gatheredAt,
      });
    }

    for (const inc of recentIncidents) {
      evidenceRefs.push({
        type: 'incident',
        id: `incident:${inc.incidentId}`,
        label: `${inc.severity} — ${inc.kind}`,
        timestamp: inc.createdAt,
      });
    }

    this.logger.info({ printerId, evidenceCount: evidenceRefs.length }, 'Gathered diagnostic evidence bundle');

    return {
      printerId,
      drift,
      calibration,
      recentIncidents,
      recentJobs,
      evidenceRefs,
      gatheredAt,
    };
  }
}
