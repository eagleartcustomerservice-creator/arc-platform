/**
 * Action Challenge — Two-step commit for dangerous admin actions.
 *
 * Flow:
 *   1. Admin requests a challenge for a specific (scope, ref, payload).
 *   2. Server creates a short-lived, nonce-bound, payload-bound challenge.
 *   3. Admin confirms (types phrase / WebAuthn / Ed25519).
 *   4. Server verifies and consumes the challenge atomically.
 *
 * The challenge binds:
 *   • scope   — the action type ("anchor.submit", "anchor.fail", …)
 *   • ref     — the specific object (anchor_job_id)
 *   • payload — the exact request body hashed
 *   • nonce   — one-time random (prevents replay)
 *   • expiry  — 5 minutes (prevents stale approvals)
 */

import { randomBytes, randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import { payloadHash } from './payload_hash.js';

// ── Helpers ─────────────────────────────────────────────────────

function nowIso(): string {
  return new Date().toISOString();
}

function plusMinutes(m: number): string {
  return new Date(Date.now() + m * 60_000).toISOString();
}

// ── Types ───────────────────────────────────────────────────────

/** Allowed challenge scopes — extend as new signed actions are added. */
export const ALLOWED_SCOPES = new Set([
  'anchor.submit',
  'anchor.fail',
  'attestation.rotate',
]);

/** Map of scope → confirmation phrase the admin must type. */
export const CONFIRM_PHRASES: Record<string, string> = {
  'anchor.submit': 'SUBMIT ANCHOR',
  'anchor.fail':   'FAIL ANCHOR',
  'attestation.rotate': 'ROTATE ATTESTATION',
};

export interface CreateChallengeArgs {
  scope: string;
  ref_kind: string;
  ref_id: string;
  payload: unknown;
  actor_user_id: string;
  actor_roles?: string[];
}

export interface ChallengeResult {
  challenge_id: string;
  nonce: string;
  payload_hash: string;
  expires_at: string;
  confirm_phrase: string;
}

export interface ConsumeChallengeArgs {
  challenge_id: string;
  nonce: string;
  scope: string;
  ref_kind: string;
  ref_id: string;
  payload_hash: string;
}

// ── Create Challenge ────────────────────────────────────────────

/**
 * Create a short-lived action challenge.
 *
 * The challenge binds the scope, ref, and exact payload hash.
 * Returns the challenge details for the UI confirmation flow.
 */
export function createActionChallenge(
  db: Database,
  args: CreateChallengeArgs,
): ChallengeResult {
  if (!ALLOWED_SCOPES.has(args.scope)) {
    throw new Error(`Unsupported challenge scope: ${args.scope}`);
  }

  const t = nowIso();
  const challenge_id = `ach_${randomUUID()}`;
  const nonce = randomBytes(32).toString('hex');
  const ph = payloadHash(args.payload);
  const expires_at = plusMinutes(5);
  const confirm_phrase = CONFIRM_PHRASES[args.scope] ?? 'CONFIRM ACTION';

  db.prepare(
    `INSERT INTO efos_action_challenges
       (challenge_id, scope, ref_kind, ref_id,
        payload_hash, nonce, expires_at,
        actor_user_id, actor_roles_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    challenge_id,
    args.scope,
    args.ref_kind,
    args.ref_id,
    ph,
    nonce,
    expires_at,
    args.actor_user_id,
    JSON.stringify(args.actor_roles ?? []),
    t,
  );

  return { challenge_id, nonce, payload_hash: ph, expires_at, confirm_phrase };
}

// ── Consume Challenge (transactional) ───────────────────────────

/**
 * Validate and burn a challenge atomically.
 *
 * Checks:
 *   1. Challenge exists
 *   2. Not already consumed
 *   3. Scope matches
 *   4. Ref (kind + id) matches
 *   5. Nonce matches
 *   6. Payload hash matches
 *   7. Not expired
 *
 * On success: sets consumed_at, returns the consumption timestamp.
 * On failure: throws with a descriptive error code.
 */
export function consumeChallengeOrThrow(
  db: Database,
  args: ConsumeChallengeArgs,
): string {
  type ChallengeRow = {
    challenge_id: string;
    scope: string;
    ref_kind: string;
    ref_id: string;
    payload_hash: string;
    nonce: string;
    expires_at: string;
    consumed_at: string | null;
  };

  const row = db
    .prepare(
      `SELECT challenge_id, scope, ref_kind, ref_id,
              payload_hash, nonce, expires_at, consumed_at
       FROM efos_action_challenges
       WHERE challenge_id = ?
       LIMIT 1`,
    )
    .get(args.challenge_id) as ChallengeRow | undefined;

  if (!row) throw new Error('challenge_not_found');
  if (row.consumed_at) throw new Error('challenge_consumed');
  if (row.scope !== args.scope) throw new Error('challenge_scope_mismatch');
  if (row.ref_kind !== args.ref_kind || row.ref_id !== args.ref_id) {
    throw new Error('challenge_ref_mismatch');
  }
  if (row.nonce !== args.nonce) throw new Error('challenge_nonce_mismatch');
  if (row.payload_hash !== args.payload_hash) {
    throw new Error('challenge_payload_mismatch');
  }
  if (new Date(row.expires_at).getTime() < Date.now()) {
    throw new Error('challenge_expired');
  }

  const t = nowIso();

  // Burn the challenge (consumed_at IS NULL guard prevents double-consume)
  const result = db
    .prepare(
      `UPDATE efos_action_challenges
       SET consumed_at = ?
       WHERE challenge_id = ? AND consumed_at IS NULL`,
    )
    .run(t, args.challenge_id);

  if (result.changes === 0) {
    throw new Error('challenge_consumed'); // race: another thread consumed it
  }

  return t;
}

// ── Write Signature Audit Row ───────────────────────────────────

export interface WriteSignatureArgs {
  challenge_id: string;
  scope: string;
  ref_kind: string;
  ref_id: string;
  payload_hash: string;
  nonce: string;
  signature_type: 'typed' | 'webauthn' | 'ed25519';
  signature_json: string;
  verified: boolean;
  actor_user_id: string;
}

/**
 * Write an immutable audit record of a signed action.
 */
export function writeActionSignature(
  db: Database,
  args: WriteSignatureArgs,
): string {
  const t = nowIso();
  const signed_action_id = `asi_${randomUUID()}`;

  db.prepare(
    `INSERT INTO efos_action_signatures
       (signed_action_id, challenge_id, scope, ref_kind, ref_id,
        payload_hash, nonce, signature_type, signature_json,
        verified, actor_user_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    signed_action_id,
    args.challenge_id,
    args.scope,
    args.ref_kind,
    args.ref_id,
    args.payload_hash,
    args.nonce,
    args.signature_type,
    args.signature_json,
    args.verified ? 1 : 0,
    args.actor_user_id,
    t,
  );

  return signed_action_id;
}
