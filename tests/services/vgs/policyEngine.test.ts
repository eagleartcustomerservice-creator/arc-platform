/**
 *  1. score < 0.30 -> approve
 *  2. score 0.30-0.65 -> review
 *  3. score 0.65-0.85 -> quarantine
 *  4. score > 0.85 -> reject
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PolicyEngine } from '../../../dist-app/src/services/vgs/policyEngine.js';

const policy = new PolicyEngine();

describe('PolicyEngine', () => {
  it('1. score < 0.30 -> approve', () => {
    assert.equal(policy.evaluate(0.15).decision, 'approve');
  });
  it('2. score 0.30-0.65 -> review', () => {
    assert.equal(policy.evaluate(0.50).decision, 'review');
  });
  it('3. score 0.65-0.85 -> quarantine', () => {
    assert.equal(policy.evaluate(0.75).decision, 'quarantine');
  });
  it('4. score > 0.85 -> reject', () => {
    assert.equal(policy.evaluate(0.90).decision, 'reject');
  });
});
