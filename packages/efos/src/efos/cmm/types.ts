/**
 * EFOS CMM Types — ICC Transform Specification & Core Types
 *
 * Defines the immutable contract for ICC-based colour transforms:
 *
 *   IccProfileRef      — locates a profile by registry ID + SHA-256
 *   RenderingIntent    — ICC rendering intent enum
 *   CmmEngine          — which CMM engine backs the transform
 *   IccTransformSpecV1 — full transform spec (source + device profiles,
 *                         intent, BPC, channelset ref) with a canonical
 *                         SHA-256 hash for job snapshot anchoring
 *   CmmErrorCode       — typed error codes for CMM operations
 *
 * The spec's sha256 is computed from `canonicalStringify(spec)` and is
 * stored in the job snapshot so that any profile or intent change is
 * detectable forensically.
 */

import type { ChannelKey } from '../rip/channelset_types.js';

// ── ICC Profile Reference ────────────────────────────────────────────────────

/**
 * Locates an ICC profile in the EFOS ICC registry (efos_icc_profiles table).
 *
 * The sha256 is the hex digest of the raw ICC file bytes — the immutability
 * anchor. The profile_id is the registry primary key for human lookup.
 */
export interface IccProfileRef {
  /** Primary key in efos_icc_profiles, e.g. "icc_<uuid>" */
  profile_id: string;

  /** SHA-256 hex digest of the raw ICC profile bytes */
  sha256: string;

  /** Human-readable description, e.g. "sRGB IEC61966-2.1" */
  description?: string;
}

// ── Rendering Intent ─────────────────────────────────────────────────────────

/**
 * ICC rendering intents.
 *
 * Perceptual and relative_colorimetric are the most common for
 * fine-art reproduction. Saturation is rarely used outside proofing.
 */
export type RenderingIntent =
  | 'perceptual'
  | 'relative_colorimetric'
  | 'saturation'
  | 'absolute_colorimetric';

// ── CMM Engine ───────────────────────────────────────────────────────────────

/**
 * Which colour management module backs the transform.
 *
 * - 'lcms2'           — Little CMS 2.x (N-API binding)
 * - 'mock_placeholder' — uses separation_stub_placeholder (no ICC)
 * - string fallback    — future engines (e.g. 'argyll', 'apple_colorsync')
 */
export type CmmEngine =
  | 'lcms2'
  | 'mock_placeholder'
  | string;

// ── ICC Transform Spec V1 ───────────────────────────────────────────────────

/**
 * Immutable specification for an ICC-based colour transform.
 *
 * This is the "what" — it declares which profiles, intent, and device
 * channel set to use. The "how" (CMM session, caching, strip streaming)
 * is handled by CmmAdapter.
 *
 * The canonical sha256 of this spec is persisted in the job snapshot so
 * that any profile or intent change produces a new hash.
 */
export interface IccTransformSpecV1 {
  schema_version: 1;

  /**
   * Source (input) ICC profile.
   * Typically the image's embedded profile or a working-space profile
   * (e.g. sRGB, AdobeRGB, ProPhoto).
   */
  source_profile: IccProfileRef;

  /**
   * Device (output) ICC profile.
   * The printer/media combination profile from the EFOS ICC registry.
   */
  device_profile: IccProfileRef;

  /** ICC rendering intent for the source → device transform */
  rendering_intent: RenderingIntent;

  /**
   * Black point compensation (ICC standard).
   * When true, the source black point is mapped to the device black point
   * to preserve shadow detail. Almost always true for fine-art output.
   */
  black_point_compensation: boolean;

  /**
   * Reference to the ChannelSetV1 that defines the device's ink line-up.
   * The channelset_sha256 anchors which channels the CMM must produce.
   */
  channelset_id: string;
  channelset_sha256: string;

  /** Which CMM engine will execute this transform */
  cmm_engine: CmmEngine;
}

// ── Color Transform Inputs V1 ────────────────────────────────────────────────

