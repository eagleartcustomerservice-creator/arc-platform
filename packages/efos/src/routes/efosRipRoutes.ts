/**
 * EFOS RIP Engine Routes
 *
 * Routes:
 *   POST   /efos/rip/jobs                                          — create RIP job
 *   GET    /efos/rip/jobs                                          — list RIP jobs
 *   GET    /efos/rip/jobs/:job_id                                  — get job detail
 *   GET    /efos/rip/jobs/:job_id/events                           — get job events
 *   GET    /efos/rip/jobs/:job_id/artifacts                        — get job artifacts
 *   GET    /efos/rip/jobs/:job_id/manifest                         — get job raster manifest
 *   GET    /efos/rip/jobs/:job_id/print-manifest                   — get finalized print manifest v1
 *   POST   /efos/rip/jobs/:job_id/claim                            — claim queued job
 *   POST   /efos/rip/jobs/:job_id/process                          — run full pipeline
 *   POST   /efos/rip/jobs/:job_id/cancel                           — cancel job
 *   GET    /efos/rip/queue/stats                                   — queue statistics
 *   GET    /efos/rip/worker/status                                 — worker configuration
 *   POST   /efos/rip/transport-profiles                            — create transport profile
 *   GET    /efos/rip/transport-profiles                            — list transport profiles
 *   GET    /efos/rip/transport-profiles/:id                        — get transport profile
 *   POST   /efos/rip/transport-profiles/:id/activate               — activate profile
 *   POST   /efos/rip/transport-profiles/:id/deprecate              — deprecate profile
 *   POST   /efos/rip/transport-profiles/:id/preflight              — run preflight check
 *   POST   /efos/rip/transport-profiles/:id/preflight-manifest     — preflight with manifest (10 gates)
 *   GET    /efos/rip/jobs/:job_id/print-manifest/verify            — verify manifest integrity + signature
 *   GET    /efos/rip/jobs/:job_id/attestation                     — get anchor attestation
 *   POST   /efos/rip/jobs/:job_id/attestation/anchor              — record chain anchor binding (immutability gate)
 *   POST   /efos/rip/jobs/:job_id/attestation/rotate             — rotate attestation (new attestation, preserve old)
 *   GET    /efos/rip/jobs/:job_id/attestation/verify              — verify attestation integrity + signature
 *   POST   /efos/rip/jobs/:job_id/incidents/sla-ready-unanchored  — idempotent open/return SLA incident
 */
import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import EfosRipService from '../services/efosRipService.js';
import EfosTransportService from '../services/efosTransportService.js';
import { createStage2Pipeline } from '../services/efosRipPipeline.js';
import { createEfosRipJobSchema, listEfosRipJobsSchema } from '../schemas/efosRip.js';
import { createTransportProfileSchema, listTransportProfilesSchema } from '../schemas/efosTransport.js';
import { getJobManifestParamsSchema, verifyManifestParamsSchema } from '../schemas/efosManifest.js';
import {
  getAttestationParamsSchema,
  postAnchorParamsSchema,
  postAnchorBodySchema,
  verifyAttestationParamsSchema,
  postRotateParamsSchema,
} from '../schemas/efosAttestation.js';
import { verifyManifestHash } from '../services/efosManifestSigning.js';
import { recordChainAnchor, rotateAttestation } from '../services/efosAttestationService.js';
import { validateTxHashByKind } from '../services/efosTxHashValidation.js';
import type { TxHashKind } from '../services/efosTxHashValidation.js';
import {
  sendOk,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendConflict,
  sendError,
} from '@arc/shared/utils/response';
import { sha256Hex, nowIso } from '../services/efosUtil.js';
import { createHash } from 'crypto';
import type { EfosRipJobStatus, EfosTransportStatus } from '../types/efosRip.js';

