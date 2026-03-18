/**
 * Reporting Service — Tests
 *  1. generateReport returns all metric sections
 *  2. production metrics returns valid counts
 *  3. financial metrics returns cost/revenue/profit
 *  4. saveReport persists to DB
 *  5. getReportHistory returns reports
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { ReportingService } from '../../dist-app/src/services/reportingService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let service: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  service = new ReportingService(db, silent);
});

after(() => { db?.close(); });

describe('ReportingService', () => {
  it('1. generateReport returns all metric sections', () => {
    const report = service.generateReport('daily');
    assert.ok(report.reportId);
    assert.ok(report.production);
    assert.ok(report.financial);
    assert.ok(report.quality);
    assert.ok(report.inventory);
    assert.ok(report.market);
  });

  it('2. production metrics returns valid counts', () => {
    const metrics = service.getProductionMetrics('2000-01-01');
    assert.ok(typeof metrics.totalJobs === 'number');
    assert.ok(typeof metrics.passRate === 'number');
  });

  it('3. financial metrics returns cost/revenue/profit', () => {
    const metrics = service.getFinancialMetrics('2000-01-01');
    assert.ok(typeof metrics.totalCostCents === 'number');
    assert.ok(typeof metrics.totalRevenueCents === 'number');
    assert.equal(metrics.totalProfitCents, metrics.totalRevenueCents - metrics.totalCostCents);
  });

  it('4. saveReport persists to DB', () => {
    service.generateReport('weekly');
    const count = db.prepare('SELECT COUNT(*) as c FROM efos_reports').get().c;
    assert.ok(count >= 2); // daily + weekly from tests
  });

  it('5. getReportHistory returns reports', () => {
    const history = service.getReportHistory();
    assert.ok(Array.isArray(history));
    assert.ok(history.length >= 1);
    assert.ok(history[0].report_json);
  });
});