/**
 * Server-authoritative CMM transform snapshot stored in efos_print_jobs.
 *
 * This struct is:
 *   1. Built server-side at job creation from validated DB rows
 *      (never from raw client input).
 *   2. Stored as `color_transform_inputs_json` in efos_print_jobs.
 *   3. Hashed with deepCanonicalStringify → `transform_spec_sha256`
 *      (the worker transform-cache key and immutability anchor).
 *   4. Revalidated on every strip-process call: the worker re-derives
 *      the sha256 from the stored JSON and asserts it matches the stored
 *      `transform_spec_sha256`; mismatch → incident + abort.
 *
 * `out_channels` and `channel_keys` are derived from the ChannelSet row
 * at job-creation time and are NEVER accepted from the client.
 */
export interface ColorTransformInputsV1 {
  schema_version: 1;

  /** SHA-256 of the source (input) ICC profile bytes */
  source_profile_sha256: string;

  /** SHA-256 of the device (output) ICC profile bytes */
  device_profile_sha256: string;

  /** SHA-256 of the optional device-link ICC profile, or null */
  device_link_profile_sha256: string | null;

  /** ICC rendering intent (full name form) */
  intent: RenderingIntent;

  black_point_compensation: boolean;

  white_point_adaptation: 'bradford' | 'cat02' | 'none';

  /**
   * ChannelSet reference — immutability + governance anchor.
   * The sha256 pins the exact channelset revision used for this job.
   * The approval fields snapshot who approved the channelset and when,
   * providing the same audit-grade traceability as ICC profile approvals.
   * Workers MUST use channel_keys from snapshot, never from DB at runtime.
   */
  channelset_ref: {
    channelset_id:           string;
    channelset_sha256:       string;
    /** ISO-8601 timestamp of channelset approval (from efos_channelsets.approved_at) */
    approved_at:             string;
    /** admin person_id who approved the channelset */
    approved_by:             string;
    /** attestation id if attestation service was available, else null */
    approval_attestation_id: string | null;
  };

  /**
   * Number of output ink channels — derived from
   * channelset.ordered_channels.length, never client-supplied.
   */
  out_channels: number;

  /**
   * Ordered ink channel identifiers — derived from
   * channelset.ordered_channels, never client-supplied.
   */
  channel_keys: string[];

  /**
   * CPC binding — present when job was created via the CPC expansion path
   * (POST /efos/color/pipelines/:id/jobs). Null/absent on legacy jobs.
   *
   * The worker verifies cpc_ref.cpc_sha256 against the job row's stored
   * cpc_sha256 column on every strip-process call. Mismatch → incident+abort.
   *
   * screening_preset_sha256 is also re-verified against the CPC JSON screening
   * block so that any tampering with dither params is detectable at runtime.
   *
   * Optional: legacy jobs built via the raw TransformSpec path omit this field.
   */
  cpc_ref?: {
    cpc_id:                  string;
    cpc_sha256:              string;
    /** ISO-8601 timestamp of CPC approval */
    approved_at:             string;
    /** admin person_id who approved the CPC */
    approved_by:             string;
    /** attestation id if available, else null */
    approval_attestation_id: string | null;
    /** sha256 of the canonical CPC screening block (dither_mode + params_json) */
    screening_preset_sha256: string;
  } | null;

  /**
   * Calibration binding — present when the CPC referenced an approved
   * CalibrationState.  Pins the exact cal_sha256 at job creation so the
   * worker can verify immutability on every strip call.
   *
   * If EFOS_REQUIRE_CALIBRATION=true and this field is null, the worker
   * rejects the job with a calibration.required incident.
   */
  calibration_ref?: {
    cal_id:                  string;
    cal_sha256:              string;
    /** ISO-8601 timestamp of calibration approval */
    approved_at:             string;
    /** admin person_id who approved the calibration */
    approved_by:             string;
    /** attestation id if available, else null */
    approval_attestation_id: string | null;
    printer_id:              string;
    media_id:                string;
  } | null;
}

// ── CMM Error Codes ──────────────────────────────────────────────────────────
/**
 * Typed error codes for CMM operations.
 *
 * Consumers can switch on these codes for retry logic, alerting,
 * and structured error reporting in strip events.
 */
