import { before, after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import chromaMasterStudioRoutes from '../../dist-app/src/routes/chromaMasterStudio.js';

let db: Database;
let app: FastifyInstance;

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
  db.prepare('DELETE FROM cms_incidents').run();
});

function createIncident(overrides: Record<string, unknown> = {}) {
  return app.inject({
    method: 'POST',
    url: '/admin/incidents',
    payload: {
      subject_type: 'cms_session',
      subject_id: 'cms_test_session_01',
      severity: 'warning',
      title: 'Test incident',
      ...overrides,
    },
  });
}

// ── Create ──────────────────────────────────────────────────────────────

describe('POST /admin/incidents', () => {
  it('creates an incident with valid fields (201)', async () => {
    const res = await createIncident();
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(body.data.id.startsWith('cmi_'));
    assert.equal(body.data.subject_type, 'cms_session');
    assert.equal(body.data.subject_id, 'cms_test_session_01');
    assert.equal(body.data.severity, 'warning');
    assert.equal(body.data.status, 'open');
    assert.equal(body.data.title, 'Test incident');
    assert.equal(body.data.created_by, 'person_test_admin');
  });

  it('stores details_json correctly', async () => {
    const details = { schema: 'test.v1', mismatch_count: 3 };
    const res = await createIncident({ details_json: details });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    const parsed = JSON.parse(body.data.details_json);
    assert.equal(parsed.schema, 'test.v1');
    assert.equal(parsed.mismatch_count, 3);
  });

  it('creates a critical incident', async () => {
    const res = await createIncident({ severity: 'critical' });
    assert.equal(res.statusCode, 201);
    assert.equal(res.json().data.severity, 'critical');
  });

  it('rejects missing subject_type (400)', async () => {
    const res = await createIncident({ subject_type: '' });
    assert.equal(res.statusCode, 400);
  });

  it('rejects invalid subject_type (400)', async () => {
    const res = await createIncident({ subject_type: 'bogus' });
    assert.equal(res.statusCode, 400);
  });

  it('rejects missing subject_id (400)', async () => {
    const res = await createIncident({ subject_id: '' });
    assert.equal(res.statusCode, 400);
  });

  it('rejects invalid severity (400)', async () => {
    const res = await createIncident({ severity: 'low' });
    assert.equal(res.statusCode, 400);
  });

  it('rejects missing title (400)', async () => {
    const res = await createIncident({ title: '' });
    assert.equal(res.statusCode, 400);
  });

  it('accepts all valid subject types', async () => {
    for (const st of ['cms_session', 'cms_render', 'cms_scorecard']) {
      const res = await createIncident({ subject_type: st, title: `Test ${st}` });
      assert.equal(res.statusCode, 201, `Expected 201 for subject_type=${st}`);
    }
  });
});

// ── List ────────────────────────────────────────────────────────────────

describe('GET /admin/incidents', () => {
  it('returns empty list when no incidents', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/incidents' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.equal(body.data.items.length, 0);
  });

  it('lists all incidents', async () => {
    await createIncident({ title: 'Inc 1' });
    await createIncident({ title: 'Inc 2', severity: 'critical' });
    const res = await app.inject({ method: 'GET', url: '/admin/incidents' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.items.length, 2);
  });

  it('filters by status', async () => {
    await createIncident({ title: 'Open one' });
    const res = await app.inject({ method: 'GET', url: '/admin/incidents?status=open' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.items.length, 1);

    const res2 = await app.inject({ method: 'GET', url: '/admin/incidents?status=resolved' });
    assert.equal(res2.json().data.items.length, 0);
  });

  it('filters by severity', async () => {
    await createIncident({ severity: 'warning' });
    await createIncident({ severity: 'critical' });
    const res = await app.inject({ method: 'GET', url: '/admin/incidents?severity=critical' });
    assert.equal(res.json().data.items.length, 1);
    assert.equal(res.json().data.items[0].severity, 'critical');
  });

  it('filters by subject_type', async () => {
    await createIncident({ subject_type: 'cms_session' });
    await createIncident({ subject_type: 'cms_render' });
    const res = await app.inject({ method: 'GET', url: '/admin/incidents?subject_type=cms_render' });
    assert.equal(res.json().data.items.length, 1);
  });

  it('filters by subject_id', async () => {
    await createIncident({ subject_id: 'sess_a' });
    await createIncident({ subject_id: 'sess_b' });
    const res = await app.inject({ method: 'GET', url: '/admin/incidents?subject_id=sess_a' });
    assert.equal(res.json().data.items.length, 1);
  });

  it('supports cursor pagination', async () => {
    await createIncident({ title: 'First' });
    // Small delay to ensure different created_at
    await new Promise((r) => setTimeout(r, 10));
    await createIncident({ title: 'Second' });

    const all = await app.inject({ method: 'GET', url: '/admin/incidents' });
    const items = all.json().data.items;
    assert.equal(items.length, 2);

    // Use the first item's created_at as cursor (items ordered DESC, so first is newest)
    const cursor = items[0].created_at;
    const page2 = await app.inject({ method: 'GET', url: `/admin/incidents?cursor=${encodeURIComponent(cursor)}` });
    assert.equal(page2.json().data.items.length, 1);
    assert.equal(page2.json().data.items[0].title, 'First');
  });
});

// ── Get by ID ───────────────────────────────────────────────────────────

describe('GET /admin/incidents/:id', () => {
  it('returns an existing incident', async () => {
    const created = await createIncident();
    const id = created.json().data.id;
    const res = await app.inject({ method: 'GET', url: `/admin/incidents/${id}` });
    assert.equal(res.statusCode, 200);
    assert.ok(res.json().ok);
    assert.equal(res.json().data.id, id);
  });

  it('returns 404 for non-existent id', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/incidents/cmi_nonexistent' });
    assert.equal(res.statusCode, 404);
  });
});

// ── Update (acknowledge / resolve) ──────────────────────────────────────

describe('PATCH /admin/incidents/:id', () => {
  it('acknowledges an open incident', async () => {
    const created = await createIncident();
    const id = created.json().data.id;
    const res = await app.inject({ method: 'PATCH', url: `/admin/incidents/${id}`, payload: { action: 'acknowledge' } });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.data.status, 'acknowledged');
    assert.ok(body.data.acknowledged_at);
    assert.equal(body.data.acknowledged_by, 'person_test_admin');
  });

  it('resolves an open incident directly', async () => {
    const created = await createIncident();
    const id = created.json().data.id;
    const res = await app.inject({ method: 'PATCH', url: `/admin/incidents/${id}`, payload: { action: 'resolve' } });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.status, 'resolved');
    assert.ok(res.json().data.resolved_at);
  });

  it('resolves an acknowledged incident', async () => {
    const created = await createIncident();
    const id = created.json().data.id;
    await app.inject({ method: 'PATCH', url: `/admin/incidents/${id}`, payload: { action: 'acknowledge' } });
    const res = await app.inject({ method: 'PATCH', url: `/admin/incidents/${id}`, payload: { action: 'resolve' } });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.status, 'resolved');
  });

  it('rejects acknowledging a resolved incident (409)', async () => {
    const created = await createIncident();
    const id = created.json().data.id;
    await app.inject({ method: 'PATCH', url: `/admin/incidents/${id}`, payload: { action: 'resolve' } });
    const res = await app.inject({ method: 'PATCH', url: `/admin/incidents/${id}`, payload: { action: 'acknowledge' } });
    assert.equal(res.statusCode, 409);
  });

  it('rejects resolving an already resolved incident (409)', async () => {
    const created = await createIncident();
    const id = created.json().data.id;
    await app.inject({ method: 'PATCH', url: `/admin/incidents/${id}`, payload: { action: 'resolve' } });
    const res = await app.inject({ method: 'PATCH', url: `/admin/incidents/${id}`, payload: { action: 'resolve' } });
    assert.equal(res.statusCode, 409);
  });

  it('returns 404 for non-existent incident', async () => {
    const res = await app.inject({ method: 'PATCH', url: '/admin/incidents/cmi_nonexistent', payload: { action: 'resolve' } });
    assert.equal(res.statusCode, 404);
  });

  it('rejects invalid action (400)', async () => {
    const created = await createIncident();
    const id = created.json().data.id;
    const res = await app.inject({ method: 'PATCH', url: `/admin/incidents/${id}`, payload: { action: 'reopen' } });
    assert.equal(res.statusCode, 400);
  });

  it('rejects missing action (400)', async () => {
    const created = await createIncident();
    const id = created.json().data.id;
    const res = await app.inject({ method: 'PATCH', url: `/admin/incidents/${id}`, payload: {} });
    assert.equal(res.statusCode, 400);
  });
});
