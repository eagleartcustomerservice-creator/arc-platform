import { before, after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import chromaMasterStudioRoutes from '../../dist-app/src/routes/chromaMasterStudio.js';

let db: Database;
let app: FastifyInstance;

function repeatHex(ch: string) {
  return ch.repeat(64);
}

function seedSession(id = 'cms_test_session_01') {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO cms_sessions (id, asset_id, input_object_key, input_sha256, input_mime, status, policy_id, created_by, created_at, updated_at)
    VALUES (?, 'asset_01', 'inputs/test.tif', ?, 'image/tiff', 'draft', 'policy_01', 'tester', ?, ?)
  `).run(id, repeatHex('a'), now, now);
  return id;
}

const SAMPLE_PATCHES = [
  { ref_L: 50, ref_a: 0, ref_b: 0, meas_L: 50.5, meas_a: 0.3, meas_b: 0.2, is_neutral: true, is_trc: true },
  { ref_L: 80, ref_a: 0, ref_b: 0, meas_L: 79.5, meas_a: 0.1, meas_b: 0.1, is_neutral: true, is_trc: true },
  { ref_L: 25, ref_a: 30, ref_b: -20, meas_L: 25.3, meas_a: 30.5, meas_b: -19.5 },
  { ref_L: 60, ref_a: -15, ref_b: 40, meas_L: 60.2, meas_a: -14.8, meas_b: 40.3 },
];

// Patches that will produce high ΔE (deliberate failure)
const BAD_PATCHES = [
  { ref_L: 50, ref_a: 0, ref_b: 0, meas_L: 60, meas_a: 10, meas_b: 10, is_neutral: true, is_trc: true },
  { ref_L: 80, ref_a: 0, ref_b: 0, meas_L: 70, meas_a: 8, meas_b: 8, is_neutral: true, is_trc: true },
  { ref_L: 25, ref_a: 30, ref_b: -20, meas_L: 35, meas_a: 40, meas_b: -10 },
];

before(async () => {
  db = migrate();
  app = Fastify({ logger: false });
  app.decorate('db', db);
  app.decorateRequest('actor', undefined);

  app.addHook('preHandler', async (req) => {
    (req as any).actor = {
      actor_person_id: 'person_test_admin',
      roles: ['admin'],
      caps: ['*'],
    };
  });

  await app.register(chromaMasterStudioRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
  db.close();
});

beforeEach(() => {
  db.pragma('foreign_keys = OFF');
  db.prepare('DELETE FROM cms_scorecards').run();
  db.prepare('DELETE FROM cms_measurements').run();
  db.prepare('DELETE FROM cms_metrics_packs').run();
  db.prepare('DELETE FROM cms_evidence_links').run();
  db.prepare('DELETE FROM cms_evidence').run();
  db.prepare('DELETE FROM cms_master_manifests').run();
  db.prepare('DELETE FROM cms_renders').run();
  db.prepare('DELETE FROM cms_edit_graphs').run();
  db.prepare('DELETE FROM cms_sessions').run();
});

// ── Metrics Packs ─────────────────────────────────────────────────────

describe('Metrics Pack CRUD', () => {
  it('creates a metrics pack with defaults', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { name: 'Default Thresholds' },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.ok(body.ok);
    assert.equal(body.data.name, 'Default Thresholds');
    assert.equal(body.data.status, 'draft');
    assert.equal(body.data.de00_mean_max, 1.5);
    assert.equal(body.data.de00_p95_max, 3.0);
    assert.equal(body.data.de00_max_max, 5.0);
    assert.equal(body.data.pack_hash, null);
  });

  it('creates a metrics pack with custom thresholds', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { name: 'Strict', de00_mean_max: 0.8, de00_p95_max: 1.5 },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.data.de00_mean_max, 0.8);
    assert.equal(body.data.de00_p95_max, 1.5);
  });

  it('rejects empty name', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { name: '' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('activates a draft pack (computes pack_hash)', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { name: 'Activate Me' },
    });
    const packId = create.json().data.id;

    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { action: 'activate', pack_id: packId },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.data.status, 'active');
    assert.ok(body.data.pack_hash, 'pack_hash should be set on activation');
  });

  it('rejects activating a non-draft pack', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { name: 'Already Active' },
    });
    const packId = create.json().data.id;

    await app.inject({ method: 'POST', url: '/admin/cms/metrics-packs', payload: { action: 'activate', pack_id: packId } });

    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { action: 'activate', pack_id: packId },
    });
    assert.equal(res.statusCode, 409);
  });

  it('retires an active pack', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { name: 'Retire Me' },
    });
    const packId = create.json().data.id;
    await app.inject({ method: 'POST', url: '/admin/cms/metrics-packs', payload: { action: 'activate', pack_id: packId } });

    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { action: 'retire', pack_id: packId },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.status, 'retired');
  });

  it('rejects retiring a draft pack', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { name: 'Draft Only' },
    });
    const packId = create.json().data.id;

    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { action: 'retire', pack_id: packId },
    });
    assert.equal(res.statusCode, 409);
  });

  it('lists metrics packs', async () => {
    await app.inject({ method: 'POST', url: '/admin/cms/metrics-packs', payload: { name: 'Pack A' } });
    await app.inject({ method: 'POST', url: '/admin/cms/metrics-packs', payload: { name: 'Pack B' } });

    const res = await app.inject({ method: 'GET', url: '/admin/cms/metrics-packs' });
    assert.equal(res.statusCode, 200);
    assert.ok(res.json().data.items.length >= 2);
  });

  it('lists packs filtered by status', async () => {
    const create = await app.inject({ method: 'POST', url: '/admin/cms/metrics-packs', payload: { name: 'Active One' } });
    await app.inject({ method: 'POST', url: '/admin/cms/metrics-packs', payload: { action: 'activate', pack_id: create.json().data.id } });
    await app.inject({ method: 'POST', url: '/admin/cms/metrics-packs', payload: { name: 'Draft One' } });

    const res = await app.inject({ method: 'GET', url: '/admin/cms/metrics-packs?status=active' });
    assert.equal(res.statusCode, 200);
    const items = res.json().data.items;
    assert.ok(items.every((p: any) => p.status === 'active'));
  });

  it('gets a pack by ID', async () => {
    const create = await app.inject({ method: 'POST', url: '/admin/cms/metrics-packs', payload: { name: 'Fetch Me' } });
    const packId = create.json().data.id;

    const res = await app.inject({ method: 'GET', url: `/admin/cms/metrics-packs/${packId}` });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.id, packId);
  });

  it('returns 404 for unknown pack', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/cms/metrics-packs/cmp_nonexistent' });
    assert.equal(res.statusCode, 404);
  });
});

// ── Measurements ──────────────────────────────────────────────────────

describe('Measurement Ingest', () => {
  it('ingests a measurement for a valid session', async () => {
    const sessionId = seedSession();

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: SAMPLE_PATCHES },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.ok(body.ok);
    assert.equal(body.data.session_id, sessionId);
    assert.equal(body.data.chart_type, 'ColorChecker24');
    assert.equal(body.data.patch_count, 4);
    assert.ok(body.data.evidence_id);
  });

  it('returns duplicate on identical patches', async () => {
    const sessionId = seedSession();

    await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: SAMPLE_PATCHES },
    });

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: SAMPLE_PATCHES },
    });
    assert.equal(res.statusCode, 200);
    assert.ok(res.json().data.duplicate);
  });

  it('rejects invalid chart_type', async () => {
    const sessionId = seedSession();

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'BadType', patches: SAMPLE_PATCHES },
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects empty patches array', async () => {
    const sessionId = seedSession();

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'IT8', patches: [] },
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects for nonexistent session', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/cms/sessions/cms_nonexistent/measurements',
      payload: { chart_type: 'IT8', patches: SAMPLE_PATCHES },
    });
    assert.equal(res.statusCode, 404);
  });

  it('freezes metrics_pack_id on session on first measurement', async () => {
    const sessionId = seedSession();

    // Create and activate a metrics pack
    const create = await app.inject({ method: 'POST', url: '/admin/cms/metrics-packs', payload: { name: 'Auto Freeze' } });
    await app.inject({ method: 'POST', url: '/admin/cms/metrics-packs', payload: { action: 'activate', pack_id: create.json().data.id } });

    await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: SAMPLE_PATCHES },
    });

    const row = db.prepare('SELECT metrics_pack_id FROM cms_sessions WHERE id = ?').get(sessionId) as any;
    assert.equal(row.metrics_pack_id, create.json().data.id);
  });
});

// ── Scorecards ────────────────────────────────────────────────────────

describe('Scorecard Compute', () => {
  function setupSessionWithMeasurement(patches = SAMPLE_PATCHES) {
    const sessionId = seedSession();

    // Create and activate metrics pack
    const packId = `cmp_test_${Date.now()}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_metrics_packs (id, name, status, de00_mean_max, de00_p95_max, de00_max_max, neutral_mean_max, neutral_max_max, trc_rmse_max, trc_max_deviation, pack_hash, created_by, created_at, updated_at)
      VALUES (?, 'Test Pack', 'active', 1.5, 3.0, 5.0, 1.0, 2.0, 2.0, 4.0, 'abc123', ?, ?, ?)
    `).run(packId, 'tester', now, now);

    // Freeze pack on session
    db.prepare('UPDATE cms_sessions SET metrics_pack_id = ? WHERE id = ?').run(packId, sessionId);

    return { sessionId, packId };
  }

  it('computes a passing scorecard', async () => {
    const { sessionId, packId } = setupSessionWithMeasurement();

    // Ingest measurement
    const measRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: SAMPLE_PATCHES },
    });
    const measurementId = measRes.json().data.id;

    // Compute scorecard
    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: { measurement_id: measurementId },
    });
    assert.equal(res.statusCode, 201);
    const sc = res.json().data;
    assert.equal(sc.session_id, sessionId);
    assert.equal(sc.metrics_pack_id, packId);
    assert.equal(sc.passed, 1);
    assert.ok(sc.de00_mean > 0);
    assert.ok(sc.scorecard_hash);
    assert.ok(sc.evidence_id);
  });

  it('computes a failing scorecard with bad patches', async () => {
    const { sessionId } = setupSessionWithMeasurement();

    const measRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: BAD_PATCHES },
    });
    const measurementId = measRes.json().data.id;

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: { measurement_id: measurementId },
    });
    assert.equal(res.statusCode, 201);
    const sc = res.json().data;
    assert.equal(sc.passed, 0);
    assert.ok(sc.de00_mean > 5, `Expected high ΔE mean, got ${sc.de00_mean}`);
  });

  it('returns duplicate on re-compute with same measurement + pack', async () => {
    const { sessionId } = setupSessionWithMeasurement();

    const measRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: SAMPLE_PATCHES },
    });
    const measurementId = measRes.json().data.id;

    await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: { measurement_id: measurementId },
    });

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: { measurement_id: measurementId },
    });
    assert.equal(res.statusCode, 200);
    assert.ok(res.json().data.duplicate);
  });

  it('deterministic: same input produces same scorecard_hash', async () => {
    const { sessionId } = setupSessionWithMeasurement();

    const measRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: SAMPLE_PATCHES },
    });
    const measurementId = measRes.json().data.id;

    const res1 = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: { measurement_id: measurementId },
    });

    // The second call returns the same (idempotent) — hash must match
    const res2 = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: { measurement_id: measurementId },
    });

    assert.equal(res1.json().data.scorecard_hash, res2.json().data.scorecard_hash);
  });

  it('rejects missing measurement_id', async () => {
    const sessionId = seedSession();
    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: {},
    });
    assert.equal(res.statusCode, 400);
  });

  it('rejects unknown measurement', async () => {
    const sessionId = seedSession();
    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: { measurement_id: 'cmm_nonexistent' },
    });
    assert.equal(res.statusCode, 404);
  });

  it('rejects when no metrics pack on session and none specified', async () => {
    const sessionId = seedSession();

    // Ingest a measurement without any active pack
    const measRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'IT8', patches: SAMPLE_PATCHES },
    });
    const measurementId = measRes.json().data.id;

    const res = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: { measurement_id: measurementId },
    });
    assert.equal(res.statusCode, 400);
  });

  it('lists scorecards for a session', async () => {
    const { sessionId } = setupSessionWithMeasurement();

    const measRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: SAMPLE_PATCHES },
    });
    await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: { measurement_id: measRes.json().data.id },
    });

    const res = await app.inject({
      method: 'GET',
      url: `/admin/cms/sessions/${sessionId}/scorecards`,
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.items.length, 1);
  });

  it('pass_details_json contains per-threshold breakdown', async () => {
    const { sessionId } = setupSessionWithMeasurement();

    const measRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'ColorChecker24', patches: SAMPLE_PATCHES },
    });
    const scRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: { measurement_id: measRes.json().data.id },
    });

    const details = JSON.parse(scRes.json().data.pass_details_json);
    assert.ok(details.de00_mean);
    assert.ok(typeof details.de00_mean.value === 'number');
    assert.ok(typeof details.de00_mean.threshold === 'number');
    assert.ok(typeof details.de00_mean.passed === 'boolean');
    assert.ok(details.neutral_mean);
    assert.ok(details.trc_rmse);
  });
});

// ── Latest Scorecard Fast-Path ───────────────────────────────────────────

describe('GET /admin/cms/sessions/:id/scorecards/latest', () => {
  it('returns null when no scorecards exist', async () => {
    const sessionId = seedSession('latest_empty_session');
    const res = await app.inject({
      method: 'GET',
      url: `/admin/cms/sessions/${sessionId}/scorecards/latest`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.equal(body.data.scorecard, null);
  });

  it('returns the most recent scorecard', async () => {
    const sessionId = seedSession('latest_with_scorecard');

    // Create a metrics pack
    const packRes = await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { name: 'Latest test pack' },
    });
    const packId = packRes.json().data.id;
    await app.inject({
      method: 'POST',
      url: '/admin/cms/metrics-packs',
      payload: { action: 'activate', pack_id: packId },
    });

    // Freeze metrics pack on session
    db.prepare('UPDATE cms_sessions SET metrics_pack_id = ? WHERE id = ?').run(packId, sessionId);

    // Ingest measurement
    const measRes = await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/measurements`,
      payload: { chart_type: 'IT8', patches: SAMPLE_PATCHES },
    });
    const measId = measRes.json().data.id;

    // Compute scorecard
    await app.inject({
      method: 'POST',
      url: `/admin/cms/sessions/${sessionId}/compute-scorecard`,
      payload: { measurement_id: measId },
    });

    // Fetch latest
    const res = await app.inject({
      method: 'GET',
      url: `/admin/cms/sessions/${sessionId}/scorecards/latest`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(body.data.scorecard);
    assert.equal(body.data.scorecard.session_id, sessionId);
    assert.equal(body.data.scorecard.measurement_id, measId);
    assert.ok(typeof body.data.scorecard.de00_mean === 'number');
    assert.ok(typeof body.data.scorecard.passed === 'number');
  });
});
