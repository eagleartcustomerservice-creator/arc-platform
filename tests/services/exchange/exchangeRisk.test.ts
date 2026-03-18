import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { CircuitBreakerService } from '../../../dist-app/src/services/exchange/circuitBreakerService.js';
import { PositionLimitService } from '../../../dist-app/src/services/exchange/positionLimitService.js';
import { PreTradeRiskCheck } from '../../../dist-app/src/services/exchange/preTradeRiskCheck.js';
import { ListingControlService } from '../../../dist-app/src/services/exchange/listingControlService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let testListingId: string;
let testPersonId: string;
let cbService: InstanceType<typeof CircuitBreakerService>;
let plService: InstanceType<typeof PositionLimitService>;
let preTrade: InstanceType<typeof PreTradeRiskCheck>;
let lcService: InstanceType<typeof ListingControlService>;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  testListingId = randomUUID();
  testPersonId = randomUUID();
  const now = new Date().toISOString();

  // Create people record
  db.prepare(
    `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Test Trader', ?, ?)`,
  ).run(testPersonId, now, now);

  // Create era + master asset for listing
  const eraId = randomUUID();
  db.prepare(`INSERT INTO eras (era_id, status) VALUES (?, 'active')`).run(eraId);
  const masterId = randomUUID();
  db.prepare(
    `INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES (?, 'Test Art', ?, ?, 'activated', 'active_circulation', 'hash', ?, ?)`,
  ).run(masterId, testPersonId, eraId, now, now);

  // Create fractional listing
  db.prepare(
    `INSERT INTO fractional_listings (listing_id, master_id, total_shares, sold_shares, price_per_share_usd, artist_person_id, status, listing_title, created_at, updated_at) VALUES (?, ?, 10000, 1000, 100.00, ?, 'active', 'Test Listing', ?, ?)`,
  ).run(testListingId, masterId, testPersonId, now, now);

  // Give test person some shares
  db.prepare(
    `INSERT INTO fractional_shareholders (shareholder_id, listing_id, master_id, person_id, shares_owned, purchase_price_usd, wallet_address, first_purchase_at, last_transaction_at) VALUES (?, ?, ?, ?, 500, 50000.00, '0x0000000000000000000000000000000000000000', ?, ?)`,
  ).run(randomUUID(), testListingId, masterId, testPersonId, now, now);

  // Instantiate services
  cbService = new CircuitBreakerService(db, silent);
  plService = new PositionLimitService(db, silent);
  preTrade = new PreTradeRiskCheck(db, silent, cbService, plService);
  lcService = new ListingControlService(db, silent);
});

after(() => {
  if (db) db.close();
});

// ── Circuit Breaker ────────────────────────────────────────────────────────────
describe('CircuitBreakerService', () => {
  it('getOrCreateBreaker auto-creates for new listing', () => {
    const breaker = cbService.getOrCreateBreaker(testListingId);
    assert.ok(breaker);
    assert.equal(breaker.listing_id, testListingId);
    assert.equal(breaker.status, 'active');
    assert.equal(breaker.threshold_pct, 20.0);
    assert.equal(breaker.window_minutes, 10);
    assert.equal(breaker.cooldown_minutes, 15);
  });

  it('haltTrading sets status=halted + logs risk event', () => {
    const halted = cbService.haltTrading(testListingId, 'manual', 'admin-user');
    assert.equal(halted.status, 'halted');
    assert.equal(halted.halt_reason, 'manual');
    assert.equal(halted.halted_by, 'admin-user');
    assert.ok(halted.halted_at);
    assert.ok(halted.resumes_at);

    // Verify risk event was logged
    const events = db.prepare(
      `SELECT * FROM exchange_risk_events WHERE listing_id = ? AND event_type = 'circuit_breaker_triggered'`,
    ).all(testListingId);
    assert.ok(events.length >= 1);
    assert.equal(events[events.length - 1].severity, 'critical');
  });

  it('resumeTrading sets status=active', () => {
    const resumed = cbService.resumeTrading(testListingId);
    assert.equal(resumed.status, 'active');
    assert.equal(resumed.halt_reason, null);
    assert.equal(resumed.halted_at, null);
    assert.equal(resumed.resumes_at, null);
    assert.equal(resumed.halted_by, null);
  });

  it('isHalted returns correct state', () => {
    assert.equal(cbService.isHalted(testListingId), false);
    cbService.haltTrading(testListingId, 'manual', 'system');
    assert.equal(cbService.isHalted(testListingId), true);
    cbService.resumeTrading(testListingId);
    assert.equal(cbService.isHalted(testListingId), false);
  });
});

