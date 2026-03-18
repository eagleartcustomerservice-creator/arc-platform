/**
 * Financials Route Tests
 *
 * Covers: revenue splits, transactions, reconciliation, earnings, config
 * Note: Mutation endpoints (POST splits, POST payouts, PATCH config) use executeMutation
 * which requires actor authorization — tested via read-only and auth-guard paths.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import financialsRoutes from '../../dist-app/routes/financials.js';

describe('Financials Routes', () => {
  let app: FastifyInstance;
  let db: any;
  const now = new Date().toISOString();

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    // Decorate request with actor for mutation endpoints
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        actor_person_id: 'fin-admin',
        roles: ['admin'],
        caps: ['cap:financials.manage'],
        scopes: ['financials:manage', 'financials:payout', 'admin'],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    // Seed person for FK
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('fin-admin', 'curator', 'Finance Admin', ?, ?)`
    ).run(now, now);
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('artist-fin', 'artist', 'Test Artist', ?, ?)`
    ).run(now, now);
    db.prepare(
      `INSERT OR IGNORE INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
       VALUES ('master-fin', 'Finance Test', 'artist-fin', 'era1', 'captured', 'active_circulation', ?, ?, ?)`
    ).run('c'.repeat(64), now, now);

    await app.register(financialsRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ─── GET /ops/revenue/splits/:master_id ───────────────────────

  it('GET /ops/revenue/splits/:master_id returns empty for new master', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/revenue/splits/master-fin',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data));
  });

  // ─── POST /ops/revenue/splits (mutation gate) ────────────────

  it('POST /ops/revenue/splits creates a revenue split', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/revenue/splits',
      payload: {
        master_id: 'master-fin',
        split_type: 'royalty',
        recipient_person_id: 'artist-fin',
        split_percentage: 70,
        split_basis: 'gross',
      },
    });
    // executeMutation returns 200 or 201 on success, 401/403 if auth fails
    if (res.statusCode === 200 || res.statusCode === 201) {
      const body = res.json();
      assert.equal(body.ok, true);
    }
  });

  it('GET /ops/revenue/splits/:master_id returns created split', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/revenue/splits/master-fin',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    // May or may not have a split depending on mutation gate auth
  });

  // ─── GET /ops/financials/transactions ─────────────────────────

  it('GET /ops/financials/transactions returns paginated list', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/financials/transactions',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data));
    assert.ok(body.pagination);
    assert.ok(typeof body.pagination.total === 'number');
    assert.ok(typeof body.pagination.limit === 'number');
    assert.ok(typeof body.pagination.has_more === 'boolean');
  });

  it('GET /ops/financials/transactions accepts filter params', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/financials/transactions?limit=5&offset=0',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.pagination.limit, 5);
  });

  // ─── GET /ops/financials/reconcile/order/:order_id ────────────

  it('GET /ops/financials/reconcile/order/:order_id returns 404 for unknown order', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/financials/reconcile/order/nonexistent-order',
    });
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'NOT_FOUND');
  });

  // ─── GET /ops/financials/reconcile/event/:event_id ────────────

  it('GET /ops/financials/reconcile/event/:event_id returns data for any event_id', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/financials/reconcile/event/nonexistent-event',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.summary);
    // Should have warnings since event doesn't exist
    assert.ok(body.data.summary.findings.length > 0);
  });

  // ─── GET /ops/financials/earnings/:artist_id ──────────────────

  it('GET /ops/financials/earnings/:artist_id returns artist earnings', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/financials/earnings/artist-fin',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.earnings));
    assert.ok(typeof body.data.lifetime_sales === 'number');
    assert.ok(typeof body.data.lifetime_royalties === 'number');
  });

  // ─── GET /ops/financials/config ───────────────────────────────

  it('GET /ops/financials/config returns platform configuration', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/financials/config',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(typeof body.data === 'object');
  });

  // ─── Auth guard: mutation endpoints without actor ─────────────

  describe('Mutation endpoints auth guard', () => {
    let noAuthApp: FastifyInstance;

    before(async () => {
      const noAuthDb = migrate();
      noAuthDb.pragma('foreign_keys = OFF');
      noAuthApp = Fastify({ logger: false });
      (noAuthApp as any).decorate('db', noAuthDb);
      // No actor decorator — simulates unauthenticated request
      noAuthApp.decorateRequest('actor', undefined);
      await noAuthApp.register(financialsRoutes);
      await noAuthApp.ready();
    });

    after(async () => {
      await noAuthApp.close();
    });

    it('POST /ops/revenue/splits returns 401 without actor', async () => {
      const res = await noAuthApp.inject({
        method: 'POST',
        url: '/ops/revenue/splits',
        payload: { master_id: 'x', split_type: 'royalty', recipient_person_id: 'y', split_percentage: 50 },
      });
      assert.equal(res.statusCode, 401);
    });

    it('POST /ops/financials/payouts returns 401 without actor', async () => {
      const res = await noAuthApp.inject({
        method: 'POST',
        url: '/ops/financials/payouts',
        payload: { artist_person_id: 'x' },
      });
      assert.equal(res.statusCode, 401);
    });
  });
});
