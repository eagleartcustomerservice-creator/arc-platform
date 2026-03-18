/**
 * Payout Monitoring Route Tests
 *
 * Covers: health, failed, reconciliation, velocity, escrowed, eligibility,
 * financial health, anomalies, summary
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import payoutMonitoringRoutes from '../../dist-app/routes/payoutMonitoring.js';

describe('Payout Monitoring Routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    await app.register(payoutMonitoringRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ─── GET /ops/payouts/health ──────────────────────────────────

  it('GET /ops/payouts/health returns payout health metrics', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/payouts/health' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.health);
    assert.ok(['healthy', 'unhealthy'].includes(body.data.status));
    assert.ok(typeof body.data.health.failure_rate_percent === 'number');
  });

  // ─── GET /ops/payouts/failed ──────────────────────────────────

  it('GET /ops/payouts/failed returns failed payouts list', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/payouts/failed' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.failed_payouts));
    assert.ok(typeof body.data.count === 'number');
    assert.ok(typeof body.data.requires_attention === 'boolean');
  });

  it('GET /ops/payouts/failed accepts max_retries param', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/payouts/failed?max_retries=5' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().ok, true);
  });

  // ─── GET /ops/ledger/reconciliation ───────────────────────────

  it('GET /ops/ledger/reconciliation returns balance status', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/ledger/reconciliation' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.reconciliation);
    assert.ok(['balanced', 'imbalanced'].includes(body.data.status));
  });

  // ─── GET /ops/payouts/velocity ────────────────────────────────

  it('GET /ops/payouts/velocity returns daily velocity', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/payouts/velocity' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.velocity));
    assert.ok(typeof body.data.days === 'number');
  });

  // ─── GET /ops/payouts/escrowed ────────────────────────────────

  it('GET /ops/payouts/escrowed returns escrowed funds', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/payouts/escrowed' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.escrowed_funds));
    assert.ok(typeof body.data.total_escrowed_usd === 'number');
    assert.ok(typeof body.data.artist_count === 'number');
  });

  // ─── GET /ops/payouts/eligibility ─────────────────────────────

  it('GET /ops/payouts/eligibility returns eligibility data', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/payouts/eligibility' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.eligibility));
    assert.ok(body.data.summary);
    assert.ok(typeof body.data.summary.total_artists === 'number');
    assert.ok(typeof body.data.summary.eligible_artists === 'number');
  });

  it('GET /ops/payouts/eligibility accepts threshold param', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/payouts/eligibility?minimum_threshold=50' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.data.summary.minimum_threshold_usd, 50);
  });

  // ─── GET /ops/financial/health ────────────────────────────────

  it('GET /ops/financial/health returns financial health summary', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/financial/health' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.summary);
    assert.ok(['healthy', 'degraded'].includes(body.data.overall_status));
  });

  // ─── GET /ops/payouts/anomalies ───────────────────────────────

  it('GET /ops/payouts/anomalies returns anomaly alerts', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/payouts/anomalies' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.anomalies));
    assert.ok(typeof body.data.summary.total_anomalies === 'number');
    assert.ok(typeof body.data.summary.has_critical === 'boolean');
  });

  // ─── GET /ops/payouts/summary ─────────────────────────────────

  it('GET /ops/payouts/summary returns dashboard summary', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/payouts/summary' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.summary);
    assert.ok(typeof body.data.summary.pending_payouts === 'number');
    assert.ok(typeof body.data.summary.ledger_balanced === 'boolean');
    assert.ok(['healthy', 'warning', 'critical'].includes(body.data.status));
  });
});