// ── Position Limits ────────────────────────────────────────────────────────────
describe('PositionLimitService', () => {
  it('checkPositionLimit allows within limit', () => {
    // 'standard' KYC allows 5000 shares, max_pct_of_total=0.10 (10% of 10000 = 1000)
    // person holds 500, buy 50 => 550 < 1000
    const result = plService.checkPositionLimit(testListingId, testPersonId, 50, 'standard');
    assert.equal(result.allowed, true);
    assert.equal(result.reason, 'Within position limits');
    assert.equal(result.currentPosition, 500);
    assert.equal(result.limit, 5000);
  });

  it('checkPositionLimit rejects exceeding max_shares', () => {
    // 'none' KYC allows max 100 shares; person holds 500 + buying 200 => 700 > 100
    const result = plService.checkPositionLimit(testListingId, testPersonId, 200, 'none');
    assert.equal(result.allowed, false);
    assert.ok(result.reason.includes('Position limit exceeded'));
    assert.equal(result.currentPosition, 500);
    assert.equal(result.limit, 100);
  });

  it('getCurrentPosition includes held shares + open buy orders', () => {
    // Add an open buy order
    const now = new Date().toISOString();
    const orderId = randomUUID();
    db.prepare(
      `INSERT INTO share_orders (order_id, listing_id, person_id, order_type, order_status, shares_quantity, shares_remaining, price_per_share_usd, total_value_usd, created_at, updated_at) VALUES (?, ?, ?, 'buy', 'open', 75, 75, 100.00, 7500.00, ?, ?)`,
    ).run(orderId, testListingId, testPersonId, now, now);

    const pos = plService.getCurrentPosition(testListingId, testPersonId);
    // 500 held + 75 open buy = 575
    assert.equal(pos, 575);

    // Cleanup the order so it doesn't affect other tests
    db.prepare(`DELETE FROM share_orders WHERE order_id = ?`).run(orderId);
  });

  it('seed data: 4 default KYC-level limits exist', () => {
    const limits = db.prepare(
      `SELECT * FROM exchange_position_limits WHERE listing_id IS NULL AND status = 'active' ORDER BY max_shares`,
    ).all();
    assert.equal(limits.length, 4);

    const levels = limits.map((l: any) => l.kyc_level);
    assert.ok(levels.includes('none'));
    assert.ok(levels.includes('basic'));
    assert.ok(levels.includes('standard'));
    assert.ok(levels.includes('enhanced'));

    // Verify specific limits
    const none = limits.find((l: any) => l.kyc_level === 'none');
    assert.equal(none.max_shares, 100);
    const enhanced = limits.find((l: any) => l.kyc_level === 'enhanced');
    assert.equal(enhanced.max_shares, 25000);
  });
});

// ── Pre-Trade Risk Check ───────────────────────────────────────────────────────
describe('PreTradeRiskCheck', () => {
  it('validateOrder approves valid order', () => {
    const result = preTrade.validateOrder({
      listingId: testListingId,
      personId: testPersonId,
      orderType: 'buy',
      shares: 10,
      pricePerShare: 100,
      kycLevel: 'standard',
    });
    assert.equal(result.approved, true);
    assert.equal(result.rejections.length, 0);
  });

  it('validateOrder rejects halted listing', () => {
    cbService.haltTrading(testListingId, 'manual', 'system');
    const result = preTrade.validateOrder({
      listingId: testListingId,
      personId: testPersonId,
      orderType: 'buy',
      shares: 10,
      pricePerShare: 100,
      kycLevel: 'standard',
    });
    assert.equal(result.approved, false);
    assert.ok(result.rejections.some((r) => r.includes('TRADING_HALTED')));
    cbService.resumeTrading(testListingId);
  });

  it('validateOrder rejects position limit exceeded', () => {
    // 'none' KYC level: max 100 shares, person already holds 500
    const result = preTrade.validateOrder({
      listingId: testListingId,
      personId: testPersonId,
      orderType: 'buy',
      shares: 200,
      pricePerShare: 100,
      kycLevel: 'none',
    });
    assert.equal(result.approved, false);
    assert.ok(result.rejections.some((r) => r.includes('POSITION_LIMIT')));
  });

  it('validateOrder rejects insufficient shares for sell', () => {
    // Person holds 500 shares, tries to sell 1000
    const result = preTrade.validateOrder({
      listingId: testListingId,
      personId: testPersonId,
      orderType: 'sell',
      shares: 1000,
      pricePerShare: 100,
    });
    assert.equal(result.approved, false);
    assert.ok(result.rejections.some((r) => r.includes('INSUFFICIENT_SHARES')));
  });
});