export type CmmErrorCode =
  | 'PROFILE_NOT_FOUND'          // ICC profile not in registry
  | 'PROFILE_CORRUPTED'          // ICC profile fails validation
  | 'PROFILE_COLORSPACE_MISMATCH' // profile colorspace doesn't match expected
  | 'TRANSFORM_BUILD_FAILED'     // CMM could not create the transform
  | 'CONVERT_STRIP_FAILED'       // per-strip conversion error
  | 'SESSION_NOT_OPEN'           // operation on a closed session
  | 'SESSION_ALREADY_OPEN'       // double-open guard
  | 'CHANNELSET_MISMATCH'        // output channels don't match channelset
  | 'PROOFING_HOOK_FAILED'       // proofing callback threw
  | 'ENGINE_NOT_AVAILABLE'       // requested CMM engine not installed
  | 'UNKNOWN';                   // catch-all

/**
 * Structured CMM error with typed code.
 */
export class CmmError extends Error {
  readonly code: CmmErrorCode;

  constructor(code: CmmErrorCode, message: string) {
    super(message);
    this.name = 'CmmError';
    this.code = code;
  }
}

// ── Separation Result (CMM output) ──────────────────────────────────────────

/**
 * Per-channel output plane from a CMM strip conversion.
 *
 * Mirrors SeparatedPlane from separation_contract.ts but is owned by the
 * CMM module to avoid a circular dependency.
 */
export interface CmmOutputPlane {
  key: ChannelKey;
  data: Float32Array;  // length = w * h, values in [0, 1]
}

/**
 * Result of converting a single RGB strip through the CMM.
 */
export interface CmmStripResult {
  /** One float plane per channel in channelset.ordered_channels order */
  planes: CmmOutputPlane[];

  /** Per-channel min/max/mean for diagnostics */
  stats: Record<ChannelKey, { min: number; max: number; mean: number }>;

  /** Wall-clock time for the CMM conversion in milliseconds */
  t_convert_ms: number;

  /** Separation method tag for audit trail */
  method: string;
}

// ── Color Pipeline Config (CPC) Types ───────────────────────────────────────

/**
 * The functional payload section of a CPC — the part that is hashed
 * into cpc_sha256.  Any change to these fields = new CPC.
 *
 * Mutable fields (name, description, approval metadata) are excluded
 * so that renaming a CPC does NOT change its hash.
 */
export interface CpcFunctionalPayloadV1 {
  schema_version: 1;

  transform: {
    source_profile_sha256:         string;
    device_profile_sha256:         string;
    device_link_profile_sha256:    string | null;
    intent:                        RenderingIntent;
    black_point_compensation:      boolean;
    white_point_adaptation:        'bradford' | 'cat02' | 'none';
    channelset_ref: {
      channelset_id:   string;
      channelset_sha256: string;
    };
  };

  screening: {
    preset_id:    string;      // sp_<uuid> — server-generated at create time
    preset_sha256: string;     // sha256(deepCanonical({dither_mode, params_json}))
    dither_mode:  'error_diffusion' | 'ordered' | 'none';
    params_json:  Record<string, unknown>;
  };

  transport_profile_id: string | null;

  /**
   * Optional calibration binding.
   * When set, this CPC is tied to a specific approved CalibrationState.
   * Included in the hash so changing the calibration reference = new CPC.
   * When null, the CPC carries no calibration — policy controls whether
   * job creation is allowed without one.
   */
  calibration: {
    cal_id:     string;
    cal_sha256: string;
  } | null;
}

/**
 * Full ColorPipelineConfigV1 — the operator-facing abstraction that bundles
 * ICC profiles + ChannelSet + screening preset into a single approved entity.
 *
 * Operators select a single CPC when creating jobs, not a pile of knobs.
 * The functional payload (transform + screening) is immutable once created;
 * only name/description/approval metadata may change.
 */
export interface ColorPipelineConfigV1 {
  schema_version: 1;

  cpc_id:      string;    // cpc_<uuid>
  name:        string;
  description: string | null;

  status: 'staged' | 'approved' | 'archived';

  // Functional payload (immutable — hashed into cpc_sha256)
  transform: CpcFunctionalPayloadV1['transform'];
  screening: CpcFunctionalPayloadV1['screening'];
  transport_profile_id: string | null;
  calibration: CpcFunctionalPayloadV1['calibration'];

  // Canonical hash of functional payload
  cpc_sha256: string;

  created_at:  string;
  updated_at:  string;

