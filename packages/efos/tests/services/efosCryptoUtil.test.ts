import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  sha256HexBytes,
  sha256HexString,
  computeTileIdemKey,
} from '../../src/services/efosCryptoUtil.js';

describe('efosCryptoUtil', () => {
  // ── sha256HexBytes ──────────────────────────────────────────────

  describe('sha256HexBytes', () => {
    it('returns known SHA-256 for "abc" bytes', () => {
      const buf = new Uint8Array([0x61, 0x62, 0x63]); // "abc"
      const expected =
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
      assert.equal(sha256HexBytes(buf), expected);
    });

    it('returns 64-char lowercase hex string', () => {
      const buf = new Uint8Array([0xff, 0x00, 0xab]);
      const result = sha256HexBytes(buf);
      assert.equal(result.length, 64);
      assert.match(result, /^[0-9a-f]{64}$/);
    });

    it('is deterministic (same input = same output)', () => {
      const buf = new Uint8Array([1, 2, 3, 4, 5]);
      const a = sha256HexBytes(buf);
      const b = sha256HexBytes(buf);
      assert.equal(a, b);
    });
  });

  // ── sha256HexString ─────────────────────────────────────────────

  describe('sha256HexString', () => {
    it('returns known SHA-256 for "abc"', () => {
      const expected =
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
      assert.equal(sha256HexString('abc'), expected);
    });

    it('is deterministic (same string = same hash)', () => {
      const a = sha256HexString('hello world');
      const b = sha256HexString('hello world');
      assert.equal(a, b);
    });
  });

  // ── computeTileIdemKey ──────────────────────────────────────────

  describe('computeTileIdemKey', () => {
    const base = {
      inputSha256: 'aabbccdd',
      jobSpecHash: '11223344',
      engineBuildId: 'build-1',
      screeningVersion: 'v1',
    };

    it('is deterministic (same inputs = same key)', () => {
      const a = computeTileIdemKey(
        base.inputSha256,
        base.jobSpecHash,
        base.engineBuildId,
        base.screeningVersion,
        0,
      );
      const b = computeTileIdemKey(
        base.inputSha256,
        base.jobSpecHash,
        base.engineBuildId,
        base.screeningVersion,
        0,
      );
      assert.equal(a, b);
      assert.equal(a.length, 64);
    });

    it('different tile index produces different key', () => {
      const a = computeTileIdemKey(
        base.inputSha256,
        base.jobSpecHash,
        base.engineBuildId,
        base.screeningVersion,
        0,
      );
      const b = computeTileIdemKey(
        base.inputSha256,
        base.jobSpecHash,
        base.engineBuildId,
        base.screeningVersion,
        1,
      );
      assert.notEqual(a, b);
    });

    it('different job inputs produce different key', () => {
      const a = computeTileIdemKey(
        base.inputSha256,
        base.jobSpecHash,
        base.engineBuildId,
        base.screeningVersion,
        0,
      );
      const b = computeTileIdemKey(
        'different-input-sha',
        base.jobSpecHash,
        base.engineBuildId,
        base.screeningVersion,
        0,
      );
      assert.notEqual(a, b);
    });
  });
});