// ── Listing Control ────────────────────────────────────────────────────────────
describe('ListingControlService', () => {
  it('suspendListing cancels open orders + logs event', () => {
    // Create some open orders
    const now = new Date().toISOString();
    const orderId1 = randomUUID();
    const orderId2 = randomUUID();
    db.prepare(
      `INSERT INTO share_orders (order_id, listing_id, person_id, order_type, order_status, shares_quantity, shares_remaining, price_per_share_usd, total_value_usd, created_at, updated_at) VALUES (?, ?, ?, 'buy', 'open', 10, 10, 100.00, 1000.00, ?, ?)`,
    ).run(orderId1, testListingId, testPersonId, now, now);
    db.prepare(
      `INSERT INTO share_orders (order_id, listing_id, person_id, order_type, order_status, shares_quantity, shares_remaining, price_per_share_usd, total_value_usd, created_at, updated_at) VALUES (?, ?, ?, 'sell', 'partially_filled', 20, 15, 100.00, 2000.00, ?, ?)`,
    ).run(orderId2, testListingId, testPersonId, now, now);

    const result = lcService.suspendListing(testListingId, 'compliance review', 'admin');
    assert.equal(result.suspended, true);
    assert.equal(result.listingId, testListingId);

    // Verify orders were cancelled
    const o1 = db.prepare(`SELECT order_status FROM share_orders WHERE order_id = ?`).get(orderId1) as any;
    const o2 = db.prepare(`SELECT order_status FROM share_orders WHERE order_id = ?`).get(orderId2) as any;
    assert.equal(o1.order_status, 'cancelled');
    assert.equal(o2.order_status, 'cancelled');

    // Verify risk event logged
    const events = db.prepare(
      `SELECT * FROM exchange_risk_events WHERE listing_id = ? AND event_type = 'listing_halted' ORDER BY created_at DESC LIMIT 1`,
    ).all(testListingId);
    assert.ok(events.length >= 1);
    assert.equal(events[0].severity, 'critical');
  });

  it('getListingTradingStatus returns tradeable for active', () => {
    // Clean up any leftover suspension/halt events from prior tests
    db.prepare(`DELETE FROM exchange_risk_events WHERE listing_id = ? AND event_type IN ('listing_halted','listing_resumed')`).run(testListingId);
    // Ensure circuit breaker is active (not halted)
    cbService.resumeTrading(testListingId);
    // Clear the circuit_breaker_reset event too, so only clean state remains
    db.prepare(`DELETE FROM exchange_risk_events WHERE listing_id = ? AND event_type IN ('listing_halted','listing_resumed')`).run(testListingId);

    const status = lcService.getListingTradingStatus(testListingId);
    assert.equal(status.tradeable, true);
    assert.equal(status.status, 'active');
    assert.equal(status.reason, null);
  });

  it('getListingTradingStatus returns not tradeable for halted', () => {
    cbService.haltTrading(testListingId, 'manual', 'system');
    const status = lcService.getListingTradingStatus(testListingId);
    assert.equal(status.tradeable, false);
    assert.equal(status.status, 'halted');
    assert.equal(status.reason, 'manual');
    cbService.resumeTrading(testListingId);
  });

  it('getRiskEvents returns event history', () => {
    const events = lcService.getRiskEvents(testListingId);
    assert.ok(Array.isArray(events));
    assert.ok(events.length >= 1);
    // Verify they're ordered by created_at DESC
    for (let i = 1; i < events.length; i++) {
      assert.ok(events[i - 1].created_at >= events[i].created_at);
    }
    // Each event should have required fields
    const ev = events[0];
    assert.ok(ev.event_id);
    assert.ok(ev.event_type);
    assert.ok(ev.severity);
    assert.ok(ev.description);
  });
});
