/**
 * EFOS RIP Engine Types
 *
 * Type definitions for the deterministic RIP (Raster Image Processor) pipeline.
 * These types cover the job model, transport profiles, pipeline interfaces,
 * and the FEP (First Executable Print) contract.
 *
 * Locked Decisions (Option A):
 * - EFOS outputs finished raster pixels; driver is dumb transport
 * - RGB8 output format, 16-bit internal processing
 * - DPIs: {300, 360, 600}
 * - Tile size: 512x512 or 1024x1024
 * - Screening v1: deterministic error diffusion
 * - scaling: "none_1to1", color_management: "off_no_color_adjustment"
 */

// ── Rendering Intent ────────────────────────────────────────────

/**
 * Allowed rendering intents for ICC color transforms.
 *
 * The EFOS pipeline supports three of the four ICC rendering intents:
 *   - perceptual:             gamut compression, smooth gradients (art prints)
 *   - relative_colorimetric:  map white point, clip out-of-gamut (proofing default)
 *   - absolute_colorimetric:  preserve absolute colors, no white-point mapping (hard proofing)
 *
 * Saturation intent is excluded — it's designed for business graphics, not archival prints.
 */
export type EfosRenderingIntent =
  | 'perceptual'
  | 'relative_colorimetric'
  | 'absolute_colorimetric';

export const ALLOWED_RENDERING_INTENTS: readonly EfosRenderingIntent[] = [
  'perceptual',
  'relative_colorimetric',
  'absolute_colorimetric',
] as const;

export const RENDERING_INTENT_SET: ReadonlySet<string> = new Set(ALLOWED_RENDERING_INTENTS);

// ── Status & Stage Enums ────────────────────────────────────────

export type EfosRipJobStatus =
  | 'queued'
  | 'claimed'
  | 'decoding'
  | 'geometry'
  | 'color'
  | 'calibration'       // Option A: Calibration LUT stage (identity now; real LUT later)
  | 'screening'
  | 'packing'
  | 'spooling'
  | 'completed'
  | 'failed'
  | 'canceled';

export type EfosRipStage =
  | 'decode'
  | 'normalize'
  | 'geometry'
  | 'pcs_transform'
  | 'calibration'
  | 'ink_limit'
  | 'screening'
  | 'pack'
  | 'spool'
  | 'preflight'
  | 'complete'
  | 'pdf_generate'
  | 'transport_poll';

export type EfosRipEventStatus = 'started' | 'completed' | 'failed' | 'skipped';

export type EfosTransportStatus = 'draft' | 'active' | 'deprecated' | 'revoked';

export type EfosConnectionType = 'usb' | 'network' | 'cups';

export type EfosAllowedDpi = 300 | 360 | 600;

export type EfosTileSize = 512 | 1024;

// ── State Machine ───────────────────────────────────────────────

export const EFOS_RIP_TERMINAL_STATUSES: ReadonlySet<EfosRipJobStatus> = new Set([
  'completed',
  'failed',
  'canceled',
]);

export const EFOS_RIP_STATUS_TRANSITIONS: Record<EfosRipJobStatus, readonly EfosRipJobStatus[]> = {
  queued:    ['claimed', 'canceled'],
  claimed:   ['decoding', 'failed', 'canceled'],
  decoding:  ['geometry', 'failed', 'canceled'],
  geometry:  ['color', 'failed', 'canceled'],
  color:       ['calibration', 'failed', 'canceled'],
  calibration: ['screening', 'failed', 'canceled'],
  screening:   ['packing', 'failed', 'canceled'],
  packing:   ['spooling', 'failed', 'canceled'],
  spooling:  ['completed', 'failed', 'canceled'],
  completed: [],
  failed:    [],
  canceled:  [],
} as const;

// ── Row Types (mirror DB tables) ────────────────────────────────

