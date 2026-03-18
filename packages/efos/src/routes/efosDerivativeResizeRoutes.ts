/**
 * EFOS Derivative Resize Routes
 *
 * Routes:
 *   POST /efos/derivatives/resize/plan                       — create a deterministic resize plan
 *   POST /efos/derivatives/resize/render                     — enqueue or inspect a resize render job
 *   GET  /efos/derivatives/resize/jobs/:job_id/verify        — recompute + verify Merkle root
 *   GET  /efos/derivatives/resize/jobs/:job_id/proof/:tile_index — Merkle proof path for a tile
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { createResizePlanSchema, renderResizePlanSchema } from '../schemas/efosDerivativeResize.js';
import { verifyResizeJobParamsSchema, resizeProofParamsSchema } from '../schemas/efosResizeVerify.js';
import { buildResizePlanV1 } from '../services/efosResizePlanner.js';
import { stableStringify, sha256Hex, newId, nowIso } from '../services/efosUtil.js';
import { merkleRootV1, merkleProofPathV1, MERKLE_FORMAT_VERSION } from '../services/efosResizeMerkle.js';
import { getAllTilesOrdered } from '../services/efosResizeTileDb.js';
import {
  sendOk,
  sendBadRequest,
  sendConflict,
  sendNotFound,
} from '@arc/shared/utils/response';
import type { DerivativeResizeSpecV1 } from '../types/efosDerivativeResize.js';

export default async function efosDerivativeResizeRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  // ── POST /efos/derivatives/resize/plan ────────────────────
  fastify.post(
    '/efos/derivatives/resize/plan',
    { schema: { body: createResizePlanSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const body = request.body as any;

        // Look up master asset
        const master = db.prepare(
          'SELECT master_id, pixel_width, pixel_height FROM master_assets WHERE master_id = ?',
        ).get(body.master_id) as any;

        if (!master) {
          return sendBadRequest(reply, `Master asset not found: ${body.master_id}`);
        }

        // Resolve dimensions and ppm from asset_master_facts, then master_assets
        let width_px = 0;
        let height_px = 0;
        let ppm = 11811; // Default: 300 DPI × 39.3701 ≈ 11811 ppm

        try {
          const facts = db.prepare(
            'SELECT width_px, height_px, pixel_density_dpi FROM asset_master_facts WHERE master_id = ?',
          ).get(body.master_id) as any;
          if (facts?.width_px > 0) width_px = facts.width_px;
          if (facts?.height_px > 0) height_px = facts.height_px;
          if (facts?.pixel_density_dpi > 0) {
            ppm = Math.round(facts.pixel_density_dpi * 39.3701);
          }
        } catch (_) { /* best-effort */ }

        // Fallback to master_assets pixel_width/pixel_height
        if (!width_px && master.pixel_width > 0) width_px = master.pixel_width;
        if (!height_px && master.pixel_height > 0) height_px = master.pixel_height;

        if (!width_px || !height_px || width_px <= 0 || height_px <= 0) {
          return sendBadRequest(reply, 'Master asset has no decoded dimensions (width_px, height_px)');
        }

        const result = buildResizePlanV1(
          {
            master_id: body.master_id,
            width_px,
            height_px,
            ppm,
          },
          {
            physical_width_m: body.target_physical_width_m,
            physical_height_m: body.target_physical_height_m,
            kernel: body.kernel,
            tile_size: body.tile_size,
          },
        );

        if (!result.ok) {
          return sendBadRequest(reply, result.message, { code: result.code });
        }

        return sendOk(reply, { plan: result.plan });
      } catch (err: unknown) {
        return sendBadRequest(reply, (err as Error).message);
      }
    },
  );

  // ── POST /efos/derivatives/resize/render ──────────────────
  fastify.post(
    '/efos/derivatives/resize/render',
    { schema: { body: renderResizePlanSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const body = request.body as any;
        const plan: DerivativeResizeSpecV1 = body.plan;
        const dryRun = body.dry_run === true;

        // 1. Verify plan_hash integrity
        const { plan_hash, ...specWithoutHash } = plan;
        const recomputedHash = sha256Hex(stableStringify(specWithoutHash));
        if (recomputedHash !== plan_hash) {
          return sendBadRequest(reply, 'plan_hash integrity failure: hash does not match plan contents', {
            expected: recomputedHash,
            received: plan_hash,
          });
        }

        // 2. Compute tile count for analysis
        const tiles_total = Math.ceil(plan.target_width_px / plan.tile_size)
          * Math.ceil(plan.target_height_px / plan.tile_size);

        // 3. Idempotency check
        const existing = db.prepare(
          'SELECT job_id, status, tiles_total, tiles_done, merkle_root FROM efos_derivative_jobs WHERE plan_hash = ?',
        ).get(plan_hash) as any;

        if (existing) {
          return sendOk(reply, {
            job_id: existing.job_id,
            plan_hash,
            status: existing.status,
            tiles_total: existing.tiles_total,
            tiles_done: existing.tiles_done,
            merkle_root: existing.merkle_root,
            idempotent: true,
          });
        }

        // 4. Dry run — return analysis without creating a job
        if (dryRun) {
          return sendOk(reply, {
            dry_run: true,
            plan_hash,
            tiles_total,
            target_width_px: plan.target_width_px,
            target_height_px: plan.target_height_px,
            scale_x: plan.scale_x,
            scale_y: plan.scale_y,
            kernel: plan.kernel,
            pixel_type: plan.pixel_type,
            estimated_bytes_per_tile: plan.tile_size * plan.tile_size * 6,
          });
        }

        // 5. Insert new job
        const jobId = newId();
        const now = nowIso();

        db.prepare(`
          INSERT INTO efos_derivative_jobs (
            job_id, plan_hash, plan_json, status, tiles_total, tiles_done,
            created_at, updated_at
          ) VALUES (?, ?, ?, 'queued', ?, 0, ?, ?)
        `).run(jobId, plan_hash, JSON.stringify(plan), tiles_total, now, now);

        return sendOk(reply, {
          job_id: jobId,
          plan_hash,
          status: 'queued',
          tiles_total,
          tiles_done: 0,
          merkle_root: null,
        }, 201);
      } catch (err: unknown) {
        if ((err as Error).message?.includes('UNIQUE constraint')) {
          // Race condition: another request created the job
          const existing = db.prepare(
            'SELECT job_id, status, tiles_total, tiles_done, merkle_root FROM efos_derivative_jobs WHERE plan_hash = ?',
          ).get((request.body as any).plan?.plan_hash) as any;

          if (existing) {
            return sendOk(reply, { ...existing, idempotent: true });
          }
          return sendConflict(reply, 'Job already exists for this plan');
        }
        return sendBadRequest(reply, (err as Error).message);
      }
    },
  );

  // ── GET /efos/derivatives/resize/jobs/:job_id/verify ──────
  //
  // Recomputes the Merkle root from stored tile leaf hashes and compares
  // against the stored merkle_root on the job.
  fastify.get(
    '/efos/derivatives/resize/jobs/:job_id/verify',
    { schema: { params: verifyResizeJobParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };
      const reasons: string[] = [];

      // 1. Job must exist
      const job = db.prepare(
        'SELECT * FROM efos_derivative_jobs WHERE job_id = ?',
      ).get(job_id) as any;

      if (!job) {
        return sendNotFound(reply, 'Job not found');
      }

      // 2. Job must be done for verification
      if (job.status !== 'done') {
        return sendOk(reply, {
          verified: false,
          reasons: [`job_status_not_done: ${job.status}`],
          stored_merkle_root: job.merkle_root ?? null,
          recomputed_merkle_root: null,
          tiles_total: job.tiles_total,
          tiles_found: 0,
          merkle_version: job.merkle_version || MERKLE_FORMAT_VERSION,
        });
      }

      // 3. Fetch all tiles ordered by tile_index
      const tiles = getAllTilesOrdered(db, job_id);

      if (tiles.length !== job.tiles_total) {
        reasons.push(`tile_count_mismatch: expected=${job.tiles_total}, found=${tiles.length}`);
      }

      // 4. Verify tile_index continuity (0..N-1)
      for (let i = 0; i < tiles.length; i++) {
        if (tiles[i].tile_index !== i) {
          reasons.push(`tile_index_gap: expected=${i}, found=${tiles[i].tile_index}`);
          break;
        }
      }

      // 5. Recompute Merkle root from leaf_hash values
      const leafHashes = tiles.map(t => t.leaf_hash);
      const recomputed = merkleRootV1(leafHashes);

      // 6. Compare
      if (!recomputed) {
        reasons.push('recomputed_merkle_root_is_null');
      } else if (recomputed !== job.merkle_root) {
        reasons.push('merkle_root_mismatch');
      }

      const verified = reasons.length === 0;

      return sendOk(reply, {
        verified,
        reasons,
        stored_merkle_root: job.merkle_root ?? null,
        recomputed_merkle_root: recomputed,
        tiles_total: job.tiles_total,
        tiles_found: tiles.length,
        merkle_version: job.merkle_version || MERKLE_FORMAT_VERSION,
      });
    },
  );

  // ── GET /efos/derivatives/resize/jobs/:job_id/proof/:tile_index ──
  //
  // Returns the Merkle proof path for a specific tile so a third party
  // can verify inclusion.
  fastify.get(
    '/efos/derivatives/resize/jobs/:job_id/proof/:tile_index',
    { schema: { params: resizeProofParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id, tile_index: tileIndexStr } = request.params as {
        job_id: string;
        tile_index: string;
      };
      const tileIndex = parseInt(tileIndexStr, 10);

      if (isNaN(tileIndex) || tileIndex < 0) {
        return sendBadRequest(reply, 'tile_index must be a non-negative integer');
      }

      // 1. Job must exist
      const job = db.prepare(
        'SELECT * FROM efos_derivative_jobs WHERE job_id = ?',
      ).get(job_id) as any;

      if (!job) {
        return sendNotFound(reply, 'Job not found');
      }

      // 2. Job must be done
      if (job.status !== 'done') {
        return sendBadRequest(reply, `Job not done (status: ${job.status})`);
      }

      // 3. Fetch all tiles ordered
      const tiles = getAllTilesOrdered(db, job_id);
      const leafHashes = tiles.map(t => t.leaf_hash);

      // 4. Verify tile_index in range
      if (tileIndex >= tiles.length) {
        return sendNotFound(reply, `Tile index ${tileIndex} out of range (total: ${tiles.length})`);
      }

      // 5. Get the specific tile
      const targetTile = tiles[tileIndex];

      // 6. Compute proof path
      const proof = merkleProofPathV1(leafHashes, tileIndex);

      if (!proof) {
        return sendBadRequest(reply, 'Failed to compute proof path');
      }

      return sendOk(reply, {
        tile_index: tileIndex,
        tile_sha256: targetTile.tile_sha256,
        leaf_hash: targetTile.leaf_hash,
        proof,
        merkle_root: job.merkle_root ?? null,
        merkle_version: job.merkle_version || MERKLE_FORMAT_VERSION,
      });
    },
  );
}
