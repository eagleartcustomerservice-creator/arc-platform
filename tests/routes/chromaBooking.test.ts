/**
 * Chroma Booking Route Tests
 *
 * Covers all endpoints in src/routes/chromaBooking.ts:
 *   GET  /services                       — list active capture services (public)
 *   GET  /availability                   — available time slots (public)
 *   POST /holds                          — create 10-min hold
 *   DELETE /holds/:hold_id               — release a hold
 *   POST /checkout                       — create Stripe checkout session
 *   GET  /bookings                       — list user's bookings
 *   GET  /bookings/:booking_id           — booking detail
 *   POST /bookings/:booking_id/intake    — submit intake form
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import chromaBookingRoutes from '../../dist-app/routes/chromaBooking.js';

// ── Helpers ──────────────────────────────────────────────────────

const PERSON_ID = 'person-booking-test-1';
const PERSON_ID_2 = 'person-booking-test-2';
const now = new Date().toISOString();

// Future date (next Tuesday) for availability testing
function getNextTuesday(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + ((2 - d.getUTCDay() + 7) % 7 || 7));
  return d.toISOString().slice(0, 10);
}

function seedCatalog(db: any) {
  db.prepare(
    `INSERT OR IGNORE INTO chroma_locations (location_id, name, timezone)
     VALUES ('loc-1', 'NYC Studio', 'America/New_York')`,
  ).run();

  db.prepare(
    `INSERT OR IGNORE INTO chroma_services
     (service_id, location_id, name, session_type, duration_minutes, price_cents, currency, status)
     VALUES ('svc-1', 'loc-1', 'Standard Capture', 'standard', 60, 10000, 'usd', 'active')`,
  ).run();

  db.prepare(
    `INSERT OR IGNORE INTO chroma_services
     (service_id, location_id, name, session_type, duration_minutes, price_cents, currency, status)
     VALUES ('svc-2', 'loc-1', 'Museum Grade', 'museum_grade', 120, 25000, 'usd', 'active')`,
  ).run();

  db.prepare(
    `INSERT OR IGNORE INTO chroma_services
     (service_id, location_id, name, session_type, duration_minutes, price_cents, currency, status)
     VALUES ('svc-archived', 'loc-1', 'Archived Service', 'quick_scan', 30, 5000, 'usd', 'archived')`,
  ).run();

  db.prepare(
    `INSERT OR IGNORE INTO chroma_resources
     (resource_id, location_id, name, resource_type, status)
     VALUES ('res-1', 'loc-1', 'Bay Alpha', 'capture_bay', 'active')`,
  ).run();

  // Add availability rule for the next Tuesday 09:00-17:00
  const nextTuesday = getNextTuesday();
  db.prepare(
    `INSERT OR IGNORE INTO chroma_availability_rules
     (rule_id, resource_id, day_of_week, start_time, end_time, effective_from)
     VALUES ('rule-1', 'res-1', 2, '09:00', '17:00', '2020-01-01')`,
  ).run();
}

function seedBooking(db: any, overrides: Record<string, any> = {}) {
  const bookingId = overrides.booking_id || 'booking-1';
  const holdId = overrides.hold_id || 'hold-bk-1';
  const personId = overrides.person_id || PERSON_ID;

  db.prepare(
    `INSERT OR IGNORE INTO chroma_booking_holds
     (hold_id, person_id, service_id, resource_id, slot_start, slot_end, idempotency_key, status, expires_at, created_at)
     VALUES (?, ?, 'svc-1', 'res-1', '2026-03-15T10:00:00Z', '2026-03-15T11:00:00Z', ?, 'converted', ?, ?)`,
  ).run(holdId, personId, `key-${holdId}`, new Date(Date.now() + 600_000).toISOString(), now);

  db.prepare(
    `INSERT OR IGNORE INTO chroma_bookings
     (booking_id, hold_id, person_id, service_id, resource_id, slot_start, slot_end, status, price_cents, currency, stripe_session_id, created_at, updated_at)
     VALUES (?, ?, ?, 'svc-1', 'res-1', '2026-03-15T10:00:00Z', '2026-03-15T11:00:00Z', ?, 10000, 'usd', 'cs_test_abc', ?, ?)`,
  ).run(bookingId, holdId, personId, overrides.status || 'confirmed', now, now);
}

// ═══════════════════════════════════════════════════════════════
// Test Suite
// ═══════════════════════════════════════════════════════════════

describe('Chroma Booking Routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    // Mock stripe service (disabled for most tests)
    (app as any).decorate('stripe', {
      isEnabled: () => false,
    });

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        actor_person_id: PERSON_ID,
        roles: ['user'],
        capabilities: ['cap:chroma.booking.read', 'cap:chroma.booking.create'],
        scopes: [],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    // Seed person
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'collector', 'Test Booker', ?, ?)`,
    ).run(PERSON_ID, now, now);

    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'artist', 'Other User', ?, ?)`,
    ).run(PERSON_ID_2, now, now);

    seedCatalog(db);

    await app.register(chromaBookingRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /services
  // ═══════════════════════════════════════════════════════════════

  it('GET /services — returns active services', async () => {
    const res = await app.inject({ method: 'GET', url: '/services' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.services));
    assert.ok(body.data.services.length >= 2); // svc-1 + svc-2 (not archived)
    assert.equal(body.data.count, body.data.services.length);
  });

  it('GET /services — excludes archived services', async () => {
    const res = await app.inject({ method: 'GET', url: '/services' });
    const body = res.json();
    const ids = body.data.services.map((s: any) => s.service_id);
    assert.ok(!ids.includes('svc-archived'));
  });

  it('GET /services — filters by location_id', async () => {
    const res = await app.inject({ method: 'GET', url: '/services?location_id=loc-1' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.data.services.length >= 2);
  });

  it('GET /services — empty for unknown location', async () => {
    const res = await app.inject({ method: 'GET', url: '/services?location_id=nonexistent' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.data.services.length, 0);
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /availability
  // ═══════════════════════════════════════════════════════════════

  it('GET /availability — returns slots for valid service', async () => {
    const tuesday = getNextTuesday();
    const res = await app.inject({
      method: 'GET',
      url: `/availability?service_id=svc-1&start_date=${tuesday}&end_date=${tuesday}`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.slots));
    // 8 one-hour slots from 09:00-17:00
    assert.equal(body.data.slots.length, 8);
    assert.ok(body.data.service);
    assert.equal(body.data.service.service_id, 'svc-1');
  });

  it('GET /availability — 400 when missing params', async () => {
    const res = await app.inject({ method: 'GET', url: '/availability?service_id=svc-1' });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.equal(body.ok, false);
  });

  it('GET /availability — 404 for nonexistent service', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/availability?service_id=nope&start_date=2026-03-15&end_date=2026-03-15',
    });
    assert.equal(res.statusCode, 404);
  });

  it('GET /availability — 400 for date range > 30 days', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/availability?service_id=svc-1&start_date=2026-01-01&end_date=2026-06-01',
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.equal(body.ok, false);
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /holds
  // ═══════════════════════════════════════════════════════════════

  it('POST /holds — creates a hold on a slot', async () => {
    const tuesday = getNextTuesday();
    const res = await app.inject({
      method: 'POST',
      url: '/holds',
      payload: {
        service_id: 'svc-1',
        resource_id: 'res-1',
        slot_start: `${tuesday}T09:00:00.000Z`,
        slot_end: `${tuesday}T10:00:00.000Z`,
        idempotency_key: `test-hold-${Date.now()}`,
      },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.hold_id);
    assert.equal(body.data.status, 'active');
    assert.equal(body.data.person_id, PERSON_ID);

    // Clean up: release the hold
    db.prepare(`UPDATE chroma_booking_holds SET status = 'released' WHERE hold_id = ?`).run(body.data.hold_id);
  });

  it('POST /holds — 400 when missing fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/holds',
      payload: { service_id: 'svc-1' },
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.equal(body.ok, false);
  });

  it('POST /holds — 409 when slot already held', async () => {
    const tuesday = getNextTuesday();
    const slotStart = `${tuesday}T11:00:00.000Z`;
    const slotEnd = `${tuesday}T12:00:00.000Z`;

    // Create first hold
    const res1 = await app.inject({
      method: 'POST',
      url: '/holds',
      payload: {
        service_id: 'svc-1',
        resource_id: 'res-1',
        slot_start: slotStart,
        slot_end: slotEnd,
        idempotency_key: `hold-conflict-1-${Date.now()}`,
      },
    });
    assert.equal(res1.statusCode, 201);

    // Try to create second hold on same slot
    const res2 = await app.inject({
      method: 'POST',
      url: '/holds',
      payload: {
        service_id: 'svc-1',
        resource_id: 'res-1',
        slot_start: slotStart,
        slot_end: slotEnd,
        idempotency_key: `hold-conflict-2-${Date.now()}`,
      },
    });
    assert.equal(res2.statusCode, 409);

    // Clean up
    const holdId = res1.json().data.hold_id;
    db.prepare(`UPDATE chroma_booking_holds SET status = 'released' WHERE hold_id = ?`).run(holdId);
  });

  // ═══════════════════════════════════════════════════════════════
  // DELETE /holds/:hold_id
  // ═══════════════════════════════════════════════════════════════

  it('DELETE /holds/:hold_id — releases a hold', async () => {
    const tuesday = getNextTuesday();
    // Create a hold first
    const createRes = await app.inject({
      method: 'POST',
      url: '/holds',
      payload: {
        service_id: 'svc-1',
        resource_id: 'res-1',
        slot_start: `${tuesday}T13:00:00.000Z`,
        slot_end: `${tuesday}T14:00:00.000Z`,
        idempotency_key: `hold-release-${Date.now()}`,
      },
    });
    assert.equal(createRes.statusCode, 201);
    const holdId = createRes.json().data.hold_id;

    const res = await app.inject({ method: 'DELETE', url: `/holds/${holdId}` });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
  });

  it('DELETE /holds/:hold_id — 404 for nonexistent hold', async () => {
    const res = await app.inject({ method: 'DELETE', url: '/holds/nonexistent' });
    assert.equal(res.statusCode, 404);
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /checkout
  // ═══════════════════════════════════════════════════════════════

  it('POST /checkout — creates manual checkout when Stripe disabled', async () => {
    const tuesday = getNextTuesday();
    // Create hold first
    const holdRes = await app.inject({
      method: 'POST',
      url: '/holds',
      payload: {
        service_id: 'svc-1',
        resource_id: 'res-1',
        slot_start: `${tuesday}T14:00:00.000Z`,
        slot_end: `${tuesday}T15:00:00.000Z`,
        idempotency_key: `hold-checkout-${Date.now()}`,
      },
    });
    assert.equal(holdRes.statusCode, 201);
    const holdId = holdRes.json().data.hold_id;

    const res = await app.inject({
      method: 'POST',
      url: '/checkout',
      payload: {
        hold_id: holdId,
        success_url: 'https://example.com/success',
        cancel_url: 'https://example.com/cancel',
      },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.stripe_session_id.startsWith('manual_'));
    assert.ok(body.data.checkout_url.includes('manual=true'));

    // Clean up
    db.prepare(`UPDATE chroma_booking_holds SET status = 'released' WHERE hold_id = ?`).run(holdId);
  });

  it('POST /checkout — 400 when missing fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/checkout',
      payload: { hold_id: 'some-id' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('POST /checkout — 404 for nonexistent hold', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/checkout',
      payload: {
        hold_id: 'nonexistent',
        success_url: 'https://example.com/success',
        cancel_url: 'https://example.com/cancel',
      },
    });
    assert.equal(res.statusCode, 404);
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /bookings
  // ═══════════════════════════════════════════════════════════════

  it('GET /bookings — returns user bookings', async () => {
    seedBooking(db, { booking_id: 'bk-list-1', hold_id: 'hold-list-1' });

    const res = await app.inject({ method: 'GET', url: '/bookings' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.bookings));
    assert.ok(body.data.bookings.length >= 1);
    assert.ok(body.data.pagination);
    assert.ok(typeof body.data.pagination.total === 'number');
  });

  it('GET /bookings — filters by status', async () => {
    seedBooking(db, { booking_id: 'bk-cancel-1', hold_id: 'hold-cancel-1', status: 'cancelled' });

    const res = await app.inject({ method: 'GET', url: '/bookings?status=cancelled' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.data.bookings.every((b: any) => b.status === 'cancelled'));
  });

  it('GET /bookings — respects limit and offset', async () => {
    const res = await app.inject({ method: 'GET', url: '/bookings?limit=1&offset=0' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.data.bookings.length <= 1);
    assert.equal(body.data.pagination.limit, 1);
    assert.equal(body.data.pagination.offset, 0);
  });

  it('GET /bookings — only returns own bookings', async () => {
    seedBooking(db, { booking_id: 'bk-other-1', hold_id: 'hold-other-1', person_id: PERSON_ID_2 });

    const res = await app.inject({ method: 'GET', url: '/bookings' });
    const body = res.json();
    const otherBooking = body.data.bookings.find((b: any) => b.booking_id === 'bk-other-1');
    assert.equal(otherBooking, undefined);
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /bookings/:booking_id
  // ═══════════════════════════════════════════════════════════════

  it('GET /bookings/:booking_id — returns booking detail with joins', async () => {
    seedBooking(db, { booking_id: 'bk-detail-1', hold_id: 'hold-detail-1' });

    const res = await app.inject({ method: 'GET', url: '/bookings/bk-detail-1' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.booking_id, 'bk-detail-1');
    assert.equal(body.data.service_name, 'Standard Capture');
    assert.equal(body.data.resource_name, 'Bay Alpha');
    assert.equal(body.data.intake, null);
  });

  it('GET /bookings/:booking_id — 404 for nonexistent', async () => {
    const res = await app.inject({ method: 'GET', url: '/bookings/nonexistent' });
    assert.equal(res.statusCode, 404);
  });

  it('GET /bookings/:booking_id — 403 for other user booking', async () => {
    const res = await app.inject({ method: 'GET', url: '/bookings/bk-other-1' });
    assert.equal(res.statusCode, 403);
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /bookings/:booking_id/intake
  // ═══════════════════════════════════════════════════════════════

  it('POST /bookings/:booking_id/intake — submits intake form', async () => {
    seedBooking(db, { booking_id: 'bk-intake-1', hold_id: 'hold-intake-1' });

    const res = await app.inject({
      method: 'POST',
      url: '/bookings/bk-intake-1/intake',
      payload: {
        artwork_title: 'Untitled #42',
        artwork_medium: 'Oil on canvas',
        artwork_dimensions: '24x36',
        special_requirements: 'Handle with care',
        fragile: true,
        requires_crating: false,
      },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.artwork_title, 'Untitled #42');
    assert.equal(body.data.fragile, 1);

    // Verify booking status updated
    const booking = db.prepare('SELECT status FROM chroma_bookings WHERE booking_id = ?').get('bk-intake-1');
    assert.equal(booking.status, 'intake_complete');
  });

  it('POST /bookings/:booking_id/intake — updates existing intake (upsert)', async () => {
    // bk-intake-1 already has intake from above test
    const res = await app.inject({
      method: 'POST',
      url: '/bookings/bk-intake-1/intake',
      payload: {
        artwork_title: 'Updated Title',
        artwork_medium: 'Acrylic',
      },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.data.artwork_title, 'Updated Title');
    assert.equal(body.data.artwork_medium, 'Acrylic');
  });

  it('POST /bookings/:booking_id/intake — 400 when missing artwork_title', async () => {
    seedBooking(db, { booking_id: 'bk-intake-2', hold_id: 'hold-intake-2' });

    const res = await app.inject({
      method: 'POST',
      url: '/bookings/bk-intake-2/intake',
      payload: { artwork_medium: 'Bronze' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('POST /bookings/:booking_id/intake — 404 for nonexistent booking', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/bookings/nonexistent/intake',
      payload: { artwork_title: 'Test' },
    });
    assert.equal(res.statusCode, 404);
  });

  it('POST /bookings/:booking_id/intake — 403 for other user booking', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/bookings/bk-other-1/intake',
      payload: { artwork_title: 'Test' },
    });
    assert.equal(res.statusCode, 403);
  });

  it('POST /bookings/:booking_id/intake — 409 for cancelled booking', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/bookings/bk-cancel-1/intake',
      payload: { artwork_title: 'Test' },
    });
    assert.equal(res.statusCode, 409);
  });

  // ═══════════════════════════════════════════════════════════════
  // Auth enforcement — quick check
  // ═══════════════════════════════════════════════════════════════

  it('POST /holds — 401 without auth', async () => {
    // Create a second app without auth hook
    const noAuthApp = Fastify({ logger: false });
    (noAuthApp as any).decorate('db', db);
    (noAuthApp as any).decorate('stripe', { isEnabled: () => false });
    noAuthApp.decorateRequest('actor', undefined);
    // No preHandler hook → actor is undefined

    await noAuthApp.register(chromaBookingRoutes);
    await noAuthApp.ready();

    const res = await noAuthApp.inject({
      method: 'POST',
      url: '/holds',
      payload: {
        service_id: 'svc-1',
        resource_id: 'res-1',
        slot_start: '2026-03-15T10:00:00Z',
        slot_end: '2026-03-15T11:00:00Z',
        idempotency_key: 'test',
      },
    });
    assert.equal(res.statusCode, 401);

    await noAuthApp.close();
  });
});
