/**
 * EFOS Color Transform Spec — Builder + Integrity
 *
 * A TransformSpec v1 is the single immutable, versioned, hashed source of
 * truth for a color transform plan.  Every deterministic field is included
 * in the canonical hash — if ANY field changes, the hash changes and a new
 * spec must be created.
 *
 * Canonical form: sorted keys, no trailing whitespace, UTF-8.
 * Hash: SHA-256 of canonical JSON.
 */

import { createHash } from 'node:crypto';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface TransformSpecParams {
  label: string;
  version?: number;

  // Profile identity
  source_profile_sha256: string;
  dest_profile_sha256: string;

  // Transform parameters (all deterministic)
  intent: 'perceptual' | 'relative_colorimetric' | 'absolute_colorimetric' | 'saturation';
  bpc: boolean;
  adaptation: string;       // e.g. 'Bradford'
  cmm_engine: string;       // e.g. 'littlecms_v2'
  cmm_engine_version: string;

  // Screening / dithering
  dither_mode: 'none' | 'ordered' | 'error_diffusion' | 'stochastic';
  dither_seed: number | null;
  /** Structured screening parameters (v1). Included in canonical hash. */
  screening_params?: Record<string, unknown> | null;

  // Ink limiting
  ink_limit_mode: 'none' | 'standard' | 'aggressive' | 'custom';
  ink_limit_params?: Record<string, unknown> | null;

  // Output
  render_resolution_dpi: number;
  dot_pattern: string;
}

/** The canonical form that is hashed. Only deterministic fields, sorted keys. */
export interface TransformSpecCanonical {
  version: number;
  source_profile_sha256: string;
  dest_profile_sha256: string;
  intent: string;
  bpc: boolean;
  adaptation: string;
  cmm_engine: string;
  cmm_engine_version: string;
  dither_mode: string;
  dither_seed: number | null;
  screening_params: Record<string, unknown> | null;
  ink_limit_mode: string;
  ink_limit_params: Record<string, unknown> | null;
  render_resolution_dpi: number;
  dot_pattern: string;
}

export interface TransformSpecBuilt {
  /** Canonical JSON string (used for hashing) */
  canonical_json: string;
  /** SHA-256 hex of canonical_json */
  spec_hash: string;
  /** The canonical object (for storage + display) */
  canonical: TransformSpecCanonical;
}

// ── Builder ───────────────────────────────────────────────────────────────────

/**
 * Build a TransformSpec canonical representation and compute its hash.
 *
 * The hash covers ONLY the deterministic transform parameters — not the
 * label, created_by, timestamps, or DB IDs.
 */
export function buildTransformSpec(params: TransformSpecParams): TransformSpecBuilt {
  const canonical: TransformSpecCanonical = {
    version:                 params.version ?? 1,
    source_profile_sha256:   params.source_profile_sha256,
    dest_profile_sha256:     params.dest_profile_sha256,
    intent:                  params.intent,
    bpc:                     params.bpc,
    adaptation:              params.adaptation,
    cmm_engine:              params.cmm_engine,
    cmm_engine_version:      params.cmm_engine_version,
    dither_mode:             params.dither_mode,
    dither_seed:             params.dither_seed ?? null,
    screening_params:        params.screening_params ?? null,
    ink_limit_mode:          params.ink_limit_mode,
    ink_limit_params:        params.ink_limit_params ?? null,
    render_resolution_dpi:   params.render_resolution_dpi,
    dot_pattern:             params.dot_pattern,
  };

  const canonical_json = canonicalJsonStringify(canonical);
  const spec_hash = sha256Hex(canonical_json);

  return { canonical_json, spec_hash, canonical };
}

/**
 * Verify that a stored spec_hash matches the re-derived hash from its fields.
 * Returns { ok, recomputed_hash, stored_hash }.
 */
