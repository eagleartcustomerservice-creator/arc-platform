import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubNegotiationService } from '../../dist-app/src/services/hubNegotiationService.js';

describe('HubNegotiationService', () => {
  let db: any;
  let service: HubNegotiationService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (person_id TEXT PRIMARY KEY, identity_type TEXT NOT NULL DEFAULT 'artist', full_name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS licensing_deals (deal_id TEXT PRIMARY KEY, title TEXT, organization_id TEXT, stage TEXT NOT NULL DEFAULT 'inquiry', deal_value_usd REAL, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS hub_negotiation_offers (offer_id TEXT PRIMARY KEY, deal_id TEXT NOT NULL, proposer_person_id TEXT NOT NULL, offer_type TEXT NOT NULL CHECK(offer_type IN ('initial','counter','final','accept','reject','withdraw')), terms_json TEXT NOT NULL DEFAULT '{}', amount_usd REAL, message TEXT, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected','expired','withdrawn')), expires_at TEXT, parent_offer_id TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), responded_at TEXT);
    `);
    service = new HubNegotiationService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM hub_negotiation_offers');
    db.exec('DELETE FROM licensing_deals');
    db.exec('DELETE FROM people');
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'artist', 'Alice', new Date().toISOString());
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p2', 'collector', 'Bob', new Date().toISOString());
    db.prepare('INSERT INTO licensing_deals (deal_id, title, stage) VALUES (?, ?, ?)').run('deal1', 'Museum License', 'negotiation');
  });

  it('creates an initial offer', () => {
    const result = service.createOffer({
      dealId: 'deal1',
      proposerPersonId: 'p1',
      offerType: 'initial',
      terms: { scope: 'reproduction', territory: 'worldwide' },
      amountUsd: 5000,
      message: 'Initial proposal',
      expiresInHours: 72,
    });
    assert.equal(result.ok, true);
    assert.ok((result.offer as any).offer_id);
    assert.equal((result.offer as any).amount_usd, 5000);
    assert.equal((result.offer as any).proposer_name, 'Alice');
    assert.ok((result.offer as any).expires_at);
  });

  it('rejects offer for nonexistent deal', () => {
    const result = service.createOffer({
      dealId: 'nonexistent',
      proposerPersonId: 'p1',
      offerType: 'initial',
      terms: {},
    });
    assert.equal(result.ok, false);
    assert.ok(result.error?.includes('Deal not found'));
  });

  it('creates counter-offer linked to parent', () => {
    const initial = service.createOffer({ dealId: 'deal1', proposerPersonId: 'p1', offerType: 'initial', terms: {}, amountUsd: 5000 });
    const parentId = (initial.offer as any).offer_id;

    const counter = service.createOffer({
      dealId: 'deal1',
      proposerPersonId: 'p2',
      offerType: 'counter',
      terms: { scope: 'exhibition' },
      amountUsd: 3500,
      parentOfferId: parentId,
    });
    assert.equal(counter.ok, true);
    assert.equal((counter.offer as any).parent_offer_id, parentId);
  });

  it('accepts an offer', () => {
    const initial = service.createOffer({ dealId: 'deal1', proposerPersonId: 'p1', offerType: 'initial', terms: {}, amountUsd: 5000 });
    const offerId = (initial.offer as any).offer_id;
    const result = service.respondToOffer(offerId, 'accept', 'p2');
    assert.equal(result.ok, true);
    assert.equal(result.status, 'accepted');
  });

  it('rejects acceptance of already-responded offer', () => {
    const initial = service.createOffer({ dealId: 'deal1', proposerPersonId: 'p1', offerType: 'initial', terms: {} });
    const offerId = (initial.offer as any).offer_id;
    service.respondToOffer(offerId, 'accept', 'p2');
    const again = service.respondToOffer(offerId, 'reject', 'p2');
    assert.equal(again.ok, false);
  });

  it('expires offers automatically on respond', () => {
    const initial = service.createOffer({ dealId: 'deal1', proposerPersonId: 'p1', offerType: 'initial', terms: {}, expiresInHours: 0 });
    const offerId = (initial.offer as any).offer_id;
    // Manually backdate expiry
    db.prepare('UPDATE hub_negotiation_offers SET expires_at = ? WHERE offer_id = ?')
      .run(new Date(Date.now() - 86400000).toISOString(), offerId);
    const result = service.respondToOffer(offerId, 'accept', 'p2');
    assert.equal(result.ok, false);
    assert.ok(result.error?.includes('expired'));
  });

  it('withdraws offer (proposer only)', () => {
    const initial = service.createOffer({ dealId: 'deal1', proposerPersonId: 'p1', offerType: 'initial', terms: {} });
    const offerId = (initial.offer as any).offer_id;

    const fail = service.withdrawOffer(offerId, 'p2');
    assert.equal(fail.ok, false);

    const ok = service.withdrawOffer(offerId, 'p1');
    assert.equal(ok.ok, true);
  });

  it('gets offers for a deal', () => {
    service.createOffer({ dealId: 'deal1', proposerPersonId: 'p1', offerType: 'initial', terms: {}, amountUsd: 5000 });
    service.createOffer({ dealId: 'deal1', proposerPersonId: 'p2', offerType: 'counter', terms: {}, amountUsd: 3500 });
    const offers = service.getOffersForDeal('deal1');
    assert.equal(offers.length, 2);
  });

  it('builds offer thread', () => {
    const initial = service.createOffer({ dealId: 'deal1', proposerPersonId: 'p1', offerType: 'initial', terms: {} });
    const parentId = (initial.offer as any).offer_id;
    const counter = service.createOffer({ dealId: 'deal1', proposerPersonId: 'p2', offerType: 'counter', terms: {}, parentOfferId: parentId });
    const counterId = (counter.offer as any).offer_id;

    const thread = service.getOfferThread(parentId);
    assert.equal(thread.thread.length, 1);
    assert.equal(thread.children.length, 1);

    const childThread = service.getOfferThread(counterId);
    assert.equal(childThread.thread.length, 2); // walks up to parent
  });

  it('gets my offers', () => {
    service.createOffer({ dealId: 'deal1', proposerPersonId: 'p1', offerType: 'initial', terms: {} });
    service.createOffer({ dealId: 'deal1', proposerPersonId: 'p1', offerType: 'counter', terms: {} });
    const mine = service.getMyOffers('p1');
    assert.equal(mine.length, 2);
    assert.equal((mine[0] as any).deal_title, 'Museum License');
  });

  it('returns negotiation stats', () => {
    service.createOffer({ dealId: 'deal1', proposerPersonId: 'p1', offerType: 'initial', terms: {}, amountUsd: 5000 });
    const initial = service.createOffer({ dealId: 'deal1', proposerPersonId: 'p2', offerType: 'counter', terms: {}, amountUsd: 3500 });
    service.respondToOffer((initial.offer as any).offer_id, 'accept', 'p1');
    const stats = service.getNegotiationStats();
    assert.equal(stats.total_offers, 2);
    assert.equal(stats.pending_offers, 1);
    assert.equal(stats.accepted_offers, 1);
    assert.ok(stats.avg_offer_amount > 0);
  });
});
