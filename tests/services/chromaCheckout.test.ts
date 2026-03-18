import { describe, it, before, beforeEach, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { ChromaCheckoutService } from '../../dist-app/services/chromaCheckout.js';

/* ------------------------------------------------------------------ */
/*  Mock Stripe helpers                                                */
/* ------------------------------------------------------------------ */

function mockStripe(overrides: Record<string, unknown> = {}) {
  return {
    isEnabled: () => true,
    createCheckoutSession: async (params: any) => ({
      sessionId: 'cs_test_123',
      url: 'https://checkout.stripe.com/test',
      ...overrides,
    }),
  };
}

function disabledStripe() {
  return { isEnabled: () => false };
}

/* ------------------------------------------------------------------ */
/*  Seed helpers                                                       */
/* ------------------------------------------------------------------ */

function seedHold(db: any, overrides: Record<string, unknown> = {}) {
  const holdId = (overrides.hold_id as string) || 'hold-1';
  const personId = (overrides.person_id as string) || 'person-1';
  const serviceId = (overrides.service_id as string) || 'svc-1';

  // Seed location + service
  db.prepare(
    `INSERT OR IGNORE INTO chroma_locations (location_id, name, timezone) VALUES ('loc-1','Studio','America/New_York')`,
  ).run();
  db.prepare(
    `INSERT OR IGNORE INTO chroma_services (service_id, location_id, name, session_type, duration_minutes, price_cents, currency) VALUES (?, 'loc-1', 'Standard Capture', 'standard', 60, 10000, 'usd')`,
  ).run(serviceId);

  // Seed hold
  const expiresAt =
    (overrides.expires_at as string) || new Date(Date.now() + 600_000).toISOString();
  db.prepare(
    `INSERT INTO chroma_booking_holds
       (hold_id, person_id, service_id, resource_id, slot_start, slot_end,
        idempotency_key, status, expires_at, created_at)
     VALUES (?, ?, ?, 'res-1', '2026-03-15T10:00:00Z', '2026-03-15T11:00:00Z', ?, ?, ?, ?)`,
  ).run(
    holdId,
    personId,
    serviceId,
    `key-${Math.random().toString(36).slice(2)}`,
    (overrides.status as string) || 'active',
    expiresAt,
    new Date().toISOString(),
  );
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('ChromaCheckoutService', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  // ---- 1. Successful checkout session ----------------------------

  it('createCheckoutSession() — returns checkout_url and stripe_session_id on success', async () => {
    seedHold(db);
    const svc = new ChromaCheckoutService(db, mockStripe());

    const result = await svc.createCheckoutSession({
      hold_id: 'hold-1',
      person_id: 'person-1',
      success_url: 'https://app.test/success',
      cancel_url: 'https://app.test/cancel',
    });

    assert.equal(result.checkout_url, 'https://checkout.stripe.com/test');
    assert.equal(result.stripe_session_id, 'cs_test_123');
    assert.equal(result.hold_id, 'hold-1');
  });

  // ---- 2. Stores stripe_session_id on hold row -------------------

  it('createCheckoutSession() — stores stripe_session_id on hold row in DB', async () => {
    seedHold(db);
    const svc = new ChromaCheckoutService(db, mockStripe());

    await svc.createCheckoutSession({
      hold_id: 'hold-1',
      person_id: 'person-1',
      success_url: 'https://app.test/success',
      cancel_url: 'https://app.test/cancel',
    });

    const hold = db.prepare('SELECT stripe_session_id FROM chroma_booking_holds WHERE hold_id = ?').get('hold-1');
    assert.equal(hold.stripe_session_id, 'cs_test_123');
  });

  // ---- 3. HOLD_NOT_FOUND -----------------------------------------

  it('createCheckoutSession() — throws HOLD_NOT_FOUND for nonexistent hold', async () => {
    const svc = new ChromaCheckoutService(db, mockStripe());

    await assert.rejects(
      () =>
        svc.createCheckoutSession({
          hold_id: 'no-such-hold',
          person_id: 'person-1',
          success_url: 'https://app.test/success',
          cancel_url: 'https://app.test/cancel',
        }),
      (err: Error) => {
        assert.equal(err.message, 'HOLD_NOT_FOUND');
        return true;
      },
    );
  });

  // ---- 4. FORBIDDEN when person_id mismatch ----------------------

  it('createCheckoutSession() — throws FORBIDDEN when person_id does not match', async () => {
    seedHold(db);
    const svc = new ChromaCheckoutService(db, mockStripe());

    await assert.rejects(
      () =>
        svc.createCheckoutSession({
          hold_id: 'hold-1',
          person_id: 'wrong-person',
          success_url: 'https://app.test/success',
          cancel_url: 'https://app.test/cancel',
        }),
      (err: Error) => {
        assert.equal(err.message, 'FORBIDDEN');
        return true;
      },
    );
  });

  // ---- 5. HOLD_NOT_ACTIVE when status=released -------------------

  it('createCheckoutSession() — throws HOLD_NOT_ACTIVE when hold is released', async () => {
    seedHold(db, { status: 'released' });
    const svc = new ChromaCheckoutService(db, mockStripe());

    await assert.rejects(
      () =>
        svc.createCheckoutSession({
          hold_id: 'hold-1',
          person_id: 'person-1',
          success_url: 'https://app.test/success',
          cancel_url: 'https://app.test/cancel',
        }),
      (err: Error) => {
        assert.equal(err.message, 'HOLD_NOT_ACTIVE');
        return true;
      },
    );
  });

  // ---- 6. HOLD_NOT_ACTIVE when status=expired --------------------

  it('createCheckoutSession() — throws HOLD_NOT_ACTIVE when hold is expired', async () => {
    seedHold(db, { status: 'expired' });
    const svc = new ChromaCheckoutService(db, mockStripe());

    await assert.rejects(
      () =>
        svc.createCheckoutSession({
          hold_id: 'hold-1',
          person_id: 'person-1',
          success_url: 'https://app.test/success',
          cancel_url: 'https://app.test/cancel',
        }),
      (err: Error) => {
        assert.equal(err.message, 'HOLD_NOT_ACTIVE');
        return true;
      },
    );
  });

  // ---- 7. HOLD_NOT_ACTIVE when status=converted ------------------

  it('createCheckoutSession() — throws HOLD_NOT_ACTIVE when hold is converted', async () => {
    seedHold(db, { status: 'converted' });
    const svc = new ChromaCheckoutService(db, mockStripe());

    await assert.rejects(
      () =>
        svc.createCheckoutSession({
          hold_id: 'hold-1',
          person_id: 'person-1',
          success_url: 'https://app.test/success',
          cancel_url: 'https://app.test/cancel',
        }),
      (err: Error) => {
        assert.equal(err.message, 'HOLD_NOT_ACTIVE');
        return true;
      },
    );
  });

  // ---- 8. HOLD_EXPIRED when TTL passed (auto-expires hold) ------

  it('createCheckoutSession() — throws HOLD_EXPIRED when expires_at is in the past and auto-expires the hold', async () => {
    seedHold(db, { expires_at: new Date(Date.now() - 60_000).toISOString() });
    const svc = new ChromaCheckoutService(db, mockStripe());

    await assert.rejects(
      () =>
        svc.createCheckoutSession({
          hold_id: 'hold-1',
          person_id: 'person-1',
          success_url: 'https://app.test/success',
          cancel_url: 'https://app.test/cancel',
        }),
      (err: Error) => {
        assert.equal(err.message, 'HOLD_EXPIRED');
        return true;
      },
    );

    // Verify the hold was auto-expired in the DB
    const hold = db.prepare('SELECT status FROM chroma_booking_holds WHERE hold_id = ?').get('hold-1');
    assert.equal(hold.status, 'expired');
  });

  // ---- 9. Idempotent: returns existing stripe_session_id ---------

  it('createCheckoutSession() — idempotent: returns existing stripe_session_id when already set', async () => {
    seedHold(db);
    // Pre-set a stripe_session_id on the hold
    db.prepare('UPDATE chroma_booking_holds SET stripe_session_id = ? WHERE hold_id = ?').run(
      'cs_existing_456',
      'hold-1',
    );

    const svc = new ChromaCheckoutService(db, mockStripe());

    const result = await svc.createCheckoutSession({
      hold_id: 'hold-1',
      person_id: 'person-1',
      success_url: 'https://app.test/success',
      cancel_url: 'https://app.test/cancel',
    });

    assert.equal(result.stripe_session_id, 'cs_existing_456');
    assert.equal(result.checkout_url, '');
    assert.equal(result.hold_id, 'hold-1');
  });

  // ---- 10. Stripe disabled: returns manual session ID -------------

  it('createCheckoutSession() — Stripe disabled: returns manual session ID and modified success_url', async () => {
    seedHold(db);
    const svc = new ChromaCheckoutService(db, disabledStripe());

    const result = await svc.createCheckoutSession({
      hold_id: 'hold-1',
      person_id: 'person-1',
      success_url: 'https://app.test/success',
      cancel_url: 'https://app.test/cancel',
    });

    assert.equal(result.stripe_session_id, 'manual_hold-1');
    assert.equal(result.checkout_url, 'https://app.test/success?manual=true');
    assert.equal(result.hold_id, 'hold-1');
  });

  // ---- 11. Stripe disabled: stores manual_ prefix on hold --------

  it('createCheckoutSession() — Stripe disabled: stores manual_ prefix session on hold', async () => {
    seedHold(db);
    const svc = new ChromaCheckoutService(db, disabledStripe());

    await svc.createCheckoutSession({
      hold_id: 'hold-1',
      person_id: 'person-1',
      success_url: 'https://app.test/success',
      cancel_url: 'https://app.test/cancel',
    });

    const hold = db.prepare('SELECT stripe_session_id FROM chroma_booking_holds WHERE hold_id = ?').get('hold-1');
    assert.equal(hold.stripe_session_id, 'manual_hold-1');
  });

  // ---- 12. Passes correct line_items to Stripe -------------------

  it('createCheckoutSession() — passes correct line_items to Stripe (price, name, description)', async () => {
    seedHold(db);
    let capturedParams: any;
    const stripe = {
      isEnabled: () => true,
      createCheckoutSession: async (params: any) => {
        capturedParams = params;
        return { sessionId: 'cs_test_789', url: 'https://checkout.stripe.com/test' };
      },
    };
    const svc = new ChromaCheckoutService(db, stripe);

    await svc.createCheckoutSession({
      hold_id: 'hold-1',
      person_id: 'person-1',
      success_url: 'https://app.test/success',
      cancel_url: 'https://app.test/cancel',
    });

    assert.ok(capturedParams, 'Stripe createCheckoutSession should have been called');
    assert.equal(capturedParams.line_items.length, 1);

    const item = capturedParams.line_items[0];
    assert.equal(item.price_data.unit_amount, 10000);
    assert.equal(item.price_data.currency, 'usd');
    assert.equal(item.price_data.product_data.name, 'Chroma Standard Capture');
    assert.ok(
      item.price_data.product_data.description.includes('standard capture session'),
      `Description should mention session_type: ${item.price_data.product_data.description}`,
    );
    assert.ok(
      item.price_data.product_data.description.includes('60 min'),
      `Description should mention duration: ${item.price_data.product_data.description}`,
    );
    assert.equal(item.quantity, 1);
  });

  // ---- 13. Passes success_url and cancel_url to Stripe -----------

  it('createCheckoutSession() — passes success_url and cancel_url to Stripe', async () => {
    seedHold(db);
    let capturedParams: any;
    const stripe = {
      isEnabled: () => true,
      createCheckoutSession: async (params: any) => {
        capturedParams = params;
        return { sessionId: 'cs_test_url', url: 'https://checkout.stripe.com/test' };
      },
    };
    const svc = new ChromaCheckoutService(db, stripe);

    await svc.createCheckoutSession({
      hold_id: 'hold-1',
      person_id: 'person-1',
      success_url: 'https://app.test/booking/success',
      cancel_url: 'https://app.test/booking/cancel',
    });

    assert.equal(capturedParams.success_url, 'https://app.test/booking/success');
    assert.equal(capturedParams.cancel_url, 'https://app.test/booking/cancel');
    assert.equal(capturedParams.mode, 'payment');
    assert.equal(capturedParams.client_reference_id, 'hold-1');
  });

  // ---- 14. SERVICE_NOT_FOUND when service missing ----------------

  it('createCheckoutSession() — throws SERVICE_NOT_FOUND when service does not exist in DB', async () => {
    // Seed hold with a service_id that will NOT have a matching chroma_services row
    seedHold(db, { service_id: 'svc-missing' });
    // Delete the service row to simulate missing service
    db.prepare('DELETE FROM chroma_services WHERE service_id = ?').run('svc-missing');

    const svc = new ChromaCheckoutService(db, mockStripe());

    await assert.rejects(
      () =>
        svc.createCheckoutSession({
          hold_id: 'hold-1',
          person_id: 'person-1',
          success_url: 'https://app.test/success',
          cancel_url: 'https://app.test/cancel',
        }),
      (err: Error) => {
        assert.equal(err.message, 'SERVICE_NOT_FOUND');
        return true;
      },
    );
  });

  // ---- 15. Metadata includes hold_id, service_id, resource_id, person_id

  it('createCheckoutSession() — metadata includes hold_id, service_id, resource_id, person_id', async () => {
    seedHold(db);
    let capturedParams: any;
    const stripe = {
      isEnabled: () => true,
      createCheckoutSession: async (params: any) => {
        capturedParams = params;
        return { sessionId: 'cs_test_meta', url: 'https://checkout.stripe.com/test' };
      },
    };
    const svc = new ChromaCheckoutService(db, stripe);

    await svc.createCheckoutSession({
      hold_id: 'hold-1',
      person_id: 'person-1',
      success_url: 'https://app.test/success',
      cancel_url: 'https://app.test/cancel',
    });

    assert.ok(capturedParams.metadata, 'metadata should be present');
    assert.equal(capturedParams.metadata.hold_id, 'hold-1');
    assert.equal(capturedParams.metadata.service_id, 'svc-1');
    assert.equal(capturedParams.metadata.resource_id, 'res-1');
    assert.equal(capturedParams.metadata.person_id, 'person-1');
  });
});
