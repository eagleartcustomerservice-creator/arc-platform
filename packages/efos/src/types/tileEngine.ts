/* ── Deep-Zoom Tile Engine — Type Definitions ────────────────────────────── */

// ── Tile Render Parameters ──────────────────────────────────────────────

export interface TileRenderParams {
  tile_size: number;                              // 512
  format: 'webp' | 'png';
  quality: number;                                // 85
  max_zoom: 'auto' | number;
  source: 'master' | 'hero_2400' | 'preview_wm_2000';
  icc_profile: 'srgb' | 'adobergb' | 'preserve';
  strip_metadata: boolean;
}

// ── Tile Job Payload ────────────────────────────────────────────────────

export interface TileJobPayload {
  master_id: string;
  file_id: string;
  object_key: string;
  content_hash_sha256: string;
  spec_key: string;                               // 'tiles_v1'
  spec_version: number;
  tile_params: TileRenderParams;
  derivative_id: string;                          // pre-created asset_derivatives row
}

// ── Tile Level Metadata ─────────────────────────────────────────────────

export interface TileLevel {
  z: number;
  width: number;
  height: number;
  cols: number;
  rows: number;
  tile_count: number;
}

// ── Tile Manifest ───────────────────────────────────────────────────────

export interface TileManifest {
  version: '1.0';
  tile_size: number;
  format: 'webp' | 'png';
  quality: number;
  max_zoom: number;
  width_px: number;
  height_px: number;
  levels: TileLevel[];
  total_tiles: number;
  total_size_bytes: number;
  storage_key_prefix: string;
  identity_hash: string;
  renderer_version: string;
  spec_version: number;
  source_sha256: string;
  rendered_at: string;
}

// ── Tile Render Result ──────────────────────────────────────────────────

export interface TileRenderResult {
  manifest_object_key: string;
  manifest: TileManifest;
  total_tiles: number;
  total_size_bytes: number;
  duration_ms: number;
}

// ── Derivative Tiles DB Row ─────────────────────────────────────────────

export interface DerivativeTileRow {
  tile_id: string;
  derivative_id: string;
  master_id: string;
  spec_key: string;
  zoom_level: number;
  tile_x: number;
  tile_y: number;
  object_key: string;
  sha256: string;
  size_bytes: number;
  width_px: number;
  height_px: number;
  format: string;
  created_at: string;
}
