import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { WashTradingDetector } from '../../../dist-app/src/services/exchange/washTradingDetector.js';
import { TradeSurveillanceService } from '../../../dist-app/src/services/exchange/tradeSurveillanceService.js';
import { SuspiciousActivityService } from '../../../dist-app/src/services/exchange/suspiciousActivityService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let testListingId: string;
let testPersonId: string;
let testPersonId2: string;
let washDetector: InstanceType<typeof WashTradingDetector>;
let surveillance: InstanceType<typeof TradeSurveillanceService>;
let saService: InstanceType<typeof SuspiciousActivityService>;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  testListingId = randomUUID();
  testPersonId = randomUUID();
  testPersonId2 = randomUUID();
  const now = new Date().toISOString();

  // Create people records
  db.prepare(
    `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Trader One', ?, ?)`,
  ).run(testPersonId, now, now);
  db.prepare(
    `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'collector', 'Trader Two', ?, ?)`,
  ).run(testPersonId2, now, now);

  // Create era + master asset for listing
  const eraId = randomUUID();
  db.prepare(`INSERT INTO eras (era_id, status) VALUES (?, 'active')`).run(eraId);
  const masterId = randomUUID();
  db.prepare(
    `INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES (?, 'Test Art', ?, ?, 'activated', 'active_circulation', 'hash123', ?, ?)`,
  ).run(masterId, testPersonId, eraId, now, now);

  // Create fractional listing
  db.prepare(
    `INSERT INTO fractional_listings (listing_id, master_id, total_shares, sold_shares, price_per_share_usd, artist_person_id, status, listing_title, created_at, updated_at) VALUES (?, ?, 10000, 1000, 100.00, ?, 'active', 'Test Listing', ?, ?)`,
  ).run(testListingId, masterId, testPersonId, now, now);

  // ── Seed wash-trade data: a trade where buyer == seller ────────────────
  const washTradeId = randomUUID();
  const buyOrderId = randomUUID();
  const sellOrderId = randomUUID();
  db.prepare(
    `INSERT INTO share_orders (order_id, listing_id, person_id, order_type, order_status, shares_quantity, shares_remaining, price_per_share_usd, total_value_usd, created_at, updated_at) VALUES (?, ?, ?, 'buy', 'filled', 10, 0, 100.00, 1000.00, ?, ?)`,
  ).run(buyOrderId, testListingId, testPersonId, now, now);
  db.prepare(
    `INSERT INTO share_orders (order_id, listing_id, person_id, order_type, order_status, shares_quantity, shares_remaining, price_per_share_usd, total_value_usd, created_at, updated_at) VALUES (?, ?, ?, 'sell', 'filled', 10, 0, 100.00, 1000.00, ?, ?)`,
  ).run(sellOrderId, testListingId, testPersonId, now, now);
  db.prepare(
    `INSERT INTO trade_executions (trade_id, listing_id, buy_order_id, sell_order_id, buyer_person_id, seller_person_id, shares_quantity, price_per_share_usd, total_value_usd, settlement_status, matched_at) VALUES (?, ?, ?, ?, ?, ?, 10, 100.00, 1000.00, 'pending', ?)`,
  ).run(washTradeId, testListingId, buyOrderId, sellOrderId, testPersonId, testPersonId, now);

  // ── Seed legitimate trade: buyer != seller ────────────────────────────
  const legitTradeId = randomUUID();
  const legitBuyOrderId = randomUUID();
  const legitSellOrderId = randomUUID();
  db.prepare(
    `INSERT INTO share_orders (order_id, listing_id, person_id, order_type, order_status, shares_quantity, shares_remaining, price_per_share_usd, total_value_usd, created_at, updated_at) VALUES (?, ?, ?, 'buy', 'filled', 5, 0, 100.00, 500.00, ?, ?)`,
  ).run(legitBuyOrderId, testListingId, testPersonId, now, now);
  db.prepare(
    `INSERT INTO share_orders (order_id, listing_id, person_id, order_type, order_status, shares_quantity, shares_remaining, price_per_share_usd, total_value_usd, created_at, updated_at) VALUES (?, ?, ?, 'sell', 'filled', 5, 0, 100.00, 500.00, ?, ?)`,
  ).run(legitSellOrderId, testListingId, testPersonId2, now, now);
  db.prepare(
    `INSERT INTO trade_executions (trade_id, listing_id, buy_order_id, sell_order_id, buyer_person_id, seller_person_id, shares_quantity, price_per_share_usd, total_value_usd, settlement_status, matched_at) VALUES (?, ?, ?, ?, ?, ?, 5, 100.00, 500.00, 'pending', ?)`,
  ).run(legitTradeId, testListingId, legitBuyOrderId, legitSellOrderId, testPersonId, testPersonId2, now);

  // ── Seed spoofing data: 4 cancelled orders from testPersonId within 5min ──
  const cancelledAt = new Date().toISOString();
  for (let i = 0; i < 4; i++) {
    db.prepare(
      `INSERT INTO share_orders (order_id, listing_id, person_id, order_type, order_status, shares_quantity, shares_remaining, price_per_share_usd, total_value_usd, created_at, updated_at, cancelled_at) VALUES (?, ?, ?, 'buy', 'cancelled', 10, 10, ?, 100.00, ?, ?, ?)`,
    ).run(randomUUID(), testListingId, testPersonId, 100 + i, now, now, cancelledAt);
  }

  // ── Seed layering data: 5 open orders from testPersonId2 at different prices ──
  for (let i = 0; i < 5; i++) {
    db.prepare(
      `INSERT INTO share_orders (order_id, listing_id, person_id, order_type, order_status, shares_quantity, shares_remaining, price_per_share_usd, total_value_usd, created_at, updated_at) VALUES (?, ?, ?, 'buy', 'open', 10, 10, ?, 1000.00, ?, ?)`,
    ).run(randomUUID(), testListingId, testPersonId2, 90 + i * 2, now, now);
  }

  // ── Seed pump-and-dump data: 5 trades with price spike then drop ──────
  const pdListingId = testListingId; // reuse listing
  const pdPrices = [100, 120, 180, 200, 110]; // run-up 100->200 (100%), drop 200->110 (45%)
  for (let i = 0; i < pdPrices.length; i++) {
    const tradeTime = new Date(Date.now() - (pdPrices.length - i) * 60 * 1000).toISOString();
    const boid = randomUUID();
    const soid = randomUUID();
    db.prepare(
      `INSERT INTO share_orders (order_id, listing_id, person_id, order_type, order_status, shares_quantity, shares_remaining, price_per_share_usd, total_value_usd, created_at, updated_at) VALUES (?, ?, ?, 'buy', 'filled', 10, 0, ?, 1000.00, ?, ?)`,
    ).run(boid, pdListingId, testPersonId, pdPrices[i], tradeTime, tradeTime);
    db.prepare(
      `INSERT INTO share_orders (order_id, listing_id, person_id, order_type, order_status, shares_quantity, shares_remaining, price_per_share_usd, total_value_usd, created_at, updated_at) VALUES (?, ?, ?, 'sell', 'filled', 10, 0, ?, 1000.00, ?, ?)`,
    ).run(soid, pdListingId, testPersonId2, pdPrices[i], tradeTime, tradeTime);
    db.prepare(
      `INSERT INTO trade_executions (trade_id, listing_id, buy_order_id, sell_order_id, buyer_person_id, seller_person_id, shares_quantity, price_per_share_usd, total_value_usd, settlement_status, matched_at) VALUES (?, ?, ?, ?, ?, ?, 10, ?, 1000.00, 'pending', ?)`,
    ).run(randomUUID(), pdListingId, boid, soid, testPersonId, testPersonId2, pdPrices[i], tradeTime);
  }

  // Instantiate services
  washDetector = new WashTradingDetector(db, silent);
  surveillance = new TradeSurveillanceService(db, silent);
  saService = new SuspiciousActivityService(db, silent);
});

