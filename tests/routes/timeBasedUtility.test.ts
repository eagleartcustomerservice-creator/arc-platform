/**
 * Time-Based Utility Route Tests
 *
 * Covers: hold tracking, transfers, token lookup, utilities,
 * time states, distribution.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import timeBasedUtilityRoutes from '../../dist-app/routes/timeBasedUtility.js';

describe('Time-Based Utility Routes', () => {
  let app: FastifyInstance;
  let db: any;
  let editionClassId: string;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    // Get the OE edition class from seed data
    const ec = db.prepare(`SELECT edition_class_id FROM edition_classes WHERE edition_code = 'OE'`).get() as any;
    editionClassId = ec.edition_class_id;

    await app.register(timeBasedUtilityRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ─── GET /ops/time/states ──────────────────────────────────────

  it('GET /ops/time/states returns all time states', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/time/states' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.success, true);
    assert.equal(body.count, 4);
    assert.equal(body.data[0].state_code, 'T0');
  });

  // ─── GET /ops/time/distribution ────────────────────────────────

  it('GET /ops/time/distribution returns time state distribution', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/time/distribution' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.success, true);
    assert.ok(Array.isArray(body.data));
  });

  // ─── POST /ops/time/hold/start ────────────────────────────────

  it('POST /ops/time/hold/start starts tracking and returns tracking_id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/time/hold/start',
      payload: {
        token_id: 'tok-route-1',
        token_type: 'digital',
        master_id: 'master-route-1',
        edition_class_id: editionClassId,
        holder_id: 'holder-route-1',
      },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.success, true);
    assert.ok(body.data.tracking_id.startsWith('tht_'));
    assert.equal(body.data.tracking.total_hold_days, 0);
    assert.equal(body.data.tracking.time_multiplier, 1.0);
  });

  // ─── GET /ops/time/hold/:token_id ─────────────────────────────

  it('GET /ops/time/hold/:token_id returns hold tracking for token', async () => {
    // First start tracking
    const startRes = await app.inject({
      method: 'POST',
      url: '/ops/time/hold/start',
      payload: {
        token_id: 'tok-route-lookup',
        token_type: 'physical',
        master_id: 'master-route-2',
        edition_class_id: editionClassId,
        holder_id: 'holder-route-2',
      },
    });
    const trackingId = startRes.json().data.tracking_id;

    const res = await app.inject({
      method: 'GET',
      url: '/ops/time/hold/tok-route-lookup',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.success, true);
    assert.equal(body.data.tracking_id, trackingId);
    assert.equal(body.data.token_id, 'tok-route-lookup');
  });

  it('GET /ops/time/hold/:token_id returns 404 for unknown token', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/time/hold/tok-nonexistent',
    });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().success, false);
  });

  // ─── GET /ops/time/utilities/:token_id ─────────────────────────

  it('GET /ops/time/utilities/:token_id returns unlocked utilities', async () => {
    // Start tracking first
    await app.inject({
      method: 'POST',
      url: '/ops/time/hold/start',
      payload: {
        token_id: 'tok-route-util',
        token_type: 'digital',
        master_id: 'master-route-3',
        edition_class_id: editionClassId,
        holder_id: 'holder-route-3',
      },
    });

    const res = await app.inject({
      method: 'GET',
      url: '/ops/time/utilities/tok-route-util',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.success, true);
    assert.ok(Array.isArray(body.data));
  });

  it('GET /ops/time/utilities/:token_id returns 404 for unknown token', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/time/utilities/tok-nonexistent',
    });
    assert.equal(res.statusCode, 404);
  });

  // ─── POST /ops/time/hold/update/:id ───────────────────────────

  it('POST /ops/time/hold/update/:id updates hold duration', async () => {
    const startRes = await app.inject({
      method: 'POST',
      url: '/ops/time/hold/start',
      payload: {
        token_id: 'tok-route-update',
        token_type: 'digital',
        master_id: 'master-route-4',
        edition_class_id: editionClassId,
        holder_id: 'holder-route-4',
      },
    });
    const trackingId = startRes.json().data.tracking_id;

    const res = await app.inject({
      method: 'POST',
      url: `/ops/time/hold/update/${trackingId}`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.success, true);
    assert.ok(body.data.total_hold_days >= 0);
  });

  it('POST /ops/time/hold/update/:id returns 400 for unknown tracking', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/time/hold/update/tht_nonexistent',
    });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().success, false);
  });

  // ─── POST /ops/time/transfer/:id ──────────────────────────────

  it('POST /ops/time/transfer/:id records transfer and resets hold', async () => {
    const startRes = await app.inject({
      method: 'POST',
      url: '/ops/time/hold/start',
      payload: {
        token_id: 'tok-route-xfer',
        token_type: 'digital',
        master_id: 'master-route-5',
        edition_class_id: editionClassId,
        holder_id: 'holder-from',
      },
    });
    const trackingId = startRes.json().data.tracking_id;

    const res = await app.inject({
      method: 'POST',
      url: `/ops/time/transfer/${trackingId}`,
      payload: {
        from_holder_id: 'holder-from',
        to_holder_id: 'holder-to',
        is_sale: true,
        transfer_price_cents: 5000,
      },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.success, true);
    assert.ok(body.data.transfer_id.startsWith('tte_'));
    assert.equal(body.data.tracking.current_holder_id, 'holder-to');
    assert.equal(body.data.tracking.total_hold_days, 0);
    assert.equal(body.data.tracking.transfer_count, 1);
  });

  // ─── GET /ops/time/summary/:token_id ───────────────────────────

  it('GET /ops/time/summary/:token_id returns 404 for unknown token', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/time/summary/tok-nonexistent-summary',
    });
    assert.equal(res.statusCode, 404);
  });
});
