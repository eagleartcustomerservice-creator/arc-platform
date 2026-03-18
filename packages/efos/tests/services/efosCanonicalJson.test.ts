/**
 * efosCanonicalJson — test suite
 *
 * Covers:
 *   - canonicalStringify: deterministic key ordering, nested objects, arrays
 *   - sha256HexUtf8: correct hex output
 *   - canonicalHash: composition of stringify + sha256
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalStringify,
  sha256HexUtf8,
  canonicalHash,
} from '../../src/services/efosCanonicalJson.js';

describe('efosCanonicalJson', () => {
  describe('canonicalStringify', () => {
    it('sorts top-level keys alphabetically', () => {
      const result = canonicalStringify({ z: 1, a: 2, m: 3 });
      assert.equal(result, '{"a":2,"m":3,"z":1}');
    });

    it('sorts nested object keys recursively', () => {
      const result = canonicalStringify({ b: { z: 1, a: 2 }, a: { y: 3, x: 4 } });
      assert.equal(result, '{"a":{"x":4,"y":3},"b":{"a":2,"z":1}}');
    });

    it('preserves array order (arrays are not sorted)', () => {
      const result = canonicalStringify({ items: [3, 1, 2] });
      assert.equal(result, '{"items":[3,1,2]}');
    });

    it('handles null and undefined values', () => {
      const result = canonicalStringify({ a: null, b: undefined });
      // undefined is dropped by JSON.stringify
      assert.equal(result, '{"a":null}');
    });

    it('produces identical output for same logical object', () => {
      const obj1 = { x: 1, y: 2, z: { b: 3, a: 4 } };
      const obj2 = { z: { a: 4, b: 3 }, y: 2, x: 1 };
      assert.equal(canonicalStringify(obj1), canonicalStringify(obj2));
    });

    it('handles empty objects', () => {
      assert.equal(canonicalStringify({}), '{}');
    });

    it('handles primitive values', () => {
      assert.equal(canonicalStringify('hello'), '"hello"');
      assert.equal(canonicalStringify(42), '42');
      assert.equal(canonicalStringify(true), 'true');
    });
  });

  describe('sha256HexUtf8', () => {
    it('returns 64-char lowercase hex string', () => {
      const hash = sha256HexUtf8('test');
      assert.equal(hash.length, 64);
      assert.match(hash, /^[0-9a-f]{64}$/);
    });

    it('is deterministic (same input → same output)', () => {
      const h1 = sha256HexUtf8('hello world');
      const h2 = sha256HexUtf8('hello world');
      assert.equal(h1, h2);
    });

    it('different inputs produce different hashes', () => {
      const h1 = sha256HexUtf8('input-a');
      const h2 = sha256HexUtf8('input-b');
      assert.notEqual(h1, h2);
    });
  });

  describe('canonicalHash', () => {
    it('returns 64-char hex hash of canonicalized JSON', () => {
      const hash = canonicalHash({ foo: 'bar' });
      assert.equal(hash.length, 64);
      assert.match(hash, /^[0-9a-f]{64}$/);
    });

    it('same logical object → same hash regardless of key order', () => {
      const h1 = canonicalHash({ z: 1, a: 2 });
      const h2 = canonicalHash({ a: 2, z: 1 });
      assert.equal(h1, h2);
    });

    it('different objects → different hashes', () => {
      const h1 = canonicalHash({ a: 1 });
      const h2 = canonicalHash({ a: 2 });
      assert.notEqual(h1, h2);
    });

    it('hash equals sha256HexUtf8(canonicalStringify(obj))', () => {
      const obj = { version: '2', dpi_x: 360, dpi_y: 360 };
      const expected = sha256HexUtf8(canonicalStringify(obj));
      assert.equal(canonicalHash(obj), expected);
    });
  });
});
