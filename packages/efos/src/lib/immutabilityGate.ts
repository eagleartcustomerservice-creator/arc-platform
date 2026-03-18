/**
 * Immutability Gate — Anchor Config Tamper Detection
 *
 * Asserts that a batch's snapshotted anchor config has not been
 * modified since creation. Called at submit, verify-onchain, and
 * confirm to prevent drift or silent DB edits from changing how
 * a batch is anchored.
 *
 * Three-layer check:
 *   1. Presence — anchor_config_json and anchor_config_hash must exist
 *   2. Hash — re-hash stored JSON → must match stored hash
 *   3. Canonical — parse + re-canonicalize → must produce same hash
 *
 * On failure, throws an error with a specific code that the route
 * handler converts to a 409 Conflict response.
 */

import {
  canonicalAnchorConfigJson,
  anchorConfigHash,
  type AnchorConfigSnapshotV1,
} from './anchorConfigSnapshot.js';

// ── Error codes ──────────────────────────────────────────────

export const ANCHOR_ERRORS = {
  SNAPSHOT_MISSING: 'anchor.snapshot_missing',
  SNAPSHOT_TAMPERED: 'anchor.snapshot_tampered',
  SNAPSHOT_INVALID_JSON: 'anchor.snapshot_invalid_json',
  SNAPSHOT_NONCANONICAL: 'anchor.snapshot_noncanonical',
} as const;

// ── Gate types ───────────────────────────────────────────────

export interface BatchWithSnapshot {
  anchor_config_json: string | null;
  anchor_config_hash: string | null;
}

export class AnchorImmutabilityError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = 'AnchorImmutabilityError';
    this.code = code;
  }
}

// ── Assertion ────────────────────────────────────────────────

/**
 * Assert that a batch's anchor config snapshot is intact.
 *
 * @returns The parsed snapshot object if valid
 * @throws AnchorImmutabilityError if any check fails
 */
export function assertAnchorConfigImmutable(
  batch: BatchWithSnapshot,
): AnchorConfigSnapshotV1 {
  // ── 1. Presence check ─────────────────────────────────
  if (!batch.anchor_config_json || !batch.anchor_config_hash) {
    throw new AnchorImmutabilityError(
      'Batch missing anchor_config snapshot. Legacy batch created before snapshot enforcement.',
      ANCHOR_ERRORS.SNAPSHOT_MISSING,
    );
  }

  // ── 2. Hash integrity check ───────────────────────────
  // Re-hash the stored JSON to detect silent DB edits
  const expectedHash = anchorConfigHash(batch.anchor_config_json);
  if (expectedHash !== batch.anchor_config_hash) {
    throw new AnchorImmutabilityError(
      'anchor_config_hash mismatch; batch snapshot has been tampered with.',
      ANCHOR_ERRORS.SNAPSHOT_TAMPERED,
    );
  }

  // ── 3. Parse + re-canonicalize ────────────────────────
  let parsed: AnchorConfigSnapshotV1;
  try {
    parsed = JSON.parse(batch.anchor_config_json) as AnchorConfigSnapshotV1;
  } catch {
    throw new AnchorImmutabilityError(
      'anchor_config_json contains invalid JSON.',
      ANCHOR_ERRORS.SNAPSHOT_INVALID_JSON,
    );
  }

  const recanon = canonicalAnchorConfigJson(parsed);
  const recanonHash = anchorConfigHash(recanon);
  if (recanonHash !== batch.anchor_config_hash) {
    throw new AnchorImmutabilityError(
      'anchor_config_json is not canonical or fields have drifted.',
      ANCHOR_ERRORS.SNAPSHOT_NONCANONICAL,
    );
  }

  return parsed;
}

/**
 * Soft check — returns `{ ok, error? }` instead of throwing.
 * Useful for non-blocking diagnostics or UI display.
 */
export function checkAnchorConfigImmutable(
  batch: BatchWithSnapshot,
): { ok: true; snapshot: AnchorConfigSnapshotV1 } | { ok: false; code: string; message: string } {
  try {
    const snapshot = assertAnchorConfigImmutable(batch);
    return { ok: true, snapshot };
  } catch (e: unknown) {
    if (e instanceof AnchorImmutabilityError) {
      return { ok: false, code: e.code, message: e.message };
    }
    return {
      ok: false,
      code: 'anchor.immutability_failed',
      message: e instanceof Error ? e.message : 'Unknown immutability check failure',
    };
  }
}
