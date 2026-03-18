import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => { db?.close(); });

describe('LicensingDealPipelineService', async () => {
  const { LicensingOrganizationService } = await import('../../../dist-app/src/services/licensing/licensingOrganizationService.js');
  const { LicensingDealPipelineService } = await import('../../../dist-app/src/services/licensing/licensingDealPipelineService.js');

  let orgSvc: any;
  let dealSvc: any;
  let orgId: string;

  before(() => {
    orgSvc = new LicensingOrganizationService(db, silent);
    dealSvc = new LicensingDealPipelineService(db, silent);

    const org = orgSvc.create('Deal Test Org', 'agency');
    orgId = org.org_id;
  });

  it('create deal in inquiry stage', () => {
    const deal = dealSvc.create(orgId, 'Museum Licensing Deal', {
      description: 'License for exhibition use',
      priority: 'high',
      totalValueCents: 50000,
      source: 'website',
    });
    assert.ok(deal.deal_id);
    assert.equal(deal.org_id, orgId);
    assert.equal(deal.title, 'Museum Licensing Deal');
    assert.equal(deal.stage, 'inquiry');
    assert.equal(deal.priority, 'high');
    assert.equal(deal.total_value_cents, 50000);
  });

  it('advance stage to qualified', () => {
    const deal = dealSvc.create(orgId, 'Qualify Test', { source: 'referral' });
    assert.equal(deal.stage, 'inquiry');

    const advanced = dealSvc.advanceStage(deal.deal_id, 'qualified');
    assert.equal(advanced.stage, 'qualified');
  });

  it('attach asset to deal', () => {
    const deal = dealSvc.create(orgId, 'Asset Deal', {});
    const assetId = randomUUID();
    const rightId = randomUUID();

    const result = dealSvc.attachAsset(deal.deal_id, assetId, [rightId], 'Primary artwork');
    assert.ok(result);
    assert.equal(result.deal_id, deal.deal_id);
    assert.equal(result.asset_id, assetId);
  });

  it('add message to deal', () => {
    const deal = dealSvc.create(orgId, 'Message Deal', {});
    const senderId = randomUUID();

    const msg = dealSvc.addMessage(deal.deal_id, senderId, 'John Doe', 'Interested in print rights for Q2');
    assert.ok(msg.message_id);
    assert.equal(msg.deal_id, deal.deal_id);
    assert.equal(msg.sender_id, senderId);
    assert.equal(msg.sender_name, 'John Doe');
    assert.equal(msg.body, 'Interested in print rights for Q2');
  });

  it('get deal includes assets + messages', () => {
    const deal = dealSvc.create(orgId, 'Full Deal', {});
    const assetId = randomUUID();
    dealSvc.attachAsset(deal.deal_id, assetId);
    dealSvc.addMessage(deal.deal_id, randomUUID(), 'Alice', 'Hello');
    dealSvc.addMessage(deal.deal_id, randomUUID(), 'Bob', 'Reply');

    const full = dealSvc.get(deal.deal_id);
    assert.ok(full);
    assert.ok(Array.isArray(full.assets), 'should have assets array');
    assert.equal(full.assets.length, 1);
    assert.equal(full.assets[0].asset_id, assetId);
    assert.ok(Array.isArray(full.messages), 'should have messages array');
    assert.equal(full.messages.length, 2);
  });

  it('get deals by stage returns counts', () => {
    // Create additional deals in specific stages
    const d1 = dealSvc.create(orgId, 'Stage Count 1', {});
    dealSvc.advanceStage(d1.deal_id, 'proposal');
    dealSvc.create(orgId, 'Stage Count 2', {});

    const byStage = dealSvc.getDealsByStage();
    assert.ok(typeof byStage === 'object');
    assert.ok(byStage['inquiry'] >= 1, 'should have inquiry deals');
  });
});
