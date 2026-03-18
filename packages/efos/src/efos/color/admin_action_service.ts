/**
 * EFOS Admin Action Service — Prepare / Commit / Verify
 *
 * Two-step signed action protocol:
 *
 *   Prepare:
 *     1. Validate admin key is active
 *     2. Build canonical action payload with server-issued nonce
 *     3. Insert into efos_admin_actions (status=prepared)
 *     4. Return canonical_json_to_sign for the client
 *
 *   Commit:
 *     1. Load action row (must be prepared + not expired)
 *     2. Load admin key (must be active, ed25519)
 *     3. Verify Ed25519 signature over canonical_json
 *     4. Run policy gates (CPC + Calibration + compatibility)
 *     5. Write CPC binding + binding event
 *     6. Attest admin action (optional attestJson hook)
 *     7. Re-evaluate CPC safety
 *     8. Return binding_sha256 + safety status
 *
 * Ed25519 verification uses Node.js native crypto (>=18 KeyObject API).
 */

import type { Database } from 'better-sqlite3';
import { randomUUID, createPublicKey, verify as cryptoVerify } from 'node:crypto';
import { canonicalStringify, sha256Hex } from '../../lib/canonical_json.js';

import {
  AdminActionError,
  ACTION_TTL_MS,
} from './admin_action_types.js';
import type {
  AdminKeyRow,
  AdminActionRow,
  LinkCalibrationToCpcActionV1,
  CpcBindingObjectV1,
  PrepareActionRequest,
  PrepareActionResponse,
  CommitActionRequest,
  CommitActionResponse,
} from './admin_action_types.js';

import { updateCpcSafety } from './cpc_safety_updater.js';
import type { CpcSafetyPolicyV1 } from './cpc_safety_types.js';
import { DEFAULT_CPC_SAFETY_POLICY } from './cpc_safety_types.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

