import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { SettlementMonitorService } from '../../../dist-app/src/services/exchange/settlementMonitorService.js';
import { RegulatoryReportService } from '../../../dist-app/src/services/exchange/regulatoryReportService.js';
import { ExchangeAuditService } from '../../../dist-app/src/services/exchange/exchangeAuditService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let testListingId: string;
let testPersonId: string;
let testPersonId2: string;
let testTradeId: string;
let testTradeId2: string;
let settlementSvc: InstanceType<typeof SettlementMonitorService>;
let reportSvc: InstanceType<typeof RegulatoryReportService>;
let auditSvc: InstanceType<typeof ExchangeAuditService>;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  testListingId = randomUUID();
  testPersonId = randomUUID();
  testPersonId2 = randomUUID();
  testTradeId = randomUUID();
  testTradeId2 = randomUUID();
  const now = new Date().toISOString();

  // Create people records
  db.prepare(
    `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Trader One', ?, ?)`,
  ).run(testPersonId, now, now);
  db.prepare(
    `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'collector', 'Trader Two', ?, ?)`,
  ).run(testPersonId2, now, now);

  // Create era + master asset + fractional listing
  const eraId = randomUUID();
  db.prepare(`INSERT INTO eras (era_id, status) VALUES (?, 'active')`).run(eraId);
  const masterId = randomUUID();
  db.prepare(
    `INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES (?, 'Test Art', ?, ?, 'activated', 'active_circulation', 'hash123', ?, ?)`,
  ).run(masterId, testPersonId, eraId, now, now);
  db.prepare(
    `INSERT INTO fractional_listings (listing_id, master_id, total_shares, sold_shares, price_per_share_usd, artist_person_id, status, listing_title, created_at, updated_at) VALUES (?, ?, 10000, 2000, 50.00, ?, 'active', 'Test Listing', ?, ?)`,
  ).run(testListingId, masterId, testPersonId, now, now);

  // Create trade_executions for reporting
  const today = new Date().toISOString().slice(0, 10);
  const matchTime1 = `${today}T10:00:00Z`;
  const matchTime2 = `${today}T14:30:00Z`;
  const buyOrderId1 = randomUUID();
  const sellOrderId1 = randomUUID();
  const buyOrderId2 = randomUUID();
  const sellOrderId2 = randomUUID();

  db.prepare(`
    INSERT INTO trade_executions (trade_id, listing_id, buy_order_id, sell_order_id, buyer_person_id, seller_person_id,
      shares_quantity, price_per_share_usd, total_value_usd, buyer_platform_fee_usd, seller_platform_fee_usd,
      total_platform_fee_usd, settlement_status, matched_at)
    VALUES (?, ?, ?, ?, ?, ?, 100, 50.00, 5000.00, 25.00, 25.00, 50.00, 'completed', ?)
  `).run(testTradeId, testListingId, buyOrderId1, sellOrderId1, testPersonId2, testPersonId, matchTime1);

  db.prepare(`
    INSERT INTO trade_executions (trade_id, listing_id, buy_order_id, sell_order_id, buyer_person_id, seller_person_id,
      shares_quantity, price_per_share_usd, total_value_usd, buyer_platform_fee_usd, seller_platform_fee_usd,
      total_platform_fee_usd, settlement_status, matched_at)
    VALUES (?, ?, ?, ?, ?, ?, 200, 55.00, 11000.00, 55.00, 55.00, 110.00, 'completed', ?)
  `).run(testTradeId2, testListingId, buyOrderId2, sellOrderId2, testPersonId, testPersonId2, matchTime2);

  // Instantiate services
  settlementSvc = new SettlementMonitorService(db, silent);
  reportSvc = new RegulatoryReportService(db, silent);
  auditSvc = new ExchangeAuditService(db, silent);
});

after(() => {
  if (db) db.close();
});

// ── Settlement Monitor ──────────────────────────────────────────────────────────
describe('SettlementMonitorService', () => {
  it('monitorTrade creates pending record', () => {
    const monitor = settlementSvc.monitorTrade(testTradeId, testListingId, 5);
    assert.ok(monitor);
    assert.ok(monitor.monitor_id);
    assert.equal(monitor.trade_id, testTradeId);
    assert.equal(monitor.listing_id, testListingId);
    assert.equal(monitor.status, 'pending');
    assert.equal(monitor.alert_sent, 0);
    assert.ok(monitor.expected_settlement);
    assert.ok(monitor.created_at);
  });

  it('resolveSettlement marks completed with actual time', () => {
    const resolved = settlementSvc.resolveSettlement(testTradeId, 'completed');
    assert.ok(resolved);
    assert.equal(resolved.status, 'completed');
    assert.ok(resolved.actual_settlement);
  });

  it('checkStuckSettlements flags overdue trades', () => {
    // Create a settlement that is overdue — expected_settlement far in the past
    const stuckTradeId = randomUUID();
    const monitorId = randomUUID();
    const pastExpected = new Date(Date.now() - 120 * 60 * 1000).toISOString(); // 2 hours ago
    const pastCreated = new Date(Date.now() - 130 * 60 * 1000).toISOString();
    db.prepare(`
      INSERT INTO exchange_settlement_monitor (monitor_id, trade_id, listing_id, expected_settlement, status, alert_sent, created_at)
      VALUES (?, ?, ?, ?, 'pending', 0, ?)
    `).run(monitorId, stuckTradeId, testListingId, pastExpected, pastCreated);

    const stuck = settlementSvc.checkStuckSettlements(30);
    assert.ok(stuck.length >= 1);
    const found = stuck.find((s: any) => s.trade_id === stuckTradeId);
    assert.ok(found, 'Should find the stuck trade');

    // Verify it was updated to stuck
    const updated = db.prepare('SELECT * FROM exchange_settlement_monitor WHERE monitor_id = ?').get(monitorId) as any;
    assert.equal(updated.status, 'stuck');
    assert.equal(updated.alert_sent, 1);

    // Verify risk event was logged
    const events = db.prepare(
      `SELECT * FROM exchange_risk_events WHERE listing_id = ? AND description LIKE ?`,
    ).all(testListingId, `%${stuckTradeId}%`);
    assert.ok(events.length >= 1);
  });

  it('getSettlementHealth returns counts', () => {
    const health = settlementSvc.getSettlementHealth();
    assert.ok(typeof health.pending === 'number');
    assert.ok(typeof health.completed === 'number');
    assert.ok(typeof health.failed === 'number');
    assert.ok(typeof health.stuck === 'number');
    assert.ok(typeof health.avgSettlementMs === 'number');
    // We have at least 1 completed and 1 stuck from prior tests
    assert.ok(health.completed >= 1);
    assert.ok(health.stuck >= 1);
  });
});

