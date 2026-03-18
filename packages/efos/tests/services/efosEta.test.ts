/**
 * efosEta — test suite
 *
 * Covers:
 *   - estimateEta: uniform durations, outlier trimming, edge cases
 *   - computeStripProgress: correct total/pct computation
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateEta,
  computeStripProgress,
} from '../../src/services/efosEta.js';

describe('efosEta', () => {
  describe('estimateEta', () => {
    it('returns null for empty durations array', () => {
      assert.equal(estimateEta([], 10), null);
    });

    it('returns null when stripsRemaining is 0', () => {
      assert.equal(estimateEta([100, 200], 0), null);
    });

    it('returns null when stripsRemaining is negative', () => {
      assert.equal(estimateEta([100], -5), null);
    });

    it('estimates correctly with uniform durations', () => {
      const durations = [100, 100, 100, 100, 100];
      const result = estimateEta(durations, 10);
      assert.equal(result, 1000); // 100ms * 10 strips
    });

    it('trims outliers (10% each side)', () => {
      // 20 samples: trim 2 from each side
      const durations = [
        1000,   // outlier high (trimmed)
        50, 50, 50, 50, 50, 50, 50, 50, 50,
        50, 50, 50, 50, 50, 50, 50, 50,
        1,      // outlier low (trimmed)
      ];
      const result = estimateEta(durations, 5);
      // After trimming: 16 values of 50 → mean = 50
      assert.equal(result, 250); // 50 * 5
    });

    it('handles single sample (no trimming possible)', () => {
      const result = estimateEta([200], 3);
      assert.equal(result, 600); // 200 * 3
    });

    it('handles two samples (no trimming possible)', () => {
      const result = estimateEta([100, 300], 4);
      assert.equal(result, 800); // mean(100, 300) = 200 → 200 * 4
    });

    it('custom trimPct works', () => {
      // 10 samples, trimPct=0.2 → trim 2 from each side
      const durations = [1, 2, 50, 50, 50, 50, 50, 50, 999, 1000];
      const result = estimateEta(durations, 2, 0.2);
      // Sorted: [1, 2, 50, 50, 50, 50, 50, 50, 999, 1000]
      // After trim(2 each): [50, 50, 50, 50, 50, 50] → mean = 50
      assert.equal(result, 100); // 50 * 2
    });
  });

  describe('computeStripProgress', () => {
    it('computes strips_total = ceil(height / tileSize)', () => {
      const result = computeStripProgress(2048, 512, 0);
      assert.equal(result.strips_total, 4); // 2048 / 512 = 4
    });

    it('handles non-divisible heights', () => {
      const result = computeStripProgress(1000, 512, 0);
      assert.equal(result.strips_total, 2); // ceil(1000 / 512) = 2
    });

    it('computes correct pct', () => {
      const result = computeStripProgress(2048, 512, 2);
      assert.equal(result.strips_done, 2);
      assert.equal(result.strips_total, 4);
      assert.equal(result.pct, 50);
    });

    it('pct is 0 when no strips done', () => {
      const result = computeStripProgress(2048, 512, 0);
      assert.equal(result.pct, 0);
    });

    it('pct is 100 when all strips done', () => {
      const result = computeStripProgress(2048, 512, 4);
      assert.equal(result.pct, 100);
    });

    it('pct caps at 100', () => {
      // More strips done than total (should not happen, but handle gracefully)
      const result = computeStripProgress(2048, 512, 10);
      assert.equal(result.pct, 100);
    });

    it('handles single strip (height < tileSize)', () => {
      const result = computeStripProgress(100, 512, 1);
      assert.equal(result.strips_total, 1);
      assert.equal(result.pct, 100);
    });

    it('handles heightPx = 0', () => {
      const result = computeStripProgress(0, 512, 0);
      assert.equal(result.strips_total, 0);
      assert.equal(result.pct, 0);
    });
  });
});
