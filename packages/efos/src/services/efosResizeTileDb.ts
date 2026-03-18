/**
 * EFOS Derivative Resize — Tile DB Helpers
 *
 * Database operations for efos_derivative_resize_tiles.
 * Follows the SqliteTileCacheStore pattern (efosTileCacheSqlite.ts):
 *   - INSERT OR IGNORE for idempotent persistence
 *   - Ordered retrieval by tile_index for Merkle root computation
 *   - Deterministic idempotency key computation
 */

import { createHash } from 'node:crypto';
import { newId, nowIso } from './efosUtil.js';
import type { EfosResizeTileRow } from '../types/efosDerivativeResize.js';

// ── Idempotency Key ─────────────────────────────────────────

/**
 * Compute the idempotency key for a resize tile.
 *
 * idem_key = sha256(planHash + ":" + kernel + ":" + pixelType + ":" + tx + ":" + ty)
 *
 * Deterministic: same plan + same tile coordinate = same idem_key.
 * Different plan versions = different idem keys (no cache poisoning).
 */
export function tileIdempotencyKeyV1(
  planHash: string,
  kernel: string,
  pixelType: string,
  tx: number,
  ty: number,
): string {
  const canonical = `${planHash}:${kernel}:${pixelType}:${tx}:${ty}`;
  return createHash('sha256').update(canonical).digest('hex');
}

// ── DB Operations ───────────────────────────────────────────

/**
 * Check if a tile result already exists for a given idempotency key.
 */
export function tileExists(db: any, idemKey: string): boolean {
  const row = db.prepare(
    'SELECT 1 FROM efos_derivative_resize_tiles WHERE idem_key = ?',
  ).get(idemKey);
  return row !== undefined;
}

/**
 * Insert a tile result (idempotent via UNIQUE idem_key).
 * Returns true if inserted, false if already existed.
 */
export function insertTileResult(
  db: any,
  record: {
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
  },
): boolean {
  const tileId = newId();
  const now = nowIso();

  const result = db.prepare(`
    INSERT OR IGNORE INTO efos_derivative_resize_tiles (
      tile_id, job_id, idem_key, tile_index, tx, ty,
      tile_w, tile_h, tile_sha256, leaf_hash, size_bytes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    tileId,
    record.job_id,
    record.idem_key,
    record.tile_index,
    record.tx,
    record.ty,
    record.tile_w,
    record.tile_h,
    record.tile_sha256,
    record.leaf_hash,
    record.size_bytes,
    now,
  );

  return result.changes > 0;
}

/**
 * Get all tile results for a job, ordered by tile_index ASC.
 * This ordering is critical for deterministic Merkle root computation.
 */
export function getAllTilesOrdered(
  db: any,
  jobId: string,
): EfosResizeTileRow[] {
  return db.prepare(
    'SELECT * FROM efos_derivative_resize_tiles WHERE job_id = ? ORDER BY tile_index ASC',
  ).all(jobId) as EfosResizeTileRow[];
}

/**
 * Count tiles for a job.
 */
export function countTilesForJob(db: any, jobId: string): number {
  const row = db.prepare(
    'SELECT COUNT(*) as cnt FROM efos_derivative_resize_tiles WHERE job_id = ?',
  ).get(jobId) as { cnt: number };
  return row.cnt;
}

/**
 * Get set of completed tile indices for a job.
 * Used by the worker to determine which tiles to skip on resume.
 */
export function getCompletedTileIndices(
  db: any,
  jobId: string,
): Set<number> {
  const rows = db.prepare(
    'SELECT tile_index FROM efos_derivative_resize_tiles WHERE job_id = ?',
  ).all(jobId) as { tile_index: number }[];
  return new Set(rows.map(r => r.tile_index));
}
