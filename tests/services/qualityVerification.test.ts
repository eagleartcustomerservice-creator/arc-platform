/**
 * Quality Verification Service — Tests
 *
 * Covers:
 *  1.  identical target/scan → ΔE = 0, passes
 *  2.  small drift → passes (ΔE < 2)
 *  3.  large drift → fails (ΔE > 2)
 *  4.  custom threshold respected
 *  5.  verification report assembles correctly
 *  6.  empty scan result handled
 *
 * 6 tests.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { QualityVerificationService } from '../../dist-app/src/services/qualityVerificationService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
const service = new QualityVerificationService(silent);

const targetPatches = [
  { L: 50, a: 20, b: -10 },
  { L: 70, a: -15, b: 30 },
  { L: 30, a: 40, b: 5 },
];

describe('QualityVerificationService', () => {
  it('1. identical target/scan → ΔE = 0, passes', () => {
    const result = service.verifyScanAgainstTarget(targetPatches, targetPatches);
    assert.equal(result.passed, true);
    assert.equal(result.avgDeltaE, 0);
    assert.equal(result.maxDeltaE, 0);
  });

  it('2. small drift → passes (ΔE < 2)', () => {
    const scanned = targetPatches.map(p => ({ L: p.L + 0.5, a: p.a + 0.3, b: p.b - 0.2 }));
    const result = service.verifyScanAgainstTarget(scanned, targetPatches);
    assert.equal(result.passed, true);
    assert.ok(result.avgDeltaE < 2);
  });

  it('3. large drift → fails (ΔE > 2)', () => {
    const scanned = targetPatches.map(p => ({ L: p.L + 10, a: p.a - 15, b: p.b + 20 }));
    const result = service.verifyScanAgainstTarget(scanned, targetPatches);
    assert.equal(result.passed, false);
    assert.ok(result.avgDeltaE > 2);
  });

  it('4. custom threshold respected', () => {
    const scanned = targetPatches.map(p => ({ L: p.L + 3, a: p.a + 2, b: p.b - 1 }));
    const strict = service.verifyScanAgainstTarget(scanned, targetPatches, 1.0);
    const lenient = service.verifyScanAgainstTarget(scanned, targetPatches, 10.0);
    assert.equal(strict.passed, false);
    assert.equal(lenient.passed, true);
  });

  it('5. verification report assembles correctly', () => {
    const report = service.generateVerificationReport('job-123', 1.5, true, { tempF: 400 });
    assert.equal(report.sublimation_job_id, 'job-123');
    assert.equal(report.avg_delta_e, 1.5);
    assert.equal(report.passed, true);
    assert.ok(report.verified_at);
  });

  it('6. empty scan result handled', () => {
    const result = service.verifyScanAgainstTarget([], targetPatches);
    assert.equal(result.passed, false);
    assert.equal(result.patchResults.length, 0);
  });
});
