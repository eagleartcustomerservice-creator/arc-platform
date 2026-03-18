/**
 * Password Reset Route Tests
 *
 * Covers: request-reset (email enumeration prevention), reset (token validation,
 * password strength, session revocation, notification email).
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import authRoutes from '../../dist-app/routes/auth.js';

const STRONG_PASSWORD = 'SecureP@ss1234!';

describe('Password Reset Routes', () => {
  let app: FastifyInstance;
  let db: any;
  const now = new Date().toISOString();
  const personId = 'reset-test-user';
  const personEmail = 'reset@test.com';
  const emailQueue: any[] = [];

  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.FRONTEND_URL = 'https://app.example.com';

    db = migrate();
    db.pragma('foreign_keys = OFF');

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    // Mock email service — use a getter so it's accessible inside encapsulated plugins
    const emailMock = {
      queue(params: any) {
        emailQueue.push(params);
        return 'mock-email-id';
      },
      processQueue() { return 0; },
    };
    (app as any).decorate('email', emailMock);

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      // Password reset routes are public — no actor needed
    });

    // Seed person (identity_type must be in CHECK constraint)
    db.prepare(`
      INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
      VALUES (?, 'curator', 'Reset User', ?, ?, ?)
    `).run(personId, personEmail, now, now);

    // Seed credentials (scrypt — use auth/password helpers pattern)
    const { createPasswordDigest } = await import('../../dist-app/auth/password.js');
    const digest = createPasswordDigest('OldPassword1!');
    db.prepare(`
      INSERT OR IGNORE INTO person_credentials (person_id, password_hash, password_salt, password_algorithm, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(personId, digest.hash, digest.salt, digest.algorithm, now, now);

    await app.register(authRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ─── POST /auth/password/request-reset ────────────────────────

  it('POST /auth/password/request-reset returns 200 for valid email', async () => {
    emailQueue.length = 0;
    const res = await app.inject({
      method: 'POST',
      url: '/auth/password/request-reset',
      payload: { email: personEmail },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.message.includes('If an account exists'));
    // Email should be queued
    assert.equal(emailQueue.length, 1);
    assert.equal(emailQueue[0].template, 'password_reset');
    assert.equal(emailQueue[0].to, personEmail);
    assert.ok(emailQueue[0].data.reset_url.startsWith('https://app.example.com/reset-password?token='));
  });

  it('POST /auth/password/request-reset returns 200 for unknown email (no enumeration)', async () => {
    emailQueue.length = 0;
    const res = await app.inject({
      method: 'POST',
      url: '/auth/password/request-reset',
      payload: { email: 'nobody@example.com' },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    // No email should be queued
    assert.equal(emailQueue.length, 0);
  });

  it('POST /auth/password/request-reset returns 400 for invalid email format', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/password/request-reset',
      payload: { email: 'not-an-email' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('POST /auth/password/request-reset stores hash, not raw token', async () => {
    emailQueue.length = 0;
    await app.inject({
      method: 'POST',
      url: '/auth/password/request-reset',
      payload: { email: personEmail },
    });

    // Get the raw token from the email URL
    const resetUrl = emailQueue[0]?.data?.reset_url || '';
    const rawToken = resetUrl.split('token=')[1];
    assert.ok(rawToken, 'Raw token should be in email URL');

    // The raw token should NOT be in the DB
    const row = db.prepare(`
      SELECT token_hash FROM password_reset_tokens WHERE person_id = ? ORDER BY created_at DESC LIMIT 1
    `).get(personId);
    assert.ok(row, 'Token row should exist');
    assert.notEqual(row.token_hash, rawToken, 'Raw token should not be stored');

    // Verify the hash matches
    const expectedHash = createHash('sha256').update(rawToken).digest('hex');
    assert.equal(row.token_hash, expectedHash, 'Stored hash should match SHA-256 of raw token');
  });

  // ─── POST /auth/password/reset ────────────────────────────────

  it('POST /auth/password/reset succeeds with valid token and strong password', async () => {
    // Create a fresh token directly
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    db.prepare(`
      INSERT INTO password_reset_tokens (token_hash, person_id, created_at, expires_at)
      VALUES (?, ?, ?, ?)
    `).run(tokenHash, personId, now, expiresAt);

    emailQueue.length = 0;
    const res = await app.inject({
      method: 'POST',
      url: '/auth/password/reset',
      payload: { token: rawToken, new_password: STRONG_PASSWORD },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.person_id, personId);
    assert.equal(body.data.password_reset, true);

    // PASSWORD_CHANGED email should be queued
    const changedEmail = emailQueue.find((e: any) => e.template === 'password_changed');
    assert.ok(changedEmail, 'Password changed notification should be queued');
    assert.equal(changedEmail.to, personEmail);
  });

  it('POST /auth/password/reset returns 400 for expired token', async () => {
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiredAt = new Date(Date.now() - 60 * 1000).toISOString(); // 1 min ago

    db.prepare(`
      INSERT INTO password_reset_tokens (token_hash, person_id, created_at, expires_at)
      VALUES (?, ?, ?, ?)
    `).run(tokenHash, personId, now, expiredAt);

    const res = await app.inject({
      method: 'POST',
      url: '/auth/password/reset',
      payload: { token: rawToken, new_password: STRONG_PASSWORD },
    });

    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error, 'TOKEN_EXPIRED');
  });

  it('POST /auth/password/reset returns 400 for already-used token', async () => {
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    db.prepare(`
      INSERT INTO password_reset_tokens (token_hash, person_id, created_at, expires_at, used_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(tokenHash, personId, now, expiresAt, now); // already used

    const res = await app.inject({
      method: 'POST',
      url: '/auth/password/reset',
      payload: { token: rawToken, new_password: STRONG_PASSWORD },
    });

    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error, 'TOKEN_USED');
  });

  it('POST /auth/password/reset returns 400 for unknown token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/password/reset',
      payload: { token: 'nonexistent-token-value', new_password: STRONG_PASSWORD },
    });

    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error, 'INVALID_TOKEN');
  });

  it('POST /auth/password/reset returns 400 for weak password', async () => {
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    db.prepare(`
      INSERT INTO password_reset_tokens (token_hash, person_id, created_at, expires_at)
      VALUES (?, ?, ?, ?)
    `).run(tokenHash, personId, now, expiresAt);

    // Password passes schema (≥8 chars) but fails strength (no uppercase, no symbol)
    const res = await app.inject({
      method: 'POST',
      url: '/auth/password/reset',
      payload: { token: rawToken, new_password: 'alllowercase1' },
    });

    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error, 'WEAK_PASSWORD');
  });

  it('POST /auth/password/reset revokes all sessions', async () => {
    // Seed a refresh token session
    const sessionNow = new Date().toISOString();
    const sessionExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    db.prepare(`
      INSERT OR IGNORE INTO refresh_tokens (jti, person_id, session_id, token_hash, issued_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run('jti-reset-test', personId, 'sess-reset-test', 'hash-reset-test', sessionNow, sessionExpiry);

    // Create reset token
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    db.prepare(`
      INSERT INTO password_reset_tokens (token_hash, person_id, created_at, expires_at)
      VALUES (?, ?, ?, ?)
    `).run(tokenHash, personId, now, expiresAt);

    const res = await app.inject({
      method: 'POST',
      url: '/auth/password/reset',
      payload: { token: rawToken, new_password: 'AnotherStr0ng!Pass' },
    });

    assert.equal(res.statusCode, 200);
    assert.ok(res.json().data.revoked_sessions >= 0);

    // Verify the session was revoked
    const session = db.prepare(`
      SELECT revoked_at FROM refresh_tokens WHERE jti = ?
    `).get('jti-reset-test');
    if (session) {
      assert.ok(session.revoked_at, 'Session should be revoked after password reset');
    }
  });

  it('POST /auth/password/reset returns 400 for missing fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/password/reset',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
  });
});
