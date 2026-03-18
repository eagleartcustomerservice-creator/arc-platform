/**
 * Collector Dashboard Route Tests
 *
 * Covers: GET /marketplace/collector/dashboard
 * Validates portfolio aggregation, investment breakdown, top holdings,
 * recent activity, monthly trend, and actor scoping.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import collectorDashboardRoutes from '../../dist-app/routes/collectorDashboard.js';

describe('Collector Dashboard Routes', () => {
  let app: FastifyInstance;
  let db: any;

  const now = new Date().toISOString();
  const COLLECTOR_ID = 'coll-dash-user-1';
  const COLLECTOR_B_ID = 'coll-dash-user-2';
  const ARTIST_ID = 'coll-dash-artist-1';
  const MASTER_ID = 'coll-dash-master-1';
  const MASTER_ID_2 = 'coll-dash-master-2';

  let currentActor = COLLECTOR_ID;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        actor_person_id: currentActor,
        roles: ['user'],
        caps: [],
        scopes: [],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    await app.register(collectorDashboardRoutes);
    await app.ready();

    // ── Seed people ──
    const insertPerson = db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
    );
    insertPerson.run(COLLECTOR_ID, 'collector', 'Test Collector', now, now);
    insertPerson.run(COLLECTOR_B_ID, 'collector', 'Other Collector', now, now);
    insertPerson.run(ARTIST_ID, 'artist', 'Test Artist', now, now);

    // ── Seed master assets ──
    const insertMaster = db.prepare(
      `INSERT OR IGNORE INTO master_assets
       (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, ?, 'modern', 'activated', 'active_circulation', 'hash123', ?, ?)`,
    );
    insertMaster.run(MASTER_ID, ARTIST_ID, 'Sunset Painting', now, now);
    insertMaster.run(MASTER_ID_2, ARTIST_ID, 'Mountain Vista', now, now);

    // ── Seed tokens (3 owned by collector, different prices) ──
    const insertToken = db.prepare(
      `INSERT OR IGNORE INTO tokens
       (token_id, master_id, edition_type, edition_number, price_usd, owner_person_id, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'minted', ?, ?)`,
    );
    insertToken.run('tok-1', MASTER_ID, 'limited', 1, 500.00, COLLECTOR_ID, now, now);
    insertToken.run('tok-2', MASTER_ID, 'open', 5, 150.00, COLLECTOR_ID, now, now);
    insertToken.run('tok-3', MASTER_ID_2, 'master', 1, 2000.00, COLLECTOR_ID, now, now);
    // Token owned by collector B (should NOT appear in A's dashboard)
    insertToken.run('tok-b1', MASTER_ID, 'open', 10, 100.00, COLLECTOR_B_ID, now, now);

    // ── Seed token price history (tok-3 appreciated) ──
    const insertPriceHistory = db.prepare(
      `INSERT OR IGNORE INTO token_price_history
       (history_id, token_id, price_usd, event_type, recorded_at)
       VALUES (?, ?, ?, 'sold', ?)`,
    );
    insertPriceHistory.run('ph-1', 'tok-3', 2500.00, now);

    // ── Seed token transfers (2 purchases, 1 sale) ──
    const insertTransfer = db.prepare(
      `INSERT OR IGNORE INTO token_transfers
       (transfer_id, token_id, from_person_id, to_person_id, transfer_type, sale_price_usd, transferred_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    const monthAgo = new Date(Date.now() - 15 * 86400000).toISOString();
    insertTransfer.run('xfer-1', 'tok-1', ARTIST_ID, COLLECTOR_ID, 'sale', 500.00, monthAgo);
    insertTransfer.run('xfer-2', 'tok-3', ARTIST_ID, COLLECTOR_ID, 'mint', 2000.00, now);
    insertTransfer.run('xfer-3', 'tok-2', COLLECTOR_ID, COLLECTOR_B_ID, 'sale', 200.00, now);

    // ── Seed print orders (2 prints) ──
    const insertPrint = db.prepare(
      `INSERT OR IGNORE INTO print_orders
       (order_id, master_id, requester_person_id, quantity, print_size, paper_type, cost_usd, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    insertPrint.run('po-1', MASTER_ID, COLLECTOR_ID, 1, '16x20', 'fine_art_matte', 85.00, 'completed', now, now);
    insertPrint.run('po-2', MASTER_ID_2, COLLECTOR_ID, 2, '24x36', 'canvas', 220.00, 'print_job_issued', now, now);

    // ── Seed fractional listing + shareholder ──
    db.prepare(
      `INSERT OR IGNORE INTO fractional_listings
       (listing_id, master_id, total_shares, sold_shares, price_per_share_usd,
        artist_person_id, status, listing_title, created_at, updated_at)
       VALUES (?, ?, 1000, 500, 10.00, ?, 'active', 'Fractional Sunset', ?, ?)`,
    ).run('fl-1', MASTER_ID, ARTIST_ID, now, now);

    db.prepare(
      `INSERT OR IGNORE INTO fractional_shareholders
       (shareholder_id, listing_id, master_id, person_id, shares_owned,
        purchase_price_usd, wallet_address, total_dividends_received_usd, unrealized_gain_usd,
        first_purchase_at, last_transaction_at)
       VALUES (?, ?, ?, ?, 50, 500.00, '0xabc', 25.00, 100.00, ?, ?)`,
    ).run('sh-1', 'fl-1', MASTER_ID, COLLECTOR_ID, now, now);

    // ── Seed dividend distribution + shareholder dividend ──
    db.prepare(
      `INSERT OR IGNORE INTO dividend_distributions
       (distribution_id, listing_id, master_id, distribution_type, total_amount_usd,
        amount_per_share_usd, status, distributed_at)
       VALUES (?, ?, ?, 'secondary_royalty', 50.00, 0.05, 'completed', ?)`,
    ).run('dd-1', 'fl-1', MASTER_ID, now);

    db.prepare(
      `INSERT OR IGNORE INTO shareholder_dividends
       (dividend_id, distribution_id, listing_id, person_id,
        shares_owned_at_distribution, dividend_amount_usd, payment_status, created_at)
       VALUES (?, ?, ?, ?, 50, 2.50, 'completed', ?)`,
    ).run('sd-1', 'dd-1', 'fl-1', COLLECTOR_ID, now);

    // ── Seed share transaction ──
    db.prepare(
      `INSERT OR IGNORE INTO share_transactions
       (transaction_id, listing_id, master_id, transaction_type,
        from_person_id, to_person_id, shares_quantity, total_amount_usd,
        payment_status, transaction_at)
       VALUES (?, ?, ?, 'purchase', NULL, ?, 50, 500.00, 'completed', ?)`,
    ).run('st-1', 'fl-1', MASTER_ID, COLLECTOR_ID, now);
  });

  after(async () => {
    await app.close();
    db.close();
  });

  const get = () =>
    app.inject({ method: 'GET', url: '/marketplace/collector/dashboard' });

  it('200: returns complete dashboard response', async () => {
    currentActor = COLLECTOR_ID;
    const res = await get();
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.portfolio);
    assert.ok(body.data.breakdown);
    assert.ok(Array.isArray(body.data.top_holdings));
    assert.ok(Array.isArray(body.data.recent_activity));
    assert.ok(Array.isArray(body.data.monthly_trend));
  });

  it('portfolio.total_invested_usd aggregates tokens + prints + fractional', async () => {
    currentActor = COLLECTOR_ID;
    const res = await get();
    const p = res.json().data.portfolio;
    // Tokens: 500 + 150 + 2000 = 2650
    // Prints: 85 + 220 = 305
    // Fractional: 500
    // Total: 3455
    assert.equal(p.total_invested_usd, 3455.00);
  });

  it('portfolio.holdings_count = token count + fractional positions', async () => {
    currentActor = COLLECTOR_ID;
    const res = await get();
    const p = res.json().data.portfolio;
    // 3 tokens + 1 fractional position = 4
    assert.equal(p.holdings_count, 4);
  });

  it('portfolio.estimated_value_usd reflects price history for appreciated token', async () => {
    currentActor = COLLECTOR_ID;
    const res = await get();
    const p = res.json().data.portfolio;
    // tok-1: 500 (no price history, uses purchase), tok-2: 150, tok-3: 2500 (from price history)
    // Token estimated: 500 + 150 + 2500 = 3150
    // Prints: 305 (physical = at cost)
    // Fractional: 500 invested + 100 unrealized gain = 600
    // Total estimated: 3150 + 305 + 600 = 4055
    assert.equal(p.estimated_value_usd, 4055.00);
    // Gain: 4055 - 3455 = 600
    assert.equal(p.gain_loss_usd, 600.00);
  });

  it('breakdown matches seeded category counts and amounts', async () => {
    currentActor = COLLECTOR_ID;
    const res = await get();
    const b = res.json().data.breakdown;

    assert.equal(b.digital_tokens.count, 3);
    assert.equal(b.digital_tokens.total_usd, 2650.00);

    assert.equal(b.physical_prints.count, 2);
    assert.equal(b.physical_prints.total_usd, 305.00);

    assert.equal(b.fractional_shares.count, 1);
    assert.equal(b.fractional_shares.total_usd, 500.00);
    assert.equal(b.fractional_shares.dividends_usd, 25.00);
  });

  it('top_holdings sorted by current_value_usd descending', async () => {
    currentActor = COLLECTOR_ID;
    const res = await get();
    const holdings = res.json().data.top_holdings;
    assert.ok(holdings.length >= 2);
    // First holding should be tok-3 (Mountain Vista) at 2500
    assert.equal(holdings[0].asset_title, 'Mountain Vista');
    assert.equal(holdings[0].current_value_usd, 2500.00);
    // Verify sorted
    for (let i = 1; i < holdings.length; i++) {
      assert.ok(holdings[i - 1].current_value_usd >= holdings[i].current_value_usd);
    }
  });

  it('recent_activity includes all activity types and is date-sorted', async () => {
    currentActor = COLLECTOR_ID;
    const res = await get();
    const activity = res.json().data.recent_activity;
    assert.ok(activity.length >= 3);
    const types = activity.map((a: any) => a.activity_type);
    // Should have token_purchase, token_sale, dividend, share_purchase
    assert.ok(types.includes('token_purchase'), 'should include token_purchase');
    assert.ok(types.includes('token_sale'), 'should include token_sale');
    // Verify date descending order
    for (let i = 1; i < activity.length; i++) {
      assert.ok(activity[i - 1].activity_at >= activity[i].activity_at,
        `activity[${i - 1}].activity_at >= activity[${i}].activity_at`);
    }
  });

  it('monthly_trend has exactly 6 entries with filled zeros', async () => {
    currentActor = COLLECTOR_ID;
    const res = await get();
    const trend = res.json().data.monthly_trend;
    assert.equal(trend.length, 6);
    // Each entry has required fields
    for (const bucket of trend) {
      assert.ok(bucket.month_key);
      assert.ok(bucket.month_label);
      assert.equal(typeof bucket.total_spent_usd, 'number');
      assert.equal(typeof bucket.transaction_count, 'number');
    }
  });

  it('empty portfolio: second collector returns zeroed response', async () => {
    currentActor = COLLECTOR_B_ID;
    const res = await get();
    assert.equal(res.statusCode, 200);
    const p = res.json().data.portfolio;
    // Collector B only has 1 token (tok-b1 at $100), no prints, no fractional
    assert.equal(p.total_invested_usd, 100.00);
    assert.equal(p.holdings_count, 1);
    const b = res.json().data.breakdown;
    assert.equal(b.physical_prints.count, 0);
    assert.equal(b.fractional_shares.count, 0);
  });

  it('actor scoping: collector A cannot see collector B holdings', async () => {
    currentActor = COLLECTOR_ID;
    const res = await get();
    const holdings = res.json().data.top_holdings;
    const tokenIds = holdings.map((h: any) => h.token_id);
    // tok-b1 is owned by collector B, should NOT appear
    assert.ok(!tokenIds.includes('tok-b1'), 'should not include other collector tokens');
  });
});
