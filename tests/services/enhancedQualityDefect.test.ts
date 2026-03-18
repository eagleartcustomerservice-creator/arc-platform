/**
 * Enhanced Quality — Defect Rate Detection
 *  1. identical buffers -> 0% defect rate, passed
 *  2. heavily modified buffer -> high defect rate, failed
 *  3. slight modification -> low defect rate, passed
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { QualityVerificationService } from '../../dist-app/src/services/qualityVerificationService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
const service = new QualityVerificationService(silent);

describe('Defect Rate Detection', () => {
  it('1. identical buffers -> 0% defect rate, passed', () => {
    const buf = Buffer.from([128, 128, 128, 200, 100, 50]);
    const result = service.computeDefectRate(buf, buf, 2, 1);
    assert.equal(result.defectRate, 0);
    assert.equal(result.passed, true);
  });

  it('2. heavily modified buffer -> high defect rate, failed', () => {
    const expected = Buffer.from([128, 128, 128, 200, 100, 50]);
    const actual = Buffer.from([0, 0, 0, 0, 0, 0]);
    const result = service.computeDefectRate(expected, actual, 2, 1, 10);
    assert.ok(result.defectRate > 0.5);
    assert.equal(result.passed, false);
  });

  it('3. slight modification -> low defect rate, passed', () => {
    const expected = Buffer.from([128, 128, 128, 200, 100, 50]);
    const actual = Buffer.from([130, 127, 129, 201, 99, 51]); // tiny changes
    const result = service.computeDefectRate(expected, actual, 2, 1, 10);
    assert.equal(result.defectRate, 0);
    assert.equal(result.passed, true);
  });
});
