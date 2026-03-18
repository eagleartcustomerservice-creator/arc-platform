/**
 * EFOS RIP Route Tests
 *
 * Covers EFOS RIP routes (src/routes/efosRipRoutes.ts):
 *   POST   /efos/rip/jobs                              — create RIP job
 *   GET    /efos/rip/jobs                              — list RIP jobs
 *   GET    /efos/rip/jobs/:job_id                      — get job detail
 *   GET    /efos/rip/jobs/:job_id/events               — get job events
 *   POST   /efos/rip/jobs/:job_id/cancel               — cancel job
 *   POST   /efos/rip/transport-profiles                — create transport profile
 *   GET    /efos/rip/transport-profiles                — list transport profiles
 *   POST   /efos/rip/transport-profiles/:id/activate   — activate profile
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../../../src/db/migrate.js';
import efosRipRoutes from '../../src/routes/efosRipRoutes.js';
import { errorHandler } from '../../../../src/utils/response.js';

const ACTOR_ID = `efos-rip-test-${randomUUID().slice(0, 8)}`;

describe('EFOS RIP Routes', () => {
  let app: FastifyInstance;
  let db: any;
  let tmpDir: string;
  let testSourceFile: string;
  let seededProfileId: string;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    // Create a temp directory for test source files
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efos-rip-test-'));

    // Write a small RGB8 test image (4x4 pixels, 3 channels = 48 bytes)
    // Header: width(4) + height(4) + channels(4) + bitDepth(4) = 16 bytes
    // Pixel data: 4 * 4 * 3 = 48 bytes
    // Total: 64 bytes
    const header = Buffer.alloc(16);
    header.writeUInt32LE(4, 0);  // width
    header.writeUInt32LE(4, 4);  // height
    header.writeUInt32LE(3, 8);  // channels
    header.writeUInt32LE(8, 12); // bitDepth
    const pixelData = Buffer.alloc(4 * 4 * 3, 128); // 48 bytes of mid-grey
    testSourceFile = path.join(tmpDir, 'test-image.rgb8');
    fs.writeFileSync(testSourceFile, Buffer.concat([header, pixelData]));

    // Grab the seeded transport profile ID from migration 117
    const seeded = db.prepare(
      `SELECT transport_profile_id FROM efos_transport_profiles WHERE transport_profile_id = 'tp_p9570_enhanced_matte_360'`,
    ).get() as any;
    seededProfileId = seeded?.transport_profile_id ?? 'tp_p9570_enhanced_matte_360';

    app = Fastify({ logger: false });
    app.decorate('db', db);
    app.decorate('requireCapability', () => async () => {});
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      if ((request as any).actor) return;
      (request as any).actor = { person_id: ACTOR_ID };
    });
    app.setErrorHandler(errorHandler);
    await app.register(efosRipRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
    // Clean up temp directory
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  });

  beforeEach(() => {
    // Isolate each test — clear RIP jobs, events, and artifacts between tests
    db.prepare('DELETE FROM efos_artifacts').run();
    db.prepare('DELETE FROM efos_print_job_events').run();
    db.prepare('DELETE FROM efos_print_jobs').run();
    // Do NOT delete transport profiles — keep the seeded one and any created in tests
  });

  // ── Helpers ────────────────────────────────────────────────────────────────

  function validJobPayload(overrides: Record<string, unknown> = {}) {
    return {
      sourceFilePath: testSourceFile,
      dpiX: 360,
      dpiY: 360,
      tileSize: 512,
      transportProfileId: seededProfileId,
      engineBuildId: 'fep-v0.1.0',
      ...overrides,
    };
  }

  function validTransportProfilePayload(overrides: Record<string, unknown> = {}) {
    return {
      printer_model: `TestPrinter-${randomUUID().slice(0, 6)}`,
      driver: 'test-driver-v1',
      connection: 'cups',
      media_key: `test_media_${randomUUID().slice(0, 6)}`,
      dpi_x: 300,
      dpi_y: 300,
      raster_format: 'rgb8',
      description: 'Test transport profile',
      ...overrides,
    };
  }

  // ── POST /efos/rip/jobs ──────────────────────────────────────────────────

  describe('POST /efos/rip/jobs', () => {
    it('creates a RIP job and returns 201 with { ok: true, data: { job } }', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/efos/rip/jobs',
        payload: validJobPayload(),
      });

      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.job, 'response should contain job object');
      assert.ok(body.data.job.job_id, 'job should have a job_id');
      assert.equal(body.data.job.status, 'queued');
      assert.equal(body.data.job.dpi_x, 360);
      assert.equal(body.data.job.dpi_y, 360);
      assert.equal(body.data.job.tile_size, 512);
      assert.equal(body.data.job.engine_build_id, 'fep-v0.1.0');
      assert.equal(body.data.job.transport_profile_id, seededProfileId);
      assert.ok(body.data.job.input_sha256, 'job should have input_sha256');
      assert.ok(body.data.job.job_spec_hash, 'job should have job_spec_hash');
      assert.ok(body.data.job.created_at, 'job should have created_at');
    });

    it('returns 400 for invalid DPI (e.g., 123 not in [300, 360, 600])', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/efos/rip/jobs',
        payload: validJobPayload({ dpiX: 123 }),
      });

      // Fastify schema validation rejects before handler runs
      assert.equal(res.statusCode, 400);
      const body = res.json();
      // Could be schema validation error or app error
      assert.ok(body.ok === false || body.statusCode === 400, 'should return 400 error');
    });
  });

  // ── GET /efos/rip/jobs ───────────────────────────────────────────────────

  describe('GET /efos/rip/jobs', () => {
    it('returns list of all jobs with { ok: true, data: { jobs, total } }', async () => {
      // Create two jobs
      const res1 = await app.inject({
        method: 'POST',
        url: '/efos/rip/jobs',
        payload: validJobPayload(),
      });
      assert.equal(res1.statusCode, 201);

      const res2 = await app.inject({
        method: 'POST',
        url: '/efos/rip/jobs',
        payload: validJobPayload({ engineBuildId: 'fep-v0.2.0' }),
      });
      assert.equal(res2.statusCode, 201);

      const res = await app.inject({
        method: 'GET',
        url: '/efos/rip/jobs',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.jobs), 'data.jobs should be an array');
      assert.equal(body.data.jobs.length, 2);
      assert.equal(body.data.total, 2);
    });

    it('filters jobs by status query param', async () => {
      // Create a job (status = queued)
      const createRes = await app.inject({
        method: 'POST',
        url: '/efos/rip/jobs',
        payload: validJobPayload(),
      });
      assert.equal(createRes.statusCode, 201);
      const jobId = createRes.json().data.job.job_id;

      // Cancel the job so its status changes to 'canceled'
      const cancelRes = await app.inject({
        method: 'POST',
        url: `/efos/rip/jobs/${jobId}/cancel`,
      });
      assert.equal(cancelRes.statusCode, 200);

      // Create another job (still queued)
      const createRes2 = await app.inject({
        method: 'POST',
        url: '/efos/rip/jobs',
        payload: validJobPayload({ engineBuildId: 'fep-v0.3.0' }),
      });
      assert.equal(createRes2.statusCode, 201);

      // Filter by status=queued — should only return the second job
      const res = await app.inject({
        method: 'GET',
        url: '/efos/rip/jobs?status=queued',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.jobs.length, 1);
      assert.equal(body.data.total, 1);
      assert.equal(body.data.jobs[0].status, 'queued');
    });
  });

  // ── GET /efos/rip/jobs/:job_id ───────────────────────────────────────────

  describe('GET /efos/rip/jobs/:job_id', () => {
    it('returns job detail for a valid job_id', async () => {
      // Create a job
      const createRes = await app.inject({
        method: 'POST',
        url: '/efos/rip/jobs',
        payload: validJobPayload(),
      });
      const jobId = createRes.json().data.job.job_id;

      const res = await app.inject({
        method: 'GET',
        url: `/efos/rip/jobs/${jobId}`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.job);
      assert.equal(body.data.job.job_id, jobId);
      assert.equal(body.data.job.status, 'queued');
      assert.equal(body.data.job.dpi_x, 360);
      assert.equal(body.data.job.engine_build_id, 'fep-v0.1.0');
    });

    it('returns 404 for a non-existent job_id', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/efos/rip/jobs/${randomUUID()}`,
      });

      assert.equal(res.statusCode, 404);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ── GET /efos/rip/jobs/:job_id/events ────────────────────────────────────

  describe('GET /efos/rip/jobs/:job_id/events', () => {
    it('returns events for a job (initially empty)', async () => {
      // Create a job
      const createRes = await app.inject({
        method: 'POST',
        url: '/efos/rip/jobs',
        payload: validJobPayload(),
      });
      const jobId = createRes.json().data.job.job_id;

      const res = await app.inject({
        method: 'GET',
        url: `/efos/rip/jobs/${jobId}/events`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.events), 'data.events should be an array');
      // Freshly created job has no events
      assert.equal(body.data.events.length, 0);
    });

    it('returns 404 for events of a non-existent job', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/efos/rip/jobs/${randomUUID()}/events`,
      });

      assert.equal(res.statusCode, 404);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ── POST /efos/rip/jobs/:job_id/cancel ───────────────────────────────────

  describe('POST /efos/rip/jobs/:job_id/cancel', () => {
    it('cancels a queued job and returns { ok: true, data: { job } } with status=canceled', async () => {
      // Create a job
      const createRes = await app.inject({
        method: 'POST',
        url: '/efos/rip/jobs',
        payload: validJobPayload(),
      });
      assert.equal(createRes.statusCode, 201);
      const jobId = createRes.json().data.job.job_id;

      const res = await app.inject({
        method: 'POST',
        url: `/efos/rip/jobs/${jobId}/cancel`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.job);
      assert.equal(body.data.job.job_id, jobId);
      assert.equal(body.data.job.status, 'canceled');
      assert.ok(body.data.job.finished_at, 'canceled job should have finished_at');
    });

    it('returns 400 when canceling an already-completed job', async () => {
      // Create a job, then transition it to a terminal state
      const createRes = await app.inject({
        method: 'POST',
        url: '/efos/rip/jobs',
        payload: validJobPayload(),
      });
      const jobId = createRes.json().data.job.job_id;

      // Cancel it first
      await app.inject({
        method: 'POST',
        url: `/efos/rip/jobs/${jobId}/cancel`,
      });

      // Try to cancel again — already in terminal state
      const res = await app.inject({
        method: 'POST',
        url: `/efos/rip/jobs/${jobId}/cancel`,
      });

      assert.equal(res.statusCode, 400);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ── POST /efos/rip/transport-profiles ────────────────────────────────────

  describe('POST /efos/rip/transport-profiles', () => {
    it('creates a transport profile and returns 201 with { ok: true, data: { profile } }', async () => {
      const payload = validTransportProfilePayload();

      const res = await app.inject({
        method: 'POST',
        url: '/efos/rip/transport-profiles',
        payload,
      });

      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.profile, 'response should contain profile object');
      assert.ok(body.data.profile.transport_profile_id, 'profile should have an ID');
      assert.equal(body.data.profile.printer_model, payload.printer_model);
      assert.equal(body.data.profile.driver, 'test-driver-v1');
      assert.equal(body.data.profile.connection, 'cups');
      assert.equal(body.data.profile.dpi_x, 300);
      assert.equal(body.data.profile.dpi_y, 300);
      assert.equal(body.data.profile.status, 'draft');
      assert.equal(body.data.profile.color_management, 'off_no_color_adjustment');
      assert.equal(body.data.profile.scaling, 'none_1to1');
      assert.ok(body.data.profile.profile_hash, 'profile should have a profile_hash');
    });

    it('returns 400 for missing required fields (no driver)', async () => {
      const payload = validTransportProfilePayload();
      delete (payload as any).driver;

      const res = await app.inject({
        method: 'POST',
        url: '/efos/rip/transport-profiles',
        payload,
      });

      assert.equal(res.statusCode, 400);
    });

    it('returns 400 for invalid connection type', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/efos/rip/transport-profiles',
        payload: validTransportProfilePayload({ connection: 'bluetooth' }),
      });

      // Schema enum only allows: usb, network, cups
      assert.equal(res.statusCode, 400);
    });
  });

  // ── GET /efos/rip/transport-profiles ─────────────────────────────────────

  describe('GET /efos/rip/transport-profiles', () => {
    it('returns list of transport profiles including the seeded one', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/efos/rip/transport-profiles',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.profiles), 'data.profiles should be an array');
      // At minimum the seeded profile from migration 117 should be present
      assert.ok(body.data.profiles.length >= 1, 'should have at least 1 profile (seeded)');

      // Find the seeded profile
      const seeded = body.data.profiles.find(
        (p: any) => p.transport_profile_id === seededProfileId,
      );
      assert.ok(seeded, 'seeded profile should exist in list');
      assert.equal(seeded.printer_model, 'Epson P9570');
      assert.equal(seeded.status, 'active');
    });

    it('filters profiles by status query param', async () => {
      // Create a draft profile
      const createRes = await app.inject({
        method: 'POST',
        url: '/efos/rip/transport-profiles',
        payload: validTransportProfilePayload(),
      });
      assert.equal(createRes.statusCode, 201);
      assert.equal(createRes.json().data.profile.status, 'draft');

      // Filter by status=draft
      const res = await app.inject({
        method: 'GET',
        url: '/efos/rip/transport-profiles?status=draft',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.profiles.length >= 1);
      // All returned profiles should be in draft status
      for (const p of body.data.profiles) {
        assert.equal(p.status, 'draft');
      }
    });
  });

  // ── POST /efos/rip/transport-profiles/:id/activate ───────────────────────

  describe('POST /efos/rip/transport-profiles/:id/activate', () => {
    it('activates a draft profile and returns { ok: true, data: { profile } } with status=active', async () => {
      // Create a draft profile
      const createRes = await app.inject({
        method: 'POST',
        url: '/efos/rip/transport-profiles',
        payload: validTransportProfilePayload(),
      });
      assert.equal(createRes.statusCode, 201);
      const profileId = createRes.json().data.profile.transport_profile_id;

      const res = await app.inject({
        method: 'POST',
        url: `/efos/rip/transport-profiles/${profileId}/activate`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.profile);
      assert.equal(body.data.profile.transport_profile_id, profileId);
      assert.equal(body.data.profile.status, 'active');
    });

    it('returns 400 when activating an already-active profile', async () => {
      // Create and activate a profile
      const createRes = await app.inject({
        method: 'POST',
        url: '/efos/rip/transport-profiles',
        payload: validTransportProfilePayload(),
      });
      const profileId = createRes.json().data.profile.transport_profile_id;

      await app.inject({
        method: 'POST',
        url: `/efos/rip/transport-profiles/${profileId}/activate`,
      });

      // Try to activate again — already active, not in draft status
      const res = await app.inject({
        method: 'POST',
        url: `/efos/rip/transport-profiles/${profileId}/activate`,
      });

      assert.equal(res.statusCode, 400);
      const body = res.json();
      assert.equal(body.ok, false);
    });

    it('returns 400 for a non-existent profile ID', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/efos/rip/transport-profiles/${randomUUID()}/activate`,
      });

      assert.equal(res.statusCode, 400);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // ── Stage 2 Routes ────────────────────────────────────────────
  // ═══════════════════════════════════════════════════════════════

  describe('GET /efos/rip/worker/status', () => {
    it('returns worker configuration', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/efos/rip/worker/status',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.worker, 'Should have worker config');
      assert.equal(typeof body.data.worker.enabled, 'boolean');
      assert.equal(typeof body.data.worker.poll_interval_ms, 'number');
      assert.equal(typeof body.data.worker.dry_run, 'boolean');
      assert.ok(body.data.worker.worker_id, 'Should have worker_id');
    });
  });

  describe('GET /efos/rip/jobs/:job_id/manifest', () => {
    it('returns 404 when job has no manifest', async () => {
      // Create a job (no manifest yet)
      const createRes = await app.inject({
        method: 'POST',
        url: '/efos/rip/jobs',
        payload: {
          sourceFilePath: testSourceFile,
          dpiX: 360,
          dpiY: 360,
          transportProfileId: seededProfileId,
          engineBuildId: 'manifest-route-test',
        },
      });
      const jobId = createRes.json().data.job.job_id;

      const res = await app.inject({
        method: 'GET',
        url: `/efos/rip/jobs/${jobId}/manifest`,
      });

      assert.equal(res.statusCode, 404);
    });

    it('returns 404 for non-existent job', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/efos/rip/jobs/${randomUUID()}/manifest`,
      });

      assert.equal(res.statusCode, 404);
    });

    it('returns manifest for job with stored manifest', async () => {
      // Create a job and manually set the manifest
      const createRes = await app.inject({
        method: 'POST',
        url: '/efos/rip/jobs',
        payload: {
          sourceFilePath: testSourceFile,
          dpiX: 360,
          dpiY: 360,
          transportProfileId: seededProfileId,
          engineBuildId: 'manifest-route-test2',
        },
      });
      const jobId = createRes.json().data.job.job_id;

      // Manually insert manifest JSON
      const manifest = { schema_version: '1.0.0', format: 'rgb8_interleaved', width_px: 10, height_px: 10 };
      db.prepare('UPDATE efos_print_jobs SET raster_manifest_json = ? WHERE job_id = ?')
        .run(JSON.stringify(manifest), jobId);

      const res = await app.inject({
        method: 'GET',
        url: `/efos/rip/jobs/${jobId}/manifest`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.manifest.schema_version, '1.0.0');
      assert.equal(body.data.manifest.format, 'rgb8_interleaved');
    });
  });

  describe('POST /efos/rip/transport-profiles/:id/preflight-manifest', () => {
    it('returns 10 gates with valid manifest', async () => {
      const rasterPkg = {
        width: 15840,
        height: 23760,
        dpiX: 360,
        dpiY: 360,
        sha256: 'test-sha256',
        screeningVersion: 'error_diffusion_v1',
      };

      const manifest = {
        schema_version: '1.0.0',
        format: 'rgb8_interleaved',
        width_px: 15840,
        height_px: 23760,
        tile_w: 512,
        tile_h: 512,
        tiles_x: 31,
        tiles_y: 47,
        tile_order: 'row_major_ty_tx',
        tile_hashes_sha256: new Array(31 * 47).fill('a'.repeat(64)),
        raw_raster_sha256: 'b'.repeat(64),
        tile_bytes_total: 15840 * 23760 * 3,
      };

      const res = await app.inject({
        method: 'POST',
        url: `/efos/rip/transport-profiles/${seededProfileId}/preflight-manifest`,
        payload: { rasterPackage: rasterPkg, manifest },
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.preflight.gates.length, 10, 'Should have 10 gates');
    });

    it('returns 400 when manifest missing', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/efos/rip/transport-profiles/${seededProfileId}/preflight-manifest`,
        payload: {
          rasterPackage: { width: 100, height: 100, dpiX: 360, dpiY: 360 },
        },
      });

      assert.equal(res.statusCode, 400);
      const body = res.json();
      assert.equal(body.ok, false);
    });

    it('returns 404 for non-existent profile', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/efos/rip/transport-profiles/${randomUUID()}/preflight-manifest`,
        payload: {
          rasterPackage: { width: 100, height: 100, dpiX: 360, dpiY: 360 },
          manifest: { schema_version: '1.0.0' },
        },
      });

      assert.equal(res.statusCode, 404);
    });
  });
});