export interface EfosRipJob {
  job_id: string;
  input_sha256: string;
  job_spec_hash: string;
  dpi_x: number;
  dpi_y: number;
  width_px: number;
  height_px: number;
  tile_size: number;
  screening_version: string;
  engine_build_id: string;
  policy_hash: string | null;
  preset_hash: string | null;
  bundle_hash: string | null;
  raster_sha256: string | null;
  job_hash: string | null;
  status: EfosRipJobStatus;
  error_code: string | null;
  error_message: string | null;
  transport_profile_id: string | null;
  source_file_path: string | null;
  output_dir: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
  // Stage 2 additions
  raster_manifest_json: string | null;
  pdf_path: string | null;
  transport_job_id: string | null;
  // Stage 3 additions
  retry_count: number;
  cache_dir: string | null;
  // Stage 3.5 additions — Render Snapshot v2
  render_snapshot_json: string | null;
  render_snapshot_hash: string | null;
  render_sealed_at: string | null;
  // Stage 4 additions — Print Manifest v1
  manifest_id: string | null;
  merkle_root_sha256: string | null;
  pdf_sha256: string | null;
  transport_options_hash: string | null;
  // Stage 5 additions — Governance Gates
  lp_args_json: string | null;
  transport_plan_json: string | null;
  transport_plan_hash: string | null;
  engine_git_sha: string | null;
  engine_build_time: string | null;
  rip_version: string | null;
  color_pipeline_version: string | null;
  transport_pipeline_version: string | null;
  // Stage 7: Anchor Attestation
  attestation_id: string | null;
  // Option A: Geometry v2 (migration 171)
  width_in: number | null;
  height_in: number | null;
  fit_mode: 'exact' | 'fit' | 'fill' | null;
  // Option A: Color pipeline (migration 171)
  input_color_profile_status: string | null;
  color_lane: string | null;
  calibration_lut_version: string | null;
  // Migration 173: Three-layer color audit trail
  working_space_profile_id: string | null;
  media_icc_profile_id: string | null;
  input_profile_mismatch: number | null;
  // Migration 174: Per-layer rendering intent
  normalization_intent: string | null;
  output_intent: string | null;
}

export interface EfosRipJobEvent {
  job_event_id: string;
  job_id: string;
  stage: EfosRipStage;
  status: EfosRipEventStatus;
  message: string | null;
  sha256_before: string | null;
  sha256_after: string | null;
  duration_ms: number | null;
  metadata_json: string | null;
  created_at: string;
}

export interface EfosRipArtifact {
  artifact_id: string;
  job_id: string;
  artifact_type: string;
  file_path: string;
  sha256: string | null;
  size_bytes: number | null;
  created_at: string;
}

export interface EfosTransportProfile {
  transport_profile_id: string;
  printer_model: string;
  driver: string;
  connection: EfosConnectionType;
  media_key: string;
  color_management: 'off_no_color_adjustment';
  scaling: 'none_1to1';
  dpi_x: number;
  dpi_y: number;
  raster_format: string;
  lp_options_json: string | null;
  pdf_media_box_width_pt: number | null;
  pdf_media_box_height_pt: number | null;
  profile_hash: string;
  status: EfosTransportStatus;
  description: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  // Migration 173: media ICC profile link (Layer 3 — printer+substrate device ICC)
  media_icc_profile_id: string | null;
}

// ── Pipeline Data Types ─────────────────────────────────────────

export interface DecodedImage {
  pixels: Buffer;
  width: number;
  height: number;
  channels: 3 | 4;
  bitDepth: 8 | 16;
  iccProfile?: Buffer;
  format: string;
  /** Original color space of the source before RGB conversion.
   *  'gray' if source was grayscale (1-channel) — informs gray profile handling.
   *  'rgb' (default) for standard RGB sources. */
  sourceColorSpace?: 'rgb' | 'gray';
}

export interface RenderPlan {
  targetDpiX: number;
  targetDpiY: number;
  outputWidthPx: number;
  outputHeightPx: number;
  tileSize: number;
  scaleFactor: number;
  fitMode?: 'exact' | 'fit' | 'fill'; // Option A
  tiles: Array<{ x: number; y: number; w: number; h: number }>;
}

