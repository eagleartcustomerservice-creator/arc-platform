import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../../dist-app/db/migrate.js';
import { ModerationDecisionEngine } from '../../../dist-app/src/services/avms/moderationDecisionEngine.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => { db?.close(); });

describe('ModerationDecisionEngine', () => {
  it('NSFW > 0.70 results in blocked', () => {
    const engine = new ModerationDecisionEngine(db);
    const result = engine.evaluate({ nsfw_score: 0.85, logo_score: 0.1, character_score: 0.1 });
    assert.equal(result.decision, 'blocked');
    assert.ok(result.reason.includes('NSFW'));
  });

  it('logo > 0.85 results in blocked', () => {
    const engine = new ModerationDecisionEngine(db);
    const result = engine.evaluate({ nsfw_score: 0.1, logo_score: 0.90, character_score: 0.1 });
    assert.equal(result.decision, 'blocked');
    assert.ok(result.reason.includes('Logo'));
  });

  it('character > 0.80 results in pending_review', () => {
    const engine = new ModerationDecisionEngine(db);
    const result = engine.evaluate({ nsfw_score: 0.1, logo_score: 0.1, character_score: 0.85 });
    assert.equal(result.decision, 'pending_review');
    assert.ok(result.reason.includes('Character'));
  });

  it('all low scores results in approved', () => {
    const engine = new ModerationDecisionEngine(db);
    const result = engine.evaluate({ nsfw_score: 0.1, logo_score: 0.1, character_score: 0.1 });
    assert.equal(result.decision, 'approved');
    assert.ok(result.reason.includes('below thresholds'));
  });

  it('custom thresholds respected', () => {
    const engine = new ModerationDecisionEngine(db, { nsfwBlock: 0.30 });
    // 0.40 is below the default 0.70 but above custom 0.30
    const result = engine.evaluate({ nsfw_score: 0.40, logo_score: 0.1, character_score: 0.1 });
    assert.equal(result.decision, 'blocked');
    assert.ok(result.reason.includes('NSFW'));
  });
});
