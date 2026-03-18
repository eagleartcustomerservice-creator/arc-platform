/**
 * EFOS Tile Cache — SQLite Implementation
 *
 * Implements TileCacheStore using the efos_job_tiles and
 * efos_job_tile_checkpoint tables (migration 119).
 *
 * Key properties:
 *   • get() by idem_key (UNIQUE index) — O(log N) lookup
 *   • put() uses INSERT OR IGNORE — idempotent on duplicate idem_key
 *   • checkpoint() uses INSERT ... ON CONFLICT DO UPDATE — upsert
 *   • All operations are synchronous (better-sqlite3) wrapped in the
 *     TileCacheStore interface
 */

import type { Database } from 'better-sqlite3';
import { newId, nowIso } from './efosUtil.js';
import type { CachedTileRecord, TileCacheStore } from '../types/efosRip.js';

export class SqliteTileCacheStore implements TileCacheStore {
  private db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  /** Look up a cached tile by idempotency key */
  get(idemKey: string): CachedTileRecord | null {
    const row = this.db.prepare(
      'SELECT * FROM efos_job_tiles WHERE idem_key = ?',
    ).get(idemKey);
    return (row as CachedTileRecord) ?? null;
  }

  /** Insert a tile into the cache (idempotent via UNIQUE idem_key) */
  put(record: Omit<CachedTileRecord, 'tile_id' | 'created_at'>): void {
    const tileId = newId();
    const now = nowIso();

    this.db.prepare(`
      INSERT OR IGNORE INTO efos_job_tiles (
        tile_id, job_id, idem_key, tile_index, tx, ty,
        tile_w, tile_h, tile_sha256, uri, size_bytes, created_at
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
      record.uri,
      record.size_bytes,
      now,
    );
  }

  /** Update the resume checkpoint for a job */
  checkpoint(jobId: string, nextTileIndex: number, totalTiles: number, cacheDir: string): void {
    const now = nowIso();
    this.db.prepare(`
      INSERT INTO efos_job_tile_checkpoint (job_id, next_tile_index, total_tiles, cache_dir, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(job_id) DO UPDATE SET
        next_tile_index = excluded.next_tile_index,
        updated_at = excluded.updated_at
    `).run(jobId, nextTileIndex, totalTiles, cacheDir, now);
  }

  /** Get the resume checkpoint for a job (null if none) */
  getCheckpoint(jobId: string): { next_tile_index: number; total_tiles: number; cache_dir: string } | null {
    const row = this.db.prepare(
      'SELECT next_tile_index, total_tiles, cache_dir FROM efos_job_tile_checkpoint WHERE job_id = ?',
    ).get(jobId) as { next_tile_index: number; total_tiles: number; cache_dir: string } | undefined;
    return row ?? null;
  }

  /** Get all cached tiles for a job, ordered by tile_index ascending */
  getTilesForJob(jobId: string): CachedTileRecord[] {
    return this.db.prepare(
      'SELECT * FROM efos_job_tiles WHERE job_id = ? ORDER BY tile_index ASC',
    ).all(jobId) as CachedTileRecord[];
  }
}
