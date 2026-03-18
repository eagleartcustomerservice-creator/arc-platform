import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import printPartnersRoutes from '../../dist-app/routes/printPartners.js';

describe('Print Partners Routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    // Decorate request with actor property
    app.decorateRequest('actor', undefined);

    // Inject a test actor on every request (required by executeMutation)
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        actor_person_id: 'test-admin',
        roles: ['admin'],
        caps: [
          'cap:ops.print_partners.create',
          'cap:ops.print_partners.read',
          'cap:ops.print_partners.update',
        ],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    // Seed a person row for the test actor (needed for FK on created_by_person_id)
    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('test-admin', 'curator', 'Test Admin', ?, ?)`
    ).run(now, now);

    await app.register(printPartnersRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // -------------------------------------------------------------------
  // 1. GET /ops/print-partners - List with pagination
  // -------------------------------------------------------------------
  it('should list print partners with pagination', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/print-partners',
    });

    assert.equal(res.statusCode, 200);

    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data), 'data should be an array');
    assert.ok(body.pagination, 'response should include pagination');
    assert.equal(typeof body.pagination.total, 'number', 'pagination.total should be a number');
    assert.equal(typeof body.pagination.limit, 'number', 'pagination.limit should be a number');
    assert.equal(typeof body.pagination.offset, 'number', 'pagination.offset should be a number');
    assert.equal(typeof body.pagination.has_more, 'boolean', 'pagination.has_more should be a boolean');
  });

  // -------------------------------------------------------------------
  // 2. POST /ops/print-partners - Create a print partner
  // -------------------------------------------------------------------
  it('should create a print partner and return it', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/print-partners',
      payload: {
        partner_code: 'TEST-LAB-1',
        partner_name: 'Test Lab One',
        partner_type: 'master_lab',
        country: 'US',
        contact_email: 'lab@test.com',
        max_daily_capacity: 100,
      },
    });

    assert.equal(res.statusCode, 200);

    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data, 'response should include data');
    assert.ok(body.data.partner_id, 'data should include partner_id');
    assert.equal(body.data.partner_code, 'TEST-LAB-1');
    assert.equal(body.data.partner_name, 'Test Lab One');
    assert.equal(body.data.partner_type, 'master_lab');
    assert.equal(body.data.country, 'US');
    assert.equal(body.data.contact_email, 'lab@test.com');
    assert.equal(body.data.max_daily_capacity, 100);
  });

  // -------------------------------------------------------------------
  // 3. GET /ops/print-partners/:partner_id - 404 for non-existent
  // -------------------------------------------------------------------
  it('should return 404 for non-existent partner', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/print-partners/nonexistent-id',
    });

    assert.equal(res.statusCode, 404);

    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'NOT_FOUND');
  });

  // -------------------------------------------------------------------
  // 4. POST + GET capacity snapshot
  // -------------------------------------------------------------------
  it('should record a capacity snapshot', async () => {
    // First create a partner to attach the capacity snapshot to
    const createRes = await app.inject({
      method: 'POST',
      url: '/ops/print-partners',
      payload: {
        partner_code: 'CAP-LAB-1',
        partner_name: 'Capacity Lab',
        partner_type: 'certified_partner',
        country: 'GB',
        contact_email: 'cap@test.com',
        max_daily_capacity: 200,
      },
    });

    assert.equal(createRes.statusCode, 200);
    const partnerId = createRes.json().data.partner_id;

    // Record a capacity snapshot
    const capRes = await app.inject({
      method: 'POST',
      url: `/ops/print-partners/${partnerId}/capacity`,
      payload: {
        max_capacity: 100,
        current_capacity: 75,
        orders_in_queue: 10,
        orders_in_production: 15,
      },
    });

    assert.equal(capRes.statusCode, 200);

    const capBody = capRes.json();
    assert.equal(capBody.ok, true);
    assert.ok(capBody.data, 'capacity response should include data');

    // Verify by listing capacity snapshots
    const listRes = await app.inject({
      method: 'GET',
      url: `/ops/print-partners/${partnerId}/capacity`,
    });

    assert.equal(listRes.statusCode, 200);

    const listBody = listRes.json();
    assert.equal(listBody.ok, true);
    assert.ok(Array.isArray(listBody.data), 'capacity data should be an array');
    assert.ok(listBody.data.length >= 1, 'should have at least one capacity snapshot');

    const snapshot = listBody.data[0];
    assert.equal(snapshot.partner_id, partnerId);
    assert.equal(snapshot.max_capacity, 100);
    assert.equal(snapshot.current_capacity, 75);
    assert.equal(snapshot.orders_in_queue, 10);
    assert.equal(snapshot.orders_in_production, 15);
  });

  // -------------------------------------------------------------------
  // 5. POST /ops/print-partners with empty body - 400 validation error
  // -------------------------------------------------------------------
  it('should reject creation with missing required fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/print-partners',
      payload: {},
    });

    assert.equal(res.statusCode, 400);

    const body = res.json();
    // Fastify returns its default schema validation error format when
    // the global error handler is not registered in the test harness.
    // Accept either custom format (ok:false) or Fastify default (statusCode:400).
    const isCustomFormat = body.ok === false;
    const isFastifyDefault = body.statusCode === 400 || body.error === 'Bad Request';
    assert.ok(isCustomFormat || isFastifyDefault, 'should return a 400-level validation error');
  });
});
