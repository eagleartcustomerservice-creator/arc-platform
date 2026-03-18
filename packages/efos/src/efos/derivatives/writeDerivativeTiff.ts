/**
 * EFOS Derivative TIFF Writer — BigTIFF Integration
 *
 * Process chain:
 *   ResizingTileSource (u16 RGB tiles)
 *   -> BigTiffTiledWriter (writes tiles sequentially, records offsets)
 *   -> Close file
 *   -> Compute output_sha256 (via finalize)
 *   -> Manifest finalize (tile hashes -> leaf hashes -> Merkle root + tiff_sha256 + icc_sha256)
 *   -> Persist manifest + merkle_root on derivative job
 *
 * Each tile is:
 *   1. Rendered by the resizing tile source
 *   2. Hashed (tile_sha256)
 *   3. Persisted to efos_derivative_resize_tiles (idempotent via idem_key)
 *   4. Written to the BigTIFF file
 *
 * The manifest is computed from DB rows in canonical order (not memory),
 * ensuring deterministic Merkle roots even after resume-on-retry.
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { BigTiffTiledWriter, type BigTiffWriteResult } from '../io/tiff/BigTiffTiledWriter.js';
import { sha256Hex, stableStringify, nowIso } from '../../services/efosUtil.js';
import { tileLeafHashV1, merkleRootV1, MERKLE_FORMAT_VERSION } from '../../services/efosResizeMerkle.js';
import { tileIdempotencyKeyV1 } from '../../services/efosResizeTileDb.js';

// ── Types ───────────────────────────────────────────────────────

export interface DerivativeTiffParams {
  derivative_job_id: string;
  out_path: string;

  /** Tile source: yields tiles in canonical order (ty ASC, tx ASC) */
  resizingTileSource: TileSourceLike;

  resize_plan_sha256: string;
  kernel: 'nearest' | 'bilinear';

  locked_dpi: number;
  icc_profile_bytes?: Buffer;
  pixel_type?: string; // default: 'u16_rgb'
}

/** Minimal tile source interface (decoupled from ResizingTileSource) */
export interface TileSourceLike {
  getMeta(): Promise<{
    geom: {
      px_w: number;
      px_h: number;
      tile_w: number;
      tile_h: number;
      grid_w: number;
      grid_h: number;
      pixel_type: string;
    };
  }>;
  getTile(coord: { tx: number; ty: number }): Promise<{
    data: Buffer;
    w: number;
    h: number;
  }>;
}

export interface DerivativeTiffManifest {
  manifest_version: string;
  derivative_job_id: string;
  created_at: string;
  output: {
    type: string;
    path: string;
    tiff_sha256: string;
    icc_sha256: string | null;
    dpi: number;
    geom: {
      px_w: number;
      px_h: number;
      tile_w: number;
      tile_h: number;
      grid_w: number;
      grid_h: number;
      pixel_type: string;
    };
  };
  resize: {
    resize_plan_sha256: string;
    kernel: string;
  };
  tiles: {
    leaf_contract: string;
    merkle_contract: string;
    tile_count: number;
    merkle_root_sha256: string | null;
  };
}

export interface WriteDerivativeTiffResult {
  tiff: BigTiffWriteResult;
  manifest: {
    path: string;
    sha256: string;
    merkle_root_sha256: string | null;
  };
}

// ── Main Function ───────────────────────────────────────────────

/**
 * Write a derivative TIFF from a ResizingTileSource, persisting per-tile
 * hashes to the database and finalizing a Merkle-based manifest.
 *
 * @param db - Database handle (better-sqlite3)
 * @param params - Configuration for the write operation
 * @returns TIFF result + manifest result
 */