export interface RasterPackage {
  rasterData: Buffer;
  width: number;
  height: number;
  dpiX: number;
  dpiY: number;
  sha256: string;
  screeningVersion: string;
  format: 'rgb8';
}

// ── Pipeline Stage Interfaces ───────────────────────────────────

export interface ImageDecoder {
  decode(input: Buffer): Promise<DecodedImage>;
  supportedFormats(): string[];
}

export interface GeometryEngine {
  computeRenderPlan(
    decoded: DecodedImage,
    spec: {
      dpiX: number;
      dpiY: number;
      tileSize: number;
      // Option A canonical geometry — if present, width_px = round(widthIn * dpiX)
      widthIn?: number;
      heightIn?: number;
      fitMode?: 'exact' | 'fit' | 'fill';
    },
  ): RenderPlan;
  resample(decoded: DecodedImage, plan: RenderPlan): Promise<Buffer>;
}

export interface ColorTransformEngine {
  transform(
    pixels: Buffer,
    width: number,
    height: number,
    channels: number,
    context?: { iccProfile?: Buffer; sourceColorSpace?: 'rgb' | 'gray' },
  ): Promise<Buffer>;
}

export interface ScreeningEngine {
  screen(
    pixels: Buffer,
    width: number,
    height: number,
    version: string,
  ): Promise<Buffer>;
  version(): string;
}

export interface RasterPacker {
  pack(
    screenedPixels: Buffer,
    width: number,
    height: number,
    dpiX: number,
    dpiY: number,
  ): Promise<RasterPackage>;
}

/**
 * Stream-sink packer extension (enterprise evolution path).
 *
 * Instead of materializing a full raster file on disk, tile generators
 * feed screened tiles directly into a StreamSinkPacker which writes them
 * into the PDF stream in scanline order. No intermediate .bin file is
 * created — memory stays bounded at chunk buffers only.
 *
 * Flow: [tile generator] → streamSink.write(tile) → deflate → PDF stream → lp spool
 *
 * Usage: when RasterPacker produces a file-backed package, StreamSinkPacker
 * replaces it with a zero-file pipeline. The existing tileStreamToPdfExact()
 * already implements this pattern; this interface formalizes it for future
 * pluggable sinks (e.g. direct network spool, S3 multipart upload).
 */
export interface StreamSinkPacker {
  /** Open the sink (creates PDF header, deflate stream) */
  open(opts: {
    widthPx: number;
    heightPx: number;
    dpiX: number;
    dpiY: number;
    outputPath: string;
  }): Promise<void>;

  /** Write a tile's screened RGB8 bytes into the stream (in canonical order) */
  writeTile(tile: TileRgb8): Promise<void>;

  /** Finalize: close deflate, write PDF trailer, compute hashes */
  close(): Promise<{
    pdfPath: string;
    pdfSha256: string;
    rasterSha256: string;
    compressedBytes: number;
    manifest: RasterManifest;
  }>;
}

// ── Calibration LUT (Option A §4 — inserted between color and screening) ────

/**
 * Pluggable calibration LUT stage.
 * Identity now; real device-specific LUT loaded from calibration assets later.
 * Must be deterministic: same input bytes + same version → same output bytes.
 */
export interface CalibrationLutEngine {
  apply(
    pixels: Buffer,
    width: number,
    height: number,
    channels: number,
  ): Promise<Buffer>;
  version(): string;
}

// ── Color Pipeline Config (Option A §3) ──────────────────────────────────────

/**
 * Color lane assignment:
 *   S — Standard:    input ICC profile present; full PCS transform path
 *   A — Alternate:   override / policy exception
 *   P — Pass-through: no profile; identity only
 */
export type ColorLane = 'S' | 'A' | 'P';

