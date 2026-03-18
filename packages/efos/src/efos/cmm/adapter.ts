/**
 * EFOS CMM Adapter — Pluggable Colour Management Module Interface
 *
 * Defines the session-based lifecycle for ICC colour transforms:
 *
 *   1. openSession()    — allocate CMM resources, load profiles
 *   2. buildTransform()  — compile the ICC transform graph from a spec
 *   3. convertStrip()    — stream RGB strips → device-plane strips
 *   4. closeSession()    — release all CMM resources
 *
 * This is the "how" — the adapter hides engine-specific details
 * (LCMS2 N-API binding, Apple ColorSync, Argyll, etc.) behind a
 * uniform async interface.
 *
 * Implementations:
 *   - MockCmmAdapter  (mock_adapter.ts) — wraps separation_stub_placeholder
 *   - LcmsCmmAdapter  (future)          — wraps LCMS2 via N-API
 */

import type { ChannelKey, ChannelSetV1 } from '../rip/channelset_types.js';
import type {
  CmmEngine,
  CmmOutputPlane,
  CmmStripResult,
  IccTransformSpecV1,
} from './types.js';

// ── Session & Transform handles ─────────────────────────────────────────────

/**
 * Opaque handle to an open CMM session.
 *
 * Implementations store engine-specific state here (e.g. LCMS context
 * pointer, loaded profile handles, allocated memory pools).
 */
export interface CmmSession {
  /** Unique session identifier for logging */
  session_id: string;

  /** Which CMM engine backs this session */
  engine: CmmEngine;

  /** Whether the session is currently open */
  is_open: boolean;
}

/**
 * Opaque handle to a compiled ICC transform within a session.
 *
 * The transform is built from an IccTransformSpecV1 and can be reused
 * across multiple strips in the same job.
 */
export interface CmmTransformHandle {
  /** Back-reference to the owning session */
  session_id: string;

  /** SHA-256 of the IccTransformSpecV1 that built this transform */
  spec_sha256: string;

  /** The channelset this transform produces output for */
  channelset: ChannelSetV1;

  /** Output channel count (= channelset.ordered_channels.length) */
  output_channels: number;
}

// ── Strip I/O types ─────────────────────────────────────────────────────────

/**
 * Input to convertStrip(): an RGB float buffer representing one
 * tile/strip from the decoded image.
 */
export interface ConvertStripInputRGB {
  /** Strip pixel dimensions */
  w: number;
  h: number;

  /**
   * Interleaved RGB float values in [0, 1].
   * Layout: [R₀,G₀,B₀, R₁,G₁,B₁, …]  length = w * h * 3
   */
  rgb: Float32Array;

  /** Strip index within the job (for diagnostics / seed derivation) */
  strip_index: number;
}

/**
 * Output from convertStrip(): device-space channel planes ready
 * for per-channel screening.
 */
export interface ConvertStripOutputPlanes {
  /** One float plane per channel in channelset.ordered_channels order */
  planes: CmmOutputPlane[];

  /** Per-channel min/max/mean statistics */
  stats: Record<ChannelKey, { min: number; max: number; mean: number }>;

  /** Wall-clock time for the CMM conversion in milliseconds */
  t_convert_ms: number;

  /** Separation method tag for audit trail */
  method: string;
}

// ── CmmAdapter interface ────────────────────────────────────────────────────

/**
 * The pluggable CMM adapter interface.
 *
 * All methods are async to support both synchronous engines (mock,
 * LCMS in-process) and future async engines (worker threads, WASM).
 *
 * Usage pattern:
 * ```ts
 * const adapter = new MockCmmAdapter();  // or LcmsCmmAdapter
 * const session = await adapter.openSession();
 * const handle  = await adapter.buildTransform(session, spec);
 *
 * for (const strip of strips) {
 *   const result = await adapter.convertStrip(handle, strip);
 *   // feed result.planes to per-channel screening
 * }
 *
 * await adapter.closeSession(session);
 * ```
 */
export interface CmmAdapter {
  /** Human-readable engine name for logging */
  readonly engineName: CmmEngine;

  /**
   * Open a new CMM session — allocate engine resources.
   *
   * Call closeSession() when done to release resources. Failing to close
   * will leak native memory in LCMS-backed implementations.
   */
  openSession(): Promise<CmmSession>;

  /**
   * Build (compile) an ICC transform from a spec within an open session.
   *
   * The transform handle can be reused across all strips in the same job.
   * Building a transform loads profiles from the registry, validates
   * colorspaces, and compiles the CLUT pipeline.
   *
   * Throws CmmError('SESSION_NOT_OPEN') if session.is_open is false.
   * Throws CmmError('PROFILE_NOT_FOUND') if a profile isn't in registry.
   * Throws CmmError('TRANSFORM_BUILD_FAILED') on CMM compilation error.
   */
  buildTransform(
    session: CmmSession,
    spec: IccTransformSpecV1,
  ): Promise<CmmTransformHandle>;

  /**
   * Convert a single RGB strip to device-space channel planes.
   *
   * The output planes are in channelset.ordered_channels order and
   * contain float values in [0, 1] suitable for per-channel screening.
   *
   * Throws CmmError('CONVERT_STRIP_FAILED') on per-strip error.
   */
  convertStrip(
    handle: CmmTransformHandle,
    input: ConvertStripInputRGB,
  ): Promise<ConvertStripOutputPlanes>;

  /**
   * Close a session — release all CMM resources (profiles, transforms,
   * native memory).
   *
   * Safe to call multiple times (idempotent). After close, any
   * buildTransform/convertStrip calls on this session's handles will
   * throw CmmError('SESSION_NOT_OPEN').
   */
  closeSession(session: CmmSession): Promise<void>;
}
