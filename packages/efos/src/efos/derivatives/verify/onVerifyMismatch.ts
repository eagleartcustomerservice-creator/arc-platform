/**
 * EFOS Derivative — Forensic Mismatch Incident Writer
 *
 * Called when verifyCommittedTiles() returns status='failed'.
 * Records an immutable incident row and hard-locks the derivative job.
 *
 * The artifact is intentionally NOT deleted — it must be preserved
 * for forensic investigation.
 */

import crypto from 'node:crypto';

function nowIso(): string { return new Date().toISOString(); }

export interface MismatchIncidentResult {
  incident_id: string;
}

/**
 * Raise a critical forensic incident and lock the derivative job output.
 *
 * @param db   better-sqlite3 Database instance
 * @param params.job_id          efos_derivative_jobs.job_id
 * @param params.verify_run_id   efos_derivative_verify_runs.id
 * @param params.tiles_failed    number of tiles that failed readback
 */
export function raiseDerivativeMismatchIncident(
  db: any,
  params: {
    job_id: string;
    verify_run_id: string;
    tiles_failed: number;
  },
): MismatchIncidentResult {
  const incidentId = `dvi_${crypto.randomUUID()}`;
  const now = nowIso();
  const message =
    `Derivative artifact failed readback verification: ` +
    `${params.tiles_failed} tile(s) mismatched. ` +
    `Artifact locked for forensic investigation (see verify_run ${params.verify_run_id}).`;

  // ── Append-only incident record ───────────────────────────────
  db.prepare(`
    INSERT INTO efos_derivative_verify_incidents
      (id, job_id, verify_run_id, tiles_failed, severity, message, created_at)
    VALUES (?, ?, ?, ?, 'critical', ?, ?)
  `).run(incidentId, params.job_id, params.verify_run_id, params.tiles_failed, message, now);

  // ── Hard-lock the job (artifact preserved, not overwritten) ───
  db.prepare(`
    UPDATE efos_derivative_jobs
    SET status         = 'failed',
        failure_code   = 'efos.derivative.verify.mismatch',
        failure_detail = ?,
        finalized_at   = COALESCE(finalized_at, ?)
    WHERE job_id = ?
  `).run(
    `Readback mismatch — artifact locked. Verify run: ${params.verify_run_id}. ` +
    `Incident: ${incidentId}`,
    now,
    params.job_id,
  );

  return { incident_id: incidentId };
}
