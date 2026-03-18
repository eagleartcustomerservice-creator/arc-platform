/**
 * EFOS Derivative Resize Worker — Resume-on-Retry
 *
 * Main execution loop for resize jobs. Handles:
 *   1. Snapshot immutability gate — freeze geometry/kernel on first run
 *   2. Resume — skip tiles already persisted in efos_derivative_resize_tiles
 *   3. Per-tile: invoke render callback, hash, persist tile result + leaf hash
 *   4. Finalize: compute Merkle root from ordered leaf hashes in DB
 *   5. Update job status to 'done' with merkle_root
 *
 * NOT a polling worker (unlike TileWorker/PrintDerivativeWorker).
 * Called directly from the /render route handler or job dispatch.
 *
 * Designed to be idempotent: can be called multiple times for the same job_id.
 */

import { nowIso } from './efosUtil.js';
import { tileLeafHashV1, merkleRootV1, MERKLE_FORMAT_VERSION } from './efosResizeMerkle.js';
import {
  tileIdempotencyKeyV1,
  insertTileResult,
  getAllTilesOrdered,
  getCompletedTileIndices,
} from './efosResizeTileDb.js';
import type {
  DerivativeResizeSpecV1,
  EfosDerivativeJobRow,
  ResizeWorkerResult,
  TileRenderFn,
} from '../types/efosDerivativeResize.js';

// ── Snapshot Immutability Gate ───────────────────────────────

/**
 * On first run (queued), freeze the plan geometry into snapshot columns.
 * On subsequent runs, verify that the plan matches the frozen snapshot.
 * Reject if different — prevents tampered plans from poisoning in-progress jobs.
 */
function ensureSnapshot(
  db: any,
  job: EfosDerivativeJobRow,
  plan: DerivativeResizeSpecV1,
): void {
  const now = nowIso();

  // Read current snapshot
  const snap = db.prepare(
    'SELECT snap_kernel, snap_pixel_type, snap_tile_size, snap_target_width_px, snap_target_height_px, snap_scale_x, snap_scale_y FROM efos_derivative_jobs WHERE job_id = ?',
  ).get(job.job_id) as any;

  if (!snap?.snap_kernel) {
    // First run — freeze snapshot
    db.prepare(`
      UPDATE efos_derivative_jobs
      SET status = 'running',
          snap_kernel = ?,
          snap_pixel_type = ?,
          snap_tile_size = ?,
          snap_target_width_px = ?,
          snap_target_height_px = ?,
          snap_scale_x = ?,
          snap_scale_y = ?,
          merkle_version = ?,
          updated_at = ?
      WHERE job_id = ?
    `).run(
      plan.kernel,
      plan.pixel_type,
      plan.tile_size,
      plan.target_width_px,
      plan.target_height_px,
      plan.scale_x,
      plan.scale_y,
      MERKLE_FORMAT_VERSION,
      now,
      job.job_id,
    );
    return;
  }

  // Verify snapshot matches
  const mismatches: string[] = [];
  if (snap.snap_kernel !== plan.kernel) mismatches.push(`kernel: ${snap.snap_kernel} vs ${plan.kernel}`);
  if (snap.snap_pixel_type !== plan.pixel_type) mismatches.push(`pixel_type: ${snap.snap_pixel_type} vs ${plan.pixel_type}`);
  if (snap.snap_tile_size !== plan.tile_size) mismatches.push(`tile_size: ${snap.snap_tile_size} vs ${plan.tile_size}`);
  if (snap.snap_target_width_px !== plan.target_width_px) mismatches.push(`target_width: ${snap.snap_target_width_px} vs ${plan.target_width_px}`);
  if (snap.snap_target_height_px !== plan.target_height_px) mismatches.push(`target_height: ${snap.snap_target_height_px} vs ${plan.target_height_px}`);

  if (mismatches.length > 0) {
    throw new Error(`Snapshot immutability violation: ${mismatches.join('; ')}`);
  }

  // Mark as running for retry
  db.prepare(
    'UPDATE efos_derivative_jobs SET status = ?, updated_at = ? WHERE job_id = ?',
  ).run('running', now, job.job_id);
}

// ── Tile Coordinate Generation ──────────────────────────────

interface TileCoord {
  tx: number;
  ty: number;
  tileIndex: number;
}

/**
 * Generate the deterministic tile coordinate list.
 * Order: ty ASC, tx ASC — row-major scan.
 */
function generateTileCoords(plan: DerivativeResizeSpecV1): TileCoord[] {
  const cols = Math.ceil(plan.target_width_px / plan.tile_size);
  const rows = Math.ceil(plan.target_height_px / plan.tile_size);
  const coords: TileCoord[] = [];
  let idx = 0;

  for (let ty = 0; ty < rows; ty++) {
    for (let tx = 0; tx < cols; tx++) {
      coords.push({ tx, ty, tileIndex: idx++ });
    }
  }

  return coords;
}

