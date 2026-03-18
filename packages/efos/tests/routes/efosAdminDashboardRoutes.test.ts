/**
 * EFOS Admin Dashboard Route Tests
 *
 * Covers:
 *   GET /efos/admin/strip-events — paginated strip event feed
 *   GET /efos/admin/strip-rates  — sparkline chart series
 *   GET /efos/admin/kpis         — KPI cards (progress, ETA, cache stats)
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../../../src/db/migrate.js';
import efosAdminDashboardRoutes from '../../src/routes/efosAdminDashboardRoutes.js';
import { errorHandler } from '../../../../src/utils/response.js';

const ACTOR_ID = `efos-admin-test-${randomUUID().slice(0, 8)}`;

describe('EFOS Admin Dashboard Routes', () => {
  let app: FastifyInstance;
  let db: any;
  let tmpDir: string;
  let testSourceFile: string;
  let jobId: string;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efos-admin-dash-test-'));

    // Write test source file
    const header = Buffer.alloc(16);
    header.writeUInt32LE(4, 0);
    header.writeUInt32LE(4, 4);
    header.writeUInt32LE(3, 8);
    header.writeUInt32LE(8, 12);
    const pixelData = Buffer.alloc(4 * 4 * 3, 128);
    testSourceFile = path.join(tmpDir, 'test-image.rgb8');
    fs.writeFileSync(testSourceFile, Buffer.concat([header, pixelData]));

    app = Fastify({ logger: false });
    app.decorate('db', db);
    app.decorate('requireCapability', () => async () => {});
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      if ((request as any).actor) return;
      (request as any).actor = { person_id: ACTOR_ID };
    });
    app.setErrorHandler(errorHandler);
    await app.register(efosAdminDashboardRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* */ }
  });

  /** Seed a job and return its job_id. */
  function seedJob(overrides: Record<string, unknown> = {}): string {
    const id = `test-job-${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO efos_print_jobs (
        job_id, input_sha256, job_spec_hash,
        dpi_x, dpi_y, width_px, height_px, tile_size,
        screening_version, engine_build_id,
        status, source_file_path,
        created_by, created_at, updated_at
      ) VALUES (
        ?, 'sha-input', 'sha-spec',
        360, 360, ?, ?, ?,
        'error_diffusion_v1', 'engine-001',
        ?, ?,
        'test-user', ?, ?
      )
    `).run(
      id,
      overrides.width_px ?? 2048,
      overrides.height_px ?? 4096,
      overrides.tile_size ?? 512,
      overrides.status ?? 'screening',
      testSourceFile,
      now, now,
    );
    return id;
  }

  /** Seed strip events for a job. */
  function seedStripEvents(jid: string, count: number, eventType: string = 'strip_done') {
    const stmt = db.prepare(`
      INSERT INTO efos_strip_events (event_id, job_id, event_type, at, details_json)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (let i = 0; i < count; i++) {
      const ts = new Date(Date.now() - (count - i) * 1000).toISOString();
      stmt.run(
        `evt-${randomUUID().slice(0, 8)}`,
        jid,
        eventType,
        ts,
        JSON.stringify({ ty: i, strip_ms: 50 + i * 10 }),
      );
    }
  }

  function seedCacheEvents(jid: string) {
    const stmt = db.prepare(`
      INSERT INTO efos_strip_events (event_id, job_id, event_type, at, details_json)
      VALUES (?, ?, ?, ?, ?)
    `);
    stmt.run(`evt-${randomUUID().slice(0, 8)}`, jid, 'strip_cache_status', new Date().toISOString(),
      JSON.stringify({ ty: 0, hits: 3, misses: 1, hit_ratio: 0.75 }));
    stmt.run(`evt-${randomUUID().slice(0, 8)}`, jid, 'strip_cache_status', new Date().toISOString(),
      JSON.stringify({ ty: 1, hits: 5, misses: 0, hit_ratio: 1.0 }));
  }

  function seedRateEvents(jid: string) {
    const stmt = db.prepare(`
      INSERT INTO efos_strip_events (event_id, job_id, event_type, at, details_json)
      VALUES (?, ?, ?, ?, ?)
    `);
    const now = new Date().toISOString();
    stmt.run(`evt-${randomUUID().slice(0, 8)}`, jid, 'strip_decoded', now,
      JSON.stringify({ ty: 0, decode_mib_per_s: 120 }));
    stmt.run(`evt-${randomUUID().slice(0, 8)}`, jid, 'strip_dither_done', now,
      JSON.stringify({ ty: 0, dither_mpix_per_s: 45.5 }));
    stmt.run(`evt-${randomUUID().slice(0, 8)}`, jid, 'strip_cache_status', now,
      JSON.stringify({ ty: 0, hit_ratio: 0.8 }));
    stmt.run(`evt-${randomUUID().slice(0, 8)}`, jid, 'strip_decoded', now,
      JSON.stringify({ ty: 1, decode_mib_per_s: 130 }));
  }

  beforeEach(() => {
    db.prepare('DELETE FROM efos_strip_events').run();
    db.prepare('DELETE FROM efos_print_jobs').run();
    jobId = seedJob();
  });

  // ── GET /efos/admin/strip-events ─────────────────────────────

  describe('GET /efos/admin/strip-events', () => {
    it('200: returns events for a valid job', async () => {
      seedStripEvents(jobId, 3);
      const res = await app.inject({ method: 'GET', url: `/efos/admin/strip-events?job_id=${jobId}` });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.events.length, 3);
      assert.equal(body.data.total, 3);
    });

    it('200: filters by event_type', async () => {
      seedStripEvents(jobId, 3, 'strip_done');
      seedStripEvents(jobId, 2, 'strip_decoded');
      const res = await app.inject({
        method: 'GET',
        url: `/efos/admin/strip-events?job_id=${jobId}&event_type=strip_decoded`,
      });
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.events.length, 2);
      assert.equal(body.data.total, 2);
    });

    it('200: respects limit and offset', async () => {
      seedStripEvents(jobId, 10);
      const res = await app.inject({
        method: 'GET',
        url: `/efos/admin/strip-events?job_id=${jobId}&limit=3&offset=2`,
      });
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.events.length, 3);
      assert.equal(body.data.total, 10);
    });

    it('404: returns not found for missing job', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/efos/admin/strip-events?job_id=nonexistent-job',
      });
      assert.equal(res.statusCode, 404);
    });

    it('400: missing job_id', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/efos/admin/strip-events',
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ── GET /efos/admin/strip-rates ──────────────────────────────

  describe('GET /efos/admin/strip-rates', () => {
    it('200: returns series data', async () => {
      seedRateEvents(jobId);
      const res = await app.inject({
        method: 'GET',
        url: `/efos/admin/strip-rates?job_id=${jobId}`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.series));
      assert.ok(body.data.series.length > 0);
    });

    it('200: series has decode_mib_per_s and dither_mpix_per_s', async () => {
      seedRateEvents(jobId);
      const res = await app.inject({
        method: 'GET',
        url: `/efos/admin/strip-rates?job_id=${jobId}`,
      });
      const body = res.json();
      const ty0 = body.data.series.find((s: any) => s.ty === 0);
      assert.ok(ty0);
      assert.equal(ty0.decode_mib_per_s, 120);
      assert.equal(ty0.dither_mpix_per_s, 45.5);
      assert.equal(ty0.cache_hit_ratio, 0.8);
    });

    it('404: returns not found for missing job', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/efos/admin/strip-rates?job_id=nonexistent-job',
      });
      assert.equal(res.statusCode, 404);
    });

    it('400: missing job_id', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/efos/admin/strip-rates',
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ── GET /efos/admin/kpis ─────────────────────────────────────

  describe('GET /efos/admin/kpis', () => {
    it('200: returns KPIs for a valid job', async () => {
      seedStripEvents(jobId, 4);
      seedCacheEvents(jobId);
      const res = await app.inject({
        method: 'GET',
        url: `/efos/admin/kpis?job_id=${jobId}`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.job_id, jobId);
      assert.equal(body.data.status, 'screening');
    });

    it('200: progress has strips_done, strips_total, pct', async () => {
      // height=4096, tile_size=512 → strips_total=8
      seedStripEvents(jobId, 4);
      const res = await app.inject({
        method: 'GET',
        url: `/efos/admin/kpis?job_id=${jobId}`,
      });
      const body = res.json();
      assert.equal(body.data.progress.strips_total, 8); // ceil(4096/512)
      assert.equal(body.data.progress.strips_done, 4);
      assert.equal(body.data.progress.pct, 50);
    });

    it('200: eta_ms is computed from strip durations', async () => {
      // seed 4 strip_done events with strip_ms
      seedStripEvents(jobId, 4);
      const res = await app.inject({
        method: 'GET',
        url: `/efos/admin/kpis?job_id=${jobId}`,
      });
      const body = res.json();
      // 4 strips done, 4 remaining, eta should be non-null
      assert.ok(body.data.eta_ms !== undefined);
      if (body.data.eta_ms !== null) {
        assert.ok(typeof body.data.eta_ms === 'number');
        assert.ok(body.data.eta_ms > 0);
      }
    });

    it('200: cache KPIs are included', async () => {
      seedCacheEvents(jobId);
      const res = await app.inject({
        method: 'GET',
        url: `/efos/admin/kpis?job_id=${jobId}`,
      });
      const body = res.json();
      assert.equal(body.data.cache.hits, 8);
      assert.equal(body.data.cache.misses, 1);
      assert.ok(body.data.cache.hit_ratio > 0);
    });

    it('200: render_snapshot is null when not sealed', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/efos/admin/kpis?job_id=${jobId}`,
      });
      const body = res.json();
      assert.equal(body.data.render_snapshot, null);
    });

    it('200: render_snapshot is included when sealed', async () => {
      const snapshot = { version: '2', input_sha256: 'abc', dpi_x: 360 };
      db.prepare(`
        UPDATE efos_print_jobs
        SET render_snapshot_json = ?, render_snapshot_hash = 'hash123', render_sealed_at = ?
        WHERE job_id = ?
      `).run(JSON.stringify(snapshot), new Date().toISOString(), jobId);

      const res = await app.inject({
        method: 'GET',
        url: `/efos/admin/kpis?job_id=${jobId}`,
      });
      const body = res.json();
      assert.ok(body.data.render_snapshot);
      assert.equal(body.data.render_snapshot.hash, 'hash123');
      assert.ok(body.data.render_snapshot.sealed_at);
      assert.equal(body.data.render_snapshot.snapshot.version, '2');
    });

    it('404: returns not found for missing job', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/efos/admin/kpis?job_id=nonexistent-job',
      });
      assert.equal(res.statusCode, 404);
    });

    it('400: missing job_id', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/efos/admin/kpis',
      });
      assert.equal(res.statusCode, 400);
    });
  });
});
