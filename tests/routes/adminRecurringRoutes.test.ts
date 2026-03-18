/**
 * Admin Recurring Invoice Route Tests
 *
 * Covers admin recurring invoice routes (src/routes/adminRecurring.ts):
 *   POST /admin/recurring                            — create schedule
 *   GET  /admin/recurring                            — list schedules
 *   GET  /admin/recurring/:schedule_id               — get single with lines
 *   POST /admin/recurring/:schedule_id/activate      — DRAFT -> ACTIVE
 *   POST /admin/recurring/:schedule_id/pause         — ACTIVE -> PAUSED
 *   POST /admin/recurring/:schedule_id/resume        — PAUSED -> ACTIVE
 *   POST /admin/recurring/:schedule_id/cancel        — any -> CANCELED
 *   POST /admin/recurring/:schedule_id/generate      — create invoice manually
 *   GET  /admin/recurring/:schedule_id/history       — generation history
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import adminRecurringRoutes from '../../dist-app/routes/adminRecurring.js';
import { errorHandler } from '../../dist-app/utils/response.js';

const PERSON_ID = `rec-test-person-${randomUUID().slice(0, 8)}`;
const ACCOUNT_ID = randomUUID();

// ── Helpers ────────────────────────────────────────────────────────────

function seedPerson(db: any, personId: string, name: string) {
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
     VALUES (?, 'artist', ?, datetime('now'), datetime('now'))`,
  ).run(personId, name);
}

function createBillingAccount(db: any, personId: string, name: string, accountId: string): string {
  db.prepare(
    `INSERT OR IGNORE INTO billing_account (account_id, account_type, name, default_email, person_id, currency)
     VALUES (?, 'person', ?, ?, ?, 'usd')`,
  ).run(accountId, name, `${personId}@test.com`, personId);
  return accountId;
}

function validSchedulePayload(accountId: string) {
  return {
    account_id: accountId,
    frequency: 'monthly',
    start_date: '2025-01-15T00:00:00.000Z',
    lines: [
      { description: 'Monthly retainer', quantity: 1, unit_price_cents: 50000 },
    ],
  };
}

/** Helper: create a schedule via the API and return the schedule_id */
async function createSchedule(app: FastifyInstance, accountId: string, overrides: Record<string, any> = {}): Promise<string> {
  const payload = { ...validSchedulePayload(accountId), ...overrides };
  const res = await app.inject({
    method: 'POST',
    url: '/admin/recurring',
    payload,
  });
  assert.equal(res.statusCode, 201, `Expected 201 creating schedule, got ${res.statusCode}: ${res.body}`);
  const body = res.json();
  return body.data.schedule.schedule_id;
}

/** Helper: activate a schedule via the API */
async function activateSchedule(app: FastifyInstance, scheduleId: string): Promise<void> {
  const res = await app.inject({
    method: 'POST',
    url: `/admin/recurring/${scheduleId}/activate`,
  });
  assert.equal(res.statusCode, 200, `Expected 200 activating, got ${res.statusCode}: ${res.body}`);
}

/** Helper: pause a schedule via the API */
async function pauseSchedule(app: FastifyInstance, scheduleId: string): Promise<void> {
  const res = await app.inject({
    method: 'POST',
    url: `/admin/recurring/${scheduleId}/pause`,
  });
  assert.equal(res.statusCode, 200, `Expected 200 pausing, got ${res.statusCode}: ${res.body}`);
}

// ── Test Suite ──────────────────────────────────────────────────────────

