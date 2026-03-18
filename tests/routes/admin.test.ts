/**
 * Admin Route Tests (Sprint P16)
 *
 * Tests the admin dashboard routes:
 * - GET /admin/dashboard
 * - GET /admin/orders
 * - GET /admin/orders/:order_id
 * - GET /admin/health
 *
 * 8 tests across 4 describe blocks.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import adminRoutes from '../../dist-app/routes/admin.js';

let app: FastifyInstance;
let db: any;

function seedPerson(personId?: string): string {
  const id = personId || `person-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, full_name, identity_type, created_at, updated_at)
     VALUES (?, 'Test Person', 'artist', ?, ?)`
  ).run(id, now, now);
  return id;
}

function seedOrder(opts?: { buyerId?: string; status?: string; totalUsd?: number }): string {
  const orderId = `order-${randomUUID().slice(0, 8)}`;
  const buyerId = opts?.buyerId || seedPerson();
  const now = new Date().toISOString();
  const expires = new Date(Date.now() + 86400000).toISOString();

  // Seed cart → checkout_session → marketplace_order (FK chain)
  const cartId = `cart-${randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT OR IGNORE INTO carts (cart_id, person_id, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, ?)`
  ).run(cartId, buyerId, now, now, expires);

  const sessionId = `cs-${randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO checkout_sessions (session_id, cart_id, person_id, status, total_usd, created_at)
     VALUES (?, ?, ?, 'completed', ?, ?)`
  ).run(sessionId, cartId, buyerId, opts?.totalUsd ?? 100, now);

  db.prepare(`
    INSERT INTO marketplace_orders (order_id, checkout_session_id, buyer_person_id, order_number, status, total_usd, items_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, '[]', ?)
  `).run(orderId, sessionId, buyerId, `ARC-${Date.now()}-${randomUUID().slice(0, 4)}`, opts?.status || 'confirmed', opts?.totalUsd ?? 100, now);
  return orderId;
}

before(async () => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  app = Fastify({ logger: false });
  (app as any).decorate('db', db);

  app.decorateRequest('actor', undefined);
  app.addHook('preHandler', async (request) => {
    (request as any).actor = {
      actor_person_id: 'admin-user',
      roles: ['admin'],
      caps: ['cap:ops.admin'],
      ip_ref: '127.0.0.1',
      device_ref: 'test-agent',
    };
  });

  await app.register(adminRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
  db.close();
});

describe('GET /admin/dashboard', () => {
  it('returns dashboard overview with zero-state metrics', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/dashboard' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.overview);
    assert.equal(typeof body.data.overview.orders_24h, 'number');
    assert.equal(typeof body.data.overview.active_listings, 'number');
    assert.ok(body.data.health);
    assert.equal(body.data.health.database, 'healthy');
  });

  it('counts recent orders correctly', async () => {
    seedOrder({ totalUsd: 250 });
    seedOrder({ totalUsd: 150 });

    const res = await app.inject({ method: 'GET', url: '/admin/dashboard' });
    const body = res.json();
    assert.ok(body.data.overview.orders_24h >= 2);
    assert.ok(body.data.overview.revenue_24h_usd >= 400);
  });
});

describe('GET /admin/orders', () => {
  it('returns orders with pagination', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/orders?limit=10&offset=0' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.orders));
    assert.ok(body.data.pagination);
    assert.equal(typeof body.data.pagination.total, 'number');
  });

  it('filters orders by status', async () => {
    seedOrder({ status: 'refunded', totalUsd: 50 });

    const res = await app.inject({ method: 'GET', url: '/admin/orders?status=refunded' });
    const body = res.json();
    assert.ok(body.data.orders.every((o: any) => o.status === 'refunded'));
  });
});

describe('GET /admin/orders/:order_id', () => {
  it('returns order details by id', async () => {
    const buyerId = seedPerson();
    const orderId = seedOrder({ buyerId });

    const res = await app.inject({ method: 'GET', url: `/admin/orders/${orderId}` });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.order.order_id, orderId);
    assert.equal(body.data.order.buyer_person_id, buyerId);
  });

  it('returns 404 for non-existent order', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/orders/nonexistent' });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().ok, false);
  });
});

describe('GET /admin/health', () => {
  it('returns healthy status with subsystem info', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/health' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.status, 'healthy');
    assert.equal(body.data.database.status, 'healthy');
    assert.ok(body.data.stripe);
    assert.ok(body.data.blockchain);
    assert.ok(body.data.queues);
  });
});