after(() => {
  if (db) db.close();
});

// ── WashTradingDetector ──────────────────────────────────────────────────────
describe('WashTradingDetector', () => {
  it('1. detectWashTrade flags same-person trade', () => {
    const trade = {
      trade_id: randomUUID(),
      listing_id: testListingId,
      buyer_person_id: testPersonId,
      seller_person_id: testPersonId,
      shares_quantity: 10,
      price_per_share_usd: 100,
    };
    const result = washDetector.detectWashTrade(trade);
    assert.equal(result, true);
  });

  it('2. detectWashTrade returns false for different persons', () => {
    const trade = {
      trade_id: randomUUID(),
      listing_id: testListingId,
      buyer_person_id: testPersonId,
      seller_person_id: testPersonId2,
      shares_quantity: 5,
      price_per_share_usd: 100,
    };
    const result = washDetector.detectWashTrade(trade);
    assert.equal(result, false);
  });

  it('3. scanRecentTrades finds suspicious patterns', () => {
    const flagged = washDetector.scanRecentTrades(testListingId, 60);
    assert.ok(Array.isArray(flagged));
    assert.ok(flagged.length >= 1, `Expected at least 1 flagged trade, got ${flagged.length}`);
  });

  it('4. getAlerts returns flagged activities', () => {
    const alerts = washDetector.getAlerts();
    assert.ok(Array.isArray(alerts));
    assert.ok(alerts.length >= 1, 'Expected at least 1 alert');
    const first = alerts[0];
    assert.ok(first.activity_id);
    assert.ok(first.activity_type);
    assert.ok(first.severity);
    assert.ok(first.description);
  });
});

