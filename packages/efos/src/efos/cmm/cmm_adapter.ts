/**
 * CMM Adapter — stable interface for ICC color transforms
 *
 * Decouples the RIP pipeline from the underlying color management engine.
 * The lcms2 native adapter and the mock adapter both implement CmmAdapter.
 *
 * Usage lifecycle (per job):
 *   1. adapter.createTransform(spec)  → session      (expensive — once per job)
 *   2. adapter.convertStrip(...)       → void         (cheap — once per strip)
 *      ... repeat for all strips ...
 *   3. adapter.freeTransform(session)                 (release native resources)
 */

import type { ChannelKey, ChannelSetV1 } from '../rip/channelset_types.js';

// ── Transform spec ────────────────────────────────────────────────────────────

export type CmmIntent =
  | 'perceptual'
  | 'relative_colorimetric'
  | 'absolute_colorimetric'
  | 'saturation';

export type CmmAdaptation = 'bradford' | 'cat02' | 'none';

/**
 * Everything needed to build one ICC transform session.
 *
 * Profile bytes are passed directly — the adapter loads them from the
 * EFOS artifact store before calling createTransform.
 *
 * The `channelset_sha256` is included in the `transform_sha256` computation
 * so that ChannelSet changes automatically invalidate the transform cache.
 */
export interface CmmTransformSpec {
  /** SHA-256 of the source ICC profile bytes (for hash + logging) */
  srcProfileSha256:  string;
  /** Source ICC profile bytes (e.g. sRGB.icc) */
  srcProfileBytes:   Uint8Array;

  /** SHA-256 of the destination device ICC profile bytes */
  dstProfileSha256:  string;
  /** Destination device ICC profile bytes */
  dstProfileBytes:   Uint8Array;

  /** Optional device-link profile SHA-256 */
  deviceLinkSha256?: string;
  /** Optional device-link profile bytes */
  deviceLinkBytes?:  Uint8Array;

  intent:                  CmmIntent;
  blackPointCompensation:  boolean;
  adaptation:              CmmAdaptation;

  /**
   * The ChannelSet governing device-space channel ordering.
   * The adapter validates that the destination profile's channel count
   * matches channelset.ordered_channels.length (enabled channels only if
   * relevant — but for ICC transforms all channels are in the profile).
   */
  channelset:         ChannelSetV1;
  channelset_sha256:  string;
}

// ── Transform session ─────────────────────────────────────────────────────────

/**
 * A live transform session.  Opaque to callers — treat as a handle.
 *
 * Adapters add their own internal fields (e.g. native handle, mock state).
 * Callers only interact with the public fields below.
 */
export interface CmmTransformSession {
  /** Unique session id (uuid) — used to key the buffer pool */
  session_id: string;

  /**
   * SHA-256 of all transform parameters:
   *   sha256(canonical({ src_sha, dst_sha, link_sha, intent, bpc, adaptation, channelset_sha }))
   *
   * Immutability anchor — any spec change produces a different hash.
   * Storing this in the job row enables drift detection on retry.
   */
  transform_sha256: string;

  /**
   * Ordered channel keys for the output planes.
   * Derived from channelset.ordered_channels.
   * Index 0 → outPlanesF32[0], etc.
   */
  channel_keys: ChannelKey[];

  /** Total number of output channels = channel_keys.length */
  out_channels: number;
}

// ── Strip args ────────────────────────────────────────────────────────────────

export interface CmmConvertStripArgs {
  session:      CmmTransformSession;
  w:            number;        // strip width (px)
  hPx:          number;        // strip height (px)
  rgbF32:       Float32Array;  // interleaved RGB float32 [0..1]; len >= w*hPx*3
  outPlanesF32: Float32Array[]; // N pre-allocated planes; each len >= w*hPx
}

// ── Adapter interface ─────────────────────────────────────────────────────────

export interface CmmAdapter {
  /**
   * Build a reusable ICC color transform from the given spec.
   *
   * This is expensive (opens profiles, builds LUTs).
   * Call once per job; reuse the session across all strip calls.
   *
   * @throws CmmError with code ∈ {
   *   'cmm.profile_invalid', 'cmm.transform_build_failed',
   *   'cmm.channel_count_mismatch'
   * }
   */
  createTransform(spec: CmmTransformSpec): CmmTransformSession;

  /**
   * Convert a strip of interleaved RGB float32 pixels into N device-space
   * channel planes.
   *
   * Writes results into `args.outPlanesF32` in-place — no allocation.
   * Caller is responsible for pre-allocating and reusing the plane buffers.
   *
   * @throws CmmError with code ∈ {
   *   'cmm.convert_failed', 'cmm.channel_count_mismatch',
   *   'cmm.handle_invalid', 'cmm.buffer_size_mismatch'
   * }
   */
  convertStrip(args: CmmConvertStripArgs): void;

  /**
   * Free all native/mock resources for this session.
   * Safe to call multiple times.
   */
  freeTransform(session: CmmTransformSession): void;
}

// ── Structured error ──────────────────────────────────────────────────────────

export type CmmErrorCode =
  | 'cmm.profile_invalid'
  | 'cmm.transform_build_failed'
  | 'cmm.convert_failed'
  | 'cmm.channel_count_mismatch'
  | 'cmm.handle_invalid'
  | 'cmm.buffer_size_mismatch'
  | 'cmm.unknown';

/** Error thrown by CmmAdapter implementations */
export class CmmError extends Error {
  readonly code: CmmErrorCode;

  constructor(code: CmmErrorCode, message: string) {
    super(message);
    this.name = 'CmmError';
    this.code = code;
  }

  /** Wrap an unknown error from native code (which has a .code string field) */
  static fromNative(e: unknown): CmmError {
    if (e instanceof CmmError) return e;
    const err = e as any;
    const code: CmmErrorCode =
      typeof err?.code === 'string' && err.code.startsWith('cmm.')
        ? (err.code as CmmErrorCode)
        : 'cmm.unknown';
    return new CmmError(code, String(err?.message ?? err));
  }
}
