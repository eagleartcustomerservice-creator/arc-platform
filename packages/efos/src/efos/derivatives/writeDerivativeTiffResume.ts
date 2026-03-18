/**
 * EFOS Derivative TIFF Writer — Resume-Safe (v2)
 *
 * Process chain:
 *   1. Open or resume BigTIFF file (header-only on new, reopen on resume)
 *   2. Resume gate: stat(file).size === MAX(committed file_offset+byte_length) or header-only
 *   3. For each tile (ty ASC, tx ASC):
 *        a. Skip if already committed in DB
 *        b. Render tile bytes from ResizingTileSource
 *        c. Reserve file_offset in DB (DB-first — authoritative)
 *        d. Write bytes at reserved offset
 *        e. Commit tile row (file_state='committed', written_at)
 *        f. Bump job.writer_cursor_offset
 *   4. Finalize-from-DB: build TileOffsets/TileByteCounts from committed rows,
 *      append blocks + IFD, patch header FirstIFDOffset
 *   5. Compute output_sha256, Merkle root, manifest JSON, persist job completed
 *
 * Crash safety:
 *   - Crash after reserve but before write → resume will re-render + write (safe overwrite)
 *   - Crash after write but before commit → resume will re-render + write (same offset)
 *   - Crash after commit → resume skips tile
 *   - File size mismatch → hard stop (immutability breach)
 */

import crypto from 'node:crypto';
import fsPromises from 'node:fs/promises';
import { BigTiffResumeWriter } from '../io/tiff/BigTiffResumeWriter.js';
import { verifyCommittedTiles } from './verify/verifyCommittedTiles.js';
import { raiseDerivativeMismatchIncident } from './verify/onVerifyMismatch.js';
import { sha256Hex, stableStringify, nowIso, newId } from '../../services/efosUtil.js';
import { tileLeafHashV1, merkleRootV1, MERKLE_FORMAT_VERSION } from '../../services/efosResizeMerkle.js';
import { tileIdempotencyKeyV1 } from '../../services/efosResizeTileDb.js';
import type { TileSourceLike, DerivativeTiffManifest } from './writeDerivativeTiff.js';

// ── Types ───────────────────────────────────────────────────────