// ── Main Worker Loop ────────────────────────────────────────

/**
 * Run a resize job to completion (or resume from where it left off).
 *
 * @param db - Database handle
 * @param jobId - The efos_derivative_jobs.job_id
 * @param renderTile - Callback to render a single tile (decoupled from ResizingTileSource)
 * @param log - Optional logger
 */
export async function runResizeJob(
  db: any,
  jobId: string,
  renderTile: TileRenderFn,
  log?: any,
): Promise<ResizeWorkerResult> {
  const startMs = Date.now();
  const logger = log || { info: () => {}, warn: () => {}, error: () => {} };

  // 1. Load job
  const job = db.prepare(
    'SELECT * FROM efos_derivative_jobs WHERE job_id = ?',
  ).get(jobId) as EfosDerivativeJobRow | undefined;

  if (!job) {
    throw new Error(`Resize job not found: ${jobId}`);
  }

  if (job.status === 'done') {
    // Already completed — return existing result
    return {
      job_id: jobId,
      tiles_total: job.tiles_total,
      tiles_done: job.tiles_done,
      tiles_skipped: job.tiles_total,
      merkle_root: job.merkle_root!,
      merkle_version: MERKLE_FORMAT_VERSION,
      duration_ms: 0,
    };
  }

  if (job.status !== 'queued' && job.status !== 'running' && job.status !== 'failed') {
    throw new Error(`Job ${jobId} in unexpected status: ${job.status}`);
  }

  const plan: DerivativeResizeSpecV1 = JSON.parse(job.plan_json);

  // 2. Snapshot gate
  ensureSnapshot(db, job, plan);

  // 3. Generate tile coordinates
  const coords = generateTileCoords(plan);

  // 4. Get already-completed tile indices
  const completedIndices = getCompletedTileIndices(db, jobId);
  let tilesSkipped = 0;
  let tilesDone = completedIndices.size;

  // Update tiles_done to reflect existing state
  db.prepare(
    'UPDATE efos_derivative_jobs SET tiles_done = ?, updated_at = ? WHERE job_id = ?',
  ).run(tilesDone, nowIso(), jobId);

  // 5. Process each tile
  for (const coord of coords) {
    const idemKey = tileIdempotencyKeyV1(
      plan.plan_hash,
      plan.kernel,
      plan.pixel_type,
      coord.tx,
      coord.ty,
    );

    // Resume check
    if (completedIndices.has(coord.tileIndex)) {
      tilesSkipped++;
      continue;
    }

    // Render tile via callback
    const result = await renderTile(coord);

    // Compute versioned leaf hash
    const leafHash = tileLeafHashV1(coord.tileIndex, result.tileSha256);

    // Persist (idempotent)
    insertTileResult(db, {
      job_id: jobId,
      idem_key: idemKey,
      tile_index: coord.tileIndex,
      tx: coord.tx,
      ty: coord.ty,
      tile_w: result.tileW,
      tile_h: result.tileH,
      tile_sha256: result.tileSha256,
      leaf_hash: leafHash,
      size_bytes: result.tileData.length,
    });

    tilesDone++;

    // Update progress
    db.prepare(
      'UPDATE efos_derivative_jobs SET tiles_done = ?, updated_at = ? WHERE job_id = ?',
    ).run(tilesDone, nowIso(), jobId);
  }

  // 6. Finalize: compute Merkle root from DB
  const allTiles = getAllTilesOrdered(db, jobId);
  const leafHashes = allTiles.map(t => t.leaf_hash);
  const merkleRoot = merkleRootV1(leafHashes);

  if (!merkleRoot) {
    throw new Error(`Merkle root computation failed for job ${jobId}: no tiles`);
  }

  // 7. Update job to done
  db.prepare(`
    UPDATE efos_derivative_jobs
    SET status = 'done', merkle_root = ?, tiles_done = ?, updated_at = ?
    WHERE job_id = ?
  `).run(merkleRoot, tilesDone, nowIso(), jobId);

  const durationMs = Date.now() - startMs;

  logger.info?.({
    job_id: jobId,
    tiles_total: coords.length,
    tiles_done: tilesDone,
    tiles_skipped: tilesSkipped,
    merkle_root: merkleRoot,
    duration_ms: durationMs,
  }, 'Resize job completed');

  return {
    job_id: jobId,
    tiles_total: coords.length,
    tiles_done: tilesDone,
    tiles_skipped: tilesSkipped,
    merkle_root: merkleRoot,
    merkle_version: MERKLE_FORMAT_VERSION,
    duration_ms: durationMs,
  };
}
