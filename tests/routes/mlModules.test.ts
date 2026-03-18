/**
 * ML Modules Route Tests
 *
 * Tests the 4 ML starter-set module endpoints:
 *   1. Preflight Risk Scoring   — POST/GET /ml/preflight/...
 *   2. Defect Detection Light   — POST/GET /ml/defect/...
 *   3. Turnaround Prediction    — POST/GET /ml/turnaround/...
 *   4. Recommendation Engine    — POST/GET /ml/recommendations/...
 *   5. Shared ML Recommendations Log — GET/POST /ml/recommendations-log/...
 *
 * 10 route-level HTTP tests via app.inject().
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import mlModulesRoutes from '../../dist-app/routes/mlModules.js';

let app: FastifyInstance;
let db: any;

before(async () => {
  process.env.NODE_ENV = 'test';
  db = migrate();

  app = Fastify({ logger: false });
  (app as any).decorate('db', db);

  app.decorateRequest('actor', undefined);
  app.addHook('preHandler', async (request) => {
    (request as any).actor = {
      actor_person_id: 'test-ml-admin',
      roles: ['admin'],
      caps: [
        'cap:ml.preflight.read',
        'cap:ml.preflight.create',
        'cap:ml.defect.read',
        'cap:ml.defect.create',
        'cap:ml.turnaround.read',
        'cap:ml.turnaround.create',
        'cap:ml.recommendations.read',
        'cap:ml.recommendations.create',
        'cap:ml.recommendations.admin',
        'cap:ml.weights.read',
        'cap:ml.retrain.trigger',
      ],
      scopes: ['admin'],
      ip_ref: '127.0.0.1',
      device_ref: 'test',
      session_id: 'sess-test',
    };
  });

  await app.register(mlModulesRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
  db.close();
});

// ════════════════════════════════════════════════════════════════
// 1. PREFLIGHT RISK SCORING
// ════════════════════════════════════════════════════════════════

describe('ML Modules — Preflight Risk Scoring', () => {
  it('POST /ml/preflight/:queue_id/score returns 404 for non-existent queue item', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ml/preflight/nonexistent-queue/score',
    });
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.ok(body.error, 'should have an error message');
  });

  it('GET /ml/preflight/stats returns 200 with stats structure', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ml/preflight/stats',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    // Stats endpoint should return an object (may have zero data)
    assert.equal(typeof body, 'object');
  });
});

// ════════════════════════════════════════════════════════════════
// 2. DEFECT DETECTION
// ════════════════════════════════════════════════════════════════

describe('ML Modules — Defect Detection', () => {
  it('POST /ml/defect/:qc_id/classify returns 404 for non-existent QC report', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ml/defect/nonexistent-qc/classify',
    });
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.ok(body.error, 'should have an error message');
  });

  it('GET /ml/defect/trend returns 200 with items array', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ml/defect/trend',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(Array.isArray(body.items), 'trend should return items array');
  });

  it('GET /ml/defect/stats returns 200', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ml/defect/stats',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(typeof body, 'object');
  });
});

// ════════════════════════════════════════════════════════════════
// 3. TURNAROUND PREDICTION
// ════════════════════════════════════════════════════════════════

describe('ML Modules — Turnaround Prediction', () => {
  it('POST /ml/turnaround/:queue_id/predict returns 404 for non-existent queue item', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ml/turnaround/nonexistent-queue/predict',
    });
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.ok(body.error, 'should have an error message');
  });

  it('POST /ml/turnaround/:queue_id/actual returns 400 without actual_hours', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ml/turnaround/some-queue/actual',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.ok(body.error.includes('actual_hours'), 'error should mention actual_hours');
  });

  it('GET /ml/turnaround/accuracy returns 200 with accuracy data', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ml/turnaround/accuracy',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(typeof body, 'object');
  });
});

// ════════════════════════════════════════════════════════════════
// 4. RECOMMENDATION ENGINE
// ════════════════════════════════════════════════════════════════

describe('ML Modules — Recommendations', () => {
  it('POST /ml/recommendations/interact returns 400 without required fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ml/recommendations/interact',
      payload: { person_id: 'p1' }, // missing master_id and interaction_type
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.ok(body.error, 'should have an error message');
  });

  it('GET /ml/recommendations/:person_id returns 200 with items array', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ml/recommendations/test-person',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(Array.isArray(body.items), 'should return items array');
    assert.equal(typeof body.total, 'number');
  });
});

// ════════════════════════════════════════════════════════════════
// 5. SHARED ML RECOMMENDATIONS LOG
// ════════════════════════════════════════════════════════════════

describe('ML Modules — Recommendations Log', () => {
  it('GET /ml/recommendations-log returns 200 with items array', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ml/recommendations-log',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(Array.isArray(body.items), 'should return items array');
    assert.equal(typeof body.total, 'number');
  });

  it('POST /ml/recommendations-log/:id/accept returns 400 without accepted boolean', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ml/recommendations-log/nonexistent-id/accept',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.ok(body.error.includes('accepted'), 'error should mention accepted field');
  });

  it('POST /ml/recommendations-log/:id/accept returns 404 for non-existent recommendation', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ml/recommendations-log/nonexistent-id/accept',
      payload: { accepted: true },
    });
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.ok(body.error, 'should have an error message');
  });
});

// ════════════════════════════════════════════════════════════════
// 6. ML WEIGHTS & RETRAINING
// ════════════════════════════════════════════════════════════════

describe('ML Modules — Weights & Retraining', () => {
  it('GET /ml/weights returns 200 with items array (empty DB = no active weights)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ml/weights',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(Array.isArray(body.items), 'should return items array');
    assert.equal(typeof body.total, 'number');
  });

  it('GET /ml/weights?module=turnaround_prediction returns 200 with module-filtered result', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ml/weights?module=turnaround_prediction',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.module, 'turnaround_prediction');
    // active may be null (empty DB), history is an array
    assert.ok(Array.isArray(body.history), 'should return history array');
  });

  it('GET /ml/weights?module=unknown_module returns 400', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ml/weights?module=unknown_module',
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.ok(body.error, 'should have an error message');
  });

  it('POST /ml/retrain with valid module returns 200 (empty DB = skipped, ok:true)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ml/retrain',
      payload: { module: 'recommendation_engine' },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.module, 'recommendation_engine');
  });

  it('POST /ml/retrain with unknown module returns 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ml/retrain',
      payload: { module: 'nonexistent_module' },
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.ok(body.error, 'should have an error message');
  });

  it('POST /ml/retrain without module returns 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ml/retrain',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.ok(body.error.includes('module'), 'error should mention module');
  });
});