export interface ColorPipelineConfig {
  mode: 'identity' | 'matrix_v1' | 'icc_v1';
  /** If true, jobs without an embedded ICC profile are quarantined (hard fail) */
  requireInputProfile?: boolean;
  /** Working space profile ID (e.g. AdobeRGB) — Layer 1 fixed reference */
  workingSpaceProfileId?: string;
  /** Rendering intent for input normalization (Layer 2, default: relative_colorimetric) */
  normalizationIntent?: EfosRenderingIntent;
  /** Rendering intent for output transform (Layer 3, default: relative_colorimetric) */
  outputIntent?: EfosRenderingIntent;
}

export interface TransportAdapter {
  spool(
    rasterPkg: RasterPackage,
    profile: EfosTransportProfile,
  ): Promise<{ spoolPath: string; sha256: string }>;
  preflight(
    rasterPkg: RasterPackage,
    profile: EfosTransportProfile,
  ): PreflightResult;
}

// ── Preflight ───────────────────────────────────────────────────

export interface PreflightGate {
  gate: string;
  passed: boolean;
  expected: string;
  actual: string;
  errorCode?: string;
}

export interface PreflightResult {
  passed: boolean;
  gates: PreflightGate[];
}

// Preflight error codes (from Doc 4 + Doc 8 manifest gates)
export const PREFLIGHT_ERROR_CODES = {
  DPI_MISMATCH: 'PREFLIGHT_DPI_MISMATCH',
  GEOMETRY_MISMATCH: 'PREFLIGHT_GEOMETRY_MISMATCH',
  SCALING_VIOLATION: 'PREFLIGHT_SCALING_VIOLATION',
  // Option A §3.2: driver neutrality hard block
  COLOR_MANAGEMENT_VIOLATION: 'PREFLIGHT_COLOR_MANAGEMENT_VIOLATION',
  DRIVER_MISSING: 'PREFLIGHT_DRIVER_MISSING',
  LP_OPTIONS_INVALID: 'PREFLIGHT_LP_OPTIONS_INVALID',
  PDF_SIZE_MISMATCH: 'PREFLIGHT_PDF_SIZE_MISMATCH',
  // Stage 2: Manifest validation gates
  MANIFEST_FORMAT_INVALID: 'PREFLIGHT_MANIFEST_FORMAT_INVALID',
  MANIFEST_GEOMETRY_MISMATCH: 'PREFLIGHT_MANIFEST_GEOMETRY_MISMATCH',
  MANIFEST_TILE_GRID_MISMATCH: 'PREFLIGHT_MANIFEST_TILE_GRID_MISMATCH',
  MANIFEST_HASH_COUNT_MISMATCH: 'PREFLIGHT_MANIFEST_HASH_COUNT_MISMATCH',
} as const;

// ── Job Spec (input to orchestrator) ────────────────────────────

export interface EfosJobSpec {
  sourceFilePath: string;
  dpiX: EfosAllowedDpi;
  dpiY: EfosAllowedDpi;
  tileSize?: EfosTileSize;
  transportProfileId: string;
  engineBuildId: string;
  policyHash?: string;
  presetHash?: string;
  bundleHash?: string;
  outputDir?: string;
  // Option A: Canonical geometry — width_px = round(widthIn * dpiX)
  widthIn?: number;
  heightIn?: number;
  fitMode?: 'exact' | 'fit' | 'fill';
  // Rendering intent overrides (per-job; falls back to pipeline config)
  normalizationIntent?: EfosRenderingIntent;
  outputIntent?: EfosRenderingIntent;
  // Color — media ICC profile override
  mediaIccProfileId?: string;
  // Metadata
  title?: string;
  // Layout & finishing
  borderSizeIn?: number;
  borderColor?: 'white' | 'black';
  cropMarks?: boolean;
  rollWidthIn?: number;
  cutMode?: 'cut' | 'roll';
}

// ── Create / Update DTOs ────────────────────────────────────────

