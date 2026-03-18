/**
 * Security Middleware Validators Tests
 *
 * Covers all validator functions: isValidUUID, isValidFilename,
 * isValidExtension, sanitizeString, isValidEmail, isValidNumber,
 * validatePagination, isValidUSD, isValidCapability, isValidISODate.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validators } from '../../dist-app/middleware/security.js';

describe('Security Validators', () => {
  // ─── isValidUUID ───────────────────────────────────────────

  describe('isValidUUID', () => {
    it('accepts valid UUID', () => {
      assert.equal(validators.isValidUUID('550e8400-e29b-41d4-a716-446655440000'), true);
    });

    it('accepts uppercase UUID', () => {
      assert.equal(validators.isValidUUID('550E8400-E29B-41D4-A716-446655440000'), true);
    });

    it('rejects invalid UUID', () => {
      assert.equal(validators.isValidUUID('not-a-uuid'), false);
      assert.equal(validators.isValidUUID(''), false);
      assert.equal(validators.isValidUUID('550e8400-e29b-41d4-a716'), false);
    });
  });

  // ─── isValidFilename ───────────────────────────────────────

  describe('isValidFilename', () => {
    it('accepts valid filenames', () => {
      assert.equal(validators.isValidFilename('photo.jpg'), true);
      assert.equal(validators.isValidFilename('my-file_v2.png'), true);
    });

    it('rejects path traversal', () => {
      assert.equal(validators.isValidFilename('../etc/passwd'), false);
      assert.equal(validators.isValidFilename('..\\windows\\system32'), false);
    });

    it('rejects slashes', () => {
      assert.equal(validators.isValidFilename('dir/file.txt'), false);
      assert.equal(validators.isValidFilename('dir\\file.txt'), false);
    });

    it('rejects null bytes', () => {
      assert.equal(validators.isValidFilename('file\0.txt'), false);
    });

    it('rejects empty filename', () => {
      assert.equal(validators.isValidFilename(''), false);
    });

    it('rejects overly long filenames', () => {
      assert.equal(validators.isValidFilename('a'.repeat(256)), false);
    });

    it('accepts max length (255)', () => {
      assert.equal(validators.isValidFilename('a'.repeat(255)), true);
    });
  });

  // ─── isValidExtension ─────────────────────────────────────

  describe('isValidExtension', () => {
    it('accepts allowed extensions', () => {
      assert.equal(validators.isValidExtension('photo.jpg', ['jpg', 'png', 'tiff']), true);
      assert.equal(validators.isValidExtension('image.PNG', ['jpg', 'png']), true);
    });

    it('rejects disallowed extensions', () => {
      assert.equal(validators.isValidExtension('script.exe', ['jpg', 'png']), false);
    });

    it('rejects files without extension', () => {
      assert.equal(validators.isValidExtension('noextension', ['jpg']), false);
    });
  });

  // ─── sanitizeString ────────────────────────────────────────

  describe('sanitizeString', () => {
    it('removes angle brackets', () => {
      assert.equal(validators.sanitizeString('<script>alert(1)</script>'), 'scriptalert(1)/script');
    });

    it('removes javascript: protocol', () => {
      assert.equal(validators.sanitizeString('javascript:alert(1)'), 'alert(1)');
    });

    it('removes event handlers', () => {
      assert.equal(validators.sanitizeString('onclick=alert(1)'), 'alert(1)');
    });

    it('trims whitespace', () => {
      assert.equal(validators.sanitizeString('  hello world  '), 'hello world');
    });

    it('truncates to 10000 chars', () => {
      const longStr = 'a'.repeat(20000);
      assert.equal(validators.sanitizeString(longStr).length, 10000);
    });

    it('returns empty for non-string input', () => {
      assert.equal(validators.sanitizeString(123 as any), '');
      assert.equal(validators.sanitizeString(null as any), '');
    });
  });

  // ─── isValidEmail ──────────────────────────────────────────

  describe('isValidEmail', () => {
    it('accepts valid emails', () => {
      assert.equal(validators.isValidEmail('user@example.com'), true);
      assert.equal(validators.isValidEmail('name+tag@domain.co.uk'), true);
    });

    it('rejects invalid emails', () => {
      assert.equal(validators.isValidEmail('not-an-email'), false);
      assert.equal(validators.isValidEmail('@no-local.com'), false);
      assert.equal(validators.isValidEmail('no@'), false);
      assert.equal(validators.isValidEmail(''), false);
    });

    it('rejects overly long emails', () => {
      assert.equal(validators.isValidEmail('a'.repeat(310) + '@example.com'), false);
    });
  });

  // ─── isValidNumber ─────────────────────────────────────────

  describe('isValidNumber', () => {
    it('accepts valid numbers', () => {
      assert.equal(validators.isValidNumber(42), true);
      assert.equal(validators.isValidNumber(0), true);
      assert.equal(validators.isValidNumber(-5), true);
      assert.equal(validators.isValidNumber(3.14), true);
    });

    it('rejects NaN and Infinity', () => {
      assert.equal(validators.isValidNumber(NaN), false);
      assert.equal(validators.isValidNumber(Infinity), false);
      assert.equal(validators.isValidNumber(-Infinity), false);
    });

    it('respects min constraint', () => {
      assert.equal(validators.isValidNumber(5, 10), false);
      assert.equal(validators.isValidNumber(10, 10), true);
    });

    it('respects max constraint', () => {
      assert.equal(validators.isValidNumber(100, 0, 50), false);
      assert.equal(validators.isValidNumber(50, 0, 50), true);
    });

    it('handles string numbers', () => {
      assert.equal(validators.isValidNumber('42'), true);
      assert.equal(validators.isValidNumber('not-a-number'), false);
    });
  });

  // ─── validatePagination ────────────────────────────────────

  describe('validatePagination', () => {
    it('returns defaults for undefined inputs', () => {
      const result = validators.validatePagination(undefined, undefined);
      assert.deepEqual(result, { limit: 50, offset: 0 });
    });

    it('parses valid numbers', () => {
      const result = validators.validatePagination(25, 100);
      assert.deepEqual(result, { limit: 25, offset: 100 });
    });

    it('rejects limit > 1000', () => {
      assert.equal(validators.validatePagination(1001, 0), null);
    });

    it('treats limit=0 as default (falsy → 50)', () => {
      // 0 is falsy, so Number(0 || 50) = 50 → valid
      const result = validators.validatePagination(0, 0);
      assert.deepEqual(result, { limit: 50, offset: 0 });
    });

    it('rejects negative offset', () => {
      assert.equal(validators.validatePagination(50, -1), null);
    });

    it('rejects non-integer limit', () => {
      assert.equal(validators.validatePagination(3.5, 0), null);
    });
  });

  // ─── isValidUSD ────────────────────────────────────────────

  describe('isValidUSD', () => {
    it('accepts valid amounts', () => {
      assert.equal(validators.isValidUSD(0), true);
      assert.equal(validators.isValidUSD(99.99), true);
      assert.equal(validators.isValidUSD(1000000), true);
    });

    it('rejects negative amounts', () => {
      assert.equal(validators.isValidUSD(-1), false);
    });

    it('rejects amounts over $1M', () => {
      assert.equal(validators.isValidUSD(1000001), false);
    });

    it('rejects more than 2 decimal places', () => {
      assert.equal(validators.isValidUSD(10.999), false);
    });

    it('rejects NaN', () => {
      assert.equal(validators.isValidUSD('not-a-number'), false);
    });
  });

  // ─── isValidCapability ─────────────────────────────────────

  describe('isValidCapability', () => {
    it('accepts valid capability format', () => {
      assert.equal(validators.isValidCapability('cap:ops.master_assets.read'), true);
      assert.equal(validators.isValidCapability('cap:lab.queue.update'), true);
    });

    it('rejects invalid format', () => {
      assert.equal(validators.isValidCapability('not-a-cap'), false);
      assert.equal(validators.isValidCapability('cap:'), false);
      assert.equal(validators.isValidCapability('cap:two.parts'), false);
    });
  });

  // ─── isValidISODate ────────────────────────────────────────

  describe('isValidISODate', () => {
    it('accepts valid ISO dates', () => {
      assert.equal(validators.isValidISODate('2024-01-15T12:00:00.000Z'), true);
    });

    it('rejects non-ISO date strings', () => {
      assert.equal(validators.isValidISODate('Jan 15, 2024'), false);
      assert.equal(validators.isValidISODate('2024-01-15'), false);
      assert.equal(validators.isValidISODate('not-a-date'), false);
    });
  });
});
