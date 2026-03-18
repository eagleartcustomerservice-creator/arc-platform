import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { TaxLotService } from '../../../dist-app/src/services/exchange/taxLotService.js';
import { FeeTierService } from '../../../dist-app/src/services/exchange/feeTierService.js';
import { DividendSchedulingService } from '../../../dist-app/src/services/exchange/dividendSchedulingService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let testListingId: string;
let testPersonId: string;
let testPersonId2: string;
let taxLotService: InstanceType<typeof TaxLotService>;
let feeTierService: InstanceType<typeof FeeTierService>;
let dividendService: InstanceType<typeof DividendSchedulingService>;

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
    `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Test Trader', ?, ?)`,
  ).run(testPersonId, now, now);
  db.prepare(
    `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'collector', 'Test Buyer', ?, ?)`,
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

  // Create share orders for trade_executions FK
  const buyOrderId = randomUUID();
  const sellOrderId = randomUUID();
  db.prepare(
    `INSERT INTO share_orders (order_id, listing_id, person_id, order_type, order_status, shares_quantity, shares_remaining, price_per_share_usd, total_value_usd, created_at, updated_at) VALUES (?, ?, ?, 'buy', 'filled', 100, 0, 110.00, 11000.00, ?, ?)`,
  ).run(buyOrderId, testListingId, testPersonId2, now, now);
  db.prepare(
    `INSERT INTO share_orders (order_id, listing_id, person_id, order_type, order_status, shares_quantity, shares_remaining, price_per_share_usd, total_value_usd, created_at, updated_at) VALUES (?, ?, ?, 'sell', 'filled', 100, 0, 110.00, 11000.00, ?, ?)`,
  ).run(sellOrderId, testListingId, testPersonId, now, now);

  // Create a trade execution for cost basis / fee tier volume tests
  const tradeId = randomUUID();
  db.prepare(
    `INSERT INTO trade_executions (trade_id, listing_id, buy_order_id, sell_order_id, buyer_person_id, seller_person_id, shares_quantity, price_per_share_usd, total_value_usd, buyer_platform_fee_usd, seller_platform_fee_usd, total_platform_fee_usd, settlement_status, matched_at) VALUES (?, ?, ?, ?, ?, ?, 100, 110.00, 11000.00, 25.00, 25.00, 50.00, 'completed', ?)`,
  ).run(tradeId, testListingId, buyOrderId, sellOrderId, testPersonId2, testPersonId, now);

  // Instantiate services
  taxLotService = new TaxLotService(db, silent);
  feeTierService = new FeeTierService(db, silent);
  dividendService = new DividendSchedulingService(db, silent);
});

after(() => {
  if (db) db.close();
});

