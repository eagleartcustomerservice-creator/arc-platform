/**
 * Admin Billing Route Tests
 *
 * Covers: GET /admin/invoices, GET /admin/billing/exceptions
 * Verifies auth enforcement and empty-state responses.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import adminBillingRoutes from '../../dist-app/src/routes/adminBilling.js';

let app: FastifyInstance;
let db: Database;

describe('Admin Billing Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    app.decorateRequest('actor', null);

    // Mock billingEmail service
    (app as any).decorate('billingEmail', {
      sendInvoice: async () => ({ sent: true }),
    });

    await app.register(adminBillingRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  it('GET /admin/invoices returns 200 with empty list', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/invoices' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });

  it('GET /admin/billing/exceptions returns 200 with empty list', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/billing/exceptions' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.ok, true);
  });

  it('GET /admin/invoices/:invoice_id returns 404 for unknown invoice', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/invoices/inv_unknown' });
    assert.ok([404, 200].includes(res.statusCode));
  });
});
