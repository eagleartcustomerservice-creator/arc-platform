/**
 * EFOS Derivative Resize Routes — Tests
 *
 * Covers:
 *  1.  POST /plan — happy path returns plan
 *  2.  POST /plan — plan has correct spec_version
 *  3.  POST /plan — plan_hash is 64-char hex
 *  4.  POST /plan — missing master_id returns 400
 *  5.  POST /plan — non-existent master returns 400
 *  6.  POST /plan — negative target dims returns 400
 *  7.  POST /plan — kernel override works
 *  8.  POST /render — dry_run returns analysis without job
 *  9.  POST /render — plan_hash integrity failure returns 400
 * 10.  POST /render — creates job on valid plan
 * 11.  POST /render — idempotency returns existing job
 * 12.  POST /render — missing plan returns 400
 *
 * 12 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { migrate } from '../../../../src/db/migrate.js';
import efosDerivativeResizeRoutes from '../../src/routes/efosDerivativeResizeRoutes.js';
import { errorHandler } from '../../../../src/utils/response.js';
import { buildResizePlanV1 } from '../../src/services/efosResizePlanner.js';

/* ── Shared state ──────────────────────────────────────────────── */

let db: any;
let app: FastifyInstance;
const ACTOR_ID = randomUUID();
const personId = randomUUID();
const masterId = randomUUID();

