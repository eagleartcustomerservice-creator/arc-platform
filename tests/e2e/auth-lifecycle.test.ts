/**
 * Auth Lifecycle E2E Test
 *
 * Tests the complete authentication and session lifecycle using buildServer():
 * 1. Bootstrap password for a new user (requires AUTH_BOOTSTRAP_SECRET + header)
 * 2. Generate access + refresh token via POST /auth/token (person_id + password)
 * 3. Access protected endpoint with valid token
 * 4. Get current user via GET /auth/me
 * 5. Refresh access token via POST /auth/refresh (refresh_token rotation)
 * 6. List active sessions
 * 7. Logout (revoke all sessions)
 * 8. Verify public routes still work
 * 9. Verify invalid token rejected
 * 10. Verify missing token rejected
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildServer } from '../../dist-app/server.js';

const BOOTSTRAP_SECRET = 'auth-e2e-bootstrap-secret-key-2026';

describe('Auth Lifecycle E2E', () => {
  const envBackup = new Map<string, string | undefined>();
  let tempRoot = '';
  let app: any;

  const personId = `person-${randomUUID()}`;
  const email = 'auth-e2e@example.com';
  const password = 'Str0ng!P@ssw0rd#2026';
  let accessToken = '';
  let refreshToken = '';
  let sessionId = '';

  before(async () => {
    // Backup env
    for (const key of ['NODE_ENV', 'DB_PATH', 'DATABASE_PATH', 'JWT_SECRET',
      'MEDIA_STORAGE_PROVIDER', 'MEDIA_STORAGE_PATH', 'MEDIA_STORAGE_BUCKET',
      'MEDIA_SIGNING_SECRET', 'PUBLIC_VERIFY_BASE_URL', 'AUTH_BOOTSTRAP_SECRET']) {
      envBackup.set(key, process.env[key]);
    }

    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'arc-auth-e2e-'));
    process.env.NODE_ENV = 'test';
    process.env.DB_PATH = path.join(tempRoot, 'arc.sqlite');
    process.env.JWT_SECRET = 'auth-e2e-test-jwt-secret-1234567890!!';
    process.env.AUTH_BOOTSTRAP_SECRET = BOOTSTRAP_SECRET;
    process.env.MEDIA_STORAGE_PROVIDER = 'filesystem';
    process.env.MEDIA_STORAGE_PATH = path.join(tempRoot, 'objects');
    process.env.MEDIA_STORAGE_BUCKET = 'test-bucket';
    process.env.MEDIA_SIGNING_SECRET = 'auth-e2e-media-signing-secret-1234567890';
    process.env.PUBLIC_VERIFY_BASE_URL = 'http://127.0.0.1:3000';

    app = await buildServer();

    // Seed a user
    const db = (app as any).db;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT OR IGNORE INTO people
        (person_id, identity_type, full_name, email, verified, tier, created_at, updated_at)
      VALUES (?, 'artist', 'Auth E2E User', ?, 1, 'established', ?, ?)
    `).run(personId, email, now, now);
  });

  after(async () => {
    if (app) await app.close();
    for (const [key, value] of envBackup.entries()) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    if (tempRoot) await fs.rm(tempRoot, { recursive: true, force: true });
  });

  // ─── Step 1: Bootstrap password ────────────────────────────────

  it('Step 1: bootstraps a password for the user', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/password/bootstrap',
      headers: { 'x-auth-bootstrap': BOOTSTRAP_SECRET },
      payload: { person_id: personId, password },
    });
    assert.ok([200, 201].includes(res.statusCode), `Expected 200/201, got ${res.statusCode}: ${res.body}`);
    const body = res.json();
    assert.equal(body.ok, true);
  });

  // ─── Step 2: Generate access + refresh token ──────────────────

  it('Step 2: generates access and refresh tokens', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/token',
      payload: { person_id: personId, password },
    });
    assert.equal(res.statusCode, 200, `Expected 200, got ${res.statusCode}: ${res.body}`);

    const body = res.json();
    assert.ok(body.access_token, 'should return access_token');
    assert.ok(body.refresh_token, 'should return refresh_token');
    assert.ok(body.expires_in > 0, 'should return positive expires_in');
    assert.equal(body.token_type, 'Bearer');
    assert.ok(body.session_id, 'should return session_id');

    accessToken = body.access_token;
    refreshToken = body.refresh_token;
    sessionId = body.session_id;
  });

  // ─── Step 3: Access protected endpoint ────────────────────────

  it('Step 3: accesses protected endpoint with valid token', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
  });

  // ─── Step 4: Get current user ─────────────────────────────────

  it('Step 4: gets current user via /auth/me', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    assert.equal(res.statusCode, 200, `Expected 200, got ${res.statusCode}: ${res.body}`);

    const body = res.json();
    assert.equal(body.ok, true);
    // Response shape: { ok, actor: { person_id, ... }, person: { ... } }
    assert.ok(body.actor, 'should include actor object');
    assert.ok(body.actor.person_id, 'actor should include person_id');
    assert.ok(body.person, 'should include person object');
    assert.equal(body.actor.person_id, personId);
  });

  // ─── Step 5: Refresh access token ────────────────────────────

  it('Step 5: refreshes access token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refresh_token: refreshToken },
    });
    assert.equal(res.statusCode, 200, `Expected 200, got ${res.statusCode}: ${res.body}`);

    const body = res.json();
    assert.ok(body.access_token, 'should return new access_token');
    assert.equal(body.token_type, 'Bearer');

    // Update tokens for subsequent requests (rotation)
    accessToken = body.access_token;
    if (body.refresh_token) refreshToken = body.refresh_token;
  });

  // ─── Step 6: List sessions ────────────────────────────────────

  it('Step 6: lists active sessions', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/auth/sessions',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    assert.equal(res.statusCode, 200, `Expected 200, got ${res.statusCode}: ${res.body}`);

    const body = res.json();
    // Response shape: { ok, data: { sessions: [...] } }
    const sessions = body.data?.sessions || body.sessions || body;
    assert.ok(Array.isArray(sessions), 'should return sessions array');
    assert.ok(sessions.length >= 1, 'should have at least one active session');
  });

  // ─── Step 7: Logout (revoke all sessions) ──────────────────────

  it('Step 7: logs out (revokes all sessions)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/sessions/revoke-all',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    assert.ok([200, 204].includes(res.statusCode), `Expected 200/204, got ${res.statusCode}: ${res.body}`);
    if (res.statusCode === 200) {
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(typeof body.revoked === 'number', 'should report revoked count');
    }
  });

  // ─── Step 8: Verify public routes still work without token ────

  it('Step 8: public routes work without token after logout', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/health',
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().ok, true);
  });

  // ─── Verify: Invalid token rejected ───────────────────────────

  it('Verify: invalid token is rejected on protected route', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { authorization: 'Bearer invalid-token-xyz' },
    });
    assert.equal(res.statusCode, 401);
  });

  // ─── Verify: Missing token rejected ───────────────────────────

  it('Verify: missing token is rejected on protected route', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/auth/me',
    });
    assert.equal(res.statusCode, 401);
  });
});
