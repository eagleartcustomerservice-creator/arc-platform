import { describe, it, before, beforeEach, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { ChromaWebhookService } from '../../dist-app/services/chromaWebhook.js';
import { ChromaHoldService } from '../../dist-app/services/chromaHold.js';

/* ── Helpers ──────────────────────────────────────────────────── */

function seedForWebhook(db: any, opts: Record<string, any> = {}) {
  const holdId = opts.hold_id || 'hold-1';
  const personId = opts.person_id || 'person-1';
  const serviceId = opts.service_id || 'svc-1';
  const stripeSessionId = opts.stripe_session_id || 'cs_test_123';

  // Seed location + service
  db.prepare(
    `INSERT OR IGNORE INTO chroma_locations (location_id, name, timezone)
     VALUES ('loc-1', 'Studio', 'America/New_York')`,
  ).run();
  db.prepare(
    `INSERT OR IGNORE INTO chroma_services
     (service_id, location_id, name, session_type, duration_minutes, price_cents, currency)
     VALUES (?, 'loc-1', 'Standard Capture', 'standard', 60, 10000, 'usd')`,
  ).run(serviceId);

  // Seed active hold with stripe session
  db.prepare(
    `INSERT INTO chroma_booking_holds
     (hold_id, person_id, service_id, resource_id, slot_start, slot_end,
      idempotency_key, status, stripe_session_id, expires_at, created_at)
     VALUES (?, ?, ?, 'res-1', '2026-03-15T10:00:00Z', '2026-03-15T11:00:00Z',
             ?, ?, ?, ?, ?)`,
  ).run(
    holdId,
    personId,
    serviceId,
    `key-${Math.random().toString(36).slice(2)}`,
    opts.status || 'active',
    stripeSessionId,
    new Date(Date.now() + 600_000).toISOString(),
    new Date().toISOString(),
  );
}

/* ── Tests ────────────────────────────────────────────────────── */

describe('ChromaWebhookService', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  describe('processCheckoutCompleted()', () => {
    it('creates a confirmed booking from an active hold', () => {
      seedForWebhook(db);
      const holdService = new ChromaHoldService(db);
      const webhookService = new ChromaWebhookService(db, holdService);

      const booking = webhookService.processCheckoutCompleted({
        provider_event_id: 'evt_001',
        stripe_session_id: 'cs_test_123',
        payment_intent_id: 'pi_abc',
        amount_total: 15000,
        currency: 'usd',
      });

      assert.ok(booking, 'Expected a booking to be returned');
      assert.equal(booking.status, 'confirmed');
    });

    it('returns booking with correct fields', () => {
      seedForWebhook(db);
      const holdService = new ChromaHoldService(db);
      const webhookService = new ChromaWebhookService(db, holdService);

      const booking = webhookService.processCheckoutCompleted({
        provider_event_id: 'evt_002',
        stripe_session_id: 'cs_test_123',
        payment_intent_id: 'pi_def',
        amount_total: 15000,
        currency: 'usd',
      });

      assert.ok(booking);
      assert.ok(booking.booking_id, 'booking_id should be set');
      assert.equal(booking.hold_id, 'hold-1');
      assert.equal(booking.person_id, 'person-1');
      assert.equal(booking.service_id, 'svc-1');
      assert.equal(booking.resource_id, 'res-1');
      assert.equal(booking.slot_start, '2026-03-15T10:00:00Z');
      assert.equal(booking.slot_end, '2026-03-15T11:00:00Z');
      assert.equal(booking.stripe_session_id, 'cs_test_123');
      assert.ok(booking.created_at);
      assert.ok(booking.updated_at);
    });

    it('updates hold status to converted', () => {
      seedForWebhook(db);
      const holdService = new ChromaHoldService(db);
      const webhookService = new ChromaWebhookService(db, holdService);

      webhookService.processCheckoutCompleted({
        provider_event_id: 'evt_003',
        stripe_session_id: 'cs_test_123',
      });

      const hold = db
        .prepare('SELECT status FROM chroma_booking_holds WHERE hold_id = ?')
        .get('hold-1');
      assert.equal(hold.status, 'converted');
    });

    it('records a payment event in chroma_payment_events', () => {
      seedForWebhook(db);
      const holdService = new ChromaHoldService(db);
      const webhookService = new ChromaWebhookService(db, holdService);

      webhookService.processCheckoutCompleted({
        provider_event_id: 'evt_004',
        stripe_session_id: 'cs_test_123',
      });

      const paymentEvent = db
        .prepare('SELECT * FROM chroma_payment_events WHERE provider_event_id = ?')
        .get('evt_004');
      assert.ok(paymentEvent, 'Payment event should be recorded');
      assert.equal(paymentEvent.provider_event_id, 'evt_004');
      assert.equal(paymentEvent.event_type, 'checkout.session.completed');
      assert.equal(paymentEvent.hold_id, 'hold-1');
      assert.ok(paymentEvent.processed_at);
    });

    it('sets booking_id on payment event after transaction', () => {
      seedForWebhook(db);
      const holdService = new ChromaHoldService(db);
      const webhookService = new ChromaWebhookService(db, holdService);

      const booking = webhookService.processCheckoutCompleted({
        provider_event_id: 'evt_005',
        stripe_session_id: 'cs_test_123',
      });

      assert.ok(booking);
      const paymentEvent = db
        .prepare('SELECT booking_id FROM chroma_payment_events WHERE provider_event_id = ?')
        .get('evt_005');
      assert.equal(paymentEvent.booking_id, booking.booking_id);
    });

    it('returns null for duplicate provider_event_id (idempotent)', () => {
      seedForWebhook(db);
      const holdService = new ChromaHoldService(db);
      const webhookService = new ChromaWebhookService(db, holdService);

      const first = webhookService.processCheckoutCompleted({
        provider_event_id: 'evt_006',
        stripe_session_id: 'cs_test_123',
      });
      assert.ok(first);

      const second = webhookService.processCheckoutCompleted({
        provider_event_id: 'evt_006',
        stripe_session_id: 'cs_test_123',
      });
      assert.equal(second, null);
    });

    it('returns null when no hold found for stripe_session_id', () => {
      seedForWebhook(db);
      const holdService = new ChromaHoldService(db);
      const webhookService = new ChromaWebhookService(db, holdService);

      const result = webhookService.processCheckoutCompleted({
        provider_event_id: 'evt_007',
        stripe_session_id: 'cs_NONEXISTENT',
      });
      assert.equal(result, null);
    });

    it('returns null when hold is expired', () => {
      seedForWebhook(db, { status: 'expired' });
      const holdService = new ChromaHoldService(db);
      const webhookService = new ChromaWebhookService(db, holdService);

      const result = webhookService.processCheckoutCompleted({
        provider_event_id: 'evt_008',
        stripe_session_id: 'cs_test_123',
      });
      assert.equal(result, null);
    });

    it('returns null when hold is released', () => {
      seedForWebhook(db, { status: 'released' });
      const holdService = new ChromaHoldService(db);
      const webhookService = new ChromaWebhookService(db, holdService);

      const result = webhookService.processCheckoutCompleted({
        provider_event_id: 'evt_009',
        stripe_session_id: 'cs_test_123',
      });
      assert.equal(result, null);
    });

    it('returns existing booking when hold is already converted', () => {
      seedForWebhook(db, { status: 'converted' });
      const holdService = new ChromaHoldService(db);
      const webhookService = new ChromaWebhookService(db, holdService);

      // Manually insert an existing booking for the converted hold
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO chroma_bookings
         (booking_id, hold_id, person_id, service_id, resource_id, slot_start, slot_end,
          status, price_cents, currency, stripe_session_id, created_at, updated_at)
         VALUES ('existing-booking-1', 'hold-1', 'person-1', 'svc-1', 'res-1',
                 '2026-03-15T10:00:00Z', '2026-03-15T11:00:00Z',
                 'confirmed', 10000, 'usd', 'cs_test_123', ?, ?)`,
      ).run(now, now);

      const result = webhookService.processCheckoutCompleted({
        provider_event_id: 'evt_010',
        stripe_session_id: 'cs_test_123',
      });

      assert.ok(result, 'Expected existing booking to be returned');
      assert.equal(result.booking_id, 'existing-booking-1');
    });

    it('uses amount_total from event when provided', () => {
      seedForWebhook(db);
      const holdService = new ChromaHoldService(db);
      const webhookService = new ChromaWebhookService(db, holdService);

      const booking = webhookService.processCheckoutCompleted({
        provider_event_id: 'evt_011',
        stripe_session_id: 'cs_test_123',
        amount_total: 25000,
      });

      assert.ok(booking);
      assert.equal(booking.price_cents, 25000);
    });

    it('falls back to service price_cents when no amount_total', () => {
      seedForWebhook(db);
      const holdService = new ChromaHoldService(db);
      const webhookService = new ChromaWebhookService(db, holdService);

      const booking = webhookService.processCheckoutCompleted({
        provider_event_id: 'evt_012',
        stripe_session_id: 'cs_test_123',
        // no amount_total provided
      });

      assert.ok(booking);
      assert.equal(booking.price_cents, 10000); // service price_cents from seed
    });

    it('uses currency from event when provided', () => {
      seedForWebhook(db);
      const holdService = new ChromaHoldService(db);
      const webhookService = new ChromaWebhookService(db, holdService);

      const booking = webhookService.processCheckoutCompleted({
        provider_event_id: 'evt_013',
        stripe_session_id: 'cs_test_123',
        amount_total: 5000,
        currency: 'eur',
      });

      assert.ok(booking);
      assert.equal(booking.currency, 'eur');
    });

    it('booking status is confirmed', () => {
      seedForWebhook(db);
      const holdService = new ChromaHoldService(db);
      const webhookService = new ChromaWebhookService(db, holdService);

      const booking = webhookService.processCheckoutCompleted({
        provider_event_id: 'evt_014',
        stripe_session_id: 'cs_test_123',
      });

      assert.ok(booking);
      assert.equal(booking.status, 'confirmed');

      // Also verify in the DB directly
      const row = db
        .prepare('SELECT status FROM chroma_bookings WHERE booking_id = ?')
        .get(booking.booking_id);
      assert.equal(row.status, 'confirmed');
    });

    it('stores stripe_payment_intent_id on booking when provided', () => {
      seedForWebhook(db);
      const holdService = new ChromaHoldService(db);
      const webhookService = new ChromaWebhookService(db, holdService);

      const booking = webhookService.processCheckoutCompleted({
        provider_event_id: 'evt_015',
        stripe_session_id: 'cs_test_123',
        payment_intent_id: 'pi_intent_xyz',
      });

      assert.ok(booking);
      assert.equal(booking.stripe_payment_intent_id, 'pi_intent_xyz');
    });
  });
});