describe('Admin Recurring Routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    seedPerson(db, PERSON_ID, 'Recurring Test Admin');
    createBillingAccount(db, PERSON_ID, 'Recurring Test Account', ACCOUNT_ID);

    app = Fastify({ logger: false });
    app.decorate('db', db);
    app.decorate('requireCapability', () => async () => {});
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      if ((request as any).actor) return;
      (request as any).actor = {
        actor_person_id: PERSON_ID,
        roles: ['admin'],
        caps: [
          'cap:recurring.admin.create', 'cap:recurring.admin.read',
          'cap:recurring.admin.activate', 'cap:recurring.admin.cancel',
          'cap:recurring.admin.generate',
        ],
        scopes: [],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });
    app.setErrorHandler(errorHandler);
    await app.register(adminRecurringRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  beforeEach(() => {
    db.pragma('foreign_keys = OFF');
  });

  // ═══════════════════════════════════════════════════════════════════════
  // POST /admin/recurring — create schedule
  // ═══════════════════════════════════════════════════════════════════════

  describe('POST /admin/recurring — create', () => {
    it('creates a draft schedule and returns 201', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/recurring',
        payload: validSchedulePayload(ACCOUNT_ID),
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.schedule);
      assert.equal(body.data.schedule.status, 'draft');
      assert.equal(body.data.schedule.account_id, ACCOUNT_ID);
      assert.equal(body.data.schedule.frequency, 'monthly');
    });

    it('returns schedule with lines populated', async () => {
      const payload = {
        account_id: ACCOUNT_ID,
        frequency: 'quarterly',
        start_date: '2025-04-01T00:00:00.000Z',
        lines: [
          { description: 'Quarterly license fee', quantity: 1, unit_price_cents: 120000 },
          { description: 'Support add-on', quantity: 2, unit_price_cents: 15000 },
        ],
      };
      const res = await app.inject({
        method: 'POST',
        url: '/admin/recurring',
        payload,
      });
      assert.equal(res.statusCode, 201);
      const schedule = res.json().data.schedule;
      assert.ok(Array.isArray(schedule.lines), 'Should include lines array');
      assert.equal(schedule.lines.length, 2);
      assert.equal(schedule.lines[0].description, 'Quarterly license fee');
      assert.equal(schedule.lines[0].unit_price_cents, 120000);
      assert.equal(schedule.lines[1].description, 'Support add-on');
      assert.equal(schedule.lines[1].quantity, 2);
    });

    it('returns error for nonexistent account_id', async () => {
      const payload = {
        account_id: randomUUID(),
        frequency: 'monthly',
        start_date: '2025-01-01T00:00:00.000Z',
        lines: [
          { description: 'Test item', quantity: 1, unit_price_cents: 1000 },
        ],
      };
      const res = await app.inject({
        method: 'POST',
        url: '/admin/recurring',
        payload,
      });
      assert.equal(res.statusCode, 404);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // GET /admin/recurring — list schedules
  // ═══════════════════════════════════════════════════════════════════════

  describe('GET /admin/recurring — list', () => {
    it('returns list of schedules', async () => {
      // Ensure at least one schedule exists
      await createSchedule(app, ACCOUNT_ID);

      const res = await app.inject({
        method: 'GET',
        url: '/admin/recurring',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.schedules));
      assert.ok(body.data.schedules.length >= 1, 'Should have at least one schedule');
      assert.ok(typeof body.data.total === 'number');
    });

    it('filters by status query param', async () => {
      // Create a schedule and activate it so we have an "active" one
      const scheduleId = await createSchedule(app, ACCOUNT_ID);
      await activateSchedule(app, scheduleId);

      const res = await app.inject({
        method: 'GET',
        url: '/admin/recurring?status=active',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.schedules));
      // All returned schedules should be active
      for (const s of body.data.schedules) {
        assert.equal(s.status, 'active', `Expected active, got ${s.status}`);
      }
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // GET /admin/recurring/:schedule_id — get single
  // ═══════════════════════════════════════════════════════════════════════

  describe('GET /admin/recurring/:schedule_id — get single', () => {
    it('returns schedule with lines', async () => {
      const scheduleId = await createSchedule(app, ACCOUNT_ID, {
        lines: [
          { description: 'Item A', quantity: 3, unit_price_cents: 2500 },
        ],
      });

      const res = await app.inject({
        method: 'GET',
        url: `/admin/recurring/${scheduleId}`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.schedule.schedule_id, scheduleId);
      assert.ok(Array.isArray(body.data.schedule.lines));
      assert.equal(body.data.schedule.lines.length, 1);
      assert.equal(body.data.schedule.lines[0].description, 'Item A');
    });

    it('returns 404 for nonexistent ID', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/admin/recurring/${randomUUID()}`,
      });
      assert.equal(res.statusCode, 404);
      assert.equal(res.json().ok, false);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // POST /admin/recurring/:schedule_id/activate — DRAFT -> ACTIVE
  // ═══════════════════════════════════════════════════════════════════════

  describe('POST .../activate', () => {
    it('activates draft schedule (status becomes active, gets schedule_number)', async () => {
      const scheduleId = await createSchedule(app, ACCOUNT_ID);

      const res = await app.inject({
        method: 'POST',
        url: `/admin/recurring/${scheduleId}/activate`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.schedule.status, 'active');
      assert.ok(body.data.schedule.schedule_number, 'Should assign a schedule_number');
      assert.ok(body.data.schedule.schedule_number.startsWith('REC-'), 'Schedule number should start with REC-');
    });

    it('returns 200 idempotently for already-active schedule', async () => {
      const scheduleId = await createSchedule(app, ACCOUNT_ID);
      await activateSchedule(app, scheduleId);

      // Second activation — should be idempotent
      const res = await app.inject({
        method: 'POST',
        url: `/admin/recurring/${scheduleId}/activate`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.schedule.status, 'active');
    });

    it('returns 404 for nonexistent schedule', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/admin/recurring/${randomUUID()}/activate`,
      });
      assert.equal(res.statusCode, 404);
      assert.equal(res.json().ok, false);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // POST /admin/recurring/:schedule_id/pause — ACTIVE -> PAUSED
  // ═══════════════════════════════════════════════════════════════════════

  describe('POST .../pause', () => {
    it('pauses active schedule', async () => {
      const scheduleId = await createSchedule(app, ACCOUNT_ID);
      await activateSchedule(app, scheduleId);

      const res = await app.inject({
        method: 'POST',
        url: `/admin/recurring/${scheduleId}/pause`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.schedule.status, 'paused');
    });

    it('returns 400 for non-active schedule (draft)', async () => {
      const scheduleId = await createSchedule(app, ACCOUNT_ID);
      // Still in draft — cannot pause

      const res = await app.inject({
        method: 'POST',
        url: `/admin/recurring/${scheduleId}/pause`,
      });
      assert.equal(res.statusCode, 400);
      assert.equal(res.json().ok, false);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // POST /admin/recurring/:schedule_id/resume — PAUSED -> ACTIVE
  // ═══════════════════════════════════════════════════════════════════════

  describe('POST .../resume', () => {
    it('resumes paused schedule', async () => {
      const scheduleId = await createSchedule(app, ACCOUNT_ID);
      await activateSchedule(app, scheduleId);
      await pauseSchedule(app, scheduleId);

      const res = await app.inject({
        method: 'POST',
        url: `/admin/recurring/${scheduleId}/resume`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.schedule.status, 'active');
    });

    it('returns 400 for non-paused schedule (draft)', async () => {
      const scheduleId = await createSchedule(app, ACCOUNT_ID);
      // Still in draft — cannot resume

      const res = await app.inject({
        method: 'POST',
        url: `/admin/recurring/${scheduleId}/resume`,
      });
      assert.equal(res.statusCode, 400);
      assert.equal(res.json().ok, false);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // POST /admin/recurring/:schedule_id/cancel — any -> CANCELED
  // ═══════════════════════════════════════════════════════════════════════

  describe('POST .../cancel', () => {
    it('cancels a draft schedule', async () => {
      const scheduleId = await createSchedule(app, ACCOUNT_ID);

      const res = await app.inject({
        method: 'POST',
        url: `/admin/recurring/${scheduleId}/cancel`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.schedule.status, 'canceled');
    });

    it('cancels an active schedule', async () => {
      const scheduleId = await createSchedule(app, ACCOUNT_ID);
      await activateSchedule(app, scheduleId);

      const res = await app.inject({
        method: 'POST',
        url: `/admin/recurring/${scheduleId}/cancel`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.schedule.status, 'canceled');
    });

    it('returns 404 for nonexistent schedule', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/admin/recurring/${randomUUID()}/cancel`,
      });
      assert.equal(res.statusCode, 404);
      assert.equal(res.json().ok, false);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // POST /admin/recurring/:schedule_id/generate — create invoice manually
  // ═══════════════════════════════════════════════════════════════════════

  describe('POST .../generate', () => {
    it('generates invoice from active schedule and returns invoice_id', async () => {
      const scheduleId = await createSchedule(app, ACCOUNT_ID);
      await activateSchedule(app, scheduleId);

      const res = await app.inject({
        method: 'POST',
        url: `/admin/recurring/${scheduleId}/generate`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.invoice_id, 'Should return an invoice_id');
      assert.ok(typeof body.data.invoice_id === 'string');
    });

    it('returns 400 for non-active schedule (draft)', async () => {
      const scheduleId = await createSchedule(app, ACCOUNT_ID);
      // Still in draft — cannot generate

      const res = await app.inject({
        method: 'POST',
        url: `/admin/recurring/${scheduleId}/generate`,
      });
      assert.equal(res.statusCode, 400);
      assert.equal(res.json().ok, false);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // GET /admin/recurring/:schedule_id/history — generation history
  // ═══════════════════════════════════════════════════════════════════════

  describe('GET .../history', () => {
    it('returns empty history for schedule with no generations', async () => {
      const scheduleId = await createSchedule(app, ACCOUNT_ID);

      const res = await app.inject({
        method: 'GET',
        url: `/admin/recurring/${scheduleId}/history`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.history));
      assert.equal(body.data.history.length, 0);
      assert.equal(body.data.total, 0);
    });

    it('returns history after invoice generation', async () => {
      const scheduleId = await createSchedule(app, ACCOUNT_ID);
      await activateSchedule(app, scheduleId);

      // Generate an invoice
      const genRes = await app.inject({
        method: 'POST',
        url: `/admin/recurring/${scheduleId}/generate`,
      });
      assert.equal(genRes.statusCode, 200);
      const invoiceId = genRes.json().data.invoice_id;

      // Now fetch history
      const res = await app.inject({
        method: 'GET',
        url: `/admin/recurring/${scheduleId}/history`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.history.length >= 1, 'Should have at least one history entry');
      assert.equal(body.data.total, body.data.history.length);

      const entry = body.data.history[0];
      assert.equal(entry.schedule_id, scheduleId);
      assert.equal(entry.invoice_id, invoiceId);
      assert.ok(entry.period_start, 'Should have period_start');
      assert.ok(entry.period_end, 'Should have period_end');
      assert.ok(entry.generated_at, 'Should have generated_at');
    });
  });
});