// ── TradeSurveillanceService ────────────────────────────────────────────────
describe('TradeSurveillanceService', () => {
  it('5. detectSpoofing flags rapid cancel patterns', () => {
    const results = surveillance.detectSpoofing(testListingId, 10);
    assert.ok(Array.isArray(results));
    assert.ok(results.length >= 1, `Expected spoofing detection, got ${results.length}`);
    assert.ok(results[0].cancelled_count >= 3);
  });

  it('6. detectPumpAndDump detects price spike + drop', () => {
    const result = surveillance.detectPumpAndDump(testListingId, 24);
    assert.equal(typeof result.detected, 'boolean');
    assert.equal(typeof result.priceChange, 'number');
    assert.equal(typeof result.volumeSpike, 'boolean');
    // With our seeded data (100->200->110), should detect
    assert.equal(result.detected, true);
    assert.ok(result.priceChange > 50, `Expected >50% price change, got ${result.priceChange}`);
  });

  it('7. detectLayering flags multiple orders at different prices', () => {
    const results = surveillance.detectLayering(testListingId);
    assert.ok(Array.isArray(results));
    assert.ok(results.length >= 1, `Expected layering detection, got ${results.length}`);
    assert.ok(results[0].order_count >= 4);
  });

  it('8. runSurveillanceScan returns counts', () => {
    const result = surveillance.runSurveillanceScan(testListingId);
    assert.equal(typeof result.spoofing, 'number');
    assert.equal(typeof result.pumpDump, 'number');
    assert.equal(typeof result.layering, 'number');
    assert.ok(result.spoofing >= 0);
    assert.ok(result.pumpDump >= 0);
    assert.ok(result.layering >= 0);
  });
});

// ── SuspiciousActivityService ───────────────────────────────────────────────
describe('SuspiciousActivityService', () => {
  it('9. flagActivity creates record', () => {
    const record = saService.flagActivity(testPersonId, 'structuring', 'Test flag description', testListingId, { test: true }, 'medium');
    assert.ok(record);
    assert.ok(record.activity_id);
    assert.equal(record.person_id, testPersonId);
    assert.equal(record.activity_type, 'structuring');
    assert.equal(record.severity, 'medium');
    assert.equal(record.resolved, 0);
    assert.equal(record.sar_filed, 0);
  });

  it('10. getPersonRiskProfile aggregates flags', () => {
    // Add a second flag for the same person
    saService.flagActivity(testPersonId, 'unusual_volume', 'Volume spike', testListingId, undefined, 'high');

    const profile = saService.getPersonRiskProfile(testPersonId);
    assert.equal(profile.personId, testPersonId);
    assert.ok(profile.totalFlags >= 2, `Expected >= 2 flags, got ${profile.totalFlags}`);
    assert.ok(profile.unresolvedFlags >= 2);
    assert.ok(Object.keys(profile.flagsByType).length >= 1);
    assert.notEqual(profile.highestSeverity, 'none');
    assert.equal(typeof profile.sarsFiled, 'number');
  });

  it('11. generateSARReport produces summary', () => {
    const report = saService.generateSARReport();
    assert.ok(report.reportDate);
    assert.ok(report.totalActivities >= 2);
    assert.ok(typeof report.bySeverity === 'object');
    assert.ok(typeof report.byType === 'object');
    assert.ok(Array.isArray(report.highRiskPersons));
  });

  it('12. getHighRiskTraders returns persons with multiple flags', () => {
    const traders = saService.getHighRiskTraders(2);
    assert.ok(Array.isArray(traders));
    // testPersonId should appear — has multiple flags from wash detection + manual flags
    for (const t of traders) {
      assert.ok(t.person_id);
      assert.ok(t.flag_count >= 2);
    }
  });
});