before(async () => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  // Seed person + master asset with dimensions
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
     VALUES (?, 'artist', 'Test Artist', ?, ?)`,
  ).run(personId, now, now);

  db.prepare(
    `INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
     VALUES (?, ?, 'Test Asset', 'era1', 'captured', 'active_circulation', 'hash1', ?, ?)`,
  ).run(masterId, personId, now, now);

  // Seed asset_master_facts for dimension resolution
  // pixel_density_dpi: 300 DPI → ppm ≈ 11811
  // asset_master_facts requires: fact_id, master_id, file_id, sniffed_mime, sniffed_ext, width_px, height_px, total_pixels
  db.prepare(
    `INSERT OR IGNORE INTO asset_master_facts
     (fact_id, master_id, file_id, sniffed_mime, sniffed_ext, width_px, height_px, total_pixels, pixel_density_dpi, created_at, updated_at)
     VALUES (?, ?, ?, 'image/tiff', '.tif', 1000, 1000, 1000000, 300, ?, ?)`,
  ).run(randomUUID(), masterId, randomUUID(), now, now);

  // Also set pixel_width/pixel_height on master_assets as belt-and-suspenders
  db.prepare('UPDATE master_assets SET pixel_width = 1000, pixel_height = 1000 WHERE master_id = ?').run(masterId);

  app = Fastify({ logger: false });
  app.decorate('db', db);
  app.decorate('requireCapability', () => async () => {});
  app.decorateRequest('actor', undefined);
  app.addHook('preHandler', async (request: any) => {
    request.actor = { person_id: ACTOR_ID };
  });
  app.setErrorHandler(errorHandler);
  await app.register(efosDerivativeResizeRoutes);
  await app.ready();
});

after(async () => {
  await app?.close();
  db?.close();
});

/* ── Helpers ────────────────────────────────────────────────────── */

function planBody(overrides?: Record<string, unknown>) {
  return {
    master_id: masterId,
    target_physical_width_m: 2000 / 11811,
    target_physical_height_m: 2000 / 11811,
    ...overrides,
  };
}

/* ── Tests ──────────────────────────────────────────────────────── */

describe('efosDerivativeResizeRoutes', () => {
  // ── POST /efos/derivatives/resize/plan ─────────────────────

  it('1. POST /plan — happy path returns plan', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/efos/derivatives/resize/plan',
      payload: planBody(),
    });
    const body = res.json();
    if (res.statusCode !== 200) {
      console.log('DEBUG plan response:', JSON.stringify(body));
    }
    assert.equal(res.statusCode, 200);
    assert.equal(body.ok, true);
    assert.ok(body.data.plan);
    assert.ok(body.data.plan.plan_hash);
    assert.ok(body.data.plan.target_width_px > 0);
  });

  it('2. POST /plan — plan has correct spec_version', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/efos/derivatives/resize/plan',
      payload: planBody(),
    });
    const body = res.json();
    assert.equal(body.data.plan.spec_version, 'resize.v1');
  });

  it('3. POST /plan — plan_hash is 64-char hex', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/efos/derivatives/resize/plan',
      payload: planBody(),
    });
    const body = res.json();
    assert.equal(body.data.plan.plan_hash.length, 64);
    assert.ok(/^[0-9a-f]{64}$/.test(body.data.plan.plan_hash));
  });

  it('4. POST /plan — missing master_id returns 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/efos/derivatives/resize/plan',
      payload: {
        target_physical_width_m: 1.0,
        target_physical_height_m: 1.0,
      },
    });
    assert.equal(res.statusCode, 400);
  });

  it('5. POST /plan — non-existent master returns 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/efos/derivatives/resize/plan',
      payload: planBody({ master_id: randomUUID() }),
    });
    const body = res.json();
    assert.equal(res.statusCode, 400);
    assert.ok(body.ok === false || body.statusCode === 400);
  });

  it('6. POST /plan — negative target dims returns 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/efos/derivatives/resize/plan',
      payload: planBody({
        target_physical_width_m: -1.0,
        target_physical_height_m: 1.0,
      }),
    });
    assert.equal(res.statusCode, 400);
  });

  it('7. POST /plan — kernel override works', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/efos/derivatives/resize/plan',
      payload: planBody({ kernel: 'nearest' }),
    });
    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.data.plan.kernel, 'nearest');
  });

  // ── POST /efos/derivatives/resize/render ───────────────────

  it('8. POST /render — dry_run returns analysis without job', async () => {
    // First get a valid plan
    const planResult = buildResizePlanV1(
      { master_id: masterId, width_px: 1000, height_px: 1000, ppm: 11811 },
      { physical_width_m: 2000 / 11811, physical_height_m: 2000 / 11811 },
    );
    assert.equal(planResult.ok, true);
    if (!planResult.ok) return;

    const res = await app.inject({
      method: 'POST',
      url: '/efos/derivatives/resize/render',
      payload: { plan: planResult.plan, dry_run: true },
    });
    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.dry_run, true);
    assert.ok(body.data.tiles_total > 0);
    assert.equal(body.data.plan_hash, planResult.plan.plan_hash);

    // Verify no job was created
    const job = db.prepare(
      'SELECT * FROM efos_derivative_jobs WHERE plan_hash = ?',
    ).get(planResult.plan.plan_hash);
    assert.equal(job, undefined, 'dry_run should not create a job');
  });

  it('9. POST /render — plan_hash integrity failure returns 400', async () => {
    const planResult = buildResizePlanV1(
      { master_id: masterId, width_px: 1000, height_px: 1000, ppm: 11811 },
      { physical_width_m: 2000 / 11811, physical_height_m: 2000 / 11811 },
    );
    assert.equal(planResult.ok, true);
    if (!planResult.ok) return;

    // Tamper with the plan_hash
    const tampered = { ...planResult.plan, plan_hash: 'f'.repeat(64) };
    const res = await app.inject({
      method: 'POST',
      url: '/efos/derivatives/resize/render',
      payload: { plan: tampered },
    });
    const body = res.json();
    assert.equal(res.statusCode, 400);
    assert.ok(body.ok === false || body.statusCode === 400);
  });

  it('10. POST /render — creates job on valid plan', async () => {
    // Use a unique plan (different target to avoid idempotency collision)
    const planResult = buildResizePlanV1(
      { master_id: masterId, width_px: 1000, height_px: 1000, ppm: 11811 },
      { physical_width_m: 3000 / 11811, physical_height_m: 3000 / 11811 },
    );
    assert.equal(planResult.ok, true);
    if (!planResult.ok) return;

    const res = await app.inject({
      method: 'POST',
      url: '/efos/derivatives/resize/render',
      payload: { plan: planResult.plan },
    });
    const body = res.json();
    assert.equal(res.statusCode, 201);
    assert.equal(body.ok, true);
    assert.ok(body.data.job_id);
    assert.equal(body.data.status, 'queued');
    assert.equal(body.data.plan_hash, planResult.plan.plan_hash);
    assert.ok(body.data.tiles_total > 0);
  });

  it('11. POST /render — idempotency returns existing job', async () => {
    // Use yet another unique plan
    const planResult = buildResizePlanV1(
      { master_id: masterId, width_px: 1000, height_px: 1000, ppm: 11811 },
      { physical_width_m: 4000 / 11811, physical_height_m: 4000 / 11811 },
    );
    assert.equal(planResult.ok, true);
    if (!planResult.ok) return;

    // First call creates the job
    const res1 = await app.inject({
      method: 'POST',
      url: '/efos/derivatives/resize/render',
      payload: { plan: planResult.plan },
    });
    const body1 = res1.json();
    assert.equal(res1.statusCode, 201);

    // Second call returns existing job (idempotent)
    const res2 = await app.inject({
      method: 'POST',
      url: '/efos/derivatives/resize/render',
      payload: { plan: planResult.plan },
    });
    const body2 = res2.json();
    assert.equal(res2.statusCode, 200);
    assert.equal(body2.ok, true);
    assert.equal(body2.data.job_id, body1.data.job_id);
    assert.equal(body2.data.idempotent, true);
  });

  it('12. POST /render — missing plan returns 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/efos/derivatives/resize/render',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
  });
});