  approved_at:             string | null;
  approved_by:             string | null;
  approval_note:           string | null;
  approval_attestation_id: string | null;
}

/**
 * Canonical CPC approval event — hashed and stored in efos_cpc_approvals.
 * Use deepCanonicalStringify for stable serialization.
 */
export interface CpcApprovalEventV1 {
  schema_version: 1;
  event_type:     'cpc_approved';

  cpc_id:     string;
  cpc_sha256: string;

  approved_at: string;
  approved_by: string;
  note:        string | null;

  // Resolved dependency identities (forensic insurance)
  deps: {
    source_profile_sha256:         string;
    device_profile_sha256:         string;
    device_link_profile_sha256:    string | null;

    channelset_id:          string;
    channelset_sha256:      string;

    screening_preset_id:    string;
    screening_preset_sha256: string;

    /** Calibration binding at approval time (null if CPC has no calibration) */
    cal_id:     string | null;
    cal_sha256: string | null;
  };
}

// ── Calibration State Types ──────────────────────────────────────────────────

/**
 * The canonical functional payload section of a CalibrationState.
 * This is the ONLY input to sha256(deepCanonicalStringify(payload)) = cal_sha256.
 *
 * Excluded from hash: created_at, updated_at, status, approval metadata.
 * Any change to linearization curves, ink limits, media settings, or bindings
 * produces a new cal_sha256 → new CalibrationState.
 */
export interface CalibrationFunctionalPayloadV1 {
  schema_version: 1;

  printer_id:     string;
  media_id:       string;
  printer_family: string;   // e.g. epson_p95xx
  ink_set:        string;   // e.g. pro12

  channelset_ref: {
    channelset_id:     string;
    channelset_sha256: string;
  };
  channel_keys: string[];   // derived from channelset at creation time
  out_channels: number;

  linearization: {
    method: 'curves_v1';
    /** Per-channel monotonic tone curves — input 0..1 → output 0..1 */
    curves: Array<{
      channel_key: string;
      points:      Array<[number, number]>;
    }>;
  };

  ink_limits: {
    method: 'tac_v1';
    /** Per-channel maximum ink amount (0..1) */
    per_channel_max: Record<string, number>;
    /** Total area coverage maximum (0..N channels), null = unconstrained */
    total_ink_max?:  number | null;
  };

  media_settings: {
    resolution_dpi: number;      // e.g. 600, 1200
    bidirectional:  boolean;
    feed_adjust?:   number | null;
    platen_gap?:    string | null;
  };

  /** Optional: ICC device profile this calibration targets */
  device_profile_sha256?: string | null;

  /** Optional determinism seed for reproducibility */
  seed?: string | null;
}

/**
 * Full CalibrationStateV1 — the complete stored object including
 * evidence references and approval metadata.
 *
 * Stored as cal_json in efos_calibration_states.
 */
export interface CalibrationStateV1 {
  schema_version: 1;
  status: 'staged' | 'approved' | 'archived';

  cal_id:     string;   // cal_<uuid>
  cal_sha256: string;   // sha256(deepCanonical(functional))

  functional: CalibrationFunctionalPayloadV1;

  evidence: {
    measured_at:            string;   // ISO-8601
    measurement_device:     string | null;
    measurement_conditions: Record<string, unknown> | null;
    artifacts: Array<{
      artifact_id: string;
      role:        string;
      sha256:      string;
      size_bytes:  number;
      label?:      string | null;
    }>;
  };

  created_at:  string;
  updated_at:  string;

  approved_at?:             string | null;
  approved_by?:             string | null;
  approval_attestation_id?: string | null;
  approval_note?:           string | null;
}

/**
 * Canonical calibration approval event — hashed for tamper-evidence,
 * written to efos_calibration_approvals and the ops ledger.
 */
export interface CalibrationApprovalEventV1 {
  schema_version: 1;
  event_type:     'calibration_approved';

  cal_id:     string;
  cal_sha256: string;

  approved_at: string;
  approved_by: string;
  note:        string | null;

  deps: {
    printer_id:            string;
    media_id:              string;
    printer_family:        string;
    ink_set:               string;
    channelset_id:         string;
    channelset_sha256:     string;
    device_profile_sha256: string | null;
  };
}