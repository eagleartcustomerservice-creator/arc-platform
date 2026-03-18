/**
 * Admin API Enhanced Route Tests — Batches 1 & 7
 *
 * Covers: settings CRUD, user suspend/reactivate, notifications,
 * performance metrics, maintenance mode, invites, roles
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import adminApiRoutes from '../../dist-app/src/routes/adminApi.js';

let app: FastifyInstance;
let db: Database;

describe('Admin API Enhanced Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    (app as any).decorate('adminAuditLog', null);
    (app as any).decorate('adminSessionManager', null);

    // Seed a test user
    db.prepare(`
      INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, verified, created_at, updated_at)
      VALUES ('usr_test1', 'artist', 'Test User', 'test@example.com', 1, datetime('now'), datetime('now'))
    `).run();

    app.addHook('preHandler', async (request) => {
      (request as any).actor = { actor_person_id: 'admin_1', email: 'admin@test.com' };
    });

    await app.register(adminApiRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ── Performance metrics (real, not Math.random) ──
  it('GET /ops/monitoring/performance returns real system metrics', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/monitoring/performance' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data.memory);
    assert.ok(body.data.memory.rss_mb > 0);
    assert.ok(body.data.memory.heap_used_mb > 0);
    assert.ok(body.data.cpu);
    assert.ok(typeof body.data.uptime_seconds === 'number');
  });

  // ── Settings ──
  it('GET /ops/settings returns settings', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/settings' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data);
  });

  it('PATCH /ops/settings updates a setting', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/ops/settings',
      payload: { platform_name: 'ARC Test', max_upload_size_mb: '200' },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data.updated.includes('platform_name'));
  });

  // ── User Suspend / Reactivate ──
  it('POST /ops/users/:id/suspend suspends a user', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/users/usr_test1/suspend',
      payload: { reason: 'test suspension' },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.equal(body.data.suspended, true);
  });

  it('POST /ops/users/:id/suspend returns 409 if already suspended', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/users/usr_test1/suspend',
      payload: {},
    });
    assert.equal(res.statusCode, 409);
  });

  it('POST /ops/users/:id/reactivate reactivates a user', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/users/usr_test1/reactivate',
      payload: {},
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.equal(body.data.reactivated, true);
  });

  it('POST /ops/users/:id/suspend returns 404 for unknown user', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/users/usr_unknown/suspend',
      payload: {},
    });
    assert.equal(res.statusCode, 404);
  });

  // ── Notifications ──
  it('POST /ops/notifications creates a notification', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/notifications',
      payload: { recipient_id: 'admin_1', title: 'Test', body: 'Hello' },
    });
    assert.equal(res.statusCode, 201);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data.notification_id);
  });

  it('GET /ops/notifications returns notifications', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/notifications' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data));
  });

  it('POST /ops/notifications/:id/read marks as read', async () => {
    // First create one
    const create = await app.inject({
      method: 'POST',
      url: '/ops/notifications',
      payload: { recipient_id: 'admin_1', title: 'Mark Me', body: 'Read test' },
    });
    const notifId = JSON.parse(create.payload).data.notification_id;

    const res = await app.inject({ method: 'POST', url: `/ops/notifications/${notifId}/read` });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.equal(body.data.read, true);
  });

  // ── Maintenance Mode ──
  it('POST /ops/maintenance/enable enables maintenance mode', async () => {
    const res = await app.inject({ method: 'POST', url: '/ops/maintenance/enable', payload: {} });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.data.maintenance_mode, true);
  });

  it('POST /ops/maintenance/disable disables maintenance mode', async () => {
    const res = await app.inject({ method: 'POST', url: '/ops/maintenance/disable', payload: {} });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.data.maintenance_mode, false);
  });

  // ── Invites ──
  it('POST /ops/users/invite creates an invite', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/users/invite',
      payload: { email: 'newadmin@test.com', role: 'operator' },
    });
    assert.equal(res.statusCode, 201);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data.invite_id);
    assert.ok(body.data.token);
  });

  it('POST /ops/users/invite returns 409 for duplicate email', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/users/invite',
      payload: { email: 'newadmin@test.com' },
    });
    assert.equal(res.statusCode, 409);
  });

  // ── Roles ──
  it('GET /ops/users/:id/roles returns user roles', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/users/usr_test1/roles' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.roles));
  });

  it('PATCH /ops/users/:id/roles updates role', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/ops/users/usr_test1/roles',
      payload: { identity_type: 'collector' },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.data.identity_type, 'collector');
  });

  it('PATCH /ops/users/:id/roles returns 404 for unknown user', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/ops/users/usr_unknown/roles',
      payload: { identity_type: 'artist' },
    });
    assert.equal(res.statusCode, 404);
  });
});
