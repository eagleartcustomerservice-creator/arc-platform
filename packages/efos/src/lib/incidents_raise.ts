/**
 * Incident Raise — Idempotent incident creation for immutability breaches.
 *
 * Uses the existing efos_incidents table (migration 159 + 181).
 * Deduplicates via incident_key (UNIQUE constraint).
 */

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';

function nowIso(): string {
  return new Date().toISOString();
}

function newIncidentId(): string {
  return `inc_${randomUUID()}`;
}

export interface RaiseIncidentArgs {
  incident_key: string;
  kind: string;
  severity: 'warning' | 'critical' | 'severe';
  job_id: string;
  message: string;
  details_json?: string;
  drilldown_href?: string | null;
}

export interface RaiseIncidentResult {
  incident_id: string;
  created: boolean;
}

/**
 * Raise an incident idempotently.
 *
 * If an incident with the same incident_key already exists, returns
 * the existing incident_id with created=false.
 */
export function raiseIncidentIfNeeded(
  db: Database,
  args: RaiseIncidentArgs,
): RaiseIncidentResult {
  // Check for existing incident with same key
  const existing = db
    .prepare(
      `SELECT incident_id FROM efos_incidents WHERE incident_key = ? LIMIT 1`,
    )
    .get(args.incident_key) as { incident_id: string } | undefined;

  if (existing?.incident_id) {
    return { incident_id: existing.incident_id, created: false };
  }

  const t = nowIso();
  const incident_id = newIncidentId();

  db.prepare(
    `INSERT INTO efos_incidents
       (incident_id, incident_key, kind, severity, status,
        job_id, message, details_json, drilldown_href,
        first_detected_at, last_detected_at, detected_count,
        created_at, updated_at)
     VALUES (?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  ).run(
    incident_id,
    args.incident_key,
    args.kind,
    args.severity,
    args.job_id,
    args.message,
    args.details_json ?? '{}',
    args.drilldown_href ?? null,
    t,
    t,
    t,
    t,
  );

  return { incident_id, created: true };
}