export interface CreateTransportProfileInput {
  printer_model: string;
  driver: string;
  connection: EfosConnectionType;
  media_key: string;
  dpi_x: EfosAllowedDpi;
  dpi_y: EfosAllowedDpi;
  raster_format?: string;
  lp_options_json?: string;
  pdf_media_box_width_pt?: number;
  pdf_media_box_height_pt?: number;
  description?: string;
  created_by?: string;
  /** Media ICC profile ID (Layer 3 — device profile for printer+substrate) */
  media_icc_profile_id?: string;
}

// ── Tile-Stream Types (Stage 2 — Doc 8) ─────────────────────────

/** Describes a tile's position and dimensions within the full raster grid */
export interface TileRect {
  tx: number;      // tile column index (0-based)
  ty: number;      // tile row index (0-based)
  x0: number;      // pixel x-offset in full raster
  y0: number;      // pixel y-offset in full raster
  w: number;       // tile width in pixels (edge tiles may be smaller)
  h: number;       // tile height in pixels (edge tiles may be smaller)
}

/** A decoded tile with its RGB8 pixel data */
export interface TileRgb8 {
  rect: TileRect;
  bytes: Uint8Array;   // RGB8 interleaved scanline data, length = w * h * 3
}

/**
 * Async generator that yields tiles in canonical row-major (ty, tx) order.
 * The RIP pipeline implements this to stream tiles without materializing the full raster.
 */
export type TileSourceRgb8 = AsyncGenerator<TileRgb8, void, undefined>;

/**
 * Sidecar manifest for determinism verification.
 * Records per-tile SHA-256 hashes and the rolling raw_raster_sha256
 * computed over all tile bytes in canonical order.
 */
export interface RasterManifest {
  schema_version: '1.0.0';
  format: 'rgb8_interleaved';
  width_px: number;
  height_px: number;
  tile_w: number;
  tile_h: number;
  tiles_x: number;
  tiles_y: number;
  tile_order: 'row_major_ty_tx';
  tile_hashes_sha256: string[];
  raw_raster_sha256: string;
  tile_bytes_total: number;
}

// ── Determinism Contract ────────────────────────────────────────
// same (input_sha256 + job_spec_hash + engine_build_id + policy_hash
//       + preset_hash + bundle_hash + screening_version)
//   = same raster_sha256
//   = same job_hash

// ── Stage 3: Tile Cache + Resume Types ──────────────────────────

/** SHA-256 hex string (64 lowercase hex chars) */
export type Sha256Hex = string;

/** Metadata about the source image, used by strip-based decoders */
export interface ImageMeta {
  width_px: number;
  height_px: number;
  bits_per_channel: 16;
  channels: 3;
}

/**
 * Strip-based image decoder for multi-GB TIFFs.
 * Unlike ImageDecoder (which takes a full Buffer), this reads
 * horizontal strips on demand without materializing the full raster.
 * Production: backed by libtiff, OpenImageIO, or native service.
 */
export interface Rgb16StripDecoder {
  /** Return image dimensions without decoding pixels */
  meta(): ImageMeta;
  /**
   * Decode a horizontal strip of RGB16 pixels.
   * @param y0 - starting row (0-based)
   * @param h  - number of rows to read (clamped to image height)
   * @returns Uint16Array of interleaved RGB16 pixels, length = width * h * 3
   */
  readRgb16Strip(y0: number, h: number): Promise<Uint16Array>;
}

/** Configuration for the pluggable color transform stage */
export interface ColorStageConfig {
  mode: 'identity' | 'matrix_v1' | 'icc_v1';
  policy_hash: string;
}

/** A cached tile record (mirrors efos_job_tiles DB row) */
export interface CachedTileRecord {
  tile_id: string;
  job_id: string;
  idem_key: string;
  tile_index: number;
  tx: number;
  ty: number;
  tile_w: number;
  tile_h: number;
  tile_sha256: string;
  uri: string;
  size_bytes: number;
  created_at: string;
}

