import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { CreatorLicensingService } from '../../../dist-app/src/services/creator/creatorLicensingService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let svc: CreatorLicensingService;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  svc = new CreatorLicensingService(db, silent);
});

after(() => {
  db?.close();
});

describe('CreatorLicensingService', () => {
  it('getIncomingDeals returns empty for new creator (graceful on missing table)', () => {
    const personId = randomUUID();
    const deals = svc.getIncomingDeals(personId);
    assert.ok(Array.isArray(deals));
    assert.equal(deals.length, 0);
  });

  it('getRoyaltySummary returns zeroes for new creator', () => {
    const personId = randomUUID();
    const summary = svc.getRoyaltySummary(personId);
    assert.equal(summary.totalRoyaltiesCents, 0);
    assert.equal(summary.dealCount, 0);
    assert.equal(summary.activeDealCount, 0);
  });

  it('getDealDetail returns null for nonexistent deal', () => {
    const personId = randomUUID();
    const deal = svc.getDealDetail(randomUUID(), personId);
    assert.equal(deal, null);
  });

  it('respondToDeal returns null for nonexistent deal (no crash)', () => {
    const personId = randomUUID();
    const result = svc.respondToDeal(randomUUID(), personId, 'accepted');
    assert.equal(result, null);
  });
});
