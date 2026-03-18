/**
 * Admin Vendors Enhanced Route Tests — Batch 3
 *
 * Covers: contacts, performance, compliance, payment-history
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import adminVendorRoutes from '../../dist-app/src/routes/adminVendors.js';

let app: FastifyInstance;
let db: Database;
const testVendorId = 'vnd_test_enhanced';

describe('Admin Vendors Enhanced Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = { actor_person_id: 'admin_1' };
    });

    await app.register(adminVendorRoutes);
    await app.ready();

    db.prepare(`
      INSERT OR IGNORE INTO vendor (vendor_id, name, status, currency, created_by, created_at, updated_at)
      VALUES (?, 'Test Vendor Corp', 'active', 'USD', 'admin_1', datetime('now'), datetime('now'))
    `).run(testVendorId);
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ── Contacts ──
  it('POST /admin/vendors/:vendor_id/contacts creates a contact', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/vendors/${testVendorId}/contacts`,
      payload: { name: 'Jane Smith', email: 'jane@vendor.com', role: 'sales' },
    });
    assert.equal(res.statusCode, 201);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data.contact_id);
  });

  it('GET /admin/vendors/:vendor_id/contacts lists contacts', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/admin/vendors/${testVendorId}/contacts`,
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data));
  });

  it('POST /admin/vendors/:vendor_id/contacts rejects missing name', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/vendors/${testVendorId}/contacts`,
      payload: { email: 'no-name@vendor.com' },
    });
    assert.equal(res.statusCode, 400);
  });

  // ── Performance ──
  it('POST /admin/vendors/:vendor_id/performance creates a record', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/vendors/${testVendorId}/performance`,
      payload: { period_start: '2026-01-01', period_end: '2026-03-31', quality_score: 85, delivery_score: 90, price_score: 80 },
    });
    assert.equal(res.statusCode, 201);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data.performance_id);
  });

  it('GET /admin/vendors/:vendor_id/performance lists records', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/admin/vendors/${testVendorId}/performance`,
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data));
  });

  it('POST /admin/vendors/:vendor_id/performance rejects missing period', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/vendors/${testVendorId}/performance`,
      payload: { quality_score: 85 },
    });
    assert.equal(res.statusCode, 400);
  });

  // ── Compliance ──
  it('POST /admin/vendors/:vendor_id/compliance creates a record', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/vendors/${testVendorId}/compliance`,
      payload: { compliance_type: 'ISO 9001', status: 'compliant', expires_at: '2027-01-01' },
    });
    assert.equal(res.statusCode, 201);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(body.data.compliance_id);
  });

  it('GET /admin/vendors/:vendor_id/compliance lists records', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/admin/vendors/${testVendorId}/compliance`,
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data));
  });

  it('PATCH /admin/vendors/:vendor_id/compliance/:compliance_id updates', async () => {
    const create = await app.inject({
      method: 'POST',
      url: `/admin/vendors/${testVendorId}/compliance`,
      payload: { compliance_type: 'SOC2', status: 'pending' },
    });
    const compId = JSON.parse(create.payload).data.compliance_id;

    const res = await app.inject({
      method: 'PATCH',
      url: `/admin/vendors/${testVendorId}/compliance/${compId}`,
      payload: { status: 'compliant' },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });

  it('POST /admin/vendors/:vendor_id/compliance rejects missing type', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/vendors/${testVendorId}/compliance`,
      payload: { status: 'pending' },
    });
    assert.equal(res.statusCode, 400);
  });

  // ── Payment History ──
  it('GET /admin/vendors/:vendor_id/payment-history returns 200', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/admin/vendors/${testVendorId}/payment-history`,
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });
});
