/**
 * EFOS SLA Evaluator — Periodic scan for ready-but-unanchored SLA violations
 *
 * Scans efos_print_jobs with finalized manifests that lack chain anchoring.
 * Creates/updates incidents in efos_incidents ledger with idempotent upsert.
 * Auto-resolves incidents when job becomes anchored.
 *
 * Called periodically (default every 300s) from server startup interval.
 */

import { createHash, randomUUID } from 'crypto';
import { nowIso } from './efosUtil.js';
import { writeSlaBreachEvent } from './efosSlaBreachWriter.js';

type Severity = 'warning' | 'critical' | 'severe';

interface SlaPolicy {
  policy_id: string;
  is_enabled: number;
  eval_interval_seconds: number;
  ready_unanchored_warn_hours: number;
  ready_unanchored_crit_hours: number;
  ready_unanchored_severe_hours: number;
}

interface ReadyRow {
  job_id: string;
  attestation_id: string | null;
  manifest_id: string | null;
  chain: string | null;
  network: string | null;
  manifest_finalized_at: string;
  ready_age_hours: number;
}

interface ExistingIncident {
  incident_id: string;
  status: string;
  severity: string;
}

function sha16(s: string): string {
  return createHash('sha256').update(s).digest('hex').slice(0, 16);
}

function incidentKey(jobId: string, thresholdHours: number): string {
  return `sla.ready_unanchored|job:${jobId}|th:${thresholdHours}`;
}

function severityFor(
  ageHrs: number,
  warn: number,
  crit: number,
  severe: number,
): { sev: Severity | null; threshold: number | null } {
  if (ageHrs >= severe) return { sev: 'severe', threshold: severe };
  if (ageHrs >= crit) return { sev: 'critical', threshold: crit };
  if (ageHrs >= warn) return { sev: 'warning', threshold: warn };
  return { sev: null, threshold: null };
}

/**
 * Run a single SLA evaluation pass.
 * Safe to call frequently — idempotent via incident_key UNIQUE constraint.
 */