// ── Tax Lots ──────────────────────────────────────────────────────────────────
describe('TaxLotService', () => {
  it('recordPurchase creates open lot with cost basis', () => {
    const lot = taxLotService.recordPurchase(testPersonId, testListingId, 100, 1000000); // 100 shares @ $100 each = $10,000
    assert.ok(lot);
    assert.ok(lot.lot_id);
    assert.equal(lot.person_id, testPersonId);
    assert.equal(lot.listing_id, testListingId);
    assert.equal(lot.shares, 100);
    assert.equal(lot.cost_basis_cents, 1000000);
    assert.equal(lot.cost_per_share_cents, 10000); // $100 per share
    assert.equal(lot.sold_shares, 0);
    assert.equal(lot.status, 'open');
    assert.ok(lot.acquired_at);
  });

  it('recordSale FIFO closes oldest lots first + computes gain', () => {
    // Create two lots: 50 shares @ $80, then 50 shares @ $120
    const lot1 = taxLotService.recordPurchase(testPersonId2, testListingId, 50, 400000); // 50 shares @ $80 = $4,000
    const lot2 = taxLotService.recordPurchase(testPersonId2, testListingId, 50, 600000); // 50 shares @ $120 = $6,000

    // Sell 60 shares at $110 each = $6,600 proceeds
    const result = taxLotService.recordSale(testPersonId2, testListingId, 60, 660000, 'FIFO');

    assert.equal(result.lotsUsed, 2); // Used both lots
    // Lot1: sold 50 @ cost $80, proceeds $110 => gain = 50 * (11000 - 8000) = 150000
    // Lot2: sold 10 @ cost $120, proceeds $110 => gain = 10 * (11000 - 12000) = -10000
    // Total gain = 140000
    assert.equal(result.totalGainCents, 140000);

    // Verify lot1 is closed (all 50 sold)
    const updatedLot1 = db.prepare('SELECT * FROM exchange_tax_lots WHERE lot_id = ?').get(lot1.lot_id) as any;
    assert.equal(updatedLot1.status, 'closed');
    assert.equal(updatedLot1.sold_shares, 50);

    // Verify lot2 is partially_sold (10 of 50 sold)
    const updatedLot2 = db.prepare('SELECT * FROM exchange_tax_lots WHERE lot_id = ?').get(lot2.lot_id) as any;
    assert.equal(updatedLot2.status, 'partially_sold');
    assert.equal(updatedLot2.sold_shares, 10);
  });

  it('getCostBasis returns total + unrealized', () => {
    // testPersonId has 100 shares @ $100 from test 1
    const basis = taxLotService.getCostBasis(testPersonId, testListingId);
    assert.equal(basis.totalShares, 100);
    assert.equal(basis.totalCostCents, 1000000); // 100 * 10000
    assert.equal(basis.avgCostPerShareCents, 10000);
    // There's a trade execution at $110, so unrealized = 100 * 11000 - 1000000 = 100000
    assert.equal(basis.unrealizedGainCents, 100000);
  });

  it('getTaxReport returns realized gains for year', () => {
    const currentYear = new Date().getFullYear();
    const report = taxLotService.getTaxReport(testPersonId2, currentYear);
    assert.equal(report.year, currentYear);
    // lot1 from test 2 was closed this year
    assert.ok(report.lotsClosedCount >= 1);
    assert.ok(report.totalRealizedGainCents !== 0);
    assert.ok(Array.isArray(report.transactions));
    assert.ok(report.transactions.length >= 1);
  });
});