// ── Regulatory Reports ──────────────────────────────────────────────────────────
describe('RegulatoryReportService', () => {
  it('generateDailyTradeReport creates report with trades', () => {
    const today = new Date().toISOString().slice(0, 10);
    const report = reportSvc.generateDailyTradeReport(today);
    assert.ok(report);
    assert.equal(report.report_date, today);
    assert.equal(report.trade_count, 2);
    assert.equal(report.total_volume_usd, 16000);
    assert.equal(report.total_shares_traded, 300);
    assert.ok(report.unique_buyers >= 1);
    assert.ok(report.unique_sellers >= 1);
  });

  it('daily report includes trade details', () => {
    const today = new Date().toISOString().slice(0, 10);
    const report = reportSvc.generateDailyTradeReport(today, testListingId);
    assert.ok(report.trades.length >= 2);
    const t = report.trades[0];
    assert.ok(t.trade_id);
    assert.ok(t.listing_id);
    assert.ok(t.buyer);
    assert.ok(t.seller);
    assert.ok(t.shares > 0);
    assert.ok(t.price > 0);
    assert.ok(t.value > 0);
    assert.ok(t.matched_at);
    assert.ok(t.settlement);
  });

  it('generateMonthlySummary computes aggregates', () => {
    const now = new Date();
    const report = reportSvc.generateMonthlySummary(now.getFullYear(), now.getMonth() + 1);
    assert.ok(report);
    assert.equal(report.year, now.getFullYear());
    assert.equal(report.month, now.getMonth() + 1);
    assert.ok(report.trade_count >= 2);
    assert.ok(report.total_volume_usd >= 16000);
    assert.ok(report.unique_buyers >= 1);
    assert.ok(report.unique_sellers >= 1);
    assert.ok(report.avg_price > 0);
    assert.ok(report.price_range.min > 0);
    assert.ok(report.price_range.max >= report.price_range.min);
    assert.equal(typeof report.suspicious_activities, 'number');
  });

  it('getReports returns stored reports', () => {
    const all = reportSvc.getReports();
    assert.ok(all.length >= 2); // daily + monthly from prior tests
    const daily = reportSvc.getReports('daily_trade');
    assert.ok(daily.length >= 1);
    assert.equal(daily[0].report_type, 'daily_trade');
    assert.ok(daily[0].report_json);
    assert.ok(daily[0].trade_count >= 0);
  });
});

// ── Audit Trail ─────────────────────────────────────────────────────────────────
describe('ExchangeAuditService', () => {
  it('logAction creates immutable record', () => {
    const record = auditSvc.logAction('order_placed', 'order', testTradeId, testPersonId, { shares: 100, price: 50 });
    assert.ok(record);
    assert.ok(record.audit_id);
    assert.equal(record.action_type, 'order_placed');
    assert.equal(record.entity_type, 'order');
    assert.equal(record.entity_id, testTradeId);
    assert.equal(record.person_id, testPersonId);
    assert.ok(record.details_json);
    const details = JSON.parse(record.details_json);
    assert.equal(details.shares, 100);
    assert.equal(details.price, 50);
    assert.ok(record.created_at);
  });

  it('getAuditTrail by entity returns actions', () => {
    // Log more actions for same entity
    auditSvc.logAction('trade_executed', 'trade', testTradeId, testPersonId, { value: 5000 });
    auditSvc.logAction('settlement_completed', 'trade', testTradeId, testPersonId);

    const trail = auditSvc.getAuditTrail(testTradeId);
    assert.ok(trail.length >= 3);
    // All should reference our entity
    for (const entry of trail) {
      assert.equal(entry.entity_id, testTradeId);
    }
    // Should be DESC order
    for (let i = 1; i < trail.length; i++) {
      assert.ok(trail[i - 1].created_at >= trail[i].created_at);
    }
  });

  it('getPersonActions returns person history', () => {
    // Log an action for person2
    auditSvc.logAction('order_placed', 'order', randomUUID(), testPersonId2, { shares: 200 });

    const actions = auditSvc.getPersonActions(testPersonId);
    assert.ok(actions.length >= 3);
    for (const a of actions) {
      assert.equal(a.person_id, testPersonId);
    }

    const actions2 = auditSvc.getPersonActions(testPersonId2);
    assert.ok(actions2.length >= 1);
    assert.equal(actions2[0].person_id, testPersonId2);
  });

  it('getAuditStats returns type counts', () => {
    const stats = auditSvc.getAuditStats();
    assert.ok(typeof stats === 'object');
    assert.ok(stats['order_placed'] >= 2);
    assert.ok(stats['trade_executed'] >= 1);
    assert.ok(stats['settlement_completed'] >= 1);
  });
});
