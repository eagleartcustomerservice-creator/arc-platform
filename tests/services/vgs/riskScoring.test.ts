/**
 *  1. composite score computed correctly with known inputs
 *  2. all-zero inputs -> score 0
 *  3. all-max inputs -> score near 1
 *  4. user history risk inverted (low trust = high risk contribution)
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RiskScoringEngine } from '../../../dist-app/src/services/vgs/riskScoringEngine.js';

const engine = new RiskScoringEngine();

describe('RiskScoringEngine', () => {
  it('1. composite score with known inputs', () => {
    const result = engine.computeRiskScore({
      nsfwScore: 0.8, logoScore: 0.5, characterScore: 0.3,
      styleScore: 0.2, aiContentScore: 0.1, userTrustScore: 80,
    });
    assert.ok(result.compositeScore > 0);
    assert.ok(result.compositeScore < 1);
    assert.ok(result.breakdown.nsfw > result.breakdown.style);
  });

  it('2. all-zero inputs -> score 0', () => {
    const result = engine.computeRiskScore({
      nsfwScore: 0, logoScore: 0, characterScore: 0,
      styleScore: 0, aiContentScore: 0, userTrustScore: 100,
    });
    assert.equal(result.compositeScore, 0);
  });

  it('3. all-max inputs -> score near 1', () => {
    const result = engine.computeRiskScore({
      nsfwScore: 1, logoScore: 1, characterScore: 1,
      styleScore: 1, aiContentScore: 1, userTrustScore: 0,
    });
    assert.ok(result.compositeScore >= 0.95);
  });

  it('4. low trust = higher user history risk', () => {
    const high = engine.computeRiskScore({
      nsfwScore: 0.5, logoScore: 0, characterScore: 0,
      styleScore: 0, aiContentScore: 0, userTrustScore: 100,
    });
    const low = engine.computeRiskScore({
      nsfwScore: 0.5, logoScore: 0, characterScore: 0,
      styleScore: 0, aiContentScore: 0, userTrustScore: 20,
    });
    assert.ok(low.compositeScore > high.compositeScore);
  });
});
