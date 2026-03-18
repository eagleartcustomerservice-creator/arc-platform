/**
 * EFOS Print Manifest Writer
 *
 * Manages the lifecycle of a Print Manifest v1:
 *
 *   createManifest()         → header row (after render_snapshot sealed + geometry known)
 *   appendManifestTile()     → per-tile leaf hash (during tile loop)
 *   setTransportOptionsHash() → transport config hash (before spool)
 *   finalizeManifest()       → merkle root + pdf hash + compose manifest_json
 *
 * Functional module (not class-based): each function takes `db` as its first argument.
 *
 * Reuses existing utilities:
 *   sha256Hex()          — src/services/efosUtil.ts
 *   nowIso()             — src/services/efosUtil.ts
 *   canonicalStringify() — src/services/efosCanonicalJson.ts
 */

import type { Database } from 'better-sqlite3';
import type {
  EfosPrintManifest,
  EfosBuildIdentity,
  PrintManifestV1Document,
} from '../types/efosRip.js';
import { sha256Hex, nowIso } from './efosUtil.js';
import { canonicalStringify } from './efosCanonicalJson.js';

// ── Input Types ──────────────────────────────────────────────────

export interface CreateManifestArgs {
  job_id: string;
  render_snapshot_hash: string;
  input_sha256: string;
  raster_width_px: number;
  raster_height_px: number;
  tile_w: number;
  tile_h: number;
  tiles_x: number;
  tiles_y: number;
  transport_profile_id?: string;
  cups_queue?: string;
  render_snapshot_json?: string;
}

export interface AppendManifestTileArgs {
  manifest_id: string;
  tile_index: number;
  ty: number;
  tx: number;
  tile_w: number;
  tile_h: number;
  raster_byte_len: number;
  tile_sha256: string;
}

export interface SetTransportHashArgs {
  manifest_id: string;
  job_id: string;
  lp_args: string[];
  cups_queue: string;
}

export interface FinalizeManifestArgs {
  manifest_id: string;
  job_id: string;
  merkle_root_sha256: string;
  pdf_sha256: string;
  cups_job_id?: string;
  source_uri?: string;
  lp_args?: string[];
  engine?: EfosBuildIdentity;
}

// ── SQL Statements (prepared lazily) ─────────────────────────────

const SQL_INSERT_MANIFEST = `
  INSERT INTO efos_print_manifests (
    manifest_id, job_id, manifest_version,
    render_snapshot_hash, input_sha256,
    raster_width_px, raster_height_px,
    tile_w, tile_h, tiles_x, tiles_y, tile_order,
    leaf_hash_alg, merkle_hash_alg, tile_count,
    transport_profile_id, cups_queue,
    render_snapshot_json,
    created_at, updated_at
  ) VALUES (
    ?, ?, 'efos.print_manifest.v1',
    ?, ?,
    ?, ?,
    ?, ?, ?, ?, 'row_major_ty_tx',
    'sha256', 'sha256', ?,
    ?, ?,
    ?,
    ?, ?
  )
`;

const SQL_LINK_JOB = `
  UPDATE efos_print_jobs
  SET manifest_id = ?, updated_at = ?
  WHERE job_id = ?
`;

const SQL_INSERT_TILE = `
  INSERT INTO efos_print_manifest_tiles (
    manifest_id, tile_index, ty, tx, tile_w, tile_h,
    raster_byte_len, tile_sha256, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`;

const SQL_SET_TRANSPORT_HASH_MANIFEST = `
  UPDATE efos_print_manifests
  SET transport_options_hash = ?, lp_args_json = ?, updated_at = ?
  WHERE manifest_id = ?
`;

const SQL_SET_TRANSPORT_HASH_JOB = `
  UPDATE efos_print_jobs
  SET transport_options_hash = ?, lp_args_json = ?, updated_at = ?
  WHERE manifest_id = ?
`;

const SQL_GET_MANIFEST = `
  SELECT * FROM efos_print_manifests WHERE manifest_id = ?
`;

const SQL_FINALIZE_MANIFEST = `
  UPDATE efos_print_manifests
  SET merkle_root_sha256 = ?,
      pdf_sha256 = ?,
      manifest_json = ?,
      manifest_hash = ?,
      finalized_at = ?,
      updated_at = ?
  WHERE manifest_id = ?
`;

const SQL_FINALIZE_JOB = `
  UPDATE efos_print_jobs
  SET merkle_root_sha256 = ?,
      pdf_sha256 = ?,
      updated_at = ?
  WHERE job_id = ?
`;

// ── Public API ───────────────────────────────────────────────────

/**
 * Create the manifest header row.
 *
 * Called after render_snapshot is sealed and geometry is known.
 * Generates a deterministic manifest_id:
 *   "m_" + sha256(job_id + ":" + render_snapshot_hash).slice(0, 16)
 *
 * Also updates efos_print_jobs.manifest_id.
 *
 * @returns The generated manifest_id
 */
export function createManifest(db: Database, args: CreateManifestArgs): string {
  const manifestId = 'm_' + sha256Hex(args.job_id + ':' + args.render_snapshot_hash).slice(0, 16);
  const now = nowIso();
  const tileCount = args.tiles_x * args.tiles_y;

  db.prepare(SQL_INSERT_MANIFEST).run(
    manifestId, args.job_id,
    args.render_snapshot_hash, args.input_sha256,
    args.raster_width_px, args.raster_height_px,
    args.tile_w, args.tile_h, args.tiles_x, args.tiles_y, tileCount,
    args.transport_profile_id ?? null, args.cups_queue ?? null,
    args.render_snapshot_json ?? null,
    now, now,
  );

  db.prepare(SQL_LINK_JOB).run(manifestId, now, args.job_id);

  return manifestId;
}

