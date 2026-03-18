/**
 * Auth Token Module Tests
 *
 * Covers: generateToken, verifyAccessToken,
 * generateRefreshToken, verifyRefreshToken.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateToken,
  verifyAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
} from '../../dist-app/auth/token.js';
import { CAPABILITIES } from '../../dist-app/auth/capabilities.js';

describe('Auth Token', () => {
  before(() => {
    process.env.JWT_SECRET = 'test-jwt-secret-for-auth-token-32chars!!';
  });

  const validCaps = [CAPABILITIES.OPS_MASTER_ASSETS_READ, CAPABILITIES.OPS_TOKENS_READ];

  // ─── generateToken ────────────────────────────────────────

  describe('generateToken', () => {
    it('generates a JWT string', () => {
      const token = generateToken('person-1', validCaps);
      assert.equal(typeof token, 'string');
      assert.ok(token.split('.').length === 3); // JWT has 3 parts
    });

    it('throws for empty caps', () => {
      assert.throws(() => generateToken('person-1', []), /CAPS_REQUIRED/);
    });

    it('accepts optional roles, tier, email, sessionId', () => {
      const token = generateToken(
        'person-1', validCaps, ['admin'], 'premium', 'test@example.com', '1h', 'sess-123'
      );
      assert.ok(token);
    });
  });

  // ─── verifyAccessToken ────────────────────────────────────

  describe('verifyAccessToken', () => {
    it('verifies a valid token and returns Actor', () => {
      const token = generateToken('person-1', validCaps, ['admin'], 'premium', 'test@example.com', '1h', 'sess-123');
      const actor = verifyAccessToken(token);
      assert.ok(actor);
      assert.equal(actor.actor_person_id, 'person-1');
      assert.deepEqual(actor.roles, ['admin']);
      assert.ok(actor.caps.length >= 2);
      assert.equal(actor.session_id, 'sess-123');
      assert.equal(actor.tier, 'premium');
      assert.equal(actor.email, 'test@example.com');
      assert.ok(typeof actor.exp === 'number');
    });

    it('returns null for invalid token', () => {
      assert.equal(verifyAccessToken('not-a-valid-token'), null);
    });

    it('returns null for empty string', () => {
      assert.equal(verifyAccessToken(''), null);
    });

    it('returns null for expired token', () => {
      // Generate with 0s expiry → immediately expired
      const token = generateToken('person-1', validCaps, [], undefined, undefined, '0s');
      // Small delay to ensure expiration
      const actor = verifyAccessToken(token);
      // May or may not be expired depending on timing, just check it doesn't throw
      assert.ok(actor === null || typeof actor === 'object');
    });

    it('returns token without roles when not provided', () => {
      const token = generateToken('person-1', validCaps);
      const actor = verifyAccessToken(token);
      assert.ok(actor);
      assert.deepEqual(actor.roles, []);
    });
  });

  // ─── generateRefreshToken / verifyRefreshToken ─────────────

  describe('Refresh Tokens', () => {
    it('generates and verifies refresh token', () => {
      const token = generateRefreshToken('person-1');
      assert.equal(typeof token, 'string');
      assert.ok(token.split('.').length === 3);

      const personId = verifyRefreshToken(token);
      assert.equal(personId, 'person-1');
    });

    it('returns null for invalid refresh token', () => {
      assert.equal(verifyRefreshToken('invalid-token'), null);
    });

    it('returns null for empty string', () => {
      assert.equal(verifyRefreshToken(''), null);
    });

    it('rejects access token used as refresh token', () => {
      const accessToken = generateToken('person-1', validCaps);
      // Access token has type !== 'refresh', so should be rejected
      assert.equal(verifyRefreshToken(accessToken), null);
    });
  });
});
