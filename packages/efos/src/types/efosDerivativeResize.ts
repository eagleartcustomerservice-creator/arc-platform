/**
 * EFOS Derivative Resize Contract — Types
 *
 * Type definitions for the deterministic resize planner and tile-stream
 * resampler. These operate on u16_rgb (16-bit per channel, 6 bytes per
 * pixel, big-endian interleaved) — distinct from the rgb8 types in efosRip.ts.
 *
 * Key invariants:
 * - DPI is locked (same before/after resize)
 * - Physical size change → pixel dimension change (upscale only)
 * - Aspect ratio must remain identical (no stretch / no squeeze)
 * - No crop (no fit/fill; only "exact scale")
 */

// ── Pixel Format ─────────────────────────────────────────────

export type PixelTypeU16 = 'u16_rgb';

/** Bytes per pixel for u16_rgb: 3 channels × 2 bytes = 6 */
export const BYTES_PER_PIXEL_U16: number = 6;

// ── Resample Kernel ──────────────────────────────────────────

export type ResampleKernel = 'nearest' | 'bilinear';

// ── Tile-Stream Types (u16 variant) ──────────────────────────

/** 0-based tile coordinate in the output grid */
export interface TileCoordU16 {
  tx: number;
  ty: number;
}

/** Geometry of a tiled u16_rgb image */
export interface TileGeometryU16 {
  width_px: number;   // total image width in pixels
  height_px: number;  // total image height in pixels
  tile_w: number;     // tile width in pixels (e.g. 512)
  tile_h: number;     // tile height in pixels (e.g. 512)
  cols: number;       // ceil(width_px / tile_w)
  rows: number;       // ceil(height_px / tile_h)
}

/** A single u16_rgb tile with pixel data */
export interface TileU16 {
  coord: TileCoordU16;
  data: Buffer;          // u16_rgb interleaved, big-endian, 6 bytes/pixel
  pixel_type: PixelTypeU16;
}

/**
 * Coordinate-based tile source for u16_rgb images.
 *
 * Uses coordinate-based access (not sequential iterator) because the
 * bilinear kernel needs random access to input tiles near output tile
 * boundaries.
 */
export interface TileSourceU16 {
  geometry(): TileGeometryU16;
  tile(coord: TileCoordU16): Promise<TileU16>;
}

// ── Derivative Resize Spec v1 ────────────────────────────────

export interface DerivativeResizeSpecV1 {
  spec_version: 'resize.v1';
  source_master_id: string;
  source_width_px: number;
  source_height_px: number;
  source_ppm: number;                // pixels per meter (locked DPI)
  target_physical_width_m: number;
  target_physical_height_m: number;
  target_width_px: number;
  target_height_px: number;
  scale_x: number;
  scale_y: number;
  kernel: ResampleKernel;
  tile_size: number;
  pixel_type: PixelTypeU16;
  plan_hash: string;                 // SHA-256 of canonical JSON (excluding plan_hash)
}

// ── DB Row Type ──────────────────────────────────────────────

export type EfosDerivativeJobStatus = 'queued' | 'running' | 'done' | 'failed';

export interface EfosDerivativeJobRow {
  job_id: string;
  plan_hash: string;
  plan_json: string;
  status: EfosDerivativeJobStatus;
  tiles_total: number;
  tiles_done: number;
  merkle_root: string | null;
  created_at: string;
  updated_at: string;
}

// ── Planner Input/Output ─────────────────────────────────────

export interface ResizePlanSourceInput {
  master_id: string;
  width_px: number;
  height_px: number;
  ppm: number;       // pixels per meter
}

export interface ResizePlanTargetInput {
  physical_width_m: number;
  physical_height_m: number;
  kernel?: ResampleKernel;
  tile_size?: number;
}

export interface ResizePlanResult {
  ok: true;
  plan: DerivativeResizeSpecV1;
}

export interface ResizePlanError {
  ok: false;
  code: string;
  message: string;
}

export type BuildResizePlanOutcome = ResizePlanResult | ResizePlanError;

// ── Tile Result Row (migration 142) ─────────────────────────

export interface EfosResizeTileRow {
  tile_id: string;
  job_id: string;
  idem_key: string;
  tile_index: number;
  tx: number;
  ty: number;
  tile_w: number;
  tile_h: number;
  tile_sha256: string;
  leaf_hash: string;
  size_bytes: number;
  created_at: string;
}

// ── Job Snapshot (immutability gate) ────────────────────────

export interface ResizeJobSnapshot {
  snap_kernel: ResampleKernel | null;
  snap_pixel_type: PixelTypeU16 | null;
  snap_tile_size: number | null;
  snap_target_width_px: number | null;
  snap_target_height_px: number | null;
  snap_scale_x: number | null;
  snap_scale_y: number | null;
  merkle_version: string | null;
}

// ── Worker Types ────────────────────────────────────────────

/**
 * Callback invoked by the resize worker for each tile that needs rendering.
 * Decouples the worker (persistence + Merkle) from the resampler (ResizingTileSource).
 */
export interface TileRenderFn {
  (coord: { tx: number; ty: number; tileIndex: number }): Promise<{
    tileData: Buffer;
    tileSha256: string;
    tileW: number;
    tileH: number;
  }>;
}

export interface ResizeWorkerResult {
  job_id: string;
  tiles_total: number;
  tiles_done: number;
  tiles_skipped: number;
  merkle_root: string;
  merkle_version: string;
  duration_ms: number;
}

// ── Verify / Proof Types ────────────────────────────────────

export interface MerkleProofStep {
  hash: string;
  position: 'left' | 'right';
}
