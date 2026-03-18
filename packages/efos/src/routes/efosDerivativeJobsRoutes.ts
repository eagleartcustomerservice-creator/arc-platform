/**
 * EFOS Derivative Jobs Routes — Unified Job Management API
 *
 * High-level create/list/detail/progress/cancel surface for the derivative
 * resize pipeline. Wraps plan-building + persistence in a single POST, so
 * callers don't need to call /plan then /render separately.
 *
 * Routes (all under /v1 prefix via Fastify):
 *   POST /efos/derivatives/resize/jobs            — create job (plan + snapshot + enqueue)
 *   GET  /efos/derivatives/resize/jobs            — list jobs (optional ?status=)
 *   GET  /efos/derivatives/resize/jobs/:job_id    — detail
 *   GET  /efos/derivatives/resize/jobs/:job_id/progress — live tile progress
 *   POST /efos/derivatives/resize/jobs/:job_id/cancel   — cancel queued/running job
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { buildResizePlanV1 } from '../services/efosResizePlanner.js';
import { sha256Hex, stableStringify, sha256FileHex, newId, nowIso } from '../services/efosUtil.js';
import {
  sendOk,
  sendBadRequest,
  sendNotFound,
} from '@arc/shared/utils/response';

// ── Spec → plan adapter ──────────────────────────────────────
//
// The high-level spec uses inches + locked_dpi; the planner works in meters + ppm.
// Convert units and delegate to buildResizePlanV1 with a synthetic master_id.

const INCHES_TO_METERS = 0.0254;
const DPI_TO_PPM = 39.3701; // pixels per meter per DPI

interface ResizeSpec {
  mode?: string;
  locked_dpi: number;
  upscale_only?: boolean;
  aspect_tolerance_ppm?: number;
  target_physical: { width_in: number; height_in: number };
  tile_size?: number;
}

function buildPlanFromSpec(
  srcW: number,
  srcH: number,
  kernel: 'nearest' | 'bilinear',
  spec: ResizeSpec,
) {
  const targetPxW = Math.round(spec.target_physical.width_in * spec.locked_dpi);
  const targetPxH = Math.round(spec.target_physical.height_in * spec.locked_dpi);

  if (targetPxW <= 0 || targetPxH <= 0) {
    throw Object.assign(new Error('target_physical dimensions produce zero pixel size'), {
      code: 'efos.derivative.zero_target_dims',
    });
  }

  const scaleX = targetPxW / srcW;
  const scaleY = targetPxH / srcH;

  // Upscale-only gate
  if ((spec.upscale_only ?? true) && (scaleX < 1 || scaleY < 1)) {
    throw Object.assign(
      new Error(`Downscale rejected (scale_x=${scaleX.toFixed(4)}, scale_y=${scaleY.toFixed(4)})`),
      { code: 'efos.derivative.downscale_rejected', details: { scaleX, scaleY } },
    );
  }

  // Aspect-ratio tolerance gate (ppm = parts-per-million)
  const srcAspect = srcW / srcH;
  const tgtAspect = targetPxW / targetPxH;
  const tolerancePpm = spec.aspect_tolerance_ppm ?? 500;
  const diffPpm = Math.abs((srcAspect - tgtAspect) / srcAspect) * 1_000_000;
  if (diffPpm > tolerancePpm) {
    throw Object.assign(
      new Error(`Aspect mismatch exceeds tolerance (diff=${diffPpm.toFixed(0)} ppm, max=${tolerancePpm} ppm)`),
      { code: 'efos.derivative.aspect_mismatch', details: { diffPpm, tolerancePpm } },
    );
  }

  const ppm = Math.round(spec.locked_dpi * DPI_TO_PPM);
  const physW = spec.target_physical.width_in * INCHES_TO_METERS;
  const physH = spec.target_physical.height_in * INCHES_TO_METERS;
  const tileSize = spec.tile_size ?? 512;

  const result = buildResizePlanV1(
    { master_id: '_adhoc_', width_px: srcW, height_px: srcH, ppm },
    { physical_width_m: physW, physical_height_m: physH, kernel, tile_size: tileSize },
  );

  if (!result.ok) {
    throw Object.assign(new Error(result.message ?? 'Plan build failed'), {
      code: result.code ?? 'efos.derivative.plan_failed',
    });
  }

  return result.plan;
}

// ── Route handler ────────────────────────────────────────────

export default async function efosDerivativeJobsRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  // ── POST /efos/derivatives/resize/jobs ───────────────────
  fastify.post(
    '/efos/derivatives/resize/jobs',
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const body = request.body as any;

        const srcPath = String(body?.src_path ?? '').trim();
        const srcW = Number(body?.src_px?.w);
        const srcH = Number(body?.src_px?.h);
        const kernel = (body?.kernel ?? 'bilinear') as string;
        const spec: ResizeSpec = body?.spec;

        // ── Input validation ──
        if (!srcPath) {
          return sendBadRequest(reply, 'src_path is required', { code: 'efos.derivative.missing_src_path' });
        }
        if (!Number.isFinite(srcW) || srcW <= 0 || !Number.isFinite(srcH) || srcH <= 0) {
          return sendBadRequest(reply, 'src_px.w and src_px.h must be positive integers', {
            code: 'efos.derivative.missing_src_dims',
          });
        }
        if (kernel !== 'nearest' && kernel !== 'bilinear') {
          return sendBadRequest(reply, 'kernel must be "nearest" or "bilinear"', {
            code: 'efos.derivative.bad_kernel',
          });
        }
        if (!spec || typeof spec !== 'object') {
          return sendBadRequest(reply, 'spec object is required', { code: 'efos.derivative.missing_spec' });
        }
        if (!spec.locked_dpi || spec.locked_dpi <= 0) {
          return sendBadRequest(reply, 'spec.locked_dpi must be positive', {
            code: 'efos.derivative.bad_locked_dpi',
          });
        }
        if (!spec.target_physical?.width_in || !spec.target_physical?.height_in) {
          return sendBadRequest(reply, 'spec.target_physical.width_in and height_in are required', {
            code: 'efos.derivative.missing_target_physical',
          });
        }

        // ── Build + validate resize plan ──
        let plan: any;
        try {
          plan = buildPlanFromSpec(srcW, srcH, kernel as 'nearest' | 'bilinear', spec);
        } catch (e: any) {
          return reply.code(400).send({
            error: {
              code: e?.code ?? 'efos.derivative.plan_failed',
              message: e?.message ?? String(e),
              details: e?.details ?? null,
            },
          });
        }

        // ── Hash immutable inputs ──
        const srcSha256 = await sha256FileHex(srcPath).catch(() => 'file_not_found');

        const resizeSpecJson = JSON.stringify(spec);
        const planPayload = { plan, spec, kernel };
        const planJson = stableStringify(planPayload);
        const planHash = sha256Hex(planJson);

        // ── Compute derived geometry ──
        const tileSize = spec.tile_size ?? 512;
        const gridW = Math.ceil(plan.target_width_px / tileSize);
        const gridH = Math.ceil(plan.target_height_px / tileSize);
        const tilesTotal = gridW * gridH;

        // ── Idempotency: same plan_hash = return existing job ──
        const existing = db.prepare(
          `SELECT job_id, status, tiles_total, tiles_done, merkle_root FROM efos_derivative_jobs WHERE plan_hash = ?`,
        ).get(planHash) as any;

        if (existing) {
          return sendOk(reply, {
            id: existing.job_id,
            status: existing.status,
            tiles_total: existing.tiles_total,
            tiles_done: existing.tiles_done,
            merkle_root_sha256: existing.merkle_root ?? null,
            idempotent: true,
          });
        }

        // ── Persist queued job ──
        const jobId = newId();
        const createdAt = nowIso();

        db.prepare(`
          INSERT INTO efos_derivative_jobs (
            job_id, plan_hash, plan_json, status, tiles_total, tiles_done,
            src_path, src_sha256, resize_spec_json, kernel,
            out_px_w, out_px_h, grid_w, grid_h,
            created_at, updated_at
          ) VALUES (?, ?, ?, 'queued', ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          jobId, planHash, JSON.stringify(plan), tilesTotal,
          srcPath, srcSha256, resizeSpecJson, kernel,
          plan.target_width_px, plan.target_height_px, gridW, gridH,
          createdAt, createdAt,
        );

        return sendOk(
          reply,
          {
            id: jobId,
            status: 'queued',
            plan_hash: planHash,
            src_sha256: srcSha256,
            dst_px: { w: plan.target_width_px, h: plan.target_height_px },
            scale: { x: plan.scale_x, y: plan.scale_y },
            grid: { w: gridW, h: gridH },
            tiles_total: tilesTotal,
          },
          201,
        );
      } catch (err: unknown) {
        return sendBadRequest(reply, (err as Error).message);
      }
    },
  );

  // ── GET /efos/derivatives/resize/jobs ────────────────────
  fastify.get(
    '/efos/derivatives/resize/jobs',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const q = request.query as any;
      const status = q.status ? String(q.status) : null;
      const limit = Math.min(Number(q.limit ?? 50), 200);

      const rows = status
        ? db.prepare(`
            SELECT job_id, status, kernel, src_path, out_px_w, out_px_h,
                   grid_w, grid_h, tiles_total, tiles_done,
                   merkle_root, plan_hash, created_at, finalized_at
            FROM efos_derivative_jobs
            WHERE status = ?
            ORDER BY created_at DESC LIMIT ?
          `).all(status, limit)
        : db.prepare(`
            SELECT job_id, status, kernel, src_path, out_px_w, out_px_h,
                   grid_w, grid_h, tiles_total, tiles_done,
                   merkle_root, plan_hash, created_at, finalized_at
            FROM efos_derivative_jobs
            ORDER BY created_at DESC LIMIT ?
          `).all(limit);

      // Normalize field names for the UI (job_id → id, merkle_root → merkle_root_sha256)
      const normalized = (rows as any[]).map((r) => ({
        id: r.job_id,
        status: r.status,
        kernel: r.kernel ?? null,
        src_path: r.src_path ?? null,
        out_px_w: r.out_px_w ?? null,
        out_px_h: r.out_px_h ?? null,
        grid_w: r.grid_w ?? null,
        grid_h: r.grid_h ?? null,
        tiles_total: r.tiles_total,
        tiles_done: r.tiles_done,
        merkle_root_sha256: r.merkle_root ?? null,
        plan_hash: r.plan_hash,
        created_at: r.created_at,
        finalized_at: r.finalized_at ?? null,
      }));

      return sendOk(reply, normalized);
    },
  );

  // ── GET /efos/derivatives/resize/jobs/:job_id ────────────
  fastify.get(
    '/efos/derivatives/resize/jobs/:job_id',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };

      const row = db.prepare(`SELECT * FROM efos_derivative_jobs WHERE job_id = ?`).get(job_id) as any;
      if (!row) {
        return sendNotFound(reply, `Derivative job not found: ${job_id}`);
      }

      return sendOk(reply, {
        id: row.job_id,
        status: row.status,
        kernel: row.kernel ?? null,
        src_path: row.src_path ?? null,
        src_sha256: row.src_sha256 ?? null,
        out_px_w: row.out_px_w ?? null,
        out_px_h: row.out_px_h ?? null,
        grid_w: row.grid_w ?? null,
        grid_h: row.grid_h ?? null,
        tiles_total: row.tiles_total,
        tiles_done: row.tiles_done,
        merkle_root_sha256: row.merkle_root ?? null,
        plan_hash: row.plan_hash,
        resize_plan_json: row.plan_json ?? null,
        resize_spec_json: row.resize_spec_json ?? null,
        failure_code: row.failure_code ?? null,
        failure_detail: row.failure_detail ?? null,
        created_at: row.created_at,
        updated_at: row.updated_at,
        finalized_at: row.finalized_at ?? null,
      });
    },
  );

  // ── GET /efos/derivatives/resize/jobs/:job_id/progress ───
  fastify.get(
    '/efos/derivatives/resize/jobs/:job_id/progress',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };

      const job = db.prepare(`
        SELECT job_id, status, grid_w, grid_h, tiles_total, tiles_done,
               merkle_root, finalized_at
        FROM efos_derivative_jobs WHERE job_id = ?
      `).get(job_id) as any;

      if (!job) {
        return sendNotFound(reply, `Derivative job not found: ${job_id}`);
      }

      const dbTileDone = (db.prepare(`
        SELECT COUNT(*) AS n FROM efos_derivative_resize_tiles WHERE job_id = ?
      `).get(job_id) as any)?.n ?? 0;

      const tilesTotal = (job.grid_w && job.grid_h)
        ? job.grid_w * job.grid_h
        : (job.tiles_total ?? null);

      return sendOk(reply, {
        id: job.job_id,
        status: job.status,
        tiles_done: dbTileDone,
        tiles_total: tilesTotal,
        merkle_root_sha256: job.merkle_root ?? null,
        finalized_at: job.finalized_at ?? null,
        pct: tilesTotal ? Math.round((dbTileDone / tilesTotal) * 100) : null,
      });
    },
  );

  // ── POST /efos/derivatives/resize/jobs/:job_id/cancel ────
  fastify.post(
    '/efos/derivatives/resize/jobs/:job_id/cancel',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };

      const job = db.prepare(
        `SELECT job_id, status FROM efos_derivative_jobs WHERE job_id = ?`,
      ).get(job_id) as any;

      if (!job) {
        return sendNotFound(reply, `Derivative job not found: ${job_id}`);
      }

      if (job.status === 'done' || job.status === 'failed') {
        return sendBadRequest(reply, `Job ${job_id} is already terminal (status: ${job.status})`, {
          code: 'efos.derivative.not_cancelable',
        });
      }

      const now = nowIso();
      db.prepare(`
        UPDATE efos_derivative_jobs
        SET status = 'failed',
            failure_code = 'user.canceled',
            failure_detail = 'Canceled by admin',
            finalized_at = ?,
            updated_at = ?
        WHERE job_id = ?
      `).run(now, now, job_id);

      return sendOk(reply, { ok: true, id: job_id });
    },
  );
}
