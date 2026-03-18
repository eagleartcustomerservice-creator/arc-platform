/**
 * EFOS Attestation Event Payload Validator
 *
 * Provides Ajv-based schema validation and cross-reference checks for
 * forensic SLA breach event payloads. Used by the chain verifier to
 * guarantee payload structural integrity beyond simple JSON parse.
 *
 * Three tiers of validation per event:
 *   1. schema_ok  — payload matches the canonical JSON Schema
 *   2. xref_ok    — payload fields match the row-level columns
 *   3. hash chain — prev_hash + event_hash integrity (done externally)
 */

import Ajv, { ValidateFunction, ErrorObject } from 'ajv';
import addFormats from 'ajv-formats';

// ── Ajv singleton (matches mutationGate.ts pattern) ──────────────

const ajv = new Ajv({ allErrors: true, strict: false, allowUnionTypes: true });
addFormats(ajv);

// ── Payload schema (JSON Schema 2020-12 compatible) ──────────────

const ATTESTATION_EVENT_PAYLOAD_SCHEMA = {
  $id: 'EfosAttestationEventPayloadV1',
  type: 'object',
  additionalProperties: false,
  required: [
    'kind',
    'severity',
    'status',
    'threshold_hours',
    'incident_id',
    'job_id',
    'attestation_id',
    'ready_finalized_at',
    'ready_age_hours',
    'created_at',
  ],
  properties: {
    kind:              { type: 'string', const: 'sla.breach' },
    severity:          { type: 'string', enum: ['warning', 'critical', 'severe'] },
    status:            { type: 'string', enum: ['open', 'escalated'] },
    threshold_hours:   { type: 'number', minimum: 0 },
    incident_id:       { type: 'string', minLength: 1 },
    job_id:            { type: 'string', minLength: 1 },
    attestation_id:    { type: ['string', 'null'] },
    ready_finalized_at: { type: ['string', 'null'] },
    ready_age_hours:   { type: 'number', minimum: 0 },
    created_at:        { type: 'string', minLength: 1 },
    schema_version:    { type: 'integer', const: 1 },
  },
} as const;

const validatePayloadV1: ValidateFunction = ajv.compile(ATTESTATION_EVENT_PAYLOAD_SCHEMA);

// ── Helpers ──────────────────────────────────────────────────────

export function ajvErrorsToStrings(errors: ErrorObject[] | null | undefined): string[] {
  if (!errors?.length) return [];
  return errors.map((e) => {
    const path = e.instancePath || '';
    const msg = e.message || 'invalid';
    return `${path} ${msg}`.trim();
  });
}

// ── Schema validation ────────────────────────────────────────────

export interface SchemaValidationResult {
  schema_ok: boolean;
  schema_errors: string[];
}

/**
 * Validate a parsed payload object against the canonical schema.
 * Returns { schema_ok, schema_errors[] }.
 */
export function validatePayloadSchema(payload: unknown): SchemaValidationResult {
  const ok = validatePayloadV1(payload);
  return {
    schema_ok: !!ok,
    schema_errors: ok ? [] : ajvErrorsToStrings(validatePayloadV1.errors),
  };
}

// ── Cross-reference checks ───────────────────────────────────────

export interface XrefRow {
  attestation_id: string | null;
  incident_id: string;
  job_id: string;
  kind: string;
  severity: string;
  status: string;
  threshold_hours: number;
  created_at: string;
}

export interface XrefResult {
  xref_ok: boolean;
  xref_errors: string[];
}

/**
 * Cross-reference payload fields against the row-level columns.
 * Both sides must match — the payload is a serialised copy of the row
 * metadata, so any divergence indicates corruption or tampering.
 */
export function crossRefPayloadToRow(
  row: XrefRow,
  payload: Record<string, unknown>,
): XrefResult {
  const errs: string[] = [];

  // Identity fields
  if ((payload.attestation_id ?? null) !== (row.attestation_id ?? null)) {
    errs.push('xref: payload.attestation_id != row.attestation_id');
  }
  if (payload.incident_id !== row.incident_id) {
    errs.push('xref: payload.incident_id != row.incident_id');
  }
  if (payload.job_id !== row.job_id) {
    errs.push('xref: payload.job_id != row.job_id');
  }

  // Semantic fields
  if (payload.kind && row.kind && payload.kind !== row.kind) {
    errs.push('xref: payload.kind != row.kind');
  }
  if (payload.severity && row.severity && payload.severity !== row.severity) {
    errs.push('xref: payload.severity != row.severity');
  }
  if (payload.status && row.status && payload.status !== row.status) {
    errs.push('xref: payload.status != row.status');
  }

  // Numeric compare for threshold_hours
  if (
    payload.threshold_hours != null &&
    Number(payload.threshold_hours) !== Number(row.threshold_hours)
  ) {
    errs.push('xref: payload.threshold_hours != row.threshold_hours');
  }

  // Timestamp: strict equality (writer stores same value in both places)
  if (payload.created_at && row.created_at && payload.created_at !== row.created_at) {
    errs.push('xref: payload.created_at != row.created_at');
  }

  return { xref_ok: errs.length === 0, xref_errors: errs };
}