function id(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

// ── Ed25519 Verification (Node.js native crypto) ────────────────────────────

/**
 * Verify an Ed25519 detached signature using Node.js native crypto.
 * Works on Node >=18 with the KeyObject API for Ed25519.
 */
function verifyEd25519(
  message: Buffer,
  signatureB64: string,
  publicKeyB64: string,
): boolean {
  try {
    const pubKeyDer = Buffer.from(publicKeyB64, 'base64');

    // Try as raw 32-byte Ed25519 key first
    let keyObj;
    if (pubKeyDer.length === 32) {
      keyObj = createPublicKey({
        key: pubKeyDer,
        format: 'jwk' as any,  // fallback below
      });
    }

    // Standard path: import as JWK or DER
    // For raw 32-byte keys, wrap in PKCS8 SubjectPublicKeyInfo
    if (!keyObj || pubKeyDer.length === 32) {
      // Ed25519 SubjectPublicKeyInfo prefix (RFC 8410)
      const ED25519_SPKI_PREFIX = Buffer.from(
        '302a300506032b6570032100',
        'hex',
      );
      const spkiDer = pubKeyDer.length === 32
        ? Buffer.concat([ED25519_SPKI_PREFIX, pubKeyDer])
        : pubKeyDer;

      keyObj = createPublicKey({
        key: spkiDer,
        format: 'der',
        type: 'spki',
      });
    }

    const signature = Buffer.from(signatureB64, 'base64');
    return cryptoVerify(null, message, keyObj, signature);
  } catch {
    return false;
  }
}

// ── Row type helpers ─────────────────────────────────────────────────────────

interface CpcRow {
  cpc_id: string;
  status: string;
  cpc_sha256: string;
  cpc_json: string;
  channelset_id: string;
  channelset_sha256: string;
  calibration_json: string | null;
}

interface CalRow {
  cal_id: string;
  status: string;
  cal_sha256: string;
  printer_id: string;
  media_id: string;
  channelset_id: string;
  channelset_sha256: string;
}

interface CalValidityRow {
  cal_id: string;
  status: string;
  reason_code: string | null;
  reason_json: string | null;
}

// ── Prepare ──────────────────────────────────────────────────────────────────

export interface PrepareArgs {
  db: Database;
  request: PrepareActionRequest;
}

/**
 * Prepare a signed admin action. Server issues a nonce and returns the
 * canonical JSON string that the client must sign.
 */
export function prepareAction(args: PrepareArgs): PrepareActionResponse {
  const { db, request } = args;

  // Validate action_type
  if (request.action_type !== 'link_calibration_to_cpc') {
    throw new AdminActionError(
      'admin.action_type_invalid',
      `Unsupported action_type: ${request.action_type}`,
      { action_type: request.action_type },
    );
  }

  // Validate admin key
  const keyRow = db.prepare(`
    SELECT admin_key_id, status, algorithm, public_key_b64
    FROM efos_admin_keys
    WHERE admin_key_id = ?
    LIMIT 1
  `).get(request.admin_key_id) as AdminKeyRow | undefined;

  if (!keyRow) {
    throw new AdminActionError(
      'admin.key_not_found',
      `Admin key ${request.admin_key_id} not found`,
      { admin_key_id: request.admin_key_id },
    );
  }

  if (keyRow.status !== 'active') {
    throw new AdminActionError(
      'admin.key_not_active',
      `Admin key ${request.admin_key_id} is ${keyRow.status}`,
      { admin_key_id: request.admin_key_id },
    );
  }

  // Build canonical action payload
  const nonce = `n_${randomUUID()}`;
  const issued_at = nowIso();
  const expires_at = new Date(Date.now() + ACTION_TTL_MS).toISOString();

  const p = request.payload;
  const actionPayload: LinkCalibrationToCpcActionV1 = {
    schema_version: 1,
    action_type: 'link_calibration_to_cpc',
    cpc_id: p.cpc_id,
    expected_cpc_sha256: p.expected_cpc_sha256,
    cal_id: p.cal_id,
    expected_cal_sha256: p.expected_cal_sha256,
    note: p.note ?? null,
    nonce,
    issued_at,
    expires_at,
  };

  const canonical_json = canonicalStringify(actionPayload);
  const canonical_sha256 = sha256Hex(canonical_json);

  // Persist
  const action_id = id('aa');
  db.prepare(`
    INSERT INTO efos_admin_actions
      (action_id, action_type, status, admin_key_id, nonce, expires_at,
       canonical_json, canonical_sha256, created_at)
    VALUES (?, ?, 'prepared', ?, ?, ?, ?, ?, ?)
  `).run(
    action_id,
    request.action_type,
    request.admin_key_id,
    nonce,
    expires_at,
    canonical_json,
    canonical_sha256,
    issued_at,
  );

  return {
    action_id,
    admin_key_id: request.admin_key_id,
    nonce,
    issued_at,
    expires_at,
    canonical_json_to_sign: canonical_json,
  };
}

// ── Commit ───────────────────────────────────────────────────────────────────

export interface CommitArgs {
  db: Database;
  request: CommitActionRequest;
  policy?: CpcSafetyPolicyV1;
  attestFn?: (args: {
    kind: string;
    canonical_json: string;
    sha256: string;
    signature_b64?: string;
    admin_key_id?: string;
  }) => string;
}

/**
 * Commit a signed admin action.
 *
 * Verifies Ed25519 signature, runs policy gates, writes CPC binding,
 * attests the action, and re-evaluates CPC safety.
 */
export function commitAction(args: CommitArgs): CommitActionResponse {
  const { db, request } = args;
  const safetyPolicy = args.policy ?? DEFAULT_CPC_SAFETY_POLICY;

  // ── 1. Load action row ─────────────────────────────────────────────────
  const act = db.prepare(`
    SELECT action_id, action_type, status, admin_key_id,
           canonical_json, canonical_sha256, expires_at
    FROM efos_admin_actions
    WHERE action_id = ?
    LIMIT 1
  `).get(request.action_id) as AdminActionRow | undefined;

  if (!act) {
    throw new AdminActionError(
      'admin.action_not_found',
      `Action ${request.action_id} not found`,
      { action_id: request.action_id },
    );
  }

  if (act.status !== 'prepared') {
    throw new AdminActionError(
      'admin.action_not_prepared',
      `Action ${request.action_id} has status=${act.status}`,
      { action_id: request.action_id, status: act.status },
    );
  }

  // ── 2. Check expiry ────────────────────────────────────────────────────
  if (new Date(act.expires_at).getTime() < Date.now()) {
    db.prepare(`
      UPDATE efos_admin_actions
      SET status = 'expired', error_code = 'admin.action_expired', committed_at = ?
      WHERE action_id = ?
    `).run(nowIso(), request.action_id);

    throw new AdminActionError(
      'admin.action_expired',
      `Action ${request.action_id} expired at ${act.expires_at}`,
      { action_id: request.action_id },
    );
  }

  // ── 3. Load admin key ──────────────────────────────────────────────────
  const key = db.prepare(`
    SELECT admin_key_id, status, algorithm, public_key_b64
    FROM efos_admin_keys
    WHERE admin_key_id = ?
    LIMIT 1
  `).get(act.admin_key_id) as AdminKeyRow | undefined;

  if (!key || key.status !== 'active') {
    throw new AdminActionError(
      'admin.key_not_active',
      `Admin key ${act.admin_key_id} is not active`,
      { admin_key_id: act.admin_key_id },
    );
  }

  if (key.algorithm !== 'ed25519') {
    throw new AdminActionError(
      'admin.key_algorithm_unsupported',
      `Algorithm ${key.algorithm} is not supported`,
      { algorithm: key.algorithm },
    );
  }

  // ── 4. Verify Ed25519 signature ────────────────────────────────────────
  const messageBytes = Buffer.from(act.canonical_json, 'utf8');
  const sigValid = verifyEd25519(messageBytes, request.signature_b64, key.public_key_b64);

  if (!sigValid) {
    db.prepare(`
      UPDATE efos_admin_actions
      SET status = 'rejected', signature_b64 = ?,
          error_code = 'admin.signature_invalid', committed_at = ?
      WHERE action_id = ?
    `).run(request.signature_b64, nowIso(), request.action_id);

    throw new AdminActionError(
      'admin.signature_invalid',
      `Signature verification failed for action ${request.action_id}`,
      { action_id: request.action_id },
    );
  }

  // ── 5. Parse canonical payload ─────────────────────────────────────────
  const payload = JSON.parse(act.canonical_json) as LinkCalibrationToCpcActionV1;

  // ── 6. CPC policy gates ────────────────────────────────────────────────
  const cpc = db.prepare(`
    SELECT cpc_id, status, cpc_sha256, cpc_json,
           channelset_id, channelset_sha256, calibration_json
    FROM efos_color_pipeline_configs
    WHERE cpc_id = ?
    LIMIT 1
  `).get(payload.cpc_id) as CpcRow | undefined;

  if (!cpc) {
    rejectAction(db, request.action_id, request.signature_b64, 'color.cpc_not_found');
    throw new AdminActionError(
      'color.cpc_sha_mismatch',
      `CPC ${payload.cpc_id} not found`,
      { cpc_id: payload.cpc_id },
    );
  }

  if (cpc.status !== 'approved') {
    rejectAction(db, request.action_id, request.signature_b64, 'color.cpc_not_approved');
    throw new AdminActionError(
      'color.cpc_sha_mismatch',
      `CPC ${payload.cpc_id} has status=${cpc.status}`,
      { cpc_id: payload.cpc_id, status: cpc.status },
    );
  }

  if (cpc.cpc_sha256 !== payload.expected_cpc_sha256) {
    rejectAction(db, request.action_id, request.signature_b64, 'color.cpc_sha_mismatch');
    throw new AdminActionError(
      'color.cpc_sha_mismatch',
      `CPC sha256 mismatch: expected=${payload.expected_cpc_sha256}, got=${cpc.cpc_sha256}`,
      { expected: payload.expected_cpc_sha256, got: cpc.cpc_sha256 },
    );
  }

  // ── 7. Calibration policy gates ────────────────────────────────────────
  const cal = db.prepare(`
    SELECT cal_id, status, cal_sha256, printer_id, media_id,
           channelset_id, channelset_sha256
    FROM efos_calibration_states
    WHERE cal_id = ?
    LIMIT 1
  `).get(payload.cal_id) as CalRow | undefined;

  if (!cal) {
    rejectAction(db, request.action_id, request.signature_b64, 'calibration.not_found');
    throw new AdminActionError(
      'calibration.not_found',
      `CalibrationState ${payload.cal_id} not found`,
      { cal_id: payload.cal_id },
    );
  }

  if (cal.status !== 'approved') {
    rejectAction(db, request.action_id, request.signature_b64, 'calibration.not_approved');
    throw new AdminActionError(
      'calibration.not_approved',
      `CalibrationState ${payload.cal_id} has status=${cal.status}`,
      { cal_id: payload.cal_id, status: cal.status },
    );
  }

  if (cal.cal_sha256 !== payload.expected_cal_sha256) {
    rejectAction(db, request.action_id, request.signature_b64, 'calibration.sha_mismatch');
    throw new AdminActionError(
      'calibration.sha_mismatch',
      `Calibration sha256 mismatch: expected=${payload.expected_cal_sha256}, got=${cal.cal_sha256}`,
      { expected: payload.expected_cal_sha256, got: cal.cal_sha256 },
    );
  }

  // ── 8. Compatibility gate: channelset must match ───────────────────────
  let cpcPayload: { transform?: { channelset_ref?: { channelset_id?: string; channelset_sha256?: string } } };
  try {
    cpcPayload = JSON.parse(cpc.cpc_json) as typeof cpcPayload;
  } catch {
    cpcPayload = {};
  }

  const cpcCh = cpcPayload?.transform?.channelset_ref;
  if (
    cpcCh &&
    (cpcCh.channelset_id !== cal.channelset_id ||
     cpcCh.channelset_sha256 !== cal.channelset_sha256)
  ) {
    rejectAction(db, request.action_id, request.signature_b64, 'color.cpc_calibration_incompatible');
    throw new AdminActionError(
      'color.cpc_calibration_incompatible',
      'Calibration channelset does not match CPC transform channelset',
      {
        cpc_channelset: cpcCh,
        cal_channelset: { channelset_id: cal.channelset_id, channelset_sha256: cal.channelset_sha256 },
      },
    );
  }

  // ── 9. Optional validity gate ──────────────────────────────────────────
  const calValidity = db.prepare(`
    SELECT cal_id, status, reason_code, reason_json
    FROM efos_calibration_validity
    WHERE cal_id = ?
    LIMIT 1
  `).get(cal.cal_id) as CalValidityRow | undefined;

  if (calValidity && (calValidity.status === 'invalidated' || calValidity.status === 'expired')) {
    rejectAction(db, request.action_id, request.signature_b64, 'calibration.invalid_for_binding');
    throw new AdminActionError(
      'calibration.invalid_for_binding',
      `CalibrationState ${cal.cal_id} has validity=${calValidity.status}`,
      { cal_id: cal.cal_id, validity_status: calValidity.status },
    );
  }

  // ── 10. Write binding (canonical + hash) ───────────────────────────────
  const bound_at = nowIso();
  const bindingObj: CpcBindingObjectV1 = {
    schema_version: 1,
    cpc_id: payload.cpc_id,
    cpc_sha256: cpc.cpc_sha256,
    cal_id: cal.cal_id,
    cal_sha256: cal.cal_sha256,
    bound_at,
    bound_by_action_id: request.action_id,
    note: payload.note ?? null,
  };

  const binding_json = canonicalStringify(bindingObj);
  const binding_sha256 = sha256Hex(binding_json);

  db.prepare(`
    INSERT INTO efos_cpc_bindings
      (cpc_id, status, binding_sha256, binding_json, cal_id, cal_sha256,
       bound_by_action_id, bound_at, updated_at)
    VALUES (?, 'active', ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(cpc_id) DO UPDATE SET
      status               = 'active',
      binding_sha256       = excluded.binding_sha256,
      binding_json         = excluded.binding_json,
      cal_id               = excluded.cal_id,
      cal_sha256           = excluded.cal_sha256,
      bound_by_action_id   = excluded.bound_by_action_id,
      bound_at             = excluded.bound_at,
      updated_at           = excluded.updated_at
  `).run(
    payload.cpc_id,
    binding_sha256,
    binding_json,
    cal.cal_id,
    cal.cal_sha256,
    request.action_id,
    bound_at,
    bound_at,
  );

  // ── 11. Write binding event ────────────────────────────────────────────
  db.prepare(`
    INSERT INTO efos_cpc_binding_events
      (event_id, cpc_id, binding_sha256, action_id, event_type, event_json, created_at)
    VALUES (?, ?, ?, ?, 'bound', ?, ?)
  `).run(
    id('cbe'),
    payload.cpc_id,
    binding_sha256,
    request.action_id,
    binding_json,
    bound_at,
  );

  // ── 12. Attest admin action ────────────────────────────────────────────
  let attestation_id: string | null = null;
  if (args.attestFn) {
    try {
      attestation_id = args.attestFn({
        kind: 'admin_action',
        canonical_json: act.canonical_json,
        sha256: act.canonical_sha256,
        signature_b64: request.signature_b64,
        admin_key_id: act.admin_key_id,
      });
    } catch {
      // Non-fatal — attestation is best-effort
    }
  }

  // ── 13. Commit the action row ──────────────────────────────────────────
  db.prepare(`
    UPDATE efos_admin_actions
    SET status = 'committed', signature_b64 = ?, committed_at = ?, attestation_id = ?
    WHERE action_id = ?
  `).run(
    request.signature_b64,
    bound_at,
    attestation_id,
    request.action_id,
  );

  // ── 14. Re-evaluate CPC safety ────────────────────────────────────────
  const calRef = { cal_id: cal.cal_id, cal_sha256: cal.cal_sha256 };

  const safetyResult = updateCpcSafety({
    db,
    policy: safetyPolicy,
    cpc_id: payload.cpc_id,
    cpc_sha256: cpc.cpc_sha256,
    calibration_ref: calRef,
    deps_ok: true, // deps checked at approval time; binding doesn't change deps
    cal_row: {
      cal_id: cal.cal_id,
      status: cal.status,
      cal_sha256: cal.cal_sha256,
      printer_id: cal.printer_id,
      media_id: cal.media_id,
    },
    cal_validity: calValidity
      ? {
          cal_id: calValidity.cal_id,
          status: calValidity.status,
          printer_id: cal.printer_id,
          media_id: cal.media_id,
          reason_json: calValidity.reason_json ?? null,
        }
      : null,
  });

  return {
    action_id: request.action_id,
    attestation_id,
    binding_sha256,
    cpc_safety_status: safetyResult.safety_status,
  };
}

// ── Reject helper ────────────────────────────────────────────────────────────

function rejectAction(
  db: Database,
  action_id: string,
  signature_b64: string,
  error_code: string,
): void {
  db.prepare(`
    UPDATE efos_admin_actions
    SET status = 'rejected', signature_b64 = ?,
        error_code = ?, committed_at = ?
    WHERE action_id = ?
  `).run(signature_b64, error_code, nowIso(), action_id);
}