export function runSlaEvaluator(db: any, logger?: any): { created: number; updated: number; resolved: number } {
  const policy = db
    .prepare('SELECT * FROM efos_sla_policy WHERE policy_id = ?')
    .get('default') as SlaPolicy | undefined;

  if (!policy || policy.is_enabled !== 1) {
    return { created: 0, updated: 0, resolved: 0 };
  }

  const warnH = policy.ready_unanchored_warn_hours;
  const critH = policy.ready_unanchored_crit_hours;
  const sevH = policy.ready_unanchored_severe_hours;

  // Scan: ready (manifest finalized) but not anchored
  const rows = db.prepare(`
    SELECT
      j.job_id,
      j.attestation_id,
      j.manifest_id,
      a.chain,
      a.chain_network AS network,
      m.finalized_at AS manifest_finalized_at,
      (julianday('now') - julianday(m.finalized_at)) * 24.0 AS ready_age_hours
    FROM efos_print_jobs j
    LEFT JOIN efos_anchor_attestations a ON a.attestation_id = j.attestation_id
    LEFT JOIN efos_print_manifests m ON m.job_id = j.job_id
    WHERE m.finalized_at IS NOT NULL
      AND (a.chain_tx_hash IS NULL OR a.attestation_id IS NULL)
  `).all() as ReadyRow[];

  const t = nowIso();
  let created = 0;
  let updated = 0;

  for (const r of rows) {
    const age = Number(r.ready_age_hours ?? 0);
    const { sev, threshold } = severityFor(age, warnH, critH, sevH);
    if (!sev || !threshold) continue;

    const key = incidentKey(r.job_id, threshold);
    const id = `inc_${sha16(key)}`;
    const msg = `Ready-but-unanchored job exceeded ${threshold}h SLA (${sev}).`;
    const details = JSON.stringify({
      kind: 'sla.ready_unanchored',
      threshold_hours: threshold,
      ready_age_hours: r.ready_age_hours,
      manifest_finalized_at: r.manifest_finalized_at,
    });

    const existing = db
      .prepare('SELECT incident_id, status, severity FROM efos_incidents WHERE incident_key = ?')
      .get(key) as ExistingIncident | undefined;

    if (!existing) {
      db.prepare(`
        INSERT INTO efos_incidents (
          incident_id, incident_key, kind, severity, status,
          job_id, attestation_id, manifest_id, chain, network,
          first_detected_at, last_detected_at, detected_count,
          ready_finalized_at, ready_age_hours,
          message, details_json,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, key, 'sla.ready_unanchored', sev, 'open',
        r.job_id, r.attestation_id ?? null, r.manifest_id ?? null,
        r.chain ?? null, r.network ?? null,
        t, t, 1,
        r.manifest_finalized_at, r.ready_age_hours,
        msg, details,
        t, t,
      );

      // Forensic compliance: write immutable hash-chained breach event
      try {
        writeSlaBreachEvent(db, {
          attestation_id: r.attestation_id ?? null,
          incident_id: id,
          job_id: r.job_id,
          severity: sev,
          status: 'open',
          threshold_hours: threshold,
          ready_finalized_at: r.manifest_finalized_at,
          ready_age_hours: age,
        });
      } catch {
        // Non-fatal — incident ledger is primary, forensic log is secondary
      }

      created++;
      continue;
    }

    // Don't reopen resolved incidents
    if (existing.status === 'resolved') continue;

    // Track previous severity for escalation detection
    const prevSeverity = existing.severity;

    // Update: bump count, refresh snapshot, escalate severity
    db.prepare(`
      UPDATE efos_incidents
      SET severity = ?, last_detected_at = ?, detected_count = detected_count + 1,
          ready_finalized_at = ?, ready_age_hours = ?,
          message = ?, details_json = ?, updated_at = ?
      WHERE incident_key = ?
    `).run(sev, t, r.manifest_finalized_at, r.ready_age_hours, msg, details, t, key);

    // Forensic compliance: write escalation event when severity increases
    if (prevSeverity !== sev) {
      try {
        writeSlaBreachEvent(db, {
          attestation_id: r.attestation_id ?? null,
          incident_id: existing.incident_id,
          job_id: r.job_id,
          severity: sev,
          status: 'escalated',
          threshold_hours: threshold,
          ready_finalized_at: r.manifest_finalized_at,
          ready_age_hours: age,
        });
      } catch {
        // Non-fatal — incident ledger is primary, forensic log is secondary
      }
    }

    updated++;
  }

  // Auto-resolve: incidents for jobs that are now anchored
  const resolveResult = db.prepare(`
    UPDATE efos_incidents
    SET status = 'resolved', resolved_at = ?, resolved_by = 'system', updated_at = ?
    WHERE kind = 'sla.ready_unanchored'
      AND status IN ('open', 'acknowledged')
      AND job_id IN (
        SELECT j.job_id
        FROM efos_print_jobs j
        LEFT JOIN efos_anchor_attestations a ON a.attestation_id = j.attestation_id
        WHERE a.chain_tx_hash IS NOT NULL
      )
  `).run(t, t);
  const resolved = resolveResult.changes ?? 0;

  if (logger && (created > 0 || updated > 0 || resolved > 0)) {
    logger.info({ created, updated, resolved }, 'SLA evaluator pass complete');
  }

  return { created, updated, resolved };
}

/**
 * Get the SLA policy evaluation interval in milliseconds.
 * Returns null if policy is disabled or missing.
 */
export function getSlaIntervalMs(db: any): number | null {
  const policy = db
    .prepare('SELECT is_enabled, eval_interval_seconds FROM efos_sla_policy WHERE policy_id = ?')
    .get('default') as { is_enabled: number; eval_interval_seconds: number } | undefined;

  if (!policy || policy.is_enabled !== 1) return null;
  return policy.eval_interval_seconds * 1000;
}
