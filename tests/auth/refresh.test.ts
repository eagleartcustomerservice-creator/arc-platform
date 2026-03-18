/**
 * Auth Refresh Module Tests
 *
 * Covers: hashToken, mintRefreshToken.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hashToken, mintRefreshToken } from '../../dist-app/auth/refresh.js';

describe('Auth Refresh', () => {
  // ─── hashToken ─────────────────────────────────────────────

  describe('hashToken', () => {
    it('returns a hex SHA-256 hash', () => {
      const hash = hashToken('my-secret-token');
      assert.equal(typeof hash, 'string');
      assert.equal(hash.length, 64); // SHA-256 = 64 hex chars
    });

    it('produces deterministic output', () => {
      const h1 = hashToken('token-1');
      const h2 = hashToken('token-1');
      assert.equal(h1, h2);
    });

    it('produces different hashes for different tokens', () => {
      const h1 = hashToken('token-a');
      const h2 = hashToken('token-b');
      assert.notEqual(h1, h2);
    });

    it('handles empty string', () => {
      const hash = hashToken('');
      assert.equal(typeof hash, 'string');
      assert.equal(hash.length, 64);
    });
  });

  // ─── mintRefreshToken ──────────────────────────────────────

  describe('mintRefreshToken', () => {
    it('returns all expected fields', () => {
      const result = mintRefreshToken({
        person_id: 'person-1',
        session_id: 'sess-1',
      });

      assert.ok(result.token);
      assert.ok(result.jti);
      assert.ok(result.token_hash);
      assert.ok(result.issued_at);
      assert.ok(result.expires_at);
      assert.equal(result.session_id, 'sess-1');
      assert.equal(result.person_id, 'person-1');
    });

    it('generates unique tokens each call', () => {
      const r1 = mintRefreshToken({ person_id: 'p1', session_id: 's1' });
      const r2 = mintRefreshToken({ person_id: 'p1', session_id: 's1' });
      assert.notEqual(r1.token, r2.token);
      assert.notEqual(r1.jti, r2.jti);
    });

    it('token_hash matches hashToken(token)', () => {
      const result = mintRefreshToken({ person_id: 'p1', session_id: 's1' });
      assert.equal(result.token_hash, hashToken(result.token));
    });

    it('defaults to 30-day TTL', () => {
      const now = new Date('2024-06-01T00:00:00.000Z');
      const result = mintRefreshToken({
        person_id: 'p1',
        session_id: 's1',
        now,
      });
      assert.equal(result.issued_at, '2024-06-01T00:00:00.000Z');
      const expires = new Date(result.expires_at);
      const diffDays = (expires.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
      assert.equal(diffDays, 30);
    });

    it('accepts custom TTL', () => {
      const now = new Date('2024-06-01T00:00:00.000Z');
      const result = mintRefreshToken({
        person_id: 'p1',
        session_id: 's1',
        now,
        ttlDays: 7,
      });
      const expires = new Date(result.expires_at);
      const diffDays = (expires.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
      assert.equal(diffDays, 7);
    });

    it('token is base64url encoded', () => {
      const result = mintRefreshToken({ person_id: 'p1', session_id: 's1' });
      // base64url doesn't contain +, /, or =
      assert.ok(!result.token.includes('+'));
      assert.ok(!result.token.includes('/'));
    });

    it('jti is a valid UUID format', () => {
      const result = mintRefreshToken({ person_id: 'p1', session_id: 's1' });
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      assert.ok(uuidRegex.test(result.jti));
    });
  });
});
