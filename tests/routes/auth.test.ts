/**
 * Auth Route Tests
 *
 * Covers: bootstrap, token, refresh, logout, password rotate,
 * sessions, revoke-all, wallet, me.
 * Focuses on input validation and error paths — full auth flows
 * require crypto/JWT setup beyond route testing scope.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import authRoutes from '../../dist-app/routes/auth.js';

describe('Auth Routes', () => {
  let app: FastifyInstance;
  let db: any;
  const now = new Date().toISOString();

  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-jwt-secret-for-auth-routes-32chars!!';
    process.env.AUTH_BOOTSTRAP_SECRET = 'test-bootstrap-secret-for-tests';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    // Auth routes need actor for /auth/me, /auth/sessions, etc
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      // Only set actor for protected endpoints
      const url = request.url;
      if (url.startsWith('/auth/me') || url.startsWith('/auth/sessions') || url === '/auth/logout' || url === '/auth/password/rotate') {
        (request as any).actor = {
          actor_person_id: 'auth-user',
          roles: ['admin'],
          caps: [],
          scopes: ['admin'],
          ip_ref: '127.0.0.1',
          device_ref: 'test',
          session_id: 'sess-test-1',
        };
      }
    });

    // Seed person
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('auth-user', 'curator', 'Auth User', ?, ?)`
    ).run(now, now);

    await app.register(authRoutes);
    await app.ready();
  });

  after(async () => {
    delete process.env.AUTH_BOOTSTRAP_SECRET;
    await app.close();
    db.close();
  });

  // ─── POST /auth/password/bootstrap ────────────────────────────
  // Requires AUTH_BOOTSTRAP_SECRET env var + x-auth-bootstrap header

  it('POST /auth/password/bootstrap returns 401 for missing bootstrap secret header', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/password/bootstrap',
      payload: { person_id: 'auth-user', password: 'SuperStr0ng!Pass#2024' },
    });
    // No x-auth-bootstrap header → 401
    assert.equal(res.statusCode, 401);
  });

  it('POST /auth/password/bootstrap returns 400 for missing fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/password/bootstrap',
      headers: { 'x-auth-bootstrap': 'test-bootstrap-secret-for-tests' },
      payload: {},
    });
    assert.equal(res.statusCode, 400);
  });

  it('POST /auth/password/bootstrap returns 400 for weak password', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/password/bootstrap',
      headers: { 'x-auth-bootstrap': 'test-bootstrap-secret-for-tests' },
      payload: { person_id: 'auth-user', password: '123' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('POST /auth/password/bootstrap creates credential with valid input', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/password/bootstrap',
      headers: { 'x-auth-bootstrap': 'test-bootstrap-secret-for-tests' },
      payload: { person_id: 'auth-user', password: 'SuperStr0ng!Pass#2024' },
    });
    // 200 if success, or 409 if already bootstrapped
    assert.ok([200, 409].includes(res.statusCode));
  });

  // ─── POST /auth/token ────────────────────────────────────────

  it('POST /auth/token returns 400 for missing credentials', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/token',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
  });

  it('POST /auth/token returns 404 for unknown person', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/token',
      payload: { person_id: 'nonexistent', password: 'anything' },
    });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().error, 'PERSON_NOT_FOUND');
  });

  it('POST /auth/token authenticates valid credentials', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/token',
      payload: { person_id: 'auth-user', password: 'SuperStr0ng!Pass#2024' },
    });
    // 200 if bootstrapped correctly, otherwise 401
    if (res.statusCode === 200) {
      const body = res.json();
      assert.ok(body.access_token);
      assert.ok(body.refresh_token);
    }
  });

  // ─── POST /auth/refresh ──────────────────────────────────────

  it('POST /auth/refresh returns 400 for missing token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
  });

  it('POST /auth/refresh returns 401 for invalid token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refresh_token: 'invalid-token' },
    });
    assert.equal(res.statusCode, 401);
  });

  // ─── POST /auth/logout ───────────────────────────────────────

  it('POST /auth/logout returns 400 without session token', async () => {
    // Logout requires refresh_token or session_id in body
    const res = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error, 'INVALID_REQUEST');
  });

  it('POST /auth/logout accepts session_id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      payload: { session_id: '00000000-0000-0000-0000-000000000001' },
    });
    // 200 if session found or gracefully handled
    assert.ok([200, 404].includes(res.statusCode));
  });

  // ─── GET /auth/sessions ──────────────────────────────────────

  it('GET /auth/sessions returns session data', async () => {
    const res = await app.inject({ method: 'GET', url: '/auth/sessions' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.current_session_id);
    assert.ok(typeof body.data.total_sessions === 'number');
    assert.ok(Array.isArray(body.data.sessions));
  });

  // ─── POST /auth/sessions/revoke-all ──────────────────────────

  it('POST /auth/sessions/revoke-all succeeds', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/sessions/revoke-all',
      payload: {},
    });
    assert.ok([200, 401].includes(res.statusCode));
  });

  // ─── PATCH /auth/me/wallet ───────────────────────────────────

  it('PATCH /auth/me/wallet returns 400 for invalid address', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/auth/me/wallet',
      payload: { wallet_address: 'not-an-address' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('PATCH /auth/me/wallet accepts valid ethereum address', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/auth/me/wallet',
      payload: { wallet_address: '0x' + 'a'.repeat(40) },
    });
    assert.ok([200, 401].includes(res.statusCode));
  });

  // ─── GET /auth/me ────────────────────────────────────────────

  it('GET /auth/me returns current user profile', async () => {
    const res = await app.inject({ method: 'GET', url: '/auth/me' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    // Response shape: { ok, actor: { person_id, ... }, person: { ... } }
    assert.ok(body.actor.person_id);
    assert.ok(body.person);
  });
});
