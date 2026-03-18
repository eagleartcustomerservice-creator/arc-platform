/**
 * EFOS Render Snapshot v2 — Sealed Immutability Contract
 *
 * Captures every parameter that affects the final raster bytes.
 * Sealed on first successful decode; verified on retry.
 * Hash mismatch = governance violation → hard fail (no retries).
 */

import { canonicalHash } from './efosCanonicalJson.js';
import type { EfosRipJob, RenderSnapshotV2 } from '../types/efosRip.js';

// ── Error Class ──────────────────────────────────────────────────

/**
 * Thrown when a retry attempt computes a different render snapshot hash
 * than the one sealed on the first run. This is a governance violation
 * indicating environment drift — the worker must NOT retry.
 */
export class RenderImmutabilityError extends Error {
  public readonly code = 'RENDER_IMMUTABILITY_VIOLATION' as const;
  public readonly field: string;
  public readonly expected: string;
  public readonly actual: string;

  constructor(field: string, expected: string, actual: string) {
    super(
      `Render immutability violation: ${field} changed from ${expected} to ${actual}`,
    );
    this.name = 'RenderImmutabilityError';
    this.field = field;
    this.expected = expected;
    this.actual = actual;
  }
}

// ── Snapshot Builders ────────────────────────────────────────────

/**
 * Build a RenderSnapshotV2 from a DB job row.
 * Reads individual columns (NOT job_spec_json which doesn't exist).
 */
export function buildRenderSnapshotV2(
  job: EfosRipJob,
  colorMode: string = 'identity',
): RenderSnapshotV2 {
  return {
    version: '2',
    input_sha256: job.input_sha256,
    job_spec_hash: job.job_spec_hash,
    engine_build_id: job.engine_build_id,
    screening_version: job.screening_version,
    policy_hash: job.policy_hash ?? '',
    preset_hash: job.preset_hash ?? null,
    bundle_hash: job.bundle_hash ?? null,
    dpi_x: job.dpi_x,
    dpi_y: job.dpi_y,
    width_px: job.width_px,
    height_px: job.height_px,
    tile_size: job.tile_size,
    color_mode: colorMode,
  };
}

/**
 * Compute the deterministic SHA-256 hash of a RenderSnapshotV2.
 * Uses canonical JSON (recursively sorted keys).
 */
export function renderSnapshotHash(snapshot: RenderSnapshotV2): string {
  return canonicalHash(snapshot);
}

// ── Seal / Assert ────────────────────────────────────────────────

/**
 * First call: returns `{sealed: true, snapshot, hash}` — caller should
 * persist to DB.
 *
 * Subsequent calls (job already has `render_snapshot_hash`): re-computes
 * the snapshot from current job row and compares. On mismatch, throws
 * `RenderImmutabilityError`. On match, returns `{sealed: false, snapshot, hash}`.
 */
export function sealOrAssertRenderSnapshotImmutable(
  job: EfosRipJob,
  colorMode: string = 'identity',
): { sealed: boolean; snapshot: RenderSnapshotV2; hash: string } {
  const snapshot = buildRenderSnapshotV2(job, colorMode);
  const hash = renderSnapshotHash(snapshot);

  // Already sealed — verify immutability
  if (job.render_snapshot_hash) {
    if (hash !== job.render_snapshot_hash) {
      throw new RenderImmutabilityError(
        'render_snapshot_hash',
        job.render_snapshot_hash,
        hash,
      );
    }
    return { sealed: false, snapshot, hash };
  }

  // First run — seal it
  return { sealed: true, snapshot, hash };
}

// ── Deterministic Seed ───────────────────────────────────────────

/**
 * Derive a stable deterministic seed from the job's identity fields.
 * Used for reproducible dither patterns across retries.
 */
export function deterministicSeedFromJob(job: EfosRipJob): string {
  return canonicalHash({
    input_sha256: job.input_sha256,
    job_spec_hash: job.job_spec_hash,
    engine_build_id: job.engine_build_id,
    screening_version: job.screening_version,
  });
}