export async function writeDerivativeTiffAndFinalizeManifest(
  db: any,
  params: DerivativeTiffParams,
): Promise<WriteDerivativeTiffResult> {
  const meta = await params.resizingTileSource.getMeta();
  const g = meta.geom;
  const pixelType = params.pixel_type ?? 'u16_rgb';

  // ── Open BigTIFF writer ──────────────────────────────────────

  const writer = new BigTiffTiledWriter({
    outPath: params.out_path,
    imageWidthPx: g.px_w,
    imageHeightPx: g.px_h,
    tileWidthPx: g.tile_w,
    tileHeightPx: g.tile_h,
    lockedDpi: params.locked_dpi,
    iccProfileBytes: params.icc_profile_bytes,
    softwareTag: 'EFOS BigTIFF Writer v1',
    compression: 'none',
  });

  await writer.open();

  // ── Iterate tiles in canonical order (ty ASC, tx ASC) ────────

  for (let ty = 0; ty < g.grid_h; ty++) {
    for (let tx = 0; tx < g.grid_w; tx++) {
      const tile = await params.resizingTileSource.getTile({ tx, ty });

      // Idempotency key (resume-safe)
      const idem = tileIdempotencyKeyV1(
        params.resize_plan_sha256,
        params.kernel,
        pixelType,
        tx,
        ty,
      );

      // Check if already persisted (resume scenario)
      const exists = db.prepare(
        'SELECT 1 FROM efos_derivative_resize_tiles WHERE job_id = ? AND idem_key = ? LIMIT 1',
      ).get(params.derivative_job_id, idem);

      if (!exists) {
        const tileSha256 = sha256Hex(tile.data);
        const tileIndex = ty * g.grid_w + tx;
        const leafHash = tileLeafHashV1(tileIndex, tileSha256);
        const byteLength = tile.data.byteLength;

        db.prepare(`
          INSERT OR IGNORE INTO efos_derivative_resize_tiles
          (tile_id, job_id, idem_key, tile_index, tx, ty,
           tile_w, tile_h, tile_sha256, leaf_hash, size_bytes, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          crypto.randomBytes(16).toString('hex'),
          params.derivative_job_id,
          idem,
          tileIndex,
          tx,
          ty,
          tile.w,
          tile.h,
          tileSha256,
          leafHash,
          byteLength,
          nowIso(),
        );
      }

      // Always write tile to TIFF file
      // (v1: writer runs in one go once tiles are available)
      await writer.writeTile({
        tx,
        ty,
        w: tile.w,
        h: tile.h,
        bytes: tile.data.buffer.slice(
          tile.data.byteOffset,
          tile.data.byteOffset + tile.data.byteLength,
        ) as ArrayBuffer,
      });
    }
  }

  // ── Finalize TIFF + compute tiff sha256 ──────────────────────

  const tiffRes = await writer.finalize();

  // ── Manifest finalize from DB (canonical order) ──────────────

  const rows = db.prepare(`
    SELECT tx, ty, tile_sha256, leaf_hash, size_bytes
    FROM efos_derivative_resize_tiles
    WHERE job_id = ?
    ORDER BY ty ASC, tx ASC
  `).all(params.derivative_job_id) as any[];

  const leaves = rows.map((r: any) => r.leaf_hash);
  const merkleRootSha256 = merkleRootV1(leaves);

  const manifest: DerivativeTiffManifest = {
    manifest_version: 'efos.derivative.manifest.v1',
    derivative_job_id: params.derivative_job_id,
    created_at: nowIso(),
    output: {
      type: 'bigtiff.tiled.rgb16',
      path: tiffRes.outPath,
      tiff_sha256: tiffRes.tiffSha256,
      icc_sha256: tiffRes.iccSha256,
      dpi: params.locked_dpi,
      geom: {
        px_w: g.px_w,
        px_h: g.px_h,
        tile_w: g.tile_w,
        tile_h: g.tile_h,
        grid_w: g.grid_w,
        grid_h: g.grid_h,
        pixel_type: g.pixel_type,
      },
    },
    resize: {
      resize_plan_sha256: params.resize_plan_sha256,
      kernel: params.kernel,
    },
    tiles: {
      leaf_contract: 'EFOS-DERIV-TILE-V1',
      merkle_contract: 'EFOS-MERKLE-V1',
      tile_count: rows.length,
      merkle_root_sha256: merkleRootSha256,
    },
  };

  const manifestJson = JSON.stringify(manifest, null, 2);
  const manifestSha256 = sha256Hex(manifestJson);

  // Write manifest beside TIFF
  const manifestPath = `${tiffRes.outPath}.manifest.json`;
  await fs.writeFile(manifestPath, manifestJson, 'utf8');

  // Persist on job (includes manifest_path for auditability)
  db.prepare(`
    UPDATE efos_derivative_jobs
    SET merkle_root = ?,
        out_path = ?,
        out_sha256 = ?,
        manifest_path = ?,
        manifest_sha256 = ?,
        tiles_finalized_at = ?,
        finalized_at = ?,
        status = 'done'
    WHERE job_id = ?
  `).run(
    merkleRootSha256,
    tiffRes.outPath,
    tiffRes.tiffSha256,
    manifestPath,
    manifestSha256,
    nowIso(),
    nowIso(),
    params.derivative_job_id,
  );

  return {
    tiff: tiffRes,
    manifest: {
      path: manifestPath,
      sha256: manifestSha256,
      merkle_root_sha256: merkleRootSha256,
    },
  };
}
