/**
 * EFOS Admin Action Types — Signed Action Framework
 *
 * Two-step prepare/commit protocol with Ed25519 signatures:
 *
 *   1. Prepare — server issues nonce + canonical_json_to_sign
 *   2. Client signs canonical_json with Ed25519 private key
 *   3. Commit — server verifies signature + policy gates → execute
 *
 * Immutability invariant: CPC hash never changes. Calibration binding is a
 * separate governed object (efos_cpc_bindings) that is signed + attested.
 */

// ── Admin Key ────────────────────────────────────────────────────────────────

export type AdminKeyStatus = 'active' | 'revoked';
export type AdminKeyAlgorithm = 'ed25519';

export interface AdminKeyRow {
  admin_key_id: string;
  status: AdminKeyStatus;
  label: string;
  algorithm: AdminKeyAlgorithm;
  public_key_b64: string;
  created_at: string;
  revoked_at: string | null;
}

// ── Admin Action ─────────────────────────────────────────────────────────────

export type AdminActionType = 'link_calibration_to_cpc';

export type AdminActionStatus = 'prepared' | 'committed' | 'rejected' | 'expired';

export interface AdminActionRow {
  action_id: string;
  action_type: AdminActionType;
  status: AdminActionStatus;
  admin_key_id: string;
  nonce: string;
  expires_at: string;
  canonical_json: string;
  canonical_sha256: string;
  signature_b64: string | null;
  committed_at: string | null;
  attestation_id: string | null;
  error_code: string | null;
  error_json: string | null;
  created_at: string;
}

// ── Link Calibration Action Payload (what gets signed) ───────────────────────

export interface LinkCalibrationToCpcActionV1 {
  schema_version: 1;
  action_type: 'link_calibration_to_cpc';

  cpc_id: string;
  expected_cpc_sha256: string;

  cal_id: string;
  expected_cal_sha256: string;

  note: string | null;

  nonce: string;
  issued_at: string;
  expires_at: string;
}

// ── CPC Binding ──────────────────────────────────────────────────────────────

export type CpcBindingStatus = 'active' | 'cleared';

export interface CpcBindingRow {
  cpc_id: string;
  status: CpcBindingStatus;
  binding_sha256: string;
  binding_json: string;
  cal_id: string | null;
  cal_sha256: string | null;
  bound_by_action_id: string;
  bound_at: string;
  updated_at: string;
}

/**
 * Canonical binding object — hashed into binding_sha256.
 */
export interface CpcBindingObjectV1 {
  schema_version: 1;
  cpc_id: string;
  cpc_sha256: string;
  cal_id: string;
  cal_sha256: string;
  bound_at: string;
  bound_by_action_id: string;
  note: string | null;
}

// ── CPC Binding Event ────────────────────────────────────────────────────────

export type CpcBindingEventType = 'bound' | 'cleared';

export interface CpcBindingEventRow {
  event_id: string;
  cpc_id: string;
  binding_sha256: string;
  action_id: string;
  event_type: CpcBindingEventType;
  event_json: string;
  created_at: string;
}

// ── Prepare/Commit Request/Response ──────────────────────────────────────────

export interface PrepareActionRequest {
  action_type: AdminActionType;
  admin_key_id: string;
  payload: {
    cpc_id: string;
    expected_cpc_sha256: string;
    cal_id: string;
    expected_cal_sha256: string;
    note?: string | null;
  };
}

export interface PrepareActionResponse {
  action_id: string;
  admin_key_id: string;
  nonce: string;
  issued_at: string;
  expires_at: string;
  canonical_json_to_sign: string;
}

export interface CommitActionRequest {
  action_id: string;
  signature_b64: string;
}

export interface CommitActionResponse {
  action_id: string;
  attestation_id: string | null;
  binding_sha256: string;
  cpc_safety_status: string;
}

// ── Error Codes ──────────────────────────────────────────────────────────────

export type AdminActionErrorCode =
  // Admin signing
  | 'admin.action_type_invalid'
  | 'admin.key_not_active'
  | 'admin.key_not_found'
  | 'admin.key_algorithm_unsupported'
  | 'admin.action_not_found'
  | 'admin.action_not_prepared'
  | 'admin.action_expired'
  | 'admin.signature_invalid'
  // Binding gates
  | 'color.cpc_sha_mismatch'
  | 'calibration.sha_mismatch'
  | 'color.cpc_calibration_incompatible'
  | 'calibration.invalid_for_binding'
  | 'calibration.not_found'
  | 'calibration.not_approved';

export class AdminActionError extends Error {
  readonly code: AdminActionErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(
    code: AdminActionErrorCode,
    message?: string,
    details?: Record<string, unknown>,
  ) {
    super(message ?? code);
    this.name = 'AdminActionError';
    this.code = code;
    this.details = details;
  }
}

// ── Nonce TTL ────────────────────────────────────────────────────────────────

/** Default action TTL in milliseconds (5 minutes). */
export const ACTION_TTL_MS = 5 * 60 * 1000;
