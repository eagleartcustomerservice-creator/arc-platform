import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  EmaRate,
  nsToMs,
  bytesToMiB,
  pixelsToMPix,
  ratePerSec,
} from '../../src/services/efosRate.js';

describe('efosRate', () => {
  // ── EmaRate ─────────────────────────────────────────────────────

  describe('EmaRate', () => {
    it('get() returns null before any push', () => {
      const ema = new EmaRate();
      assert.equal(ema.get(), null);
    });

    it('first push() sets EMA to the value', () => {
      const ema = new EmaRate();
      const result = ema.push(42);
      assert.equal(result, 42);
      assert.equal(ema.get(), 42);
    });

    it('subsequent pushes of same value converge to that value', () => {
      const ema = new EmaRate();
      ema.push(100);
      ema.push(100);
      ema.push(100);
      assert.equal(ema.get(), 100);
    });

    it('custom alpha works', () => {
      const ema = new EmaRate(0.5);
      ema.push(100);
      const v = ema.push(0);
      // EMA = 0.5 * 0 + 0.5 * 100 = 50
      assert.equal(v, 50);
      assert.equal(ema.get(), 50);
    });
  });

  // ── nsToMs ──────────────────────────────────────────────────────

  describe('nsToMs', () => {
    it('converts 1_000_000n nanoseconds to 1.0 ms', () => {
      assert.equal(nsToMs(1_000_000n), 1.0);
    });
  });

  // ── bytesToMiB ──────────────────────────────────────────────────

  describe('bytesToMiB', () => {
    it('converts 1048576 bytes to 1.0 MiB', () => {
      assert.equal(bytesToMiB(1048576), 1.0);
    });
  });

  // ── pixelsToMPix ────────────────────────────────────────────────

  describe('pixelsToMPix', () => {
    it('converts 1_000_000 pixels to 1.0 MPix', () => {
      assert.equal(pixelsToMPix(1_000_000), 1.0);
    });
  });

  // ── ratePerSec ──────────────────────────────────────────────────

  describe('ratePerSec', () => {
    it('computes 10 amount over 2000 ms = 5/s', () => {
      assert.equal(ratePerSec(10, 2000), 5);
    });

    it('returns 0 when ms is 0', () => {
      assert.equal(ratePerSec(10, 0), 0);
    });
  });
});
