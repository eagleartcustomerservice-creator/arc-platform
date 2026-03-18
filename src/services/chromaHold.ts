/**
 * Chroma Hold Service
 *
 * Creates, releases, expires, and converts 10-minute booking holds.
 * Idempotent via unique idempotency_key on each hold.
 */

import { randomUUID } from 'crypto';

/* ── Types ────────────────────────────────────────────────────── */

export interface ChromaBookingHoldRow {
  hold_id: string;
  person_id: string;
  service_id: string;
  resource_id: string;
  slot_start: string;
  slot_end: string;
  idempotency_key: string;
  status: 'active' | 'released' | 'expired' | 'converted';
  stripe_session_id: string | null;
  expires_at: string;
  created_at: string;
}

/* ── Service ──────────────────────────────────────────────────── */

export class ChromaHoldService {
  static readonly HOLD_TTL_MINUTES = 10;

  constructor(
    private db: any,
    private logger?: any,
  ) {}

  /**
   * Create a 10-minute hold on a time slot.
   *
   * Idempotent: if a hold with the same idempotency_key already exists
   * and is still active, returns the existing hold.
   */
  createHold(params: {
    person_id: string;
    service_id: string;
    resource_id: string;
    slot_start: string;
    slot_end: string;
    idempotency_key: string;
  }): ChromaBookingHoldRow {
    // Check for existing hold with this idempotency key
    const existing = this.db
      .prepare('SELECT * FROM chroma_booking_holds WHERE idempotency_key = ?')
      .get(params.idempotency_key) as ChromaBookingHoldRow | undefined;

    if (existing) {
      // If active and not expired, return it (idempotent)
      if (existing.status === 'active' && new Date(existing.expires_at) > new Date()) {
        return existing;
      }
      // If expired/released/converted, we allow re-creation with a new hold
      // (but the UNIQUE constraint means we need a new idempotency_key or it was already used)
      // In practice the client should generate a new key for retries after expiry
      if (existing.status !== 'active') {
        throw new Error('IDEMPOTENCY_KEY_REUSED');
      }
      // Expired active hold — expire it first then proceed
      this.db
        .prepare(`UPDATE chroma_booking_holds SET status = 'expired' WHERE hold_id = ?`)
        .run(existing.hold_id);
    }

    // Verify slot is still available (no overlapping active holds or bookings)
    const conflictingHold = this.db
      .prepare(`
        SELECT hold_id FROM chroma_booking_holds
        WHERE resource_id = ?
          AND status = 'active'
          AND expires_at > datetime('now')
          AND slot_start < ?
          AND slot_end > ?
        LIMIT 1
      `)
      .get(params.resource_id, params.slot_end, params.slot_start);

    if (conflictingHold) {
      throw new Error('SLOT_ALREADY_HELD');
    }

    const conflictingBooking = this.db
      .prepare(`
        SELECT booking_id FROM chroma_bookings
        WHERE resource_id = ?
          AND status NOT IN ('cancelled', 'no_show')
          AND slot_start < ?
          AND slot_end > ?
        LIMIT 1
      `)
      .get(params.resource_id, params.slot_end, params.slot_start);

    if (conflictingBooking) {
      throw new Error('SLOT_ALREADY_BOOKED');
    }

    // Create the hold with 10-minute TTL
    const hold_id = randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ChromaHoldService.HOLD_TTL_MINUTES * 60_000);

    // Use idempotency key — if existing was expired above, we need new key
    // But since UNIQUE constraint, and we didn't delete the old row, we can't re-insert
    // So only allow creation if no existing row
    if (existing) {
      // We expired it above — delete and re-insert
      this.db
        .prepare('DELETE FROM chroma_booking_holds WHERE hold_id = ?')
        .run(existing.hold_id);
    }

    this.db
      .prepare(`
        INSERT INTO chroma_booking_holds
        (hold_id, person_id, service_id, resource_id, slot_start, slot_end, idempotency_key, status, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
      `)
      .run(
        hold_id,
        params.person_id,
        params.service_id,
        params.resource_id,
        params.slot_start,
        params.slot_end,
        params.idempotency_key,
        expiresAt.toISOString(),
        now.toISOString(),
      );

    this.logger?.info({ hold_id, person_id: params.person_id, slot_start: params.slot_start }, 'Booking hold created');

    return this.db
      .prepare('SELECT * FROM chroma_booking_holds WHERE hold_id = ?')
      .get(hold_id);
  }

  /** Release a hold manually (user cancels before payment) */
  releaseHold(holdId: string, personId: string): void {
    const hold = this.getHold(holdId);
    if (!hold) throw new Error('HOLD_NOT_FOUND');
    if (hold.person_id !== personId) throw new Error('FORBIDDEN');
    if (hold.status !== 'active') throw new Error('HOLD_NOT_ACTIVE');

    this.db
      .prepare(`UPDATE chroma_booking_holds SET status = 'released' WHERE hold_id = ?`)
      .run(holdId);

    this.logger?.info({ hold_id: holdId }, 'Booking hold released');
  }

  /** Get a hold by ID */
  getHold(holdId: string): ChromaBookingHoldRow | undefined {
    return this.db
      .prepare('SELECT * FROM chroma_booking_holds WHERE hold_id = ?')
      .get(holdId);
  }

  /** Get a hold by stripe session ID */
  getHoldByStripeSession(stripeSessionId: string): ChromaBookingHoldRow | undefined {
    return this.db
      .prepare('SELECT * FROM chroma_booking_holds WHERE stripe_session_id = ?')
      .get(stripeSessionId);
  }

  /** Convert hold to 'converted' after successful payment */
  convertHold(holdId: string): ChromaBookingHoldRow {
    const hold = this.getHold(holdId);
    if (!hold) throw new Error('HOLD_NOT_FOUND');
    if (hold.status !== 'active') throw new Error('HOLD_NOT_ACTIVE');

    this.db
      .prepare(`UPDATE chroma_booking_holds SET status = 'converted' WHERE hold_id = ?`)
      .run(holdId);

    this.logger?.info({ hold_id: holdId }, 'Booking hold converted to booking');

    return this.db
      .prepare('SELECT * FROM chroma_booking_holds WHERE hold_id = ?')
      .get(holdId);
  }

  /** Attach Stripe checkout session ID to hold */
  attachStripeSession(holdId: string, stripeSessionId: string): void {
    this.db
      .prepare('UPDATE chroma_booking_holds SET stripe_session_id = ? WHERE hold_id = ?')
      .run(stripeSessionId, holdId);
  }

  /**
   * Expire all stale holds where TTL has passed.
   * Called periodically by background timer (every 60s).
   * Returns count of expired holds.
   */
  expireStaleHolds(): number {
    const result = this.db
      .prepare(`
        UPDATE chroma_booking_holds
        SET status = 'expired'
        WHERE status = 'active'
          AND expires_at < datetime('now')
      `)
      .run();

    if (result.changes > 0) {
      this.logger?.info({ count: result.changes }, 'Expired stale booking holds');
    }

    return result.changes;
  }
}
