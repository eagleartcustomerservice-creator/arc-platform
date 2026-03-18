/**
 * EFOS SLA Breach Writer — Forensic Compliance Tier
 *
 * Writes immutable, hash-chained attestation events for every SLA breach
 * creation or severity escalation. Append-only — no UPDATE/DELETE.
 *
 * Hash chain rule:
 *   event_hash = sha256( (prev_event_hash || "") + "\n" + payload_json )
 *
 * The chain is scoped per attestation_id (or per job_id when no attestation exists).
 * This guarantees tamper-evident ordering: any retroactive insertion or modification
 * breaks the hash chain and is detectable by auditors.
 *
 * Called by the SLA evaluator when:
 *   - A new incident is created (status: "open")
 *   - An existing incident escalates severity (status: "escalated")
 */

import { createHash, randomUUID } from 'crypto';
import { nowIso } from './efosUtil.js';
import {
  validatePayloadSchema,
  crossRefPayloadToRow,
} from './efosAttestationEventValidator.js';

// ── SQL ──────────────────────────────────────────────────────────

/**
 * Get the latest event hash for a given chain anchor point.
 * Chain is scoped by job_id (always present) to maintain continuity
 * even if attestation_id is initially null and later set.
 */
const SQL_PREV_HASH = `
  SELECT event_hash FROM efos_sla_breach_events
  WHERE job_id = ?
  ORDER BY created_at DESC
  LIMIT 1
`;

const SQL_INSERT_EVENT = `
  INSERT OR IGNORE INTO efos_sla_breach_events
    (event_id, attestation_id, kind, severity, status, threshold_hours,
     incident_id, job_id, payload_json, created_at, prev_event_hash, event_hash)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`;

// ── Hash computation ─────────────────────────────────────────────

function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

// ── Public API ───────────────────────────────────────────────────

export interface SlaBreachEventArgs {
  attestation_id: string | null;
  incident_id: string;
  job_id: string;
  severity: 'warning' | 'critical' | 'severe';
  status: 'open' | 'escalated';
  threshold_hours: number;
  ready_finalized_at: string | null;
  ready_age_hours: number;
}

export interface SlaBreachEventResult {
  event_id: string;
  event_hash: string;
  prev_event_hash: string | null;
  created_at: string;
}

/**
 * Write an immutable SLA breach event into the forensic ledger.
 *
 * Payload is constructed with deterministic key order (object literal order).
 * The event_hash links to the previous event in the per-job chain, creating
 * a tamper-evident append-only log.
 *
 * INSERT OR IGNORE ensures idempotency via the UNIQUE index on
 * (incident_id, kind, status, severity).
 */
export function writeSlaBreachEvent(
  db: any,
  args: SlaBreachEventArgs,
): SlaBreachEventResult {
  const t = nowIso();
  const eventId = `sbe_${randomUUID().replace(/-/g, '').slice(0, 20)}`;

  // 1. Get previous hash in this job's chain
  const prev = db.prepare(SQL_PREV_HASH).get(args.job_id) as {
    event_hash: string;
  } | undefined;

  const prevHash = prev?.event_hash ?? '';

  // 2. Build canonical payload (deterministic key order via literal)
  const payload = {
    kind: 'sla.breach',
    severity: args.severity,
    status: args.status,
    threshold_hours: args.threshold_hours,
    incident_id: args.incident_id,
    job_id: args.job_id,
    attestation_id: args.attestation_id,
    ready_finalized_at: args.ready_finalized_at,
    ready_age_hours: args.ready_age_hours,
    created_at: t,
    schema_version: 1,
  };

  const payloadJson = JSON.stringify(payload);

  // 3. Compute hash: sha256(prev_hash + "\n" + payload_json)
  const eventHash = sha256(prevHash + '\n' + payloadJson);

  // 4. Persist (idempotent via UNIQUE index)
  db.prepare(SQL_INSERT_EVENT).run(
    eventId,
    args.attestation_id,
    'sla.breach',
    args.severity,
    args.status,
    args.threshold_hours,
    args.incident_id,
    args.job_id,
    payloadJson,
    t,
    prevHash || null,
    eventHash,
  );

  return {
    event_id: eventId,
    event_hash: eventHash,
    prev_event_hash: prevHash || null,
    created_at: t,
  };
}

/**
 * Verify the hash chain integrity for a given job's forensic events.
 *
 * Returns { valid, events_checked, first_broken_at } where first_broken_at
 * is null if the chain is intact.
 */
