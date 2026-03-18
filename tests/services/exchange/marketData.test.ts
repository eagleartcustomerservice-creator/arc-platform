/**
 *  1. aggregateCandles creates candle from trades
 *  2. getCandles returns ordered candle data
 *  3. getLatestPrice returns last trade price
 *  4. get24hChange computes change + volume
 *  5. computeStatistics creates stat record
 *  6. getStatistics returns computed stats
 *  7. getMarketOverview returns global summary
 *  8. getTopMovers returns price movers
 *  9. takeSnapshot captures bid/ask depth
 * 10. getCurrentDepth returns live bids + asks
 * 11. runSnapshotCycle snapshots all listings
 * 12. getSnapshots returns history
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { OHLCAggregationService } from '../../../dist-app/src/services/exchange/ohlcAggregationService.js';
import { MarketStatisticsService } from '../../../dist-app/src/services/exchange/marketStatisticsService.js';
import { OrderBookSnapshotService } from '../../../dist-app/src/services/exchange/orderBookSnapshotService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let testListingId: string;
let buyerPersonId: string;
let sellerPersonId: string;
let ohlc: InstanceType<typeof OHLCAggregationService>;
let stats: InstanceType<typeof MarketStatisticsService>;
let obs: InstanceType<typeof OrderBookSnapshotService>;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  testListingId = randomUUID();
  buyerPersonId = randomUUID();
  sellerPersonId = randomUUID();
  const now = new Date().toISOString();

  // Create people records
  db.prepare(
    `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'collector', 'Test Buyer', ?, ?)`,
  ).run(buyerPersonId, now, now);
  db.prepare(
    `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Test Seller', ?, ?)`,
  ).run(sellerPersonId, now, now);

  // Create era + master asset for listing
  const eraId = randomUUID();
  db.prepare(`INSERT INTO eras (era_id, status) VALUES (?, 'active')`).run(eraId);
  const masterId = randomUUID();
  db.prepare(
    `INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES (?, 'Market Test Art', ?, ?, 'activated', 'active_circulation', 'hash123', ?, ?)`,
  ).run(masterId, sellerPersonId, eraId, now, now);

  // Create fractional listing
  db.prepare(
    `INSERT INTO fractional_listings (listing_id, master_id, total_shares, sold_shares, price_per_share_usd, artist_person_id, status, listing_title, created_at, updated_at) VALUES (?, ?, 10000, 2000, 100.00, ?, 'active', 'Market Test Listing', ?, ?)`,
  ).run(testListingId, masterId, sellerPersonId, now, now);

  // Insert trade executions — realistic recent trades
  const trades = [
    { price: 100, shares: 10, timeOffset: -300 },
    { price: 102, shares: 5, timeOffset: -240 },
    { price: 101, shares: 8, timeOffset: -180 },
    { price: 105, shares: 12, timeOffset: -120 },
    { price: 103, shares: 6, timeOffset: -60 },
  ];

  for (const t of trades) {
    const matchedAt = new Date(Date.now() + t.timeOffset * 1000).toISOString();
    const buyOrderId = randomUUID();
    const sellOrderId = randomUUID();
    // Insert stub orders for FK
    db.prepare(
      `INSERT INTO share_orders (order_id, listing_id, person_id, order_type, order_status, shares_quantity, shares_filled, shares_remaining, price_per_share_usd, total_value_usd, created_at, updated_at) VALUES (?, ?, ?, 'buy', 'filled', ?, ?, 0, ?, ?, ?, ?)`,
    ).run(buyOrderId, testListingId, buyerPersonId, t.shares, t.shares, t.price, t.shares * t.price, now, now);
    db.prepare(
      `INSERT INTO share_orders (order_id, listing_id, person_id, order_type, order_status, shares_quantity, shares_filled, shares_remaining, price_per_share_usd, total_value_usd, created_at, updated_at) VALUES (?, ?, ?, 'sell', 'filled', ?, ?, 0, ?, ?, ?, ?)`,
    ).run(sellOrderId, testListingId, sellerPersonId, t.shares, t.shares, t.price, t.shares * t.price, now, now);
    db.prepare(
      `INSERT INTO trade_executions (trade_id, listing_id, buy_order_id, sell_order_id, buyer_person_id, seller_person_id, shares_quantity, price_per_share_usd, total_value_usd, matched_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(randomUUID(), testListingId, buyOrderId, sellOrderId, buyerPersonId, sellerPersonId, t.shares, t.price, t.shares * t.price, matchedAt);
  }

  // Insert open buy orders (bids) at 100, 99, 98
  for (const price of [100, 99, 98]) {
    db.prepare(
      `INSERT INTO share_orders (order_id, listing_id, person_id, order_type, order_status, shares_quantity, shares_filled, shares_remaining, price_per_share_usd, total_value_usd, created_at, updated_at) VALUES (?, ?, ?, 'buy', 'open', 50, 0, 50, ?, ?, ?, ?)`,
    ).run(randomUUID(), testListingId, buyerPersonId, price, 50 * price, now, now);
  }

  // Insert open sell orders (asks) at 105, 106, 107
  for (const price of [105, 106, 107]) {
    db.prepare(
      `INSERT INTO share_orders (order_id, listing_id, person_id, order_type, order_status, shares_quantity, shares_filled, shares_remaining, price_per_share_usd, total_value_usd, created_at, updated_at) VALUES (?, ?, ?, 'sell', 'open', 30, 0, 30, ?, ?, ?, ?)`,
    ).run(randomUUID(), testListingId, sellerPersonId, price, 30 * price, now, now);
  }

  // Instantiate services
  ohlc = new OHLCAggregationService(db, silent);
  stats = new MarketStatisticsService(db, silent);
  obs = new OrderBookSnapshotService(db, silent);
});

after(() => {
  if (db) db.close();
});

// ── OHLC Aggregation ──────────────────────────────────────────────────────────
describe('OHLCAggregationService', () => {
  it('1. aggregateCandles creates candle from trades', () => {
    const count = ohlc.aggregateCandles(testListingId, '1day');
    assert.ok(count >= 1, 'should create at least 1 candle');
    const candles = db.prepare('SELECT * FROM share_price_history WHERE listing_id = ? AND period_type = ?').all(testListingId, '1day');
    assert.ok(candles.length >= 1);
    const c = candles[0] as any;
    assert.ok(c.open_price > 0);
    assert.ok(c.high_price >= c.low_price);
    assert.ok(c.close_price > 0);
    assert.ok(c.volume_shares > 0);
    assert.ok(c.trade_count > 0);
  });

  it('2. getCandles returns ordered candle data', () => {
    const candles = ohlc.getCandles(testListingId, '1day');
    assert.ok(candles.length >= 1);
    const c = candles[0] as any;
    assert.equal(c.listing_id, testListingId);
    assert.equal(c.period_type, '1day');
    assert.ok(c.timestamp);
  });

  it('3. getLatestPrice returns last trade price', () => {
    const price = ohlc.getLatestPrice(testListingId);
    assert.ok(price !== null);
    assert.ok(price! > 0);
    // Last trade was at price 103 (timeOffset -60, most recent)
    assert.equal(price, 103);
  });

  it('4. get24hChange computes change + volume', () => {
    const change = ohlc.get24hChange(testListingId);
    assert.ok(change.currentPrice !== null);
    assert.equal(change.currentPrice, 103);
    assert.ok(typeof change.changeUsd === 'number');
    assert.ok(typeof change.changePct === 'number');
    assert.ok(change.volume24h > 0);
    // All trades are within 24h, so volume should be sum of all shares (10+5+8+12+6 = 41)
    assert.equal(change.volume24h, 41);
  });
});

// ── Market Statistics ─────────────────────────────────────────────────────────
describe('MarketStatisticsService', () => {
  it('5. computeStatistics creates stat record', () => {
    const stat = stats.computeStatistics(testListingId, 'daily');
    assert.ok(stat);
    assert.equal(stat.listing_id, testListingId);
    assert.equal(stat.period_type, 'daily');
    assert.ok(stat.trade_count >= 5, 'should have at least 5 trades');
    assert.ok(stat.total_volume_shares >= 41);
    assert.ok(stat.total_volume_usd > 0);
    assert.ok(stat.avg_price > 0);
    assert.ok(stat.min_price <= stat.max_price);
    assert.ok(stat.unique_buyers >= 1);
    assert.ok(stat.unique_sellers >= 1);
  });

  it('6. getStatistics returns computed stats', () => {
    const results = stats.getStatistics(testListingId, 'daily');
    assert.ok(results.length >= 1);
    const s = results[0] as any;
    assert.equal(s.listing_id, testListingId);
    assert.equal(s.period_type, 'daily');
    assert.ok(s.period_start);
    assert.ok(s.period_end);
  });

  it('7. getMarketOverview returns global summary', () => {
    const overview = stats.getMarketOverview();
    assert.ok(overview.totalListings >= 1);
    assert.ok(overview.activeListings >= 1);
    assert.ok(overview.totalVolume24h >= 41);
    assert.ok(overview.totalTrades24h >= 5);
    assert.ok(overview.activeTraders24h >= 1);
  });

  it('8. getTopMovers returns price movers', () => {
    // computeStatistics already inserted a daily stat, so getTopMovers should find it
    const movers = stats.getTopMovers(10);
    assert.ok(Array.isArray(movers));
    // May have results from the compute above
    if (movers.length > 0) {
      assert.ok((movers[0] as any).listing_id);
      assert.ok(typeof (movers[0] as any).price_change_pct === 'number');
    }
  });
});

// ── Order Book Snapshots ──────────────────────────────────────────────────────
describe('OrderBookSnapshotService', () => {
  it('9. takeSnapshot captures bid/ask depth', () => {
    const snapshot = obs.takeSnapshot(testListingId);
    assert.ok(snapshot);
    assert.equal(snapshot.listing_id, testListingId);
    assert.ok(snapshot.snapshot_at);
    // Best bid should be 100 (highest buy order)
    assert.equal(snapshot.best_bid_price, 100);
    // Best ask should be 105 (lowest sell order)
    assert.equal(snapshot.best_ask_price, 105);
    // Spread = 105 - 100 = 5
    assert.equal(snapshot.spread_usd, 5);
    // Mid price = (100 + 105) / 2 = 102.5
    assert.equal(snapshot.mid_price, 102.5);
    // Bid depth: 3 orders x 50 shares each = 150
    assert.equal(snapshot.bid_depth_shares, 150);
    assert.equal(snapshot.bid_order_count, 3);
    // Ask depth: 3 orders x 30 shares each = 90
    assert.equal(snapshot.ask_depth_shares, 90);
    assert.equal(snapshot.ask_order_count, 3);
  });

  it('10. getCurrentDepth returns live bids + asks', () => {
    const depth = obs.getCurrentDepth(testListingId);
    assert.ok(Array.isArray(depth.bids));
    assert.ok(Array.isArray(depth.asks));
    assert.equal(depth.bids.length, 3); // 3 bid levels
    assert.equal(depth.asks.length, 3); // 3 ask levels
    // Bids descending: 100, 99, 98
    assert.equal((depth.bids[0] as any).price, 100);
    assert.equal((depth.bids[1] as any).price, 99);
    assert.equal((depth.bids[2] as any).price, 98);
    // Asks ascending: 105, 106, 107
    assert.equal((depth.asks[0] as any).price, 105);
    assert.equal((depth.asks[1] as any).price, 106);
    assert.equal((depth.asks[2] as any).price, 107);
    // Spread = 105 - 100 = 5
    assert.equal(depth.spread, 5);
    assert.equal(depth.midPrice, 102.5);
  });

  it('11. runSnapshotCycle snapshots all listings', () => {
    const count = obs.runSnapshotCycle();
    assert.ok(count >= 1, 'should snapshot at least 1 listing');
    // Verify snapshot was created
    const snapshots = db.prepare('SELECT * FROM order_book_snapshots WHERE listing_id = ?').all(testListingId);
    assert.ok(snapshots.length >= 2); // 1 from test 9 + 1 from cycle
  });

  it('12. getSnapshots returns history', () => {
    const snapshots = obs.getSnapshots(testListingId);
    assert.ok(snapshots.length >= 2);
    // Should be ordered by snapshot_at DESC
    const s = snapshots[0] as any;
    assert.equal(s.listing_id, testListingId);
    assert.ok(s.snapshot_at);
    assert.ok(s.best_bid_price > 0);
    assert.ok(s.best_ask_price > 0);
  });
});
