/**
 * Creator Auth Route Tests
 * Covers: POST /auth/creator/login, POST /auth/creator/logout,
 *         GET /auth/creator/me
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import creatorAuthRoutes from '../../dist-app/src/routes/creatorAuth.js';

let app: FastifyInstance;
let db: Database;

// Minimal mock for CreatorSessionManager
const mockSessionManager = {
  createSession: (_personId: string, _opts?: unknown) => ({
    sessionId: 'sess_test_123',
    csrfToken: 'csrf_test_abc',
    expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
  }),
  validateSession: (_cookieValue: string) => ({ valid: false, reason: 'No session' }),
  revokeSession: (_sessionId: string) => {},
  getSessionPerson: (_sessionId: string) => null,
};

describe('Creator Auth Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });

    // Register cookie plugin (required by creatorAuth routes)
    await app.register(cookie);

    (app as any).decorate('db', db);
    (app as any).decorate('creatorSessionManager', mockSessionManager);
    app.decorateRequest('actor', null);

    await app.register(creatorAuthRoutes);
    await app.ready();
  });

  after(async () => { await app.close(); db.close(); });

  it('POST /auth/creator/login with missing body returns 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/creator/login',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, false);
  });

  it('POST /auth/creator/login with unknown email returns 401', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/creator/login',
      payload: { email: 'nobody@example.com', password: 'wrong' },
    });
    assert.equal(res.statusCode, 401);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, false);
  });

  it('GET /auth/creator/me without cookie returns 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/auth/creator/me' });
    assert.equal(res.statusCode, 401);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, false);
  });

  it('POST /auth/creator/logout returns 200', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/creator/logout',
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });
});