export function verifySlaBreachChain(
  db: any,
  jobId: string,
): { valid: boolean; events_checked: number; first_broken_at: string | null } {
  const events = db.prepare(`
    SELECT event_id, prev_event_hash, event_hash, payload_json, created_at
    FROM efos_sla_breach_events
    WHERE job_id = ?
    ORDER BY created_at ASC
  `).all(jobId) as {
    event_id: string;
    prev_event_hash: string | null;
    event_hash: string;
    payload_json: string;
    created_at: string;
  }[];

  let prevHash = '';

  for (const ev of events) {
    // Verify prev_event_hash matches chain
    const expectedPrev = prevHash || null;
    if (ev.prev_event_hash !== expectedPrev) {
      return { valid: false, events_checked: events.length, first_broken_at: ev.created_at };
    }

    // Verify event_hash
    const expectedHash = sha256(prevHash + '\n' + ev.payload_json);
    if (ev.event_hash !== expectedHash) {
      return { valid: false, events_checked: events.length, first_broken_at: ev.created_at };
    }

    prevHash = ev.event_hash;
  }

  return { valid: true, events_checked: events.length, first_broken_at: null };
}

// ── Per-event verified chain ──────────────────────────────────────

export interface VerifiedBreachEvent {
  event_id: string;
  attestation_id: string | null;
  kind: string;
  severity: string;
  status: string;
  threshold_hours: number;
  incident_id: string;
  job_id: string;
  payload_json: string;
  created_at: string;
  prev_event_hash: string | null;
  event_hash: string;
  expected_prev_hash: string | null;
  expected_event_hash: string;
  prev_hash_ok: boolean;
  event_hash_ok: boolean;
  payload_json_ok: boolean;
  schema_ok: boolean;
  schema_errors: string[];
  xref_ok: boolean;
  xref_errors: string[];
  valid: boolean;
}

export interface DetailedChainVerification {
  chain_ok: boolean;
  count: number;
  head_event_hash: string | null;
  tail_event_hash: string | null;
  events: VerifiedBreachEvent[];
}

/**
 * Verify chain integrity for a job's forensic events and return
 * per-event validity markers. Used by the incident detail UI to
 * show a row-level pass/fail for every event in the chain.
 */
export function verifySlaBreachChainDetailed(
  db: any,
  jobId: string,
): DetailedChainVerification {
  const rows = db.prepare(`
    SELECT event_id, attestation_id, kind, severity, status, threshold_hours,
           incident_id, job_id, payload_json, created_at,
           prev_event_hash, event_hash
    FROM efos_sla_breach_events
    WHERE job_id = ?
    ORDER BY created_at ASC
  `).all(jobId) as {
    event_id: string;
    attestation_id: string | null;
    kind: string;
    severity: string;
    status: string;
    threshold_hours: number;
    incident_id: string;
    job_id: string;
    payload_json: string;
    created_at: string;
    prev_event_hash: string | null;
    event_hash: string;
  }[];

  const verified: VerifiedBreachEvent[] = [];
  let prevHash = '';
  let chainOk = true;

  for (const r of rows) {
    // 1. Check payload parses
    let payloadOk = true;
    let payload: Record<string, unknown> = {};
    try { payload = JSON.parse(r.payload_json); } catch { payloadOk = false; }

    // 2. Schema validation (only if parsed)
    let schemaOk = false;
    let schemaErrors: string[] = [];
    if (payloadOk) {
      const sv = validatePayloadSchema(payload);
      schemaOk = sv.schema_ok;
      schemaErrors = sv.schema_errors;
    }

    // 3. Cross-reference payload fields against row columns
    let xrefOk = false;
    let xrefErrors: string[] = [];
    if (payloadOk) {
      const xr = crossRefPayloadToRow(r, payload);
      xrefOk = xr.xref_ok;
      xrefErrors = xr.xref_errors;
    } else {
      xrefErrors = ['xref: payload_json invalid'];
    }

    // 4. Check prev_event_hash linkage
    const expectedPrev = prevHash || null;
    const prevOk = (r.prev_event_hash ?? null) === expectedPrev;

    // 5. Recompute event_hash
    const expectedEventHash = sha256(prevHash + '\n' + r.payload_json);
    const hashOk = r.event_hash === expectedEventHash;

    // A row is valid only if ALL checks pass
    const valid = payloadOk && schemaOk && xrefOk && prevOk && hashOk;
    if (!valid) chainOk = false;

    verified.push({
      ...r,
      expected_prev_hash: expectedPrev,
      expected_event_hash: expectedEventHash,
      prev_hash_ok: prevOk,
      event_hash_ok: hashOk,
      payload_json_ok: payloadOk,
      schema_ok: schemaOk,
      schema_errors: schemaErrors,
      xref_ok: xrefOk,
      xref_errors: xrefErrors,
      valid,
    });

    // Advance using stored hash (deterministic downstream breakpoint display)
    prevHash = r.event_hash;
  }

  return {
    chain_ok: chainOk,
    count: rows.length,
    head_event_hash: rows.length > 0 ? rows[0].event_hash : null,
    tail_event_hash: rows.length > 0 ? rows[rows.length - 1].event_hash : null,
    events: verified,
  };
}
