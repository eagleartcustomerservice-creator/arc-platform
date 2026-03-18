import assert from 'node:assert/strict';
import { describe, it, before, after } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

import {
  stableStringify,
  sha256Hex,
  sha256FileHex,
  newId,
  nowIso,
} from '../../src/services/efosUtil.js';

describe('efosUtil', () => {
  let tmpDir: string;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efosUtil-test-'));
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  // ── stableStringify ──────────────────────────────────────────────

  describe('stableStringify', () => {
    it('produces deterministic output for same keys in different order', () => {
      const a = { z: 1, a: 2, m: 3 };
      const b = { a: 2, m: 3, z: 1 };
      assert.equal(stableStringify(a), stableStringify(b));
      // Keys must appear sorted in the output
      assert.equal(stableStringify(a), '{"a":2,"m":3,"z":1}');
    });

    it('sorts nested objects correctly', () => {
      const obj = {
        outer: { z: 'last', a: 'first' },
        alpha: { nested: { c: 3, a: 1, b: 2 } },
      };
      const parsed = JSON.parse(stableStringify(obj));
      // Top-level keys sorted
      assert.deepEqual(Object.keys(parsed), ['alpha', 'outer']);
      // Nested keys sorted
      assert.deepEqual(Object.keys(parsed.alpha.nested), ['a', 'b', 'c']);
      assert.deepEqual(Object.keys(parsed.outer), ['a', 'z']);
    });

    it('preserves array element order', () => {
      const obj = { items: [3, 1, 2], name: 'test' };
      const parsed = JSON.parse(stableStringify(obj));
      assert.deepEqual(parsed.items, [3, 1, 2]);
    });

    it('handles null and undefined values', () => {
      assert.equal(stableStringify(null), 'null');
      assert.equal(stableStringify(undefined), undefined);
      // null as an object value is preserved; undefined values are dropped by JSON.stringify
      const obj = { a: null, b: undefined, c: 1 };
      const parsed = JSON.parse(stableStringify(obj)!);
      assert.equal(parsed.a, null);
      assert.equal(parsed.b, undefined); // dropped by JSON.stringify
      assert.equal(parsed.c, 1);
    });
  });

  // ── sha256Hex ────────────────────────────────────────────────────

  describe('sha256Hex', () => {
    it('returns correct hash for known vector (empty string)', () => {
      // SHA-256 of empty string is a well-known constant
      const expected =
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
      assert.equal(sha256Hex(''), expected);
    });

    it('produces the same hash for Buffer and equivalent string input', () => {
      const text = 'hello world';
      const buf = Buffer.from(text, 'utf8');
      assert.equal(sha256Hex(buf), sha256Hex(text));
    });

    it('returns a 64-character lowercase hex string', () => {
      const hash = sha256Hex('arbitrary data');
      assert.equal(hash.length, 64);
      assert.match(hash, /^[0-9a-f]{64}$/);
    });
  });

  // ── sha256FileHex ────────────────────────────────────────────────

  describe('sha256FileHex', () => {
    it('returns correct hash for a real file', async () => {
      const content = 'file content for hashing';
      const filePath = path.join(tmpDir, 'hashme.txt');
      fs.writeFileSync(filePath, content, 'utf8');

      const expected = crypto
        .createHash('sha256')
        .update(content)
        .digest('hex');
      const result = await sha256FileHex(filePath);
      assert.equal(result, expected);
    });

    it('rejects when the file does not exist', async () => {
      const missing = path.join(tmpDir, 'no-such-file.txt');
      await assert.rejects(() => sha256FileHex(missing), {
        code: 'ENOENT',
      });
    });
  });

  // ── newId ────────────────────────────────────────────────────────

  describe('newId', () => {
    it('returns a 32-character hex string', () => {
      const id = newId();
      assert.equal(id.length, 32);
      assert.match(id, /^[0-9a-f]{32}$/);
    });

    it('returns different values on consecutive calls', () => {
      const a = newId();
      const b = newId();
      assert.notEqual(a, b);
    });
  });

  // ── nowIso ───────────────────────────────────────────────────────

  describe('nowIso', () => {
    it('returns a valid ISO 8601 string close to current time', () => {
      const beforeMs = Date.now();
      const iso = nowIso();
      const afterMs = Date.now();

      // Must parse as a valid date
      const parsed = new Date(iso);
      assert.equal(Number.isNaN(parsed.getTime()), false);

      // Must match ISO 8601 format (YYYY-MM-DDTHH:mm:ss.sssZ)
      assert.match(iso, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

      // Timestamp must be between before and after snapshots
      assert.ok(parsed.getTime() >= beforeMs);
      assert.ok(parsed.getTime() <= afterMs);
    });
  });
});