/** Tile cache store interface — abstracts SQLite or other storage */
export interface TileCacheStore {
  /** Look up a cached tile by idempotency key */
  get(idemKey: string): CachedTileRecord | null;
  /** Insert a tile into the cache after successful disk write */
  put(record: Omit<CachedTileRecord, 'tile_id' | 'created_at'>): void;
  /** Update the resume checkpoint (next tile index to process) */
  checkpoint(jobId: string, nextTileIndex: number, totalTiles: number, cacheDir: string): void;
  /** Get the resume checkpoint for a job */
  getCheckpoint(jobId: string): { next_tile_index: number; total_tiles: number; cache_dir: string } | null;
  /** Get all cached tiles for a job, ordered by tile_index */
  getTilesForJob(jobId: string): CachedTileRecord[];
}

/** Configuration for the cached tile source */
export interface RipTileSourceConfig {
  job_id: string;
  job_hash: string;
  input_sha256: string;
  job_spec_hash: string;
  engine_build_id: string;
  screening_version: string;
  cache_dir: string;
  tile_w: number;
  tile_h: number;
  color_mode: 'identity' | 'matrix_v1' | 'icc_v1';
  policy_hash: string;
  /** Controls event sample volume: 0 = off, N = emit tile_sample every N tiles */
  emit_tile_samples_every_n?: number;
  /** LittleCMS engine for icc_v1 color mode (three-layer ICC transforms) */
  lcmsEngine?: import('../services/efosLcmsColorEngine.js').LcmsColorEngine;
  /** Source ICC profile bytes (embedded in decoded image) */
  sourceIcc?: Buffer;
  /** Source color space ('rgb' | 'gray') */
  sourceColorSpace?: 'rgb' | 'gray';
}

/** Event sink for instrumentation (dependency-injected into tile source) */
export interface EventSink {
  emit(event_type: string, details: Record<string, unknown>): Promise<void> | void;
}

// ── Stage 3.5: Render Snapshot v2 ────────────────────────────────

/**
 * Immutable render snapshot — captures every parameter that affects
 * the final raster bytes. Sealed on first successful decode; verified
 * on retry. Hash mismatch = hard fail (no retries).
 */
export interface RenderSnapshotV2 {
  version: '2';
  input_sha256: string;
  job_spec_hash: string;
  engine_build_id: string;
  screening_version: string;
  policy_hash: string;
  preset_hash: string | null;
  bundle_hash: string | null;
  dpi_x: number;
  dpi_y: number;
  width_px: number;
  height_px: number;
  tile_size: number;
  color_mode: string;
}

/** Strip event row (mirrors efos_strip_events DB table) */
export interface EfosStripEvent {
  event_id: string;
  job_id: string;
  event_type: string;
  at: string;
  by: string | null;
  details_json: string | null;
}

// ── Stage 4: Print Manifest v1 Types ─────────────────────────────

/** Row type for efos_print_manifests table */
export interface EfosPrintManifest {
  manifest_id: string;
  job_id: string;
  manifest_version: 'efos.print_manifest.v1';
  render_snapshot_hash: string;
  input_sha256: string;
  raster_width_px: number;
  raster_height_px: number;
  tile_w: number;
  tile_h: number;
  tiles_x: number;
  tiles_y: number;
  tile_order: 'row_major_ty_tx';
  leaf_hash_alg: 'sha256';
  merkle_hash_alg: 'sha256';
  merkle_root_sha256: string | null;
  tile_count: number;
  pdf_sha256: string | null;
  transport_options_hash: string | null;
  transport_profile_id: string | null;
  cups_queue: string | null;
  cups_job_id: string | null;
  transport_plan_json: string | null;
  render_snapshot_json: string | null;
  manifest_json: string | null;
  created_at: string;
  finalized_at: string | null;
  updated_at: string;
  // Stage 5 additions — Governance Gates
  lp_args_json: string | null;
  transport_plan_hash: string | null;
  engine_build_id: string | null;
  engine_git_sha: string | null;
  engine_build_time: string | null;
  rip_version: string | null;
  color_pipeline_version: string | null;
  transport_pipeline_version: string | null;
  // Stage 6: Cryptographic Attestation
  manifest_hash: string | null;
  manifest_sig_alg: string | null;
  manifest_signature_b64: string | null;
  manifest_pubkey_id: string | null;
  manifest_signed_at: string | null;
}

