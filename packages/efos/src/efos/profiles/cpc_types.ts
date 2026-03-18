/**
 * EFOS Color Pipeline Config (CPC) — Type Definitions
 *
 * A CPC is the operator-grade abstraction for a complete color pipeline.
 * Instead of assembling profiles + channelset + screening + intent from
 * individual knobs, operators select a single approved CPC that bundles
 * all color-critical parameters into an immutable, hashed, governed object.
 *
 * Design invariant: once created, the functional payload (transform + screening)
 * is immutable. Any functional change = new CPC. Name/description are mutable
 * metadata that don't affect the functional hash (cpc_sha256).
 */

import type { RenderingIntent } from '../cmm/types.js';

// ── CPC Status ──────────────────────────────────────────────────────────────

export type CpcStatus = 'staged' | 'approved' | 'archived';

// ── Transform Block ─────────────────────────────────────────────────────────

/**
 * The color-transform inputs within a CPC.
 *
 * All profile SHA-256 references must resolve to APPROVED profiles
 * at CPC approval time. The channelset must also be APPROVED.
 */
export interface CpcTransformBlock {
  source_profile_sha256: string;
  device_profile_sha256: string;
  device_link_profile_sha256: string | null;

  intent: RenderingIntent;
  black_point_compensation: boolean;
  white_point_adaptation: 'bradford' | 'cat02' | 'none';

  channelset_ref: {
    channelset_id: string;
    channelset_sha256: string;
  };
}

// ── Screening Block ─────────────────────────────────────────────────────────

/**
 * The screening preset reference within a CPC.
 *
 * The preset_sha256 is the canonical hash of the screening params JSON,
 * providing an immutability anchor for the exact screening configuration.
 */
export interface CpcScreeningBlock {
  preset_id: string;
  preset_sha256: string;
  dither_mode: 'error_diffusion' | 'ordered' | 'none';
  params_json: Record<string, unknown>;
}

// ── CPC Functional Payload (hashed portion) ─────────────────────────────────

/**
 * The functional payload of a CPC — the ONLY section that contributes
 * to cpc_sha256.
 *
 * This is hashed with deepCanonicalStringify → sha256 to produce the
 * immutability anchor. Name, description, approval metadata, and
 * timestamps are excluded from the hash.
 */
export interface CpcFunctionalPayloadV1 {
  schema_version: 1;
  transform: CpcTransformBlock;
  screening: CpcScreeningBlock;
  transport_profile_id: string | null;
}

// ── Full CPC Object ─────────────────────────────────────────────────────────

/**
 * Complete Color Pipeline Config v1.
 *
 * This is the full object stored in the registry + returned by API.
 * The cpc_sha256 is derived from CpcFunctionalPayloadV1 only.
 */
export interface ColorPipelineConfigV1 {
  schema_version: 1;

  cpc_id: string;
  name: string;
  description: string | null;

  status: CpcStatus;

  transform: CpcTransformBlock;
  screening: CpcScreeningBlock;
  transport_profile_id: string | null;

  cpc_sha256: string;

  created_at: string;
  updated_at: string;

  approved_at: string | null;
  approved_by: string | null;
  approval_note: string | null;
  approval_attestation_id: string | null;
}

// ── CPC Approval Event ──────────────────────────────────────────────────────

/**
 * Canonical CPC approval event — hashed and optionally attested.
 */
export interface CpcApprovalEventV1 {
  schema_version: 1;
  event_type: 'cpc_approved';

  cpc_id: string;
  cpc_sha256: string;

  approved_at: string;
  approved_by: string;
  note: string | null;

  /** Resolved dependency identities for forensic insurance */
  deps: {
    source_profile_sha256: string;
    device_profile_sha256: string;
    device_link_profile_sha256: string | null;

    channelset_id: string;
    channelset_sha256: string;

    screening_preset_id: string;
    screening_preset_sha256: string;
  };
}

// ── CPC Error Codes ─────────────────────────────────────────────────────────

export type CpcErrorCode =
  | 'color.cpc_not_found'
  | 'color.cpc_not_approved'
  | 'color.cpc_approval_missing'
  | 'color.cpc_already_approved'
  | 'color.cpc_archived'
  | 'color.cpc_duplicate_sha'
  | 'color.cpc_dep_not_approved'
  | 'color.channelset_not_found'
  | 'color.channelset_not_active';

export class CpcError extends Error {
  readonly code: CpcErrorCode;

  constructor(code: CpcErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'CpcError';
    this.code = code;
  }
}
