/**
 * Anchor Integrity Status — Structured badge-ready check
 *
 * Wraps the immutability gate into a structured status object
 * suitable for API responses and UI badge rendering.
 *
 * Usage:
 *   const status = getAnchorIntegrityStatus(batch);
 *   // status.ok → green badge "IMMUTABILITY OK"
 *   // !status.ok → red badge "IMMUTABILITY FAIL" + error_code + error_message
 */

import {
  checkAnchorConfigImmutable,
  type BatchWithSnapshot,
} from './immutabilityGate.js';

// ── Types ──────────────────────────────────────────────────────

export interface AnchorIntegrityStatus {
  ok: boolean;
  error_code: string | null;
  error_message: string | null;
}

// ── Status check ──────────────────────────────────────────────

/**
 * Compute the anchor config integrity status for a batch.
 *
 * If the batch has no snapshot (legacy), returns ok=true (no gate to enforce).
 * If the batch has a snapshot, validates it via the three-layer immutability gate.
 *
 * @returns Structured status for API responses and UI badges
 */
export function getAnchorIntegrityStatus(
  batch: BatchWithSnapshot,
): AnchorIntegrityStatus {
  // Legacy batches without snapshots are not subject to the gate
  if (!batch.anchor_config_json && !batch.anchor_config_hash) {
    return { ok: true, error_code: null, error_message: null };
  }

  const result = checkAnchorConfigImmutable(batch);

  if (result.ok) {
    return { ok: true, error_code: null, error_message: null };
  }

  return {
    ok: false,
    error_code: result.code,
    error_message: result.message,
  };
}