/** Row type for efos_print_manifest_tiles table */
export interface EfosPrintManifestTile {
  manifest_id: string;
  tile_index: number;
  ty: number;
  tx: number;
  tile_w: number;
  tile_h: number;
  raster_byte_len: number;
  tile_sha256: string;
  created_at: string;
}

/** The finalized print manifest JSON document shape (v1) */
export interface PrintManifestV1Document {
  schema: 'efos.print_manifest.v1';
  manifest_id: string;
  job_id: string;
  render_snapshot_hash: string;
  render_snapshot: Record<string, unknown> | null;
  input: { sha256: string; uri: string | null };
  raster: {
    width_px: number;
    height_px: number;
    format: 'rgb8_interleaved';
    byte_order: 'row_major_top_to_bottom';
  };
  tiling: {
    tile_w: number;
    tile_h: number;
    tiles_x: number;
    tiles_y: number;
    order: 'row_major_ty_tx';
    tile_count: number;
  };
  hashing: {
    leaf_hash_alg: 'sha256';
    merkle_hash_alg: 'sha256';
    merkle_root_sha256: string;
  };
  artifacts: { pdf_sha256: string };
  transport: {
    transport_profile_id: string | null;
    cups_queue: string | null;
    cups_job_id: string | null;
    transport_options_hash: string | null;
    transport_plan_hash: string | null;
    lp_args: string[];
    lp_args_json: string | null;
  };
  engine: {
    engine_build_id: string;
    git_sha: string;
    build_time: string;
    rip_version: string;
    color_pipeline_version: string;
    transport_pipeline_version: string;
  };
  timestamps: {
    created_at: string;
    finalized_at: string;
  };
}

// ── Stage 5: Build Identity ──────────────────────────────────────

/** Immutable engine build identity — locked on first attempt per job */
export interface EfosBuildIdentity {
  engine_build_id: string;
  engine_git_sha: string;
  engine_build_time: string;
  rip_version: string;
  color_pipeline_version: string;
  transport_pipeline_version: string;
}

// ── Stage 6: Cryptographic Attestation ──────────────────────────

/** Row type for efos_signing_pubkeys table */
export interface EfosSigningPubkey {
  pubkey_id: string;
  pubkey_pem: string;
  created_at: string;
}

// ── Stage 7: Anchor Attestation ─────────────────────────────────

/** Row type for efos_anchor_attestations table */
export interface EfosAnchorAttestation {
  attestation_id: string;
  attestation_version: string;
  job_id: string;
  manifest_id: string;
  merkle_root_sha256: string;
  manifest_hash: string;
  transport_options_hash: string;
  engine_build_id: string | null;
  engine_git_sha: string | null;
  manifest_sig_alg: string | null;
  manifest_signature_b64: string | null;
  manifest_pubkey_id: string | null;
  attestation_json: string;
  attestation_hash: string;
  attestation_sig_alg: string;
  attestation_signature_b64: string;
  attestation_pubkey_id: string;
  attested_at: string;
  chain: string | null;
  chain_network: string | null;
  chain_tx_hash: string | null;
  chain_anchor_type: string | null;
  anchored_at: string | null;
  chain_anchor_json: string | null;
  chain_anchor_hash: string | null;
  created_at: string;
  updated_at: string;
}

/** Row type for efos_attestation_events table */
export interface EfosAttestationEvent {
  event_id: string;
  attestation_id: string;
  job_id: string;
  event_type: string;
  at: string;
  by: string | null;
  details_json: string | null;
  created_at: string;
}

/** Row type for efos_chain_network_registry table */
export interface EfosChainNetworkRegistry {
  id: string;
  chain: string;
  network: string;
  tx_hash_kind: string;
  is_enabled: number;
  explorer_tx_url_template: string | null;
  created_at: string;
  updated_at: string;
}