// ── Fee Tiers ─────────────────────────────────────────────────────────────────
describe('FeeTierService', () => {
  it('getApplicableTier returns standard for zero volume', () => {
    const noVolumePerson = randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'collector', 'No Volume', ?, ?)`,
    ).run(noVolumePerson, now, now);

    const tier = feeTierService.getApplicableTier(noVolumePerson);
    assert.ok(tier);
    assert.equal(tier.tier_name, 'Standard');
    assert.equal(tier.maker_fee_bps, 250);
    assert.equal(tier.taker_fee_bps, 250);
    assert.equal(tier.trader_volume_30d, 0);
  });

  it('calculateFees uses maker rate for makers', () => {
    const noVolumePerson = randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'collector', 'Maker Test', ?, ?)`,
    ).run(noVolumePerson, now, now);

    const result = feeTierService.calculateFees(noVolumePerson, 100000, true); // $1000 order, maker
    assert.equal(result.feeBps, 250); // Standard tier
    assert.equal(result.feeCents, 2500); // 250 bps of $1000 = $25
    assert.equal(result.tierName, 'Standard');
  });

  it('calculateFees uses taker rate for takers', () => {
    const noVolumePerson = randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'collector', 'Taker Test', ?, ?)`,
    ).run(noVolumePerson, now, now);

    const result = feeTierService.calculateFees(noVolumePerson, 100000, false); // $1000 order, taker
    assert.equal(result.feeBps, 250); // Standard tier taker
    assert.equal(result.feeCents, 2500);
    assert.equal(result.tierName, 'Standard');
  });

  it('seed data: 4 fee tiers exist', () => {
    const tiers = feeTierService.getTiers();
    assert.equal(tiers.length, 4);

    const names = tiers.map((t: any) => t.tier_name);
    assert.ok(names.includes('Standard'));
    assert.ok(names.includes('Active Trader'));
    assert.ok(names.includes('Professional'));
    assert.ok(names.includes('Market Maker'));

    // Verify ordering by min_volume_30d_usd
    assert.equal(tiers[0].tier_name, 'Standard');
    assert.equal(tiers[0].min_volume_30d_usd, 0);
    assert.equal(tiers[3].tier_name, 'Market Maker');
    assert.equal(tiers[3].min_volume_30d_usd, 500000);

    // Verify Market Maker has lowest fees
    const mm = tiers.find((t: any) => t.tier_name === 'Market Maker');
    assert.equal(mm.maker_fee_bps, 50);
    assert.equal(mm.taker_fee_bps, 100);
  });
});

// ── Dividend Scheduling ───────────────────────────────────────────────────────
describe('DividendSchedulingService', () => {
  let scheduleId: string;

  it('createSchedule sets next distribution date', () => {
    const schedule = dividendService.createSchedule(testListingId, 'quarterly', 'revenue_share', false);
    assert.ok(schedule);
    assert.ok(schedule.schedule_id);
    scheduleId = schedule.schedule_id;
    assert.equal(schedule.listing_id, testListingId);
    assert.equal(schedule.frequency, 'quarterly');
    assert.equal(schedule.distribution_type, 'revenue_share');
    assert.equal(schedule.status, 'active');
    assert.equal(schedule.auto_distribute, 0);
    assert.ok(schedule.next_distribution_date);

    // Next date should be ~90 days from now
    const nextDate = new Date(schedule.next_distribution_date);
    const now = new Date();
    const diffDays = Math.round((nextDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
    assert.ok(diffDays >= 89 && diffDays <= 91, `Expected ~90 days, got ${diffDays}`);
  });

  it('checkDueDistributions finds past-due schedules', () => {
    // Create a schedule with a past distribution date
    const pastListingId = randomUUID();
    const pastId = randomUUID();
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO exchange_dividend_schedule (schedule_id, listing_id, frequency, distribution_type, next_distribution_date, auto_distribute, status, created_at, updated_at)
      VALUES (?, ?, 'monthly', 'revenue_share', ?, 0, 'active', ?, ?)
    `).run(pastId, pastListingId, yesterday, now, now);

    const due = dividendService.checkDueDistributions();
    assert.ok(Array.isArray(due));
    const found = due.find((d: any) => d.schedule_id === pastId);
    assert.ok(found, 'Past-due schedule should appear in due distributions');
    assert.equal(found.listing_id, pastListingId);
  });

  it('markDistributed advances to next date (or completes one_time)', () => {
    // Create a one_time schedule
    const oneTimeSchedule = dividendService.createSchedule(testListingId, 'one_time', 'special_dividend', false);
    const updated = dividendService.markDistributed(oneTimeSchedule.schedule_id);
    assert.ok(updated);
    assert.equal(updated.status, 'completed');
    assert.ok(updated.last_distributed_at);
    assert.equal(updated.next_distribution_date, null);

    // Create a monthly schedule, backdate its next_distribution_date, then mark distributed — should advance
    const monthlySchedule = dividendService.createSchedule(testListingId, 'monthly', 'revenue_share', true);
    // Backdate the next_distribution_date to yesterday so markDistributed clearly advances it
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    db.prepare('UPDATE exchange_dividend_schedule SET next_distribution_date = ? WHERE schedule_id = ?')
      .run(yesterday, monthlySchedule.schedule_id);

    const advanced = dividendService.markDistributed(monthlySchedule.schedule_id);
    assert.equal(advanced.status, 'active');
    assert.ok(advanced.last_distributed_at);
    assert.ok(advanced.next_distribution_date);
    // New next date should be ~30 days from now, well after yesterday
    assert.ok(advanced.next_distribution_date > yesterday, 'Next distribution date should advance past the old date');
  });

  it('pauseSchedule / resumeSchedule toggles status', () => {
    // Use the scheduleId from createSchedule test
    const paused = dividendService.pauseSchedule(scheduleId);
    assert.equal(paused.status, 'paused');

    const resumed = dividendService.resumeSchedule(scheduleId);
    assert.equal(resumed.status, 'active');
  });
});
