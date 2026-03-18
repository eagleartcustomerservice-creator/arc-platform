/**
 * Auto-Raise Anchor Immutability Incidents (deduped)
 *
 * When an immutability gate fails (snapshot missing, tampered, invalid,
 * or noncanonical), this helper persists a critical incident to the
 * efos_incidents ledger with INSERT-if-absent semantics.
 *
 * Dedupe policy: one open incident per batch (incident_key = "anchor.immutability:<batch_id>").
 * If a previous incident already exists for the same batch, returns the
 * existing incident_id without creating a duplicate.
 */

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import { appendOpsLedgerEvent } from './opsLedger.js';

function nowIso(): string {
  return new Date().toISOString();
}

// ── Types ──────────────────────────────────────────────────────

export interface ImmutabilityFailure {
  /** Error code from immutability gate (e.g. "anchor.snapshot_tampered") */
  code: string;
  /** Human-readable error message */
  message: string;
  /** The batch that failed the immutability check */
  batch_id: string;
  /** The route path where the failure was detected */
  endpoint: string;
}

export interface RaiseResult {
  /** The incident ID (either newly created or existing) */
  incident_id: string;
  /** Whether a new incident was created (false = dedupe hit) */
  created: boolean;
  /** Admin UI deep-link for operator click-through */
  drilldown_href: string;
}

// ── Auto-raise (deduped) ──────────────────────────────────────

/**
 * Raise a critical anchor immutability incident, deduped per batch.
 *
 * Uses the existing efos_incidents table with:
 *   incident_key = "anchor.immutability:<batch_id>"  (UNIQUE dedupe)
 *   kind = "anchor.immutability"
 *   severity = "critical"
 *   status = "open"
 *
 * If an open/acknowledged incident already exists for this batch,
 * the existing record is returned without creating a duplicate.
 */
export function raiseAnchorImmutabilityIncident(
  db: Database,
  f: ImmutabilityFailure,
): RaiseResult {
  const t = nowIso();
  const incidentKey = `anchor.immutability:${f.batch_id}`;
  const drilldownHref = `/admin/efos/anchors/tail/${encodeURIComponent(f.batch_id)}?from=incidents`;

  // Check for existing incident (dedupe)
  const existing = db
    .prepare(
      `SELECT incident_id, drilldown_href
       FROM efos_incidents
       WHERE incident_key = ?
       LIMIT 1`,
    )
    .get(incidentKey) as { incident_id: string; drilldown_href: string | null } | undefined;

  if (existing) {
    // Bump detected_count + last_detected_at for repeat detections
    db.prepare(
      `UPDATE efos_incidents
       SET detected_count = detected_count + 1,
           last_detected_at = ?,
           updated_at = ?
       WHERE incident_key = ?`,
    ).run(t, t, incidentKey);

    return {
      incident_id: existing.incident_id,
      created: false,
      drilldown_href: existing.drilldown_href ?? drilldownHref,
    };
  }

  // Create new incident + append to ops ledger (atomic)
  const incidentId = `inc_${randomUUID()}`;

  const context = {
    kind: 'anchor.immutability',
    batch_id: f.batch_id,
    endpoint: f.endpoint,
    error_code: f.code,
    error_message: f.message,
    detected_at: t,
  };

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO efos_incidents
         (incident_id, incident_key, kind, severity, status,
          job_id, batch_id, drilldown_href,
          first_detected_at, last_detected_at, detected_count,
          message, details_json,
          created_at, updated_at)
       VALUES (?, ?, 'anchor.immutability', 'critical', 'open',
               '', ?, ?,
               ?, ?, 1,
               ?, ?,
               ?, ?)`,
    ).run(
      incidentId,
      incidentKey,
      f.batch_id,
      drilldownHref,
      t,
      t,
      f.message,
      JSON.stringify(context),
      t,
      t,
    );

    // Append ops ledger event (same transaction → atomic provenance)
    appendOpsLedgerEvent(db, {
      kind: 'incident.raised',
      ref_type: 'incident',
      ref_id: incidentId,
      incident: {
        kind: 'anchor.immutability',
        severity: 'critical',
        status: 'open',
        batch_id: f.batch_id,
        dedupe_key: incidentKey,
        drilldown_href: drilldownHref,
      },
      source: {
        endpoint: f.endpoint,
        actor: 'system',
      },
    });
  });

  tx();

  return {
    incident_id: incidentId,
    created: true,
    drilldown_href: drilldownHref,
  };
}