export interface DerivativeTiffResumeParams {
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

export interface WriteDerivativeTiffResumeResult {
  out_path: string;
  tiff_sha256: string;
  icc_sha256: string | null;
  merkle_root_sha256: string | null;
  manifest_path: string;
  manifest_sha256: string;
  ifd_offset: string;
}

// ── Main Function ───────────────────────────────────────────────

/**
 * Write a derivative TIFF with file-level resume safety.
 *
 * Uses the reserve→write→commit protocol: DB offsets are authoritative,
 * file writes happen at reserved offsets, and commit marks bytes as written.
 *
 * @param db - Database handle (better-sqlite3)
 * @param params - Configuration for the write operation
 * @returns TIFF result + manifest result
 */
export async function writeDerivativeTiffWithFileResume(
  db: any,
  params: DerivativeTiffResumeParams,
): Promise<WriteDerivativeTiffResumeResult> {
  const meta = await params.resizingTileSource.getMeta();
  const g = meta.geom;
  const pixelType = params.pixel_type ?? 'u16_rgb';
  const tileCount = g.grid_w * g.grid_h;

  // ── 1. Open or resume BigTIFF file ────────────────────────────

  const writer = new BigTiffResumeWriter(params.out_path);
  const opened = await writer.openOrResume();

  // ── 2. Resume gate ────────────────────────────────────────────
  //
  // File size MUST match the highest committed byte end.
  // If not, the file is corrupt/tampered — hard stop.

  const maxEndRow = db.prepare(`
    SELECT MAX(file_offset + size_bytes) AS max_end
    FROM efos_derivative_resize_tiles
    WHERE job_id = ? AND file_state = 'committed' AND file_offset IS NOT NULL
  `).get(params.derivative_job_id) as { max_end: number | null } | undefined;

  const dbMaxEnd = maxEndRow?.max_end ?? null;

  if (dbMaxEnd !== null) {
    const expected = BigInt(dbMaxEnd);
    if (expected !== opened.fileSize) {
      const err: any = new Error(
        `resume blocked: fileSize(${opened.fileSize}) != dbMaxEnd(${expected})`,
      );
      err.code = 'efos.derivative.resume_size_mismatch';
      err.details = { fileSize: opened.fileSize.toString(), dbMaxEnd: expected.toString() };
      throw err;
    }
  } else {
    // No committed tiles: file should be header-only (16 bytes) or brand new
    if (opened.fileSize !== 16n && opened.mode === 'resume') {
      const err: any = new Error('resume blocked: file exists but no committed DB tile state');
      err.code = 'efos.derivative.resume_orphan_file';
      throw err;
    }
  }

  let cursor = opened.cursor;

  // ── Persist writer header timestamp if first open ──────────────

  if (opened.mode === 'new') {
    db.prepare(`
      UPDATE efos_derivative_jobs
      SET writer_header_written_at = COALESCE(writer_header_written_at, ?),
          writer_cursor_offset = COALESCE(writer_cursor_offset, ?)
      WHERE job_id = ?
    `).run(nowIso(), Number(cursor), params.derivative_job_id);
  }

  // ── 3. Main tile loop (canonical order: ty ASC, tx ASC) ────────

  for (let ty = 0; ty < g.grid_h; ty++) {
    for (let tx = 0; tx < g.grid_w; tx++) {
      const tileIndex = ty * g.grid_w + tx;
      const idem = tileIdempotencyKeyV1(
        params.resize_plan_sha256,
        params.kernel,
        pixelType,
        tx,
        ty,
      );

      // Check if already committed (skip)
      const existing = db.prepare(`
        SELECT file_state, file_offset, size_bytes
        FROM efos_derivative_resize_tiles
        WHERE job_id = ? AND tx = ? AND ty = ?
        LIMIT 1
      `).get(params.derivative_job_id, tx, ty) as
        | { file_state: string | null; file_offset: number | null; size_bytes: number }
        | undefined;

      if (existing?.file_state === 'committed' && existing?.file_offset !== null) {
        continue; // already written to file
      }

      // Render tile bytes
      const tile = await params.resizingTileSource.getTile({ tx, ty });
      const tileSha256 = sha256Hex(tile.data);
      const leafHash = tileLeafHashV1(tileIndex, tileSha256);
      const byteLength = tile.data.byteLength;
      const now = nowIso();

      // ── Reserve offset in DB FIRST (authoritative) ────────────
      //
      // If a row exists but is not committed, we overwrite reservation
      // to current cursor. This is safe because the fileSize==dbMaxEnd
      // gate has already validated file consistency.

      db.prepare(`
        INSERT INTO efos_derivative_resize_tiles
        (tile_id, job_id, idem_key, tile_index, tx, ty, tile_w, tile_h,
         tile_sha256, leaf_hash, size_bytes, created_at,
         file_offset, file_state, reserved_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'reserved', ?)
        ON CONFLICT(job_id, tx, ty) DO UPDATE SET
          idem_key = excluded.idem_key,
          tile_sha256 = excluded.tile_sha256,
          leaf_hash = excluded.leaf_hash,
          size_bytes = excluded.size_bytes,
          file_offset = excluded.file_offset,
          file_state = 'reserved',
          reserved_at = excluded.reserved_at
      `).run(
        newId(),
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
        now,
        Number(cursor),
        now,
      );

      // ── Write bytes at reserved offset ────────────────────────

      await writer.writeBytesAt(cursor, Buffer.from(tile.data));

      // ── Commit (DB confirms tile is written at that offset) ───

      db.prepare(`
        UPDATE efos_derivative_resize_tiles
        SET file_state = 'committed', file_written_at = ?
        WHERE job_id = ? AND tx = ? AND ty = ?
      `).run(nowIso(), params.derivative_job_id, tx, ty);

      // ── Advance cursor + persist ──────────────────────────────

      cursor = cursor + BigInt(byteLength);

      db.prepare(`
        UPDATE efos_derivative_jobs
        SET writer_cursor_offset = ?, tiles_done = tiles_done + 1, updated_at = ?
        WHERE job_id = ?
      `).run(Number(cursor), nowIso(), params.derivative_job_id);
    }
  }

  // ── 4. Finalize gate ─────────────────────────────────────────

  const committedCount = (db.prepare(`
    SELECT COUNT(*) AS n
    FROM efos_derivative_resize_tiles
    WHERE job_id = ? AND file_state = 'committed' AND file_offset IS NOT NULL
  `).get(params.derivative_job_id) as { n: number }).n;

  if (committedCount !== tileCount) {
    const err: any = new Error(
      `finalize blocked: committed tiles ${committedCount}/${tileCount}`,
    );
    err.code = 'efos.derivative.finalize_missing_tiles';
    throw err;
  }

  // ── 5. Load tile offsets/bytecounts in canonical order ────────

  const rows = db.prepare(`
    SELECT tx, ty, tile_index, file_offset, size_bytes, tile_sha256, leaf_hash
    FROM efos_derivative_resize_tiles
    WHERE job_id = ?
    ORDER BY ty ASC, tx ASC
  `).all(params.derivative_job_id) as Array<{
    tx: number;
    ty: number;
    tile_index: number;
    file_offset: number;
    size_bytes: number;
    tile_sha256: string;
    leaf_hash: string;
  }>;

  const tileOffsets = rows.map((r) => BigInt(r.file_offset));
  const tileByteCounts = rows.map((r) => BigInt(r.size_bytes));

  // ── 6. Finalize BigTIFF from DB (append blocks + IFD, patch header) ──

  const fin = await writer.finalizeFromDb({
    imageWidthPx: g.px_w,
    imageHeightPx: g.px_h,
    tileWidthPx: g.tile_w,
    tileHeightPx: g.tile_h,
    gridW: g.grid_w,
    gridH: g.grid_h,
    tileOffsets,
    tileByteCounts,
    lockedDpi: params.locked_dpi,
    iccProfileBytes: params.icc_profile_bytes,
    softwareTag: 'EFOS BigTIFF Resume Writer v1',
    cursor,
  });

  // ── 7. Merkle root from tile leaf hashes (DB canonical order) ──

  const leaves = rows.map((r) => r.leaf_hash);
  const merkleRootSha256 = merkleRootV1(leaves);

  // ── 8. Manifest JSON sidecar ─────────────────────────────────

  const manifest: DerivativeTiffManifest = {
    manifest_version: 'efos.derivative.manifest.v1',
    derivative_job_id: params.derivative_job_id,
    created_at: nowIso(),
    output: {
      type: 'bigtiff.tiled.rgb16',
      path: params.out_path,
      tiff_sha256: fin.tiffSha256,
      icc_sha256: fin.iccSha256,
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
  const manifestPath = `${params.out_path}.manifest.json`;

  await fsPromises.writeFile(manifestPath, manifestJson, 'utf8');

  // ── 9. Persist job finalize fields ───────────────────────────

  db.prepare(`
    UPDATE efos_derivative_jobs
    SET merkle_root = ?,
        out_path = ?,
        out_sha256 = ?,
        manifest_path = ?,
        manifest_sha256 = ?,
        writer_ifd_offset = ?,
        tiles_finalized_at = ?,
        finalized_at = ?,
        status = 'done'
    WHERE job_id = ?
  `).run(
    merkleRootSha256,
    params.out_path,
    fin.tiffSha256,
    manifestPath,
    manifestSha256,
    Number(fin.ifdOffset),
    nowIso(),
    nowIso(),
    params.derivative_job_id,
  );

  // ── 10. Automatic forensic spot-verify ─────────────────────
  //
  // Policy: run a deterministic spot check immediately after every successful
  // finalize.  If any tile mismatches, the incident writer hard-locks the job
  // and marks it 'failed' so downstream never consumes a corrupt artifact.
  // The verify call is best-effort (a thrown error is logged, not re-thrown,
  // so it never masks the successful write result).
  try {
    const verifyResult = await verifyCommittedTiles(db, {
      job_id: params.derivative_job_id,
      mode: 'spot',
      spot_count: 32,
    });
    if (verifyResult.status === 'failed') {
      raiseDerivativeMismatchIncident(db, {
        job_id: params.derivative_job_id,
        verify_run_id: verifyResult.verify_run_id,
        tiles_failed: verifyResult.tiles_failed,
      });
    }
  } catch {
    // Non-fatal: verify errors are recorded inside verifyCommittedTiles;
    // we intentionally do not re-throw so the caller still gets the result.
  }

  return {
    out_path: params.out_path,
    tiff_sha256: fin.tiffSha256,
    icc_sha256: fin.iccSha256,
    merkle_root_sha256: merkleRootSha256,
    manifest_path: manifestPath,
    manifest_sha256: manifestSha256,
    ifd_offset: fin.ifdOffset.toString(),
  };
}
