import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { AdvancedOrderService } from '../../../dist-app/src/services/exchange/advancedOrderService.js';
import { OrderModificationService } from '../../../dist-app/src/services/exchange/orderModificationService.js';
import { TradeConfirmationService } from '../../../dist-app/src/services/exchange/tradeConfirmationService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let testListingId: string;
let buyerPersonId: string;
let sellerPersonId: string;
let masterId: string;
let advancedSvc: InstanceType<typeof AdvancedOrderService>;
let modifySvc: InstanceType<typeof OrderModificationService>;
let confirmSvc: InstanceType<typeof TradeConfirmationService>;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  testListingId = randomUUID();
  buyerPersonId = randomUUID();
  sellerPersonId = randomUUID();
  masterId = randomUUID();
  const now = new Date().toISOString();

  // Create people
  db.prepare(
    `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Buyer', ?, ?)`,
  ).run(buyerPersonId, now, now);
  db.prepare(
    `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'collector', 'Seller', ?, ?)`,
  ).run(sellerPersonId, now, now);

  // Create era + master asset
  const eraId = randomUUID();
  db.prepare(`INSERT INTO eras (era_id, status) VALUES (?, 'active')`).run(eraId);
  db.prepare(
    `INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES (?, 'Test Art', ?, ?, 'activated', 'active_circulation', 'hash123', ?, ?)`,
  ).run(masterId, buyerPersonId, eraId, now, now);

  // Create fractional listing
  db.prepare(
    `INSERT INTO fractional_listings (listing_id, master_id, total_shares, sold_shares, price_per_share_usd, artist_person_id, status, listing_title, created_at, updated_at) VALUES (?, ?, 10000, 2000, 50.00, ?, 'active', 'Exchange Test', ?, ?)`,
  ).run(testListingId, masterId, buyerPersonId, now, now);

  // Give both persons shares
  db.prepare(
    `INSERT INTO fractional_shareholders (shareholder_id, listing_id, master_id, person_id, shares_owned, purchase_price_usd, wallet_address, first_purchase_at, last_transaction_at) VALUES (?, ?, ?, ?, 500, 25000.00, '0x0000000000000000000000000000000000000001', ?, ?)`,
  ).run(randomUUID(), testListingId, masterId, buyerPersonId, now, now);
  db.prepare(
    `INSERT INTO fractional_shareholders (shareholder_id, listing_id, master_id, person_id, shares_owned, purchase_price_usd, wallet_address, first_purchase_at, last_transaction_at) VALUES (?, ?, ?, ?, 500, 25000.00, '0x0000000000000000000000000000000000000002', ?, ?)`,
  ).run(randomUUID(), testListingId, masterId, sellerPersonId, now, now);

  advancedSvc = new AdvancedOrderService(db, silent);
  modifySvc = new OrderModificationService(db, silent);
  confirmSvc = new TradeConfirmationService(db, silent);
});

after(() => {
  if (db) db.close();
});

// ── Advanced Orders ──────────────────────────────────────────────────────────

