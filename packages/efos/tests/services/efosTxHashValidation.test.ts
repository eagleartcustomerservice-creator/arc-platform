/**
 * EFOS TX-Hash Format Validation Tests
 *
 * Covers validateTxHashByKind() with all supported kinds:
 *   evm     — 0x + 64 hex chars
 *   solana  — base58 string, 43–88 chars
 *   bitcoin — 64 hex chars (no 0x prefix)
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateTxHashByKind } from '../../src/services/efosTxHashValidation.js';

describe('validateTxHashByKind', () => {
  // ── EVM ───────────────────────────────────────────────────────────

  describe('kind=evm', () => {
    it('valid: 0x + 64 hex chars', () => {
      const tx = '0x' + 'a'.repeat(64);
      const result = validateTxHashByKind({ kind: 'evm', tx_hash: tx });
      assert.equal(result.ok, true);
    });

    it('valid: mixed case hex', () => {
      const tx = '0xAbCdEf' + '1'.repeat(58);
      const result = validateTxHashByKind({ kind: 'evm', tx_hash: tx });
      assert.equal(result.ok, true);
    });

    it('invalid: missing 0x prefix', () => {
      const tx = 'a'.repeat(64);
      const result = validateTxHashByKind({ kind: 'evm', tx_hash: tx });
      assert.equal(result.ok, false);
      if (!result.ok) {
        assert.equal(result.code, 'validation.tx_hash_invalid');
        assert.match(result.message, /EVM/);
      }
    });

    it('invalid: wrong length (too short)', () => {
      const tx = '0xdeadbeef';
      const result = validateTxHashByKind({ kind: 'evm', tx_hash: tx });
      assert.equal(result.ok, false);
    });

    it('invalid: wrong length (too long)', () => {
      const tx = '0x' + 'a'.repeat(65);
      const result = validateTxHashByKind({ kind: 'evm', tx_hash: tx });
      assert.equal(result.ok, false);
    });

    it('invalid: non-hex chars', () => {
      const tx = '0x' + 'g'.repeat(64);
      const result = validateTxHashByKind({ kind: 'evm', tx_hash: tx });
      assert.equal(result.ok, false);
    });
  });

  // ── Solana ────────────────────────────────────────────────────────

  describe('kind=solana', () => {
    it('valid: base58 signature (87 chars)', () => {
      // Solana signatures are typically 87-88 base58 chars
      const tx = '5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQUW';
      assert.ok(tx.length >= 43 && tx.length <= 88);
      const result = validateTxHashByKind({ kind: 'solana', tx_hash: tx });
      assert.equal(result.ok, true);
    });

    it('valid: base58 minimum length (43 chars)', () => {
      const tx = '1'.repeat(43); // base58 valid
      const result = validateTxHashByKind({ kind: 'solana', tx_hash: tx });
      assert.equal(result.ok, true);
    });

    it('invalid: contains 0 (not in base58)', () => {
      const tx = '0' + '1'.repeat(60);
      const result = validateTxHashByKind({ kind: 'solana', tx_hash: tx });
      assert.equal(result.ok, false);
      if (!result.ok) {
        assert.equal(result.code, 'validation.tx_hash_invalid');
        assert.match(result.message, /Solana/);
      }
    });

    it('invalid: contains O (not in base58)', () => {
      const tx = 'O' + '1'.repeat(60);
      const result = validateTxHashByKind({ kind: 'solana', tx_hash: tx });
      assert.equal(result.ok, false);
    });

    it('invalid: contains I (not in base58)', () => {
      const tx = 'I' + '1'.repeat(60);
      const result = validateTxHashByKind({ kind: 'solana', tx_hash: tx });
      assert.equal(result.ok, false);
    });

    it('invalid: contains l (not in base58)', () => {
      const tx = 'l' + '1'.repeat(60);
      const result = validateTxHashByKind({ kind: 'solana', tx_hash: tx });
      assert.equal(result.ok, false);
    });

    it('invalid: too short (42 chars)', () => {
      const tx = '1'.repeat(42);
      const result = validateTxHashByKind({ kind: 'solana', tx_hash: tx });
      assert.equal(result.ok, false);
    });

    it('invalid: too long (89 chars)', () => {
      const tx = '1'.repeat(89);
      const result = validateTxHashByKind({ kind: 'solana', tx_hash: tx });
      assert.equal(result.ok, false);
    });
  });

  // ── Bitcoin ───────────────────────────────────────────────────────

  describe('kind=bitcoin', () => {
    it('valid: 64 hex chars (no 0x)', () => {
      const tx = 'a'.repeat(64);
      const result = validateTxHashByKind({ kind: 'bitcoin', tx_hash: tx });
      assert.equal(result.ok, true);
    });

    it('valid: mixed case hex', () => {
      const tx = 'AbCdEf' + '0'.repeat(58);
      const result = validateTxHashByKind({ kind: 'bitcoin', tx_hash: tx });
      assert.equal(result.ok, true);
    });

    it('invalid: with 0x prefix', () => {
      const tx = '0x' + 'a'.repeat(64);
      const result = validateTxHashByKind({ kind: 'bitcoin', tx_hash: tx });
      assert.equal(result.ok, false);
      if (!result.ok) {
        assert.equal(result.code, 'validation.tx_hash_invalid');
        assert.match(result.message, /Bitcoin/);
      }
    });

    it('invalid: wrong length (63 chars)', () => {
      const tx = 'a'.repeat(63);
      const result = validateTxHashByKind({ kind: 'bitcoin', tx_hash: tx });
      assert.equal(result.ok, false);
    });

    it('invalid: non-hex chars', () => {
      const tx = 'g'.repeat(64);
      const result = validateTxHashByKind({ kind: 'bitcoin', tx_hash: tx });
      assert.equal(result.ok, false);
    });
  });

  // ── Edge cases ────────────────────────────────────────────────────

  describe('edge cases', () => {
    it('empty tx_hash returns required error', () => {
      const result = validateTxHashByKind({ kind: 'evm', tx_hash: '' });
      assert.equal(result.ok, false);
      if (!result.ok) {
        assert.equal(result.code, 'validation.tx_hash_required');
      }
    });

    it('whitespace-only tx_hash returns required error', () => {
      const result = validateTxHashByKind({ kind: 'evm', tx_hash: '   ' });
      assert.equal(result.ok, false);
      if (!result.ok) {
        assert.equal(result.code, 'validation.tx_hash_required');
      }
    });

    it('unknown kind returns kind_unknown error', () => {
      const result = validateTxHashByKind({ kind: 'cosmos' as any, tx_hash: 'abc123' });
      assert.equal(result.ok, false);
      if (!result.ok) {
        assert.equal(result.code, 'validation.tx_hash_kind_unknown');
      }
    });

    it('trims whitespace from tx_hash', () => {
      const tx = '  0x' + 'a'.repeat(64) + '  ';
      const result = validateTxHashByKind({ kind: 'evm', tx_hash: tx });
      assert.equal(result.ok, true);
    });
  });
});