export function verifyTransformSpecHash(
  stored: {
    spec_hash: string;
    version: number;
    source_profile_sha256: string;
    dest_profile_sha256: string;
    intent: string;
    bpc: boolean | number;
    adaptation: string;
    cmm_engine: string;
    cmm_engine_version: string;
    dither_mode: string;
    dither_seed: number | null;
    screening_params_json?: string | null;
    ink_limit_mode: string;
    ink_limit_params_json?: string | null;
    render_resolution_dpi: number;
    dot_pattern: string;
  },
): { ok: boolean; recomputed_hash: string; stored_hash: string } {
  const params: TransformSpecParams = {
    label: '',    // not included in canonical
    version: stored.version,
    source_profile_sha256: stored.source_profile_sha256,
    dest_profile_sha256: stored.dest_profile_sha256,
    intent: stored.intent as TransformSpecParams['intent'],
    bpc: Boolean(stored.bpc),
    adaptation: stored.adaptation,
    cmm_engine: stored.cmm_engine,
    cmm_engine_version: stored.cmm_engine_version,
    dither_mode: stored.dither_mode as TransformSpecParams['dither_mode'],
    dither_seed: stored.dither_seed,
    screening_params: stored.screening_params_json
      ? (() => { try { return JSON.parse(stored.screening_params_json!); } catch { return null; } })()
      : null,
    ink_limit_mode: stored.ink_limit_mode as TransformSpecParams['ink_limit_mode'],
    ink_limit_params: stored.ink_limit_params_json
      ? (() => { try { return JSON.parse(stored.ink_limit_params_json!); } catch { return null; } })()
      : null,
    render_resolution_dpi: stored.render_resolution_dpi,
    dot_pattern: stored.dot_pattern,
  };

  const { spec_hash: recomputed_hash } = buildTransformSpec(params);
  return {
    ok: recomputed_hash === stored.spec_hash,
    recomputed_hash,
    stored_hash: stored.spec_hash,
  };
}

/**
 * Build the printable color manifest fragment for a specific job execution.
 * Returns a deterministic JSON blob suitable for hashing + attestation.
 */
export function buildColorManifest(params: {
  job_id: string;
  spec_id: string;
  spec_hash: string;
  source_profile_sha256: string;
  dest_profile_sha256: string;
  intent: string;
  bpc: boolean;
  cmm_engine: string;
  cmm_engine_version: string;
  screening_seed: number | null;
  policy_id: string | null;
  policy_hash: string | null;
  render_resolution_dpi: number;
  executed_at: string;
}): { manifest_json: string; manifest_sha256: string } {
  const manifest = {
    schema: 'efos.color_manifest.v1',
    job_id: params.job_id,
    transform_spec_id: params.spec_id,
    transform_spec_hash: params.spec_hash,
    source_profile_sha256: params.source_profile_sha256,
    dest_profile_sha256: params.dest_profile_sha256,
    intent: params.intent,
    bpc: params.bpc,
    cmm_engine: params.cmm_engine,
    cmm_engine_version: params.cmm_engine_version,
    screening_seed: params.screening_seed,
    policy_id: params.policy_id,
    policy_hash: params.policy_hash,
    render_resolution_dpi: params.render_resolution_dpi,
    executed_at: params.executed_at,
  };
  const manifest_json = canonicalJsonStringify(manifest);
  const manifest_sha256 = sha256Hex(manifest_json);
  return { manifest_json, manifest_sha256 };
}

// ── Internal helpers ──────────────────────────────────────────────────────────

function sha256Hex(s: string): string {
  return createHash('sha256').update(s, 'utf8').digest('hex');
}

/** Deterministic JSON: deep-sorted keys, no extra whitespace. */
function canonicalJsonStringify(obj: unknown): string {
  return JSON.stringify(sortDeep(obj));
}

function sortDeep(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(sortDeep);
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value as object).sort()) {
    sorted[key] = sortDeep((value as Record<string, unknown>)[key]);
  }
  return sorted;
}