describe('AdvancedOrderService', () => {
  it('placeStopOrder creates order with stop_price', () => {
    const order = advancedSvc.placeStopOrder({
      listingId: testListingId, personId: buyerPersonId, orderType: 'buy',
      shares: 10, stopPrice: 55.00,
    });
    assert.ok(order);
    assert.equal(order.order_subtype, 'stop');
    assert.equal(order.stop_price, 55.00);
    assert.equal(order.time_in_force, 'GTC');
    assert.equal(order.order_status, 'open');
    assert.equal(order.shares_quantity, 10);
  });

  it('checkStopTriggers activates triggered stop orders', () => {
    // Place a sell stop at 45.00
    const stopOrder = advancedSvc.placeStopOrder({
      listingId: testListingId, personId: sellerPersonId, orderType: 'sell',
      shares: 5, stopPrice: 45.00,
    });
    assert.equal(stopOrder.order_subtype, 'stop');

    // Create a trade execution at price 40.00 (below 45 stop → triggers sell stop)
    const tradeId = randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO trade_executions (trade_id, listing_id, buy_order_id, sell_order_id, buyer_person_id, seller_person_id,
        shares_quantity, price_per_share_usd, total_value_usd, settlement_status, matched_at)
      VALUES (?, ?, ?, ?, ?, ?, 5, 40.00, 200.00, 'completed', ?)
    `).run(tradeId, testListingId, randomUUID(), randomUUID(), buyerPersonId, sellerPersonId, now);

    const triggered = advancedSvc.checkStopTriggers(testListingId);
    assert.ok(triggered >= 1, `Expected at least 1 triggered, got ${triggered}`);

    // Verify the stop order was converted to standard
    const updated = db.prepare('SELECT * FROM share_orders WHERE order_id = ?').get(stopOrder.order_id) as any;
    assert.equal(updated.order_subtype, 'standard');
    assert.equal(updated.stop_price, null);
  });

  it('placeIOCOrder creates order with time_in_force=IOC', () => {
    const order = advancedSvc.placeIOCOrder({
      listingId: testListingId, personId: buyerPersonId, orderType: 'buy',
      shares: 20, pricePerShare: 52.00,
    });
    assert.ok(order);
    assert.equal(order.time_in_force, 'IOC');
    assert.equal(order.order_subtype, 'standard');
    assert.equal(order.shares_quantity, 20);
  });

  it('placeFOKOrder rejects when insufficient liquidity', () => {
    // No sell orders on the book at this price → should reject
    const result = advancedSvc.placeFOKOrder({
      listingId: testListingId, personId: buyerPersonId, orderType: 'buy',
      shares: 9999, pricePerShare: 50.00,
    });
    assert.equal(result, null);
  });

  it('placeFOKOrder succeeds when liquidity available', () => {
    // Place a sell order to provide liquidity
    const now = new Date().toISOString();
    const sellOrderId = randomUUID();
    db.prepare(`
      INSERT INTO share_orders (order_id, listing_id, person_id, order_type, shares_quantity, shares_filled, shares_remaining,
        price_per_share_usd, total_value_usd, is_limit_order, order_status, order_subtype, time_in_force, created_at, updated_at)
      VALUES (?, ?, ?, 'sell', 100, 0, 100, 48.00, 4800.00, 1, 'open', 'standard', 'GTC', ?, ?)
    `).run(sellOrderId, testListingId, sellerPersonId, now, now);

    const result = advancedSvc.placeFOKOrder({
      listingId: testListingId, personId: buyerPersonId, orderType: 'buy',
      shares: 50, pricePerShare: 50.00,
    });
    assert.ok(result);
    assert.equal(result.time_in_force, 'FOK');
    assert.equal(result.shares_quantity, 50);
  });
});

// ── Order Modification ───────────────────────────────────────────────────────

describe('OrderModificationService', () => {
  let modOrderId: string;

  before(() => {
    // Place a standard order to modify
    const now = new Date().toISOString();
    modOrderId = randomUUID();
    db.prepare(`
      INSERT INTO share_orders (order_id, listing_id, person_id, order_type, shares_quantity, shares_filled, shares_remaining,
        price_per_share_usd, total_value_usd, is_limit_order, order_status, order_subtype, time_in_force, created_at, updated_at)
      VALUES (?, ?, ?, 'buy', 100, 0, 100, 50.00, 5000.00, 1, 'open', 'standard', 'GTC', ?, ?)
    `).run(modOrderId, testListingId, buyerPersonId, now, now);
  });

  it('modifyPrice updates price and logs history', () => {
    const result = modifySvc.modifyPrice(modOrderId, buyerPersonId, 55.00);
    assert.equal(result.success, true);
    assert.equal(result.order.price_per_share_usd, 55.00);

    const history = modifySvc.getModificationHistory(modOrderId);
    assert.ok(history.length >= 1);
    const priceChange = history.find((h: any) => h.field_changed === 'price');
    assert.ok(priceChange);
    assert.equal(priceChange.old_value, '50');
    assert.equal(priceChange.new_value, '55');
  });

  it('modifyPrice rejects non-owner', () => {
    const result = modifySvc.modifyPrice(modOrderId, sellerPersonId, 60.00);
    assert.equal(result.success, false);
    assert.ok(result.reason.includes('not found'));
  });

  it('modifyQuantity reduces quantity', () => {
    const result = modifySvc.modifyQuantity(modOrderId, buyerPersonId, 80);
    assert.equal(result.success, true);
    assert.equal(result.order.shares_quantity, 80);
    assert.equal(result.order.shares_remaining, 80); // 0 filled
  });

  it('modifyQuantity rejects increase', () => {
    const result = modifySvc.modifyQuantity(modOrderId, buyerPersonId, 200);
    assert.equal(result.success, false);
    assert.ok(result.reason.includes('reduce'));
  });

  it('getModificationHistory returns audit trail', () => {
    const history = modifySvc.getModificationHistory(modOrderId);
    assert.ok(history.length >= 2); // price + quantity modifications
    assert.ok(history.every((h: any) => h.order_id === modOrderId));
    assert.ok(history.every((h: any) => h.person_id === buyerPersonId));
  });
});

// ── Trade Confirmations ──────────────────────────────────────────────────────

describe('TradeConfirmationService', () => {
  let testTradeId: string;

  before(() => {
    // Create a trade execution
    testTradeId = randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO trade_executions (trade_id, listing_id, buy_order_id, sell_order_id, buyer_person_id, seller_person_id,
        shares_quantity, price_per_share_usd, total_value_usd, buyer_platform_fee_usd, seller_platform_fee_usd,
        total_platform_fee_usd, settlement_status, matched_at)
      VALUES (?, ?, ?, ?, ?, ?, 25, 50.00, 1250.00, 15.63, 15.63, 31.26, 'completed', ?)
    `).run(testTradeId, testListingId, randomUUID(), randomUUID(), buyerPersonId, sellerPersonId, now);
  });

  it('generateConfirmation creates receipt', () => {
    const conf = confirmSvc.generateConfirmation(testTradeId);
    assert.ok(conf);
    assert.equal(conf.trade_id, testTradeId);
    assert.equal(conf.buyer_id, buyerPersonId);
    assert.equal(conf.seller_id, sellerPersonId);
    assert.equal(conf.shares, 25);
    assert.equal(conf.price_per_share, 50.00);
    assert.equal(conf.total_value, 1250.00);
    assert.equal(conf.settlement_status, 'completed');
  });

  it('getConfirmation retrieves by trade_id', () => {
    const conf = confirmSvc.getConfirmation(testTradeId);
    assert.ok(conf);
    assert.equal(conf.trade_id, testTradeId);
    assert.equal(conf.listing_id, testListingId);
  });

  it('getTraderConfirmations returns person confirmations', () => {
    const buyerConfs = confirmSvc.getTraderConfirmations(buyerPersonId);
    assert.ok(buyerConfs.length >= 1);
    assert.ok(buyerConfs.some((c: any) => c.trade_id === testTradeId));

    const sellerConfs = confirmSvc.getTraderConfirmations(sellerPersonId);
    assert.ok(sellerConfs.length >= 1);
  });

  it('generateSettlementReport computes daily stats', () => {
    const today = new Date().toISOString().slice(0, 10);
    const report = confirmSvc.generateSettlementReport(testListingId, today);
    assert.equal(report.listingId, testListingId);
    assert.equal(report.date, today);
    assert.ok(report.totalTrades >= 1);
    assert.ok(report.totalVolume >= 25);
    assert.ok(report.totalValueUsd >= 1250);
  });

  it('confirmation_json contains full trade details', () => {
    const conf = confirmSvc.getConfirmation(testTradeId);
    assert.ok(conf.confirmation_json);
    const json = JSON.parse(conf.confirmation_json);
    assert.equal(json.trade_id, testTradeId);
    assert.equal(json.buyer_id, buyerPersonId);
    assert.equal(json.seller_id, sellerPersonId);
    assert.equal(json.shares, 25);
    assert.equal(json.price_per_share, 50.00);
    assert.ok(json.matched_at);
    assert.ok(json.confirmed_at);
  });
});
