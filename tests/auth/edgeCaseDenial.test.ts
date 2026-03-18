/**
 * Auth Edge-Case Denial Tests
 *
 * Covers boundary conditions: expired tokens, malformed headers,
 * empty caps, concurrent access. Uses /auth/me as the test surface
 * since it's a real ROUTE_MAP entry with AUTH_ME_READ cap.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert';
import Fastify from 'fastify';
import authPlugin from '../../dist-app/auth/plugin.js';
import { generateToken } from '../../dist-app/auth/token.js';
import { CAPABILITIES } from '../../dist-app/auth/capabilities.js';

type FastifyInstance = import('fastify').FastifyInstance;

describe('Auth edge-case denial', () => {
  let app: FastifyInstance;

  before(async () => {
    app = Fastify();
    await app.register(authPlugin);

    // Register /auth/me — this IS in ROUTE_MAP so the auth plugin will process it
    app.get('/auth/me', async (request: any) => {
      const actor = request.actor;
      return { ok: true, actor_id: actor?.actor_person_id || null };
    });

    await app.ready();
  });

  after(async () => {
    await app.close();
  });

  // ── Expired token ──────────────────────────────────────────

  it('rejects expired token with 401', async () => {
    const expiredToken = generateToken(
      'person-expired',
      [CAPABILITIES.AUTH_ME_READ],
      ['user'],
      'established',
      'expired@example.org',
      '0s'
    );

    // Small delay to ensure expiry
    await new Promise(r => setTimeout(r, 50));

    const res = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { authorization: `Bearer ${expiredToken}` }
    });

    assert.equal(res.statusCode, 401, `Expected 401 for expired token, got ${res.statusCode}`);
  });

  // ── Malformed Bearer header ────────────────────────────────

  it('rejects Basic auth header with 401', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { authorization: 'Basic dXNlcjpwYXNz' }
    });

    assert.equal(res.statusCode, 401, `Expected 401 for Basic auth, got ${res.statusCode}`);
  });

  it('rejects empty Bearer token with 401', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { authorization: 'Bearer ' }
    });

    assert.equal(res.statusCode, 401, `Expected 401 for empty Bearer, got ${res.statusCode}`);
  });

  it('rejects Bearer with garbage JWT with 401', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { authorization: 'Bearer not.a.valid.jwt.token' }
    });

    assert.equal(res.statusCode, 401);
  });

  // ── Empty caps array ───────────────────────────────────────

  it('generateToken throws CAPS_REQUIRED for empty caps', () => {
    assert.throws(
      () => generateToken('person-no-caps', [], ['user']),
      (err: any) => err.message.includes('CAPS_REQUIRED'),
      'Should throw CAPS_REQUIRED for empty caps array'
    );
  });

  // ── No auth header at all ──────────────────────────────────

  it('rejects missing authorization header with 401', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/auth/me'
    });

    assert.equal(res.statusCode, 401, `Expected 401 for missing auth header, got ${res.statusCode}`);
  });

  // ── Token for non-existent person (JWT-only, no DB lookup) ─

  it('accepts token for non-existent person (JWT-only auth)', async () => {
    const token = generateToken(
      'person-does-not-exist-in-db',
      [CAPABILITIES.AUTH_ME_READ],
      ['user'],
      'established',
      'ghost@example.org'
    );

    const res = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { authorization: `Bearer ${token}` }
    });

    // JWT verification succeeds — actor is populated from token claims
    assert.equal(res.statusCode, 200, `JWT-only auth should succeed, got ${res.statusCode}: ${res.body}`);
    const body = res.json();
    assert.equal(body.actor_id, 'person-does-not-exist-in-db');
  });

  // ── Concurrent requests with same token ────────────────────

  it('handles concurrent requests with same token', async () => {
    const token = generateToken(
      'person-concurrent',
      [CAPABILITIES.AUTH_ME_READ],
      ['user'],
      'established',
      'concurrent@example.org'
    );

    const requests = Array.from({ length: 10 }, () =>
      app.inject({
        method: 'GET',
        url: '/auth/me',
        headers: { authorization: `Bearer ${token}` }
      })
    );

    const results = await Promise.all(requests);
    for (const res of results) {
      assert.equal(res.statusCode, 200, 'All concurrent requests should succeed');
    }
  });

  // ── Wrong capability for route ─────────────────────────────

  it('rejects token with wrong capability', async () => {
    // Token with OPS capability, NOT AUTH_ME_READ
    const wrongCapToken = generateToken(
      'person-wrong-cap',
      [CAPABILITIES.OPS_TOKENS_READ],
      ['user'],
      'established',
      'wrongcap@example.org'
    );

    const res = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { authorization: `Bearer ${wrongCapToken}` }
    });

    assert.equal(res.statusCode, 403, `Expected 403 for wrong capability, got ${res.statusCode}`);
    const body = res.json();
    assert.equal(body.error, 'FORBIDDEN');
    assert.equal(body.reason, 'CAPABILITY_REQUIRED');
  });
});