/**
 * Insert a per-tile leaf hash record.
 *
 * Called inside the tile loop with the SHA-256 of the canonical
 * raster bytes (post-color, post-dither, pre-PDF-encoding).
 */
export function appendManifestTile(db: Database, args: AppendManifestTileArgs): void {
  const now = nowIso();

  db.prepare(SQL_INSERT_TILE).run(
    args.manifest_id,
    args.tile_index,
    args.ty,
    args.tx,
    args.tile_w,
    args.tile_h,
    args.raster_byte_len,
    args.tile_sha256,
    now,
  );
}

/**
 * Compute and store the transport options hash.
 *
 * hash = sha256(canonicalStringify({ cups_queue, lp_args }))
 *
 * Updates both efos_print_manifests and efos_print_jobs.
 *
 * @returns The computed transport_options_hash
 */
export function setTransportOptionsHash(db: Database, args: SetTransportHashArgs): string {
  const lpArgsJson = canonicalStringify(args.lp_args);
  const payload = { cups_queue: args.cups_queue, lp_args: args.lp_args };
  const hash = sha256Hex(canonicalStringify(payload));
  const now = nowIso();

  db.prepare(SQL_SET_TRANSPORT_HASH_MANIFEST).run(hash, lpArgsJson, now, args.manifest_id);
  db.prepare(SQL_SET_TRANSPORT_HASH_JOB).run(hash, lpArgsJson, now, args.manifest_id);

  return hash;
}

/**
 * Finalize the manifest: set merkle root, pdf hash, compose manifest_json.
 *
 * Reads the manifest header from DB, builds the canonical
 * PrintManifestV1Document, serializes via canonicalStringify,
 * and stores in manifest_json. Updates efos_print_jobs columns.
 *
 * @returns { manifest_json, manifest_hash } — the serialized document and its SHA-256
 */
export function finalizeManifest(
  db: Database,
  args: FinalizeManifestArgs,
): { manifest_json: string; manifest_hash: string } {
  const row = db.prepare(SQL_GET_MANIFEST).get(args.manifest_id) as EfosPrintManifest | undefined;
  if (!row) throw new Error(`Manifest not found: ${args.manifest_id}`);

  const now = nowIso();

  // Parse render snapshot if stored
  let renderSnapshot: Record<string, unknown> | null = null;
  if (row.render_snapshot_json) {
    try {
      renderSnapshot = JSON.parse(row.render_snapshot_json) as Record<string, unknown>;
    } catch {
      renderSnapshot = null;
    }
  }

  // Compose the canonical manifest document
  const doc: PrintManifestV1Document = {
    schema: 'efos.print_manifest.v1',
    manifest_id: args.manifest_id,
    job_id: args.job_id,

    render_snapshot_hash: row.render_snapshot_hash,
    render_snapshot: renderSnapshot,

    input: {
      sha256: row.input_sha256,
      uri: args.source_uri ?? null,
    },

    raster: {
      width_px: row.raster_width_px,
      height_px: row.raster_height_px,
      format: 'rgb8_interleaved',
      byte_order: 'row_major_top_to_bottom',
    },

    tiling: {
      tile_w: row.tile_w,
      tile_h: row.tile_h,
      tiles_x: row.tiles_x,
      tiles_y: row.tiles_y,
      order: 'row_major_ty_tx',
      tile_count: row.tile_count,
    },

    hashing: {
      leaf_hash_alg: 'sha256',
      merkle_hash_alg: 'sha256',
      merkle_root_sha256: args.merkle_root_sha256,
    },

    artifacts: {
      pdf_sha256: args.pdf_sha256,
    },

    transport: {
      transport_profile_id: row.transport_profile_id,
      cups_queue: row.cups_queue ?? null,
      cups_job_id: args.cups_job_id ?? null,
      transport_options_hash: row.transport_options_hash ?? null,
      transport_plan_hash: row.transport_plan_hash ?? null,
      lp_args: args.lp_args ?? [],
      lp_args_json: row.lp_args_json ?? null,
    },

    engine: args.engine
      ? {
          engine_build_id: args.engine.engine_build_id,
          git_sha: args.engine.engine_git_sha,
          build_time: args.engine.engine_build_time,
          rip_version: args.engine.rip_version,
          color_pipeline_version: args.engine.color_pipeline_version,
          transport_pipeline_version: args.engine.transport_pipeline_version,
        }
      : {
          engine_build_id: 'unknown',
          git_sha: 'unknown',
          build_time: 'unknown',
          rip_version: 'unknown',
          color_pipeline_version: 'unknown',
          transport_pipeline_version: 'unknown',
        },

    timestamps: {
      created_at: row.created_at,
      finalized_at: now,
    },
  };

  const manifestJson = canonicalStringify(doc);
  const manifestHash = sha256Hex(manifestJson);

  // Update manifest row (includes manifest_hash for attestation)
  db.prepare(SQL_FINALIZE_MANIFEST).run(
    args.merkle_root_sha256,
    args.pdf_sha256,
    manifestJson,
    manifestHash,
    now,
    now,
    args.manifest_id,
  );

  // Update job row
  db.prepare(SQL_FINALIZE_JOB).run(
    args.merkle_root_sha256,
    args.pdf_sha256,
    now,
    args.job_id,
  );

  return { manifest_json: manifestJson, manifest_hash: manifestHash };
}
