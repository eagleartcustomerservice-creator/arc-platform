/**
 * EFOS Derivative — Forensic Readback Verifier
 *
 * Reads committed tile bytes directly from the output BigTIFF file at the
 * stored file_offset and recomputes SHA-256, comparing against the committed
 * tile_sha256 in efos_derivative_resize_tiles.
 *
 * Modes:
 *   spot — deterministic subset (default 32 tiles), stable across retries
 *   full — every committed tile (exhaustive, expensive)
 *
 * Determinism guarantee: same (job_id + plan_hash + out_path) → same seed →
 *   same xorshift32 sequence → same tile indices every run.
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';

function nowIso(): string { return new Date().toISOString(); }

function sha256Hex(buf: Buffer | string): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/** Deterministic xorshift32 PRNG seeded from first 8 hex chars of seedHex. */
function makeRng(seedHex: string): () => number {
  let x = parseInt(seedHex.slice(0, 8), 16) >>> 0;
  return () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >> 17; x >>>= 0;
    x ^= x << 5;  x >>>= 0;
    return x;
  };
}

export type VerifyMode = 'spot' | 'full';

export interface VerifyRunResult {
  verify_run_id: string;
  status: 'passed' | 'failed' | 'error';
  mode: VerifyMode;
  tiles_total: number;
  tiles_checked: number;
  tiles_failed: number;
  seed_sha256: string;
}

/**
 * Run a forensic readback verification pass on a completed derivative job.
 *
 * @param db  better-sqlite3 Database instance
 * @param params.job_id           efos_derivative_jobs.job_id
 * @param params.mode             'spot' | 'full'
 * @param params.spot_count       tiles to sample in spot mode (default 32)
 */
export async function verifyCommittedTiles(
  db: any,
  params: {
    job_id: string;
    mode: VerifyMode;
    spot_count?: number;
  },
): Promise<VerifyRunResult> {
  // ── 1. Load job ──────────────────────────────────────────────
  const job = db.prepare(`
    SELECT job_id, out_path, plan_hash, status, grid_w, grid_h
    FROM efos_derivative_jobs
    WHERE job_id = ?
  `).get(params.job_id) as any;

  if (!job) {
    throw Object.assign(new Error('derivative job not found'), {
      code: 'efos.derivative.not_found',
    });
  }
  if (!job.out_path) {
    throw Object.assign(new Error('no out_path; cannot verify'), {
      code: 'efos.derivative.no_output',
    });
  }

  // ── 2. Load committed tile rows ───────────────────────────────
  const rows = db.prepare(`
    SELECT tx, ty, file_offset, size_bytes AS byte_length, tile_sha256
    FROM efos_derivative_resize_tiles
    WHERE job_id = ? AND file_state = 'committed' AND file_offset IS NOT NULL
    ORDER BY ty ASC, tx ASC
  `).all(params.job_id) as Array<{
    tx: number; ty: number;
    file_offset: number; byte_length: number;
    tile_sha256: string;
  }>;

  const tiles_total = rows.length;
  if (tiles_total === 0) {
    throw Object.assign(new Error('no committed tiles to verify'), {
      code: 'efos.derivative.no_committed_tiles',
    });
  }

  // ── 3. Build deterministic seed ──────────────────────────────
  const seedInput = `EFOS-DERIV-VERIFY-V1
${job.job_id}
${job.plan_hash ?? ''}
${job.out_path}
`;
  const seed_sha256 = sha256Hex(seedInput);

  // ── 4. Create verify run record ───────────────────────────────
  const runId = `dvr_${crypto.randomUUID()}`;
  db.prepare(`
    INSERT INTO efos_derivative_verify_runs
      (id, job_id, mode, seed_sha256, started_at, tiles_total, tiles_checked, tiles_failed, status)
    VALUES (?, ?, ?, ?, ?, ?, 0, 0, 'running')
  `).run(runId, job.job_id, params.mode, seed_sha256, nowIso(), tiles_total);

  // ── 5. Select tiles to check ──────────────────────────────────
  const spotCount = Math.max(1, Math.min(params.spot_count ?? 32, tiles_total));
  const indices: number[] = [];

  if (params.mode === 'full') {
    for (let i = 0; i < tiles_total; i++) indices.push(i);
  } else {
    const rng = makeRng(seed_sha256);
    const seen = new Set<number>();
    while (seen.size < spotCount) {
      seen.add(rng() % tiles_total);
    }
    indices.push(...Array.from(seen).sort((a, b) => a - b));
  }

  // ── 6. Readback loop ─────────────────────────────────────────
  let tiles_failed = 0;
  let tiles_checked = 0;

  const f = await fs.open(job.out_path, 'r');
  try {
    for (const idx of indices) {
      const r = rows[idx];
      const offset = Number(r.file_offset);
      const len = Number(r.byte_length);

      const buf = Buffer.allocUnsafe(len);
      const { bytesRead } = await f.read(buf, 0, len, offset);

      if (bytesRead !== len) {
        tiles_failed++;
        _recordFailure(db, runId, job.job_id, r, r.tile_sha256, 'read_truncated');
      } else {
        const actual = sha256Hex(buf);
        if (actual !== r.tile_sha256) {
          tiles_failed++;
          _recordFailure(db, runId, job.job_id, r, r.tile_sha256, actual);
        }
      }

      tiles_checked++;
      // Flush progress to DB every 8 tiles
      if (tiles_checked % 8 === 0) {
        db.prepare(`
          UPDATE efos_derivative_verify_runs
          SET tiles_checked = ?, tiles_failed = ?
          WHERE id = ?
        `).run(tiles_checked, tiles_failed, runId);
      }
    }
  } catch (err: any) {
    db.prepare(`
      UPDATE efos_derivative_verify_runs
      SET status = 'error', error_code = ?, error_detail = ?,
          completed_at = ?, tiles_checked = ?, tiles_failed = ?
      WHERE id = ?
    `).run(
      err?.code ?? 'verify.io_error',
      String(err?.message ?? err),
      nowIso(), tiles_checked, tiles_failed, runId,
    );
    await f.close();
    throw err;
  }

  await f.close();

  // ── 7. Finalize run ───────────────────────────────────────────
  const status: 'passed' | 'failed' = tiles_failed === 0 ? 'passed' : 'failed';
  db.prepare(`
    UPDATE efos_derivative_verify_runs
    SET status = ?, completed_at = ?, tiles_checked = ?, tiles_failed = ?
    WHERE id = ?
  `).run(status, nowIso(), tiles_checked, tiles_failed, runId);

  return { verify_run_id: runId, status, mode: params.mode, tiles_total, tiles_checked, tiles_failed, seed_sha256 };
}

function _recordFailure(
  db: any,
  runId: string,
  jobId: string,
  r: { tx: number; ty: number; file_offset: number; byte_length: number },
  expected: string,
  actual: string,
): void {
  db.prepare(`
    INSERT INTO efos_derivative_verify_failures
      (id, verify_run_id, job_id, tx, ty, file_offset, byte_length,
       expected_tile_sha256, actual_tile_sha256, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `dvf_${crypto.randomUUID()}`,
    runId, jobId,
    r.tx, r.ty,
    Number(r.file_offset), Number(r.byte_length),
    expected, actual,
    nowIso(),
  );
}
