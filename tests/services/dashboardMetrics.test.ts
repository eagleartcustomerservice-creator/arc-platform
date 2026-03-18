import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import DashboardMetricsService from '../../dist-app/services/dashboardMetrics.js';

describe('DashboardMetricsService', () => {
  let db: any;
  let service: DashboardMetricsService;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    service = new DashboardMetricsService(db);
  });

  it('should return dashboard overview with all required sections', () => {
    const overview = service.getDashboardOverview();
    assert.ok(overview, 'overview should be defined');
    assert.ok(overview.system_health, 'system_health section must exist');
    assert.ok(overview.business_metrics, 'business_metrics section must exist');
    assert.ok(overview.financial_health, 'financial_health section must exist');
    assert.ok(overview.error_summary, 'error_summary section must exist');
    assert.ok(Array.isArray(overview.alerts), 'alerts must be an array');
  });

  it('should return system health with healthy status on fresh DB', () => {
    const health = service.getSystemHealth();
    assert.ok(health, 'health should be defined');
    assert.equal(health.overall_status, 'healthy');
    assert.ok(health.components, 'components must exist');
    assert.ok('database' in health.components, 'components must include database');
    assert.ok('ledger' in health.components, 'components must include ledger');
    assert.ok('payouts' in health.components, 'components must include payouts');
    assert.ok('errors' in health.components, 'components must include errors');
    assert.equal(typeof health.active_alerts, 'number');
    assert.ok(health.active_alerts >= 0, 'active_alerts must be >= 0');
    assert.equal(typeof health.uptime_hours, 'number');
    assert.ok(health.uptime_hours >= 0, 'uptime_hours must be >= 0');
  });

  it('should return component metrics array', () => {
    const components = service.getComponentMetrics();
    assert.ok(Array.isArray(components), 'must return an array');
    assert.ok(components.length >= 1, 'must have at least 1 component');

    for (const c of components) {
      assert.equal(typeof c.component, 'string', 'component must be a string');
      assert.equal(typeof c.status, 'string', 'status must be a string');
      assert.ok(c.metrics, 'metrics must exist');
      assert.equal(typeof c.metrics.uptime_percent, 'number');
      assert.ok(c.metrics.avg_response_ms === null || typeof c.metrics.avg_response_ms === 'number',
        'avg_response_ms must be null or a number');
      assert.equal(typeof c.metrics.error_rate_percent, 'number');
      assert.equal(typeof c.metrics.requests_last_hour, 'number');
      assert.equal(typeof c.last_check, 'string', 'last_check must be a string');
    }
  });

  it('should return time series metrics', () => {
    const ts = service.getTimeSeriesMetrics(4);
    assert.ok(ts, 'time series must be defined');
    assert.ok(Array.isArray(ts.timestamps), 'timestamps must be an array');
    assert.equal(ts.timestamps.length, 4, 'timestamps length must equal hours param');
    assert.ok(Array.isArray(ts.gmv), 'gmv must be an array');
    assert.equal(ts.gmv.length, 4);
    assert.ok(Array.isArray(ts.orders), 'orders must be an array');
    assert.equal(ts.orders.length, 4);
    assert.ok(Array.isArray(ts.errors), 'errors must be an array');
    assert.equal(ts.errors.length, 4);
    assert.ok(Array.isArray(ts.payout_volume), 'payout_volume must be an array');
    assert.equal(ts.payout_volume.length, 4);
  });

  it('should return business metrics with expected shape', () => {
    const overview = service.getDashboardOverview();
    const bm = overview.business_metrics;
    assert.ok(bm, 'business_metrics must exist');
    assert.equal(typeof bm.gmv_today_usd, 'number');
    assert.equal(typeof bm.gmv_week_usd, 'number');
    assert.equal(typeof bm.orders_today, 'number');
    assert.equal(typeof bm.active_listings, 'number');
    assert.equal(typeof bm.conversion_rate_percent, 'number');
  });

  it('should return error summary with expected shape', () => {
    const overview = service.getDashboardOverview();
    const es = overview.error_summary;
    assert.ok(es, 'error_summary must exist');
    assert.equal(typeof es.errors_last_hour, 'number');
    assert.equal(typeof es.errors_last_24h, 'number');
    assert.equal(typeof es.unresolved_errors, 'number');
    assert.ok(
      ['increasing', 'stable', 'decreasing'].includes(es.error_rate_trend),
      `error_rate_trend must be one of increasing, stable, decreasing but got "${es.error_rate_trend}"`
    );
  });
});
