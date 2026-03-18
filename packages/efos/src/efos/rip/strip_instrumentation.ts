/**
 * EFOS Strip Instrumentation — Per-strip event type
 *
 * Defines the shape of events emitted by the RIP pipeline for each
 * strip/tile processed. Consumed by strip_events_writer.ts for
 * persistence and by dashboard endpoints for observability.
 */

export type StripStage =
  | 'decoded'
  | 'color'
  | 'dither'
  | 'cached'
  | 'spooled'
  | 'error';

export type StripStatus = 'ok' | 'retry' | 'fail';

export type CacheStatus = 'hit' | 'miss' | 'write' | 'bypass';

export interface StripEvent {
  strip_index: number;
  strip_y_px: number;
  strip_h_px: number;
  strip_w_px: number;

  stage: StripStage;
  status: StripStatus;

  /** Deterministic seed used for this strip's PRNG (from deriveStripSeed) */
  screening_strip_seed: number;

  /** Per-stage timings in milliseconds */
  t_decode_ms?: number;
  t_color_ms?: number;
  t_dither_ms?: number;
  t_total_ms?: number;

  /** Total pixels processed in this strip */
  pixels: number;

  /** Byte counts for throughput calculation */
  bytes_in?: number;
  bytes_out?: number;

  /** Cache instrumentation */
  cache_status?: CacheStatus;
  cache_key?: string;

  /** Error details (only for stage='error' or status='fail') */
  error_code?: string;
  error_message?: string;

  // ── Per-channel checksums (dither stage, per_channel_screen.ts) ──────────
  /**
   * JSON map of u8 screened-plane sha256 per channel.
   * e.g. '{"C":"abc...","M":"def...","K":"xyz..."}'.
   * Null for non-dither stages or single-pass (non per-channel) dithering.
   */
  channel_u8_sha256_json?: string;

  /**
   * JSON map of 1bpp packed plane sha256 per binary channel.
   * Null if no planes were packed.
   */
  channel_packed_sha256_json?: string;

  /**
   * Packed format tag: '1bpp', or null if not packed.
   */
  packed_format?: string;

  /**
   * Packed row stride in bytes: ceil(strip_w_px / 8) for 1bpp.
   * Null if not packed.
   */
  packed_row_bytes?: number;
}
