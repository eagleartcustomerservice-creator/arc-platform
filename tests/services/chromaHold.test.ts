import { describe, it, before, beforeEach, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { ChromaHoldService } from '../../dist-app/services/chromaHold.js';

/* ── Helpers ─────────────────────────────────────────────────── */

function makeHoldParams(overrides: Record<string, unknown> = {}) {
  return {
    person_id: 'person-1',
    service_id: 'svc-1',
    resource_id: 'res-1',
    slot_start: '2026-03-15T10:00:00.000Z',
    slot_end: '2026-03-15T11:00:00.000Z',
    idempotency_key: `key-${Math.random().toString(36).slice(2)}`,
    ...overrides,
  };
}

/** Insert a hold row directly (bypasses service logic). */
function insertHoldDirect(
  db: any,
  overrides: Record<string, unknown> = {},
) {
  const defaults: Record<string, unknown> = {
    hold_id: `hold-${Math.random().toString(36).slice(2)}`,
    person_id: 'person-1',
    service_id: 'svc-1',
    resource_id: 'res-1',
    slot_start: '2026-03-15T10:00:00.000Z',
    slot_end: '2026-03-15T11:00:00.000Z',
    idempotency_key: `key-${Math.random().toString(36).slice(2)}`,
    status: 'active',
    stripe_session_id: null,
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    created_at: new Date().toISOString(),
  };
  const row = { ...defaults, ...overrides };
  db.prepare(`
    INSERT INTO chroma_booking_holds
    (hold_id, person_id, service_id, resource_id, slot_start, slot_end,
     idempotency_key, status, stripe_session_id, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    row.hold_id, row.person_id, row.service_id, row.resource_id,
    row.slot_start, row.slot_end, row.idempotency_key,
    row.status, row.stripe_session_id, row.expires_at, row.created_at,
  );
  return row;
}

/** Insert a booking row directly (for conflict tests). */
function insertBookingDirect(
  db: any,
  overrides: Record<string, unknown> = {},
) {
  const defaults: Record<string, unknown> = {
    booking_id: `bk-${Math.random().toString(36).slice(2)}`,
    hold_id: `hold-${Math.random().toString(36).slice(2)}`,
    person_id: 'person-1',
    service_id: 'svc-1',
    resource_id: 'res-1',
    slot_start: '2026-03-15T10:00:00.000Z',
    slot_end: '2026-03-15T11:00:00.000Z',
    status: 'confirmed',
    price_cents: 5000,
    currency: 'usd',
    stripe_session_id: 'cs_test_abc',
    stripe_payment_intent_id: null,
    capture_session_id: null,
    notes: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  const row = { ...defaults, ...overrides };
  db.prepare(`
    INSERT INTO chroma_bookings
    (booking_id, hold_id, person_id, service_id, resource_id,
     slot_start, slot_end, status, price_cents, currency,
     stripe_session_id, stripe_payment_intent_id, capture_session_id,
     notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    row.booking_id, row.hold_id, row.person_id, row.service_id,
    row.resource_id, row.slot_start, row.slot_end, row.status,
    row.price_cents, row.currency, row.stripe_session_id,
    row.stripe_payment_intent_id, row.capture_session_id, row.notes,
    row.created_at, row.updated_at,
  );
  return row;
}

/* ── Tests ───────────────────────────────────────────────────── */

describe('ChromaHoldService', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  /* ── static property ───────────────────────────────────────── */

  it('HOLD_TTL_MINUTES is 10', () => {
    assert.equal(ChromaHoldService.HOLD_TTL_MINUTES, 10);
  });

  /* ── createHold ────────────────────────────────────────────── */

  describe('createHold()', () => {
    it('creates a hold with correct fields and status=active', () => {
      const svc = new ChromaHoldService(db);
      const params = makeHoldParams();
      const hold = svc.createHold(params);

      assert.ok(hold.hold_id, 'hold_id should be set');
      assert.equal(hold.person_id, params.person_id);
      assert.equal(hold.service_id, params.service_id);
      assert.equal(hold.resource_id, params.resource_id);
      assert.equal(hold.slot_start, params.slot_start);
      assert.equal(hold.slot_end, params.slot_end);
      assert.equal(hold.idempotency_key, params.idempotency_key);
      assert.equal(hold.status, 'active');
      assert.equal(hold.stripe_session_id, null);
      assert.ok(hold.created_at, 'created_at should be set');
    });

    it('sets expires_at approximately 10 minutes from now', () => {
      const svc = new ChromaHoldService(db);
      const before = Date.now();
      const hold = svc.createHold(makeHoldParams());
      const after = Date.now();

      const expiresMs = new Date(hold.expires_at).getTime();
      const tenMinMs = 10 * 60_000;
      // expires_at should be between before+10min and after+10min
      assert.ok(expiresMs >= before + tenMinMs - 1000, 'expires_at too early');
      assert.ok(expiresMs <= after + tenMinMs + 1000, 'expires_at too late');
    });

    it('idempotent: same idempotency_key returns same hold', () => {
      const svc = new ChromaHoldService(db);
      const params = makeHoldParams();
      const hold1 = svc.createHold(params);
      const hold2 = svc.createHold(params);

      assert.equal(hold1.hold_id, hold2.hold_id);
      assert.equal(hold1.idempotency_key, hold2.idempotency_key);
    });

    it('throws IDEMPOTENCY_KEY_REUSED when key used for non-active hold', () => {
      const svc = new ChromaHoldService(db);
      const params = makeHoldParams();
      const hold = svc.createHold(params);

      // Release the hold so it becomes non-active
      svc.releaseHold(hold.hold_id, params.person_id);

      assert.throws(
        () => svc.createHold(params),
        { message: 'IDEMPOTENCY_KEY_REUSED' },
      );
    });

    it('throws SLOT_ALREADY_HELD when overlapping active hold exists', () => {
      const svc = new ChromaHoldService(db);
      svc.createHold(makeHoldParams());

      // Try to create another hold on the same resource + overlapping slot
      assert.throws(
        () => svc.createHold(makeHoldParams({
          slot_start: '2026-03-15T10:30:00.000Z',
          slot_end: '2026-03-15T11:30:00.000Z',
        })),
        { message: 'SLOT_ALREADY_HELD' },
      );
    });

    it('throws SLOT_ALREADY_BOOKED when overlapping booking exists', () => {
      const svc = new ChromaHoldService(db);

      // Insert a confirmed booking directly
      insertBookingDirect(db, {
        resource_id: 'res-1',
        slot_start: '2026-03-15T10:00:00.000Z',
        slot_end: '2026-03-15T11:00:00.000Z',
        status: 'confirmed',
      });

      assert.throws(
        () => svc.createHold(makeHoldParams()),
        { message: 'SLOT_ALREADY_BOOKED' },
      );
    });

    it('different resources do not conflict', () => {
      const svc = new ChromaHoldService(db);
      const hold1 = svc.createHold(makeHoldParams({ resource_id: 'res-1' }));
      const hold2 = svc.createHold(makeHoldParams({ resource_id: 'res-2' }));

      assert.notEqual(hold1.hold_id, hold2.hold_id);
      assert.equal(hold1.status, 'active');
      assert.equal(hold2.status, 'active');
    });

    it('expired hold on same idempotency key gets replaced', () => {
      const svc = new ChromaHoldService(db);
      const idemKey = `key-replace-${Math.random().toString(36).slice(2)}`;

      // Insert a hold that is already expired (active but expires_at in the past)
      // Use a date far in the past so SQLite datetime comparison works
      insertHoldDirect(db, {
        hold_id: 'hold-old',
        idempotency_key: idemKey,
        status: 'active',
        expires_at: '2020-01-01T00:00:00.000Z',
      });

      // Creating with the same idempotency key should expire the old one and create new
      const newHold = svc.createHold(makeHoldParams({ idempotency_key: idemKey }));
      assert.ok(newHold.hold_id, 'new hold should be created');
      assert.notEqual(newHold.hold_id, 'hold-old');
      assert.equal(newHold.status, 'active');
    });

    it('non-overlapping time slots on same resource do not conflict', () => {
      const svc = new ChromaHoldService(db);
      const hold1 = svc.createHold(makeHoldParams({
        slot_start: '2026-03-15T08:00:00.000Z',
        slot_end: '2026-03-15T09:00:00.000Z',
      }));
      const hold2 = svc.createHold(makeHoldParams({
        slot_start: '2026-03-15T11:00:00.000Z',
        slot_end: '2026-03-15T12:00:00.000Z',
      }));

      assert.equal(hold1.status, 'active');
      assert.equal(hold2.status, 'active');
    });
  });

  /* ── releaseHold ───────────────────────────────────────────── */

  describe('releaseHold()', () => {
    it('sets status to released', () => {
      const svc = new ChromaHoldService(db);
      const hold = svc.createHold(makeHoldParams());
      svc.releaseHold(hold.hold_id, 'person-1');

      const updated = svc.getHold(hold.hold_id);
      assert.equal(updated!.status, 'released');
    });

    it('throws HOLD_NOT_FOUND for nonexistent hold', () => {
      const svc = new ChromaHoldService(db);
      assert.throws(
        () => svc.releaseHold('nonexistent-id', 'person-1'),
        { message: 'HOLD_NOT_FOUND' },
      );
    });

    it('throws FORBIDDEN for wrong person', () => {
      const svc = new ChromaHoldService(db);
      const hold = svc.createHold(makeHoldParams({ person_id: 'person-1' }));

      assert.throws(
        () => svc.releaseHold(hold.hold_id, 'person-other'),
        { message: 'FORBIDDEN' },
      );
    });

    it('throws HOLD_NOT_ACTIVE for already released hold', () => {
      const svc = new ChromaHoldService(db);
      const hold = svc.createHold(makeHoldParams());
      svc.releaseHold(hold.hold_id, 'person-1');

      assert.throws(
        () => svc.releaseHold(hold.hold_id, 'person-1'),
        { message: 'HOLD_NOT_ACTIVE' },
      );
    });
  });

  /* ── getHold ───────────────────────────────────────────────── */

  describe('getHold()', () => {
    it('returns hold by ID', () => {
      const svc = new ChromaHoldService(db);
      const hold = svc.createHold(makeHoldParams());
      const fetched = svc.getHold(hold.hold_id);

      assert.ok(fetched);
      assert.equal(fetched.hold_id, hold.hold_id);
      assert.equal(fetched.status, 'active');
    });

    it('returns undefined for nonexistent hold', () => {
      const svc = new ChromaHoldService(db);
      const result = svc.getHold('no-such-hold');
      assert.equal(result, undefined);
    });
  });

  /* ── getHoldByStripeSession ────────────────────────────────── */

  describe('getHoldByStripeSession()', () => {
    it('returns hold by stripe session ID', () => {
      const svc = new ChromaHoldService(db);
      const hold = svc.createHold(makeHoldParams());
      svc.attachStripeSession(hold.hold_id, 'cs_test_123');

      const fetched = svc.getHoldByStripeSession('cs_test_123');
      assert.ok(fetched);
      assert.equal(fetched.hold_id, hold.hold_id);
      assert.equal(fetched.stripe_session_id, 'cs_test_123');
    });

    it('returns undefined when no match', () => {
      const svc = new ChromaHoldService(db);
      const result = svc.getHoldByStripeSession('cs_nonexistent');
      assert.equal(result, undefined);
    });
  });

  /* ── convertHold ───────────────────────────────────────────── */

  describe('convertHold()', () => {
    it('sets status to converted', () => {
      const svc = new ChromaHoldService(db);
      const hold = svc.createHold(makeHoldParams());
      const converted = svc.convertHold(hold.hold_id);

      assert.equal(converted.status, 'converted');
      assert.equal(converted.hold_id, hold.hold_id);
    });

    it('throws HOLD_NOT_FOUND for nonexistent hold', () => {
      const svc = new ChromaHoldService(db);
      assert.throws(
        () => svc.convertHold('no-such-hold'),
        { message: 'HOLD_NOT_FOUND' },
      );
    });

    it('throws HOLD_NOT_ACTIVE for released hold', () => {
      const svc = new ChromaHoldService(db);
      const hold = svc.createHold(makeHoldParams());
      svc.releaseHold(hold.hold_id, 'person-1');

      assert.throws(
        () => svc.convertHold(hold.hold_id),
        { message: 'HOLD_NOT_ACTIVE' },
      );
    });

    it('throws HOLD_NOT_ACTIVE for expired hold', () => {
      const svc = new ChromaHoldService(db);

      // Insert an expired hold directly
      insertHoldDirect(db, {
        hold_id: 'hold-expired',
        status: 'expired',
      });

      assert.throws(
        () => svc.convertHold('hold-expired'),
        { message: 'HOLD_NOT_ACTIVE' },
      );
    });
  });

  /* ── attachStripeSession ───────────────────────────────────── */

  describe('attachStripeSession()', () => {
    it('stores stripe session ID on the hold', () => {
      const svc = new ChromaHoldService(db);
      const hold = svc.createHold(makeHoldParams());

      svc.attachStripeSession(hold.hold_id, 'cs_live_xyz');

      const updated = svc.getHold(hold.hold_id);
      assert.equal(updated!.stripe_session_id, 'cs_live_xyz');
    });
  });

  /* ── expireStaleHolds ──────────────────────────────────────── */

  describe('expireStaleHolds()', () => {
    it('expires holds past their expires_at', () => {
      const svc = new ChromaHoldService(db);

      // Insert a hold with expires_at far in the past (different date so comparison works)
      insertHoldDirect(db, {
        hold_id: 'hold-stale',
        status: 'active',
        expires_at: '2020-01-01T00:00:00.000Z',
        idempotency_key: 'stale-key-1',
      });

      const count = svc.expireStaleHolds();
      assert.equal(count, 1);

      const hold = svc.getHold('hold-stale');
      assert.equal(hold!.status, 'expired');
    });

    it('does not expire non-active holds', () => {
      const svc = new ChromaHoldService(db);

      // Insert a released hold with expires_at in the past
      insertHoldDirect(db, {
        hold_id: 'hold-released',
        status: 'released',
        expires_at: '2020-01-01T00:00:00.000Z',
        idempotency_key: 'released-key-1',
      });

      // Insert a converted hold with expires_at in the past
      insertHoldDirect(db, {
        hold_id: 'hold-converted',
        status: 'converted',
        expires_at: '2020-01-01T00:00:00.000Z',
        idempotency_key: 'converted-key-1',
      });

      const count = svc.expireStaleHolds();
      assert.equal(count, 0);

      // Verify statuses unchanged
      assert.equal(svc.getHold('hold-released')!.status, 'released');
      assert.equal(svc.getHold('hold-converted')!.status, 'converted');
    });

    it('returns 0 when no stale holds exist', () => {
      const svc = new ChromaHoldService(db);
      const count = svc.expireStaleHolds();
      assert.equal(count, 0);
    });

    it('does not expire holds with future expires_at', () => {
      const svc = new ChromaHoldService(db);

      // Insert a hold with expires_at far in the future
      insertHoldDirect(db, {
        hold_id: 'hold-future',
        status: 'active',
        expires_at: '2030-12-31T23:59:59.000Z',
        idempotency_key: 'future-key-1',
      });

      const count = svc.expireStaleHolds();
      assert.equal(count, 0);
      assert.equal(svc.getHold('hold-future')!.status, 'active');
    });
  });

  /* ── booking conflict edge cases ───────────────────────────── */

  describe('booking conflict edge cases', () => {
    it('cancelled bookings do not block slot', () => {
      const svc = new ChromaHoldService(db);

      insertBookingDirect(db, {
        resource_id: 'res-1',
        slot_start: '2026-03-15T10:00:00.000Z',
        slot_end: '2026-03-15T11:00:00.000Z',
        status: 'cancelled',
      });

      // Should succeed because cancelled bookings are excluded
      const hold = svc.createHold(makeHoldParams());
      assert.equal(hold.status, 'active');
    });

    it('no_show bookings do not block slot', () => {
      const svc = new ChromaHoldService(db);

      insertBookingDirect(db, {
        resource_id: 'res-1',
        slot_start: '2026-03-15T10:00:00.000Z',
        slot_end: '2026-03-15T11:00:00.000Z',
        status: 'no_show',
      });

      // Should succeed because no_show bookings are excluded
      const hold = svc.createHold(makeHoldParams());
      assert.equal(hold.status, 'active');
    });
  });
});