export default async function efosRipRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;
  const logger = fastify.log;
  const ripService = new EfosRipService(db, logger);
  const transportService = new EfosTransportService(db, logger);

  function actorId(request: FastifyRequest): string {
    return (request as any).actor?.person_id ?? 'system';
  }

  // ── POST /efos/rip/jobs — create RIP job ──────────────────────
  fastify.post(
    '/efos/rip/jobs',
    { schema: { body: createEfosRipJobSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const body = request.body as any;
        const jobId = ripService.createJob(
          {
            sourceFilePath: body.sourceFilePath,
            dpiX: body.dpiX,
            dpiY: body.dpiY,
            tileSize: body.tileSize,
            transportProfileId: body.transportProfileId,
            engineBuildId: body.engineBuildId,
            policyHash: body.policyHash,
            presetHash: body.presetHash,
            bundleHash: body.bundleHash,
            outputDir: body.outputDir,
            // Geometry
            widthIn: body.widthIn,
            heightIn: body.heightIn,
            fitMode: body.fitMode,
            // Color
            normalizationIntent: body.normalizationIntent,
            outputIntent: body.outputIntent,
            mediaIccProfileId: body.mediaIccProfileId,
            // Metadata
            title: body.title,
            // Layout & finishing
            borderSizeIn: body.borderSizeIn,
            borderColor: body.borderColor,
            cropMarks: body.cropMarks,
            rollWidthIn: body.rollWidthIn,
            cutMode: body.cutMode,
          },
          actorId(request),
        );

        const job = ripService.getJob(jobId);
        return sendCreated(reply, { job });
      } catch (err: unknown) {
        return sendBadRequest(reply, (err as Error).message);
      }
    },
  );

  // ── GET /efos/rip/jobs — list RIP jobs ────────────────────────
  fastify.get(
    '/efos/rip/jobs',
    { schema: { querystring: listEfosRipJobsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as any;
      const anchoredRaw = query.anchored as string | undefined;
      const ageBucket = (query.age_bucket ?? '') as string;
      const readyRaw = (query.ready ?? '') as string;
      const readyAgeBucket = (query.ready_age_bucket ?? '') as string;

      // age_bucket is only valid in an unanchored view
      if (ageBucket && anchoredRaw !== '0') {
        return sendBadRequest(reply, 'age_bucket requires anchored=0');
      }

      // ready_age_bucket requires both anchored=0 and ready=1
      if (readyAgeBucket && anchoredRaw !== '0') {
        return sendBadRequest(reply, 'ready_age_bucket requires anchored=0');
      }
      if (readyAgeBucket && readyRaw !== '1') {
        return sendBadRequest(reply, 'ready_age_bucket requires ready=1');
      }

      const result = ripService.listJobs({
        status: query.status as EfosRipJobStatus | undefined,
        anchored: anchoredRaw !== undefined ? (Number(anchoredRaw) as 0 | 1) : undefined,
        age_bucket: ageBucket || undefined,
        ready: readyRaw === '1' ? true : undefined,
        ready_age_bucket: readyAgeBucket || undefined,
        limit: query.limit ? Number(query.limit) : undefined,
        offset: query.offset ? Number(query.offset) : undefined,
      });
      return sendOk(reply, result);
    },
  );

  // ── GET /efos/rip/jobs/:job_id — get job detail ───────────────
  fastify.get(
    '/efos/rip/jobs/:job_id',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };
      const job = ripService.getJob(job_id);
      if (!job) return sendNotFound(reply, 'RIP job not found');
      return sendOk(reply, { job });
    },
  );

  // ── GET /efos/rip/jobs/:job_id/events — get job events ────────
  fastify.get(
    '/efos/rip/jobs/:job_id/events',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };
      const job = ripService.getJob(job_id);
      if (!job) return sendNotFound(reply, 'RIP job not found');
      const events = ripService.getJobEvents(job_id);
      return sendOk(reply, { events });
    },
  );

  // ── GET /efos/rip/jobs/:job_id/artifacts — get job artifacts ──
  fastify.get(
    '/efos/rip/jobs/:job_id/artifacts',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };
      const job = ripService.getJob(job_id);
      if (!job) return sendNotFound(reply, 'RIP job not found');
      const artifacts = ripService.getJobArtifacts(job_id);
      return sendOk(reply, { artifacts });
    },
  );

  // ── POST /efos/rip/jobs/:job_id/claim — claim queued job ──────
  fastify.post(
    '/efos/rip/jobs/:job_id/claim',
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const { job_id } = request.params as { job_id: string };
        const job = ripService.getJob(job_id);
        if (!job) return sendNotFound(reply, 'RIP job not found');
        if (job.status !== 'queued') {
          return sendBadRequest(reply, `Job is not in queued status (current: ${job.status})`);
        }
        const claimed = ripService.transitionJob(job_id, 'claimed');
        return sendOk(reply, { job: claimed });
      } catch (err: unknown) {
        return sendBadRequest(reply, (err as Error).message);
      }
    },
  );

  // ── POST /efos/rip/jobs/:job_id/process — run full pipeline ───
  fastify.post(
    '/efos/rip/jobs/:job_id/process',
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const { job_id } = request.params as { job_id: string };
        const body = (request.body ?? {}) as { copies?: number };
        const job = ripService.getJob(job_id);
        if (!job) return sendNotFound(reply, 'RIP job not found');

        // Job must be claimed before processing
        if (job.status !== 'claimed') {
          return sendBadRequest(reply, `Job must be claimed before processing (current: ${job.status})`);
        }

        // User-initiated prints always use dryRun=false — the background worker
        // uses EFOS_RIP_WORKER_DRY_RUN for safety, but explicit submissions should print.
        const copies = body.copies && body.copies > 1 ? body.copies : undefined;
        const orchestrator = createStage2Pipeline(ripService, transportService, logger, { dryRun: false, copies });
        const result = await orchestrator.processJob(job_id);

        if (result.success) {
          const updatedJob = ripService.getJob(job_id);
          return sendOk(reply, { job: updatedJob, result });
        } else {
          const updatedJob = ripService.getJob(job_id);
          return sendOk(reply, { job: updatedJob, result });
        }
      } catch (err: unknown) {
        return sendBadRequest(reply, (err as Error).message);
      }
    },
  );

  // ── POST /efos/rip/jobs/:job_id/cancel — cancel job ───────────
  fastify.post(
    '/efos/rip/jobs/:job_id/cancel',
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const { job_id } = request.params as { job_id: string };
        ripService.cancelJob(job_id);
        const job = ripService.getJob(job_id);
        return sendOk(reply, { job });
      } catch (err: unknown) {
        return sendBadRequest(reply, (err as Error).message);
      }
    },
  );

  // ── GET /efos/rip/queue/stats — queue statistics ──────────────
  fastify.get(
    '/efos/rip/queue/stats',
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const stats = ripService.getQueueStats();
      return sendOk(reply, { stats });
    },
  );

  // ── GET /efos/rip/jobs/:job_id/eta — ETA v2 (RIP + Transport) ──
  fastify.get(
    '/efos/rip/jobs/:job_id/eta',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };
      const job = ripService.getJob(job_id);
      if (!job) return sendNotFound(reply, 'RIP job not found');

      const { toEtaPayload } = await import('../lib/eta_v2.js');
      const eta = toEtaPayload(db, job_id);
      return sendOk(reply, { eta });
    },
  );

  // ── GET /efos/rip/queue/stats-v2 — queue stats with ETA v2 for in-progress jobs ──
  fastify.get(
    '/efos/rip/queue/stats-v2',
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const stats = ripService.getQueueStats();

      // Find in-progress jobs and compute ETAs
      const inProgressRows = db.prepare(`
        SELECT job_id, status, raster_width_px, raster_height_px,
               tiles_x, tiles_y, rip_started_at, transport_started_at
        FROM efos_print_jobs
        WHERE status NOT IN ('queued', 'completed', 'failed', 'canceled')
        ORDER BY created_at ASC
        LIMIT 20
      `).all() as Array<{
        job_id: string; status: string;
        raster_width_px: number | null; raster_height_px: number | null;
        tiles_x: number | null; tiles_y: number | null;
        rip_started_at: string | null; transport_started_at: string | null;
      }>;

      const { toEtaPayload } = await import('../lib/eta_v2.js');

      const in_progress = inProgressRows.map(row => ({
        job_id: row.job_id,
        status: row.status,
        geometry: row.raster_width_px != null ? {
          raster_width_px: row.raster_width_px,
          raster_height_px: row.raster_height_px,
          tiles_x: row.tiles_x,
          tiles_y: row.tiles_y,
        } : null,
        eta: toEtaPayload(db, row.job_id),
      }));

      return sendOk(reply, { stats, in_progress });
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // ── Transport Profiles ────────────────────────────────────────
  // ═══════════════════════════════════════════════════════════════

  // ── POST /efos/rip/transport-profiles — create profile ────────
  fastify.post(
    '/efos/rip/transport-profiles',
    { schema: { body: createTransportProfileSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const body = request.body as any;
        const profileId = transportService.createProfile({
          printer_model: body.printer_model,
          driver: body.driver,
          connection: body.connection,
          media_key: body.media_key,
          dpi_x: body.dpi_x,
          dpi_y: body.dpi_y,
          raster_format: body.raster_format,
          lp_options_json: body.lp_options_json,
          pdf_media_box_width_pt: body.pdf_media_box_width_pt,
          pdf_media_box_height_pt: body.pdf_media_box_height_pt,
          description: body.description,
          created_by: actorId(request),
        });

        const profile = transportService.getProfile(profileId);
        return sendCreated(reply, { profile });
      } catch (err: unknown) {
        return sendBadRequest(reply, (err as Error).message);
      }
    },
  );

  // ── GET /efos/rip/transport-profiles — list profiles ──────────
  fastify.get(
    '/efos/rip/transport-profiles',
    { schema: { querystring: listTransportProfilesSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as any;
      const profiles = transportService.listProfiles({
        status: query.status as EfosTransportStatus | undefined,
        printer_model: query.printer_model,
      });
      return sendOk(reply, { profiles });
    },
  );

  // ── GET /efos/rip/transport-profiles/:id — get profile ────────
  fastify.get(
    '/efos/rip/transport-profiles/:id',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { id } = request.params as { id: string };
      const profile = transportService.getProfile(id);
      if (!profile) return sendNotFound(reply, 'Transport profile not found');
      return sendOk(reply, { profile });
    },
  );

  // ── POST /efos/rip/transport-profiles/:id/activate ────────────
  fastify.post(
    '/efos/rip/transport-profiles/:id/activate',
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const { id } = request.params as { id: string };
        const profile = transportService.activateProfile(id);
        return sendOk(reply, { profile });
      } catch (err: unknown) {
        return sendBadRequest(reply, (err as Error).message);
      }
    },
  );

  // ── POST /efos/rip/transport-profiles/:id/deprecate ───────────
  fastify.post(
    '/efos/rip/transport-profiles/:id/deprecate',
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const { id } = request.params as { id: string };
        const profile = transportService.deprecateProfile(id);
        return sendOk(reply, { profile });
      } catch (err: unknown) {
        return sendBadRequest(reply, (err as Error).message);
      }
    },
  );

  // ── POST /efos/rip/transport-profiles/:id/preflight ───────────
  fastify.post(
    '/efos/rip/transport-profiles/:id/preflight',
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const { id } = request.params as { id: string };
        const profile = transportService.getProfile(id);
        if (!profile) return sendNotFound(reply, 'Transport profile not found');

        const body = request.body as any;
        if (!body || !body.rasterPackage) {
          return sendBadRequest(reply, 'rasterPackage is required in request body');
        }

        // Build a minimal RasterPackage from the request
        const rasterPkg = {
          rasterData: Buffer.alloc(0), // not needed for preflight
          width: body.rasterPackage.width,
          height: body.rasterPackage.height,
          dpiX: body.rasterPackage.dpiX,
          dpiY: body.rasterPackage.dpiY,
          sha256: body.rasterPackage.sha256 ?? '',
          screeningVersion: body.rasterPackage.screeningVersion ?? 'error_diffusion_v1',
          format: 'rgb8' as const,
        };

        const result = transportService.runPreflight(rasterPkg, profile);
        return sendOk(reply, { preflight: result });
      } catch (err: unknown) {
        return sendBadRequest(reply, (err as Error).message);
      }
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // ── Stage 2 Additions ──────────────────────────────────────────
  // ═══════════════════════════════════════════════════════════════

  // ── GET /efos/rip/worker/status — worker configuration ─────────
  fastify.get(
    '/efos/rip/worker/status',
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const { EfosRipWorker } = await import('../jobs/efosRipWorker.js');
      const enabled = EfosRipWorker.isEnabledByEnv();
      return sendOk(reply, {
        worker: {
          enabled,
          poll_interval_ms: parseInt(process.env.EFOS_RIP_WORKER_POLL_MS || '5000'),
          dry_run: process.env.EFOS_RIP_WORKER_DRY_RUN === 'true' ||
            (!process.env.EFOS_RIP_WORKER_DRY_RUN && (process.env.NODE_ENV === 'test' || process.env.NODE_ENV === 'development')),
          worker_id: process.env.EFOS_RIP_WORKER_ID || 'efos-rip-worker-01',
          cups_poll_ms: parseInt(process.env.EFOS_RIP_CUPS_POLL_MS || '5000'),
          cups_timeout_ms: parseInt(process.env.EFOS_RIP_CUPS_TIMEOUT_MS || '300000'),
        },
      });
    },
  );

  // ── GET /efos/rip/jobs/:job_id/manifest — get raster manifest ──
  fastify.get(
    '/efos/rip/jobs/:job_id/manifest',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };
      const job = ripService.getJob(job_id);
      if (!job) return sendNotFound(reply, 'RIP job not found');

      if (!job.raster_manifest_json) {
        return sendNotFound(reply, 'No raster manifest available for this job');
      }

      try {
        const manifest = JSON.parse(job.raster_manifest_json);
        return sendOk(reply, { manifest });
      } catch {
        return sendBadRequest(reply, 'Failed to parse raster manifest');
      }
    },
  );

  // ── GET /efos/rip/jobs/:job_id/print-manifest — finalized print manifest v1 ──
  //
  // Response contract:
  //   200 — Finalized manifest with all hashes
  //   404 — Job not found
  //   409 — Manifest not created / not finalized / incomplete
  fastify.get(
    '/efos/rip/jobs/:job_id/print-manifest',
    { schema: { params: getJobManifestParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };

      // 1. Job must exist
      const job = db
        .prepare('SELECT job_id, manifest_id FROM efos_print_jobs WHERE job_id = ?')
        .get(job_id) as { job_id: string; manifest_id: string | null } | undefined;

      if (!job) {
        return sendNotFound(reply, 'Job not found');
      }

      // 2. Manifest must be created
      if (!job.manifest_id) {
        return sendConflict(reply, 'Manifest not created for this job yet');
      }

      // 3. Manifest row must exist (LEFT JOIN pubkey registry for signature resolution)
      const m = db
        .prepare(
          `SELECT m.manifest_id, m.job_id, m.manifest_json, m.finalized_at,
                  m.merkle_root_sha256, m.pdf_sha256, m.transport_options_hash,
                  m.transport_plan_hash, m.lp_args_json,
                  m.engine_build_id, m.engine_git_sha,
                  m.manifest_hash, m.manifest_sig_alg, m.manifest_signature_b64,
                  m.manifest_pubkey_id, m.manifest_signed_at,
                  sp.pubkey_pem
           FROM efos_print_manifests m
           LEFT JOIN efos_signing_pubkeys sp ON sp.pubkey_id = m.manifest_pubkey_id
           WHERE m.manifest_id = ?`,
        )
        .get(job.manifest_id) as {
        manifest_id: string;
        job_id: string;
        manifest_json: string | null;
        finalized_at: string | null;
        merkle_root_sha256: string | null;
        pdf_sha256: string | null;
        transport_options_hash: string | null;
        transport_plan_hash: string | null;
        lp_args_json: string | null;
        engine_build_id: string | null;
        engine_git_sha: string | null;
        manifest_hash: string | null;
        manifest_sig_alg: string | null;
        manifest_signature_b64: string | null;
        manifest_pubkey_id: string | null;
        manifest_signed_at: string | null;
        pubkey_pem: string | null;
      } | undefined;

      if (!m) {
        return sendConflict(reply, 'Manifest reference exists but manifest row is missing');
      }

      // 4. Must be finalized
      if (!m.finalized_at || !m.manifest_json) {
        return sendConflict(reply, 'Manifest exists but is not finalized yet');
      }

      // 5. All required hashes must be present
      if (!m.merkle_root_sha256 || !m.pdf_sha256 || !m.transport_options_hash) {
        return sendConflict(reply, 'Manifest finalized but missing required hash fields');
      }

      // 6. Use stored manifest_hash (fall back to computed for backwards compat)
      const manifest_hash = m.manifest_hash ?? sha256Hex(m.manifest_json);

      return reply.code(200).send({
        ok: true,
        job_id: m.job_id,
        manifest_id: m.manifest_id,
        manifest_hash,
        manifest_json: m.manifest_json,
        merkle_root_sha256: m.merkle_root_sha256,
        pdf_sha256: m.pdf_sha256,
        transport_options_hash: m.transport_options_hash,
        transport_plan_hash: m.transport_plan_hash ?? null,
        lp_args_json: m.lp_args_json ?? null,
        engine_build_id: m.engine_build_id ?? null,
        engine_git_sha: m.engine_git_sha ?? null,
        signature: {
          alg: m.manifest_sig_alg ?? null,
          signature_b64: m.manifest_signature_b64 ?? null,
          pubkey_id: m.manifest_pubkey_id ?? null,
          signed_at: m.manifest_signed_at ?? null,
          pubkey_pem: m.pubkey_pem ?? null,
        },
        finalized_at: m.finalized_at,
      });
    },
  );

  // ── GET /efos/rip/jobs/:job_id/print-manifest/verify — verify manifest integrity + signature ──
  //
  // Response contract:
  //   200 — Verification result { verified, reasons[], signature }
  //   404 — Job not found
  fastify.get(
    '/efos/rip/jobs/:job_id/print-manifest/verify',
    { schema: { params: verifyManifestParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };
      const reasons: string[] = [];

      // 1. Job must exist
      const job = db
        .prepare('SELECT job_id, manifest_id FROM efos_print_jobs WHERE job_id = ?')
        .get(job_id) as { job_id: string; manifest_id: string | null } | undefined;

      if (!job) {
        return sendNotFound(reply, 'Job not found');
      }

      // 2. Manifest must be created
      if (!job.manifest_id) {
        return reply.code(200).send({
          ok: true,
          verified: false,
          reasons: ['manifest_not_created'],
          stored_manifest_hash: null,
          computed_manifest_hash: null,
          signature: null,
        });
      }

      // 3. Fetch manifest with LEFT JOIN pubkey
      const m = db
        .prepare(
          `SELECT m.manifest_id, m.manifest_json, m.finalized_at,
                  m.manifest_hash, m.manifest_sig_alg, m.manifest_signature_b64,
                  m.manifest_pubkey_id, sp.pubkey_pem
           FROM efos_print_manifests m
           LEFT JOIN efos_signing_pubkeys sp ON sp.pubkey_id = m.manifest_pubkey_id
           WHERE m.manifest_id = ?`,
        )
        .get(job.manifest_id) as {
        manifest_id: string;
        manifest_json: string | null;
        finalized_at: string | null;
        manifest_hash: string | null;
        manifest_sig_alg: string | null;
        manifest_signature_b64: string | null;
        manifest_pubkey_id: string | null;
        pubkey_pem: string | null;
      } | undefined;

      if (!m) {
        return reply.code(200).send({
          ok: true,
          verified: false,
          reasons: ['manifest_row_missing'],
          stored_manifest_hash: null,
          computed_manifest_hash: null,
          signature: null,
        });
      }

      // 4. Must be finalized
      if (!m.finalized_at || !m.manifest_json) {
        return reply.code(200).send({
          ok: true,
          verified: false,
          reasons: ['manifest_not_finalized'],
          stored_manifest_hash: m.manifest_hash ?? null,
          computed_manifest_hash: null,
          signature: null,
        });
      }

      // 5. Recompute hash from manifest_json
      const computedHash = sha256Hex(m.manifest_json);
      const storedHash = m.manifest_hash;

      if (!storedHash) {
        reasons.push('manifest_hash_not_stored');
      } else if (computedHash !== storedHash) {
        reasons.push('manifest_hash_mismatch');
      }

      // 6. Verify signature if present
      let sigVerified: boolean | null = null;

      if (m.manifest_signature_b64 && m.manifest_sig_alg === 'Ed25519') {
        if (!m.pubkey_pem) {
          sigVerified = false;
          reasons.push('pubkey_not_found');
        } else {
          try {
            const hashForVerify = storedHash ?? computedHash;
            sigVerified = verifyManifestHash(hashForVerify, m.manifest_signature_b64, m.pubkey_pem);
            if (!sigVerified) {
              reasons.push('signature_invalid');
            }
          } catch {
            sigVerified = false;
            reasons.push('signature_verification_error');
          }
        }
      } else if (!m.manifest_signature_b64) {
        reasons.push('signature_not_present');
      }

      const verified = reasons.length === 0;

      return reply.code(200).send({
        ok: true,
        verified,
        reasons,
        stored_manifest_hash: storedHash ?? null,
        computed_manifest_hash: computedHash,
        signature: m.manifest_signature_b64
          ? {
              alg: m.manifest_sig_alg ?? null,
              signature_b64: m.manifest_signature_b64,
              pubkey_id: m.manifest_pubkey_id ?? null,
              verified: sigVerified,
            }
          : null,
      });
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // ── Stage 7: Anchor Attestation ────────────────────────────────
  // ═══════════════════════════════════════════════════════════════

  // ── GET /efos/rip/jobs/:job_id/attestation — get anchor attestation ──
  //
  // Response contract:
  //   200 — Attestation details (or attestation: null if not created)
  //   404 — Job not found
  fastify.get(
    '/efos/rip/jobs/:job_id/attestation',
    { schema: { params: getAttestationParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };

      // 1. Job must exist
      const job = db
        .prepare('SELECT job_id, attestation_id FROM efos_print_jobs WHERE job_id = ?')
        .get(job_id) as { job_id: string; attestation_id: string | null } | undefined;

      if (!job) {
        return sendNotFound(reply, 'Job not found');
      }

      // 2. No attestation yet
      if (!job.attestation_id) {
        return reply.code(200).send({
          ok: true,
          job_id,
          attestation: null,
        });
      }

      // 3. Fetch attestation with LEFT JOIN pubkey
      const att = db
        .prepare(
          `SELECT a.*,
                  sp.pubkey_pem
           FROM efos_anchor_attestations a
           LEFT JOIN efos_signing_pubkeys sp ON sp.pubkey_id = a.attestation_pubkey_id
           WHERE a.attestation_id = ?`,
        )
        .get(job.attestation_id) as any | undefined;

      if (!att) {
        return reply.code(200).send({
          ok: true,
          job_id,
          attestation: null,
        });
      }

      return reply.code(200).send({
        ok: true,
        job_id,
        attestation: {
          attestation_id: att.attestation_id,
          attestation_version: att.attestation_version,
          attestation_hash: att.attestation_hash,
          attestation_json: att.attestation_json,
          attested_at: att.attested_at,
          commitments: {
            merkle_root_sha256: att.merkle_root_sha256,
            manifest_hash: att.manifest_hash,
            transport_options_hash: att.transport_options_hash,
          },
          engine: {
            engine_build_id: att.engine_build_id ?? null,
            engine_git_sha: att.engine_git_sha ?? null,
          },
          manifest_signature: {
            alg: att.manifest_sig_alg ?? null,
            signature_b64: att.manifest_signature_b64 ?? null,
            pubkey_id: att.manifest_pubkey_id ?? null,
          },
          signature: {
            alg: att.attestation_sig_alg,
            signature_b64: att.attestation_signature_b64,
            pubkey_id: att.attestation_pubkey_id,
            pubkey_pem: att.pubkey_pem ?? null,
          },
          chain: att.chain
            ? {
                chain: att.chain,
                chain_network: att.chain_network,
                chain_tx_hash: att.chain_tx_hash,
                chain_anchor_type: att.chain_anchor_type,
                anchored_at: att.anchored_at,
              }
            : null,
        },
      });
    },
  );

  // ── POST /efos/rip/jobs/:job_id/attestation/anchor — record chain binding (immutability gate) ──
  //
  // Response contract:
  //   200 — Chain anchor recorded (or idempotent OK for same values)
  //   404 — Job not found
  //   409 — Attestation not created yet / governance breach (different values)
  fastify.post(
    '/efos/rip/jobs/:job_id/attestation/anchor',
    { schema: { params: postAnchorParamsSchema, body: postAnchorBodySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };
      const body = request.body as {
        chain: string;
        chain_network: string;
        chain_tx_hash: string;
        chain_anchor_type: string;
      };

      // 1. Job must exist
      const job = db
        .prepare('SELECT job_id, attestation_id FROM efos_print_jobs WHERE job_id = ?')
        .get(job_id) as { job_id: string; attestation_id: string | null } | undefined;

      if (!job) {
        return sendNotFound(reply, 'Job not found');
      }

      // 2. Attestation must exist
      if (!job.attestation_id) {
        return sendConflict(reply, 'Attestation not created for this job yet');
      }

      // 3. Validate chain/network against registry (enabled only)
      const chainNorm = body.chain.trim().toLowerCase();
      const networkNorm = body.chain_network.trim().toLowerCase();

      const reg = db
        .prepare(
          'SELECT tx_hash_kind FROM efos_chain_network_registry WHERE chain = ? AND network = ? AND is_enabled = 1',
        )
        .get(chainNorm, networkNorm) as { tx_hash_kind: string } | undefined;

      if (!reg) {
        return sendBadRequest(reply, 'Unsupported or disabled chain/network', {
          chain: chainNorm,
          chain_network: networkNorm,
        });
      }

      // 4. Validate tx_hash format against registry tx_hash_kind
      const txVal = validateTxHashByKind({
        kind: reg.tx_hash_kind as TxHashKind,
        tx_hash: body.chain_tx_hash,
      });
      if (!txVal.ok) {
        return sendBadRequest(reply, txVal.message, txVal.details);
      }

      // 5. Record chain anchor (with immutability gate)
      try {
        const result = recordChainAnchor(db, {
          attestation_id: job.attestation_id,
          chain: body.chain,
          chain_network: body.chain_network,
          chain_tx_hash: body.chain_tx_hash,
          chain_anchor_type: body.chain_anchor_type,
        });

        return reply.code(200).send({
          ok: true,
          job_id,
          attestation_id: job.attestation_id,
          anchored_at: result.anchored_at,
          idempotent: result.idempotent,
          chain_anchor_hash: result.chain_anchor_hash,
        });
      } catch (err: unknown) {
        const e = err as Error & { code?: string };
        if (e.code === 'governance.chain_anchor_immutability_breach') {
          return sendError(reply, 409, 'GOVERNANCE_BREACH', e.message);
        }
        return sendBadRequest(reply, e.message);
      }
    },
  );

  // ── POST /efos/rip/jobs/:job_id/attestation/rotate — rotate attestation ──
  //
  // Response contract:
  //   200 — New attestation created, old preserved immutably
  //   404 — Job not found
  //   409 — Attestation not created / not anchored / inputs missing
  fastify.post(
    '/efos/rip/jobs/:job_id/attestation/rotate',
    { schema: { params: postRotateParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };

      try {
        const result = rotateAttestation(db, job_id);

        return reply.code(200).send({
          ok: true,
          job_id,
          attestation_id: result.attestation_id,
          attestation_hash: result.attestation_hash,
          attested_at: result.attested_at,
          previous_attestation_id: result.previous_attestation_id,
        });
      } catch (err: unknown) {
        const e = err as Error & { code?: string };
        if (e.code === 'job_not_found') {
          return sendNotFound(reply, e.message);
        }
        if (
          e.code === 'attestation_not_created' ||
          e.code === 'attestation_not_anchored' ||
          e.code === 'attestation_inputs_missing'
        ) {
          return sendConflict(reply, e.message);
        }
        return sendBadRequest(reply, e.message);
      }
    },
  );

  // ── GET /efos/rip/jobs/:job_id/attestation/verify — verify attestation integrity ──
  //
  // 5-check verification:
  //   1. Attestation hash integrity (recompute from attestation_json)
  //   2. Attestation Ed25519 signature
  //   3. Manifest Ed25519 signature
  //   4. Commitment consistency vs current DB
  //   5. Structural completeness
  //
  // Response contract:
  //   200 — Verification result { verified, reasons[], attestation, manifest }
  //   404 — Job not found
  fastify.get(
    '/efos/rip/jobs/:job_id/attestation/verify',
    { schema: { params: verifyAttestationParamsSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };
      const reasons: string[] = [];

      // 1. Job must exist
      const job = db
        .prepare('SELECT job_id, attestation_id, manifest_id FROM efos_print_jobs WHERE job_id = ?')
        .get(job_id) as { job_id: string; attestation_id: string | null; manifest_id: string | null } | undefined;

      if (!job) {
        return sendNotFound(reply, 'Job not found');
      }

      // 2. Attestation must be created
      if (!job.attestation_id) {
        return reply.code(200).send({
          ok: true,
          verified: false,
          reasons: ['attestation_not_created'],
          attestation: null,
          manifest: null,
        });
      }

      // 3. Fetch attestation + pubkey
      const att = db
        .prepare(
          `SELECT a.*,
                  sp.pubkey_pem
           FROM efos_anchor_attestations a
           LEFT JOIN efos_signing_pubkeys sp ON sp.pubkey_id = a.attestation_pubkey_id
           WHERE a.attestation_id = ?`,
        )
        .get(job.attestation_id) as any | undefined;

      if (!att) {
        return reply.code(200).send({
          ok: true,
          verified: false,
          reasons: ['attestation_row_missing'],
          attestation: null,
          manifest: null,
        });
      }

      // ── Check 1: Attestation hash integrity ──
      const computedAttestationHash = sha256Hex(att.attestation_json);
      if (computedAttestationHash !== att.attestation_hash) {
        reasons.push('stored_attestation_hash_mismatch_computed');
      }

      // ── Check 2: Attestation Ed25519 signature ──
      let attSigVerified: boolean | null = null;
      if (!att.pubkey_pem) {
        attSigVerified = false;
        reasons.push('attestation_pubkey_not_found');
      } else {
        try {
          attSigVerified = verifyManifestHash(
            att.attestation_hash,
            att.attestation_signature_b64,
            att.pubkey_pem,
          );
          if (!attSigVerified) {
            reasons.push('attestation_signature_invalid');
          }
        } catch {
          attSigVerified = false;
          reasons.push('attestation_signature_verification_error');
        }
      }

      // ── Check 3: Manifest Ed25519 signature ──
      let manifestSigVerified: boolean | null = null;
      if (att.manifest_signature_b64 && att.manifest_pubkey_id) {
        const manifestPubkey = db
          .prepare('SELECT pubkey_pem FROM efos_signing_pubkeys WHERE pubkey_id = ?')
          .get(att.manifest_pubkey_id) as { pubkey_pem: string } | undefined;

        if (!manifestPubkey) {
          manifestSigVerified = false;
          reasons.push('manifest_pubkey_not_found');
        } else {
          try {
            manifestSigVerified = verifyManifestHash(
              att.manifest_hash,
              att.manifest_signature_b64,
              manifestPubkey.pubkey_pem,
            );
            if (!manifestSigVerified) {
              reasons.push('manifest_signature_invalid');
            }
          } catch {
            manifestSigVerified = false;
            reasons.push('manifest_signature_verification_error');
          }
        }
      } else if (!att.manifest_signature_b64) {
        reasons.push('manifest_signature_not_present');
      }

      // ── Check 4: Commitment consistency vs current DB ──
      if (job.manifest_id) {
        const manifest = db
          .prepare(
            `SELECT merkle_root_sha256, manifest_hash, transport_options_hash
             FROM efos_print_manifests WHERE manifest_id = ?`,
          )
          .get(job.manifest_id) as {
          merkle_root_sha256: string | null;
          manifest_hash: string | null;
          transport_options_hash: string | null;
        } | undefined;

        if (manifest) {
          if (manifest.manifest_hash && manifest.manifest_hash !== att.manifest_hash) {
            reasons.push('commitment_manifest_hash_mismatch_db');
          }
          if (manifest.merkle_root_sha256 && manifest.merkle_root_sha256 !== att.merkle_root_sha256) {
            reasons.push('commitment_merkle_root_mismatch_db');
          }
          if (manifest.transport_options_hash && manifest.transport_options_hash !== att.transport_options_hash) {
            reasons.push('commitment_transport_options_hash_mismatch_db');
          }
        }
      }

      // ── Check 5: Structural completeness ──
      if (!att.attestation_json || !att.attestation_hash || !att.attestation_signature_b64) {
        reasons.push('attestation_structurally_incomplete');
      }

      const verified = reasons.length === 0;

      return reply.code(200).send({
        ok: true,
        verified,
        reasons,
        attestation: {
          attestation_id: att.attestation_id,
          attestation_hash: att.attestation_hash,
          computed_attestation_hash: computedAttestationHash,
          signature_verified: attSigVerified,
        },
        manifest: {
          manifest_hash: att.manifest_hash,
          signature_verified: manifestSigVerified,
        },
      });
    },
  );

  // ── POST /efos/rip/transport-profiles/:id/preflight-manifest ───
  fastify.post(
    '/efos/rip/transport-profiles/:id/preflight-manifest',
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const { id } = request.params as { id: string };
        const profile = transportService.getProfile(id);
        if (!profile) return sendNotFound(reply, 'Transport profile not found');

        const body = request.body as any;
        if (!body || !body.rasterPackage) {
          return sendBadRequest(reply, 'rasterPackage is required in request body');
        }
        if (!body.manifest) {
          return sendBadRequest(reply, 'manifest is required in request body');
        }

        const rasterPkg = {
          rasterData: Buffer.alloc(0),
          width: body.rasterPackage.width,
          height: body.rasterPackage.height,
          dpiX: body.rasterPackage.dpiX,
          dpiY: body.rasterPackage.dpiY,
          sha256: body.rasterPackage.sha256 ?? '',
          screeningVersion: body.rasterPackage.screeningVersion ?? 'error_diffusion_v1',
          format: 'rgb8' as const,
        };

        const result = transportService.runPreflight(rasterPkg, profile, body.manifest);
        return sendOk(reply, { preflight: result });
      } catch (err: unknown) {
        return sendBadRequest(reply, (err as Error).message);
      }
    },
  );

  // ── POST /efos/rip/jobs/:job_id/incidents/sla-ready-unanchored ──
  // Idempotent: returns existing open/acked incident or creates a new one.
  fastify.post(
    '/efos/rip/jobs/:job_id/incidents/sla-ready-unanchored',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { job_id } = request.params as { job_id: string };

      // ── Load SLA policy ────────────────────────────────────────
      let warnH = 1; let critH = 24; let sevH = 168;
      try {
        const policy = db.prepare(`
          SELECT ready_unanchored_warn_hours   AS warnH,
                 ready_unanchored_crit_hours   AS critH,
                 ready_unanchored_severe_hours AS sevH
          FROM efos_sla_policy WHERE policy_id = 'default'
        `).get() as { warnH: number; critH: number; sevH: number } | undefined;
        if (policy) { warnH = Number(policy.warnH); critH = Number(policy.critH); sevH = Number(policy.sevH); }
      } catch (_) { /* table absent in test env – use defaults */ }

      // ── Load job eligibility ───────────────────────────────────
      const r = db.prepare(`
        SELECT j.job_id, j.attestation_id, j.manifest_id,
               a.chain AS chain, a.chain_network AS network,
               a.chain_tx_hash AS tx_hash,
               m.finalized_at AS manifest_finalized_at,
               CASE WHEN m.finalized_at IS NOT NULL
                 THEN (julianday('now') - julianday(m.finalized_at)) * 24.0
                 ELSE NULL
               END AS ready_age_hours
        FROM efos_print_jobs j
        LEFT JOIN efos_anchor_attestations a ON a.attestation_id = j.attestation_id
        LEFT JOIN efos_print_manifests     m ON m.manifest_id = j.manifest_id
        WHERE j.job_id = ?
      `).get(job_id) as any;

      if (!r) return sendNotFound(reply, 'Job not found');
      if (r.tx_hash != null)
        return sendConflict(reply, 'Job is already anchored.');
      if (r.manifest_finalized_at == null || r.ready_age_hours == null)
        return sendConflict(reply, 'Job manifest is not yet finalized.');

      const age = Number(r.ready_age_hours);
      const tier: { severity: 'severe' | 'critical' | 'warning'; threshold: number } | null =
        age >= sevH  ? { severity: 'severe',   threshold: sevH  } :
        age >= critH ? { severity: 'critical', threshold: critH } :
        age >= warnH ? { severity: 'warning',  threshold: warnH } :
        null;

      if (!tier)
        return sendConflict(reply, 'SLA tier is OK; no incident required.');

      const incidentKey = `sla.ready_unanchored|job:${job_id}|th:${tier.threshold}`;

      // ── Idempotency check ──────────────────────────────────────
      const existing = db.prepare(`
        SELECT incident_id, status, severity FROM efos_incidents
        WHERE incident_key = ? AND status IN ('open','acknowledged') LIMIT 1
      `).get(incidentKey) as { incident_id: string; status: string; severity: string } | undefined;

      if (existing)
        return sendOk(reply, { incident_id: existing.incident_id, already_exists: true });

      // ── Create new incident ────────────────────────────────────
      const id = `inc_${createHash('sha256').update(incidentKey).digest('hex').slice(0, 16)}`;
      const t = nowIso();
      const details = JSON.stringify({
        kind: 'sla.ready_unanchored',
        threshold_hours: tier.threshold,
        ready_age_hours: age,
        manifest_finalized_at: r.manifest_finalized_at,
      });
      const message = `Manual open: Ready-but-unanchored job exceeded ${tier.threshold}h SLA (${tier.severity}).`;

      db.prepare(`
        INSERT INTO efos_incidents (
          incident_id, incident_key, kind, severity, status,
          job_id, attestation_id, manifest_id, chain, network,
          first_detected_at, last_detected_at, detected_count,
          ready_finalized_at, ready_age_hours,
          message, details_json, created_at, updated_at
        ) VALUES (?,?,?,?,?, ?,?,?,?,?, ?,?,?, ?,?, ?,?,?,?)
      `).run(
        id, incidentKey, 'sla.ready_unanchored', tier.severity, 'open',
        job_id, r.attestation_id ?? null, r.manifest_id ?? null,
        r.chain ?? null, r.network ?? null,
        t, t, 1,
        r.manifest_finalized_at, age,
        message, details, t, t,
      );

      return reply.code(201).send({ ok: true, incident_id: id, already_exists: false });
    },
  );
}
