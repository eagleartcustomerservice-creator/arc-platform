/**
 * Auth Password Module Tests
 *
 * Covers: createPasswordDigest, verifyPassword,
 * validatePasswordStrength, secureEqual.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createPasswordDigest,
  verifyPassword,
  validatePasswordStrength,
  secureEqual,
} from '../../dist-app/auth/password.js';

describe('Auth Password', () => {
  // ─── createPasswordDigest ──────────────────────────────────

  describe('createPasswordDigest', () => {
    it('creates a digest with hash, salt, and algorithm', () => {
      const digest = createPasswordDigest('TestPassword1!');
      assert.ok(digest.hash);
      assert.ok(digest.salt);
      assert.equal(digest.algorithm, 'scrypt-v1');
      assert.equal(typeof digest.hash, 'string');
      assert.ok(digest.hash.length > 0);
    });

    it('produces different salts each call (random)', () => {
      const d1 = createPasswordDigest('TestPassword1!');
      const d2 = createPasswordDigest('TestPassword1!');
      assert.notEqual(d1.salt, d2.salt);
      assert.notEqual(d1.hash, d2.hash);
    });

    it('uses provided salt for deterministic output', () => {
      const salt = 'fixed-salt-for-testing';
      const d1 = createPasswordDigest('TestPassword1!', salt);
      const d2 = createPasswordDigest('TestPassword1!', salt);
      assert.equal(d1.hash, d2.hash);
      assert.equal(d1.salt, salt);
    });

    it('trims salt whitespace', () => {
      const d1 = createPasswordDigest('TestPassword1!', '  my-salt  ');
      assert.equal(d1.salt, 'my-salt');
    });

    it('ignores empty salt and generates random one', () => {
      const d1 = createPasswordDigest('TestPassword1!', '   ');
      assert.ok(d1.salt.length > 0);
      assert.notEqual(d1.salt, '   ');
    });
  });

  // ─── verifyPassword ────────────────────────────────────────

  describe('verifyPassword', () => {
    it('returns true for matching password', () => {
      const digest = createPasswordDigest('MySecurePW#99');
      assert.equal(verifyPassword('MySecurePW#99', digest.salt, digest.hash), true);
    });

    it('returns false for wrong password', () => {
      const digest = createPasswordDigest('MySecurePW#99');
      assert.equal(verifyPassword('WrongPassword', digest.salt, digest.hash), false);
    });

    it('returns false for empty password', () => {
      const digest = createPasswordDigest('MySecurePW#99');
      assert.equal(verifyPassword('', digest.salt, digest.hash), false);
    });

    it('returns false for null/undefined inputs', () => {
      assert.equal(verifyPassword(null as any, 'salt', 'hash'), false);
      assert.equal(verifyPassword('pw', null as any, 'hash'), false);
      assert.equal(verifyPassword('pw', 'salt', null as any), false);
    });
  });

  // ─── validatePasswordStrength ──────────────────────────────

  describe('validatePasswordStrength', () => {
    it('returns null for strong password', () => {
      assert.equal(validatePasswordStrength('MyStr0ng!Pass'), null);
    });

    it('rejects short passwords', () => {
      const msg = validatePasswordStrength('Sh0r!');
      assert.ok(msg);
      assert.ok(msg.includes('12'));
    });

    it('requires uppercase letter', () => {
      const msg = validatePasswordStrength('mystrongpass1!');
      assert.ok(msg);
      assert.ok(msg.includes('uppercase'));
    });

    it('requires lowercase letter', () => {
      const msg = validatePasswordStrength('MYSTRONGPASS1!');
      assert.ok(msg);
      assert.ok(msg.includes('lowercase'));
    });

    it('requires a number', () => {
      const msg = validatePasswordStrength('MyStrongPass!!');
      assert.ok(msg);
      assert.ok(msg.includes('number'));
    });

    it('requires a symbol', () => {
      const msg = validatePasswordStrength('MyStrongPass99');
      assert.ok(msg);
      assert.ok(msg.includes('symbol'));
    });
  });

  // ─── secureEqual ───────────────────────────────────────────

  describe('secureEqual', () => {
    it('returns true for equal strings', () => {
      assert.equal(secureEqual('hello', 'hello'), true);
    });

    it('returns false for different strings', () => {
      assert.equal(secureEqual('hello', 'world'), false);
    });

    it('returns false for different length strings', () => {
      assert.equal(secureEqual('short', 'longer'), false);
    });

    it('handles empty strings', () => {
      assert.equal(secureEqual('', ''), true);
      assert.equal(secureEqual('', 'notempty'), false);
    });
  });
});
