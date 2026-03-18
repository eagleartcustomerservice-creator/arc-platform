/**
 * Chroma Availability Service
 *
 * Computes open time slots by expanding recurring weekly rules, then
 * subtracting blackout windows, existing bookings, and active holds.
 */

import { randomUUID } from 'crypto';

/* ── Row types ────────────────────────────────────────────────── */

export interface ChromaServiceRow {
  service_id: string;
  location_id: string;
  name: string;
  description: string | null;
  session_type: string;
  duration_minutes: number;
  price_cents: number;
  currency: string;
  status: string;
  max_artworks: number;
  created_at: string;
  updated_at: string;
}

export interface AvailableSlot {
  resource_id: string;
  resource_name: string;
  slot_start: string;   // ISO 8601
  slot_end: string;     // ISO 8601
  duration_minutes: number;
}

export interface AvailabilityRuleRow {
  rule_id: string;
  resource_id: string;
  service_id: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  effective_from: string;
  effective_until: string | null;
  created_at: string;
}

export interface BlackoutRow {
  blackout_id: string;
  resource_id: string | null;
  location_id: string | null;
  start_at: string;
  end_at: string;
  reason: string | null;
  created_at: string;
}

/* ── Service ──────────────────────────────────────────────────── */

export class ChromaAvailabilityService {
  constructor(
    private db: any,
    private logger?: any,
  ) {}

  /* ── Catalog ─────────────────────────────── */

  /** List active services, optionally filtered by location */
  listServices(locationId?: string): ChromaServiceRow[] {
    if (locationId) {
      return this.db
        .prepare(`SELECT * FROM chroma_services WHERE status = 'active' AND location_id = ? ORDER BY name`)
        .all(locationId);
    }
    return this.db
      .prepare(`SELECT * FROM chroma_services WHERE status = 'active' ORDER BY name`)
      .all();
  }

  /** Get a single service by ID */
  getService(serviceId: string): ChromaServiceRow | undefined {
    return this.db
      .prepare('SELECT * FROM chroma_services WHERE service_id = ?')
      .get(serviceId);
  }

  /* ── Slot Computation ────────────────────── */

  /**
   * Get available slots for a given service within a date range.
   *
   * Algorithm:
   * 1. Get all resources at the service's location
   * 2. Expand weekly availability rules into concrete windows
   * 3. Subtract blackout windows, active bookings, and active holds
   * 4. Return remaining slots grouped by date
   */
  getAvailableSlots(params: {
    service_id: string;
    start_date: string;  // YYYY-MM-DD
    end_date: string;    // YYYY-MM-DD
  }): AvailableSlot[] {
    const service = this.getService(params.service_id);
    if (!service) throw new Error('SERVICE_NOT_FOUND');

    const duration = service.duration_minutes;

    // Get active resources at service location
    const resources: Array<{ resource_id: string; name: string }> = this.db
      .prepare(`SELECT resource_id, name FROM chroma_resources WHERE location_id = ? AND status = 'active'`)
      .all(service.location_id);

    if (resources.length === 0) return [];

    const slots: AvailableSlot[] = [];
    const startDate = new Date(params.start_date + 'T00:00:00Z');
    const endDate = new Date(params.end_date + 'T23:59:59Z');

    for (const resource of resources) {
      // Get availability rules for this resource (optionally filtered to this service or generic)
      const rules: AvailabilityRuleRow[] = this.db
        .prepare(`
          SELECT * FROM chroma_availability_rules
          WHERE resource_id = ?
            AND (service_id IS NULL OR service_id = ?)
            AND effective_from <= ?
            AND (effective_until IS NULL OR effective_until >= ?)
          ORDER BY day_of_week, start_time
        `)
        .all(resource.resource_id, params.service_id, params.end_date, params.start_date);

      // Get blackout windows for this resource
      const blackouts: BlackoutRow[] = this.db
        .prepare(`
          SELECT * FROM chroma_blackout_windows
          WHERE (resource_id = ? OR location_id = (SELECT location_id FROM chroma_resources WHERE resource_id = ?))
            AND start_at < ?
            AND end_at > ?
        `)
        .all(resource.resource_id, resource.resource_id, params.end_date + 'T23:59:59', params.start_date + 'T00:00:00');

      // Get existing bookings for conflict detection
      const bookings: Array<{ slot_start: string; slot_end: string }> = this.db
        .prepare(`
          SELECT slot_start, slot_end FROM chroma_bookings
          WHERE resource_id = ?
            AND status NOT IN ('cancelled', 'no_show')
            AND slot_start < ?
            AND slot_end > ?
        `)
        .all(resource.resource_id, params.end_date + 'T23:59:59', params.start_date + 'T00:00:00');

      // Get active holds for conflict detection
      const holds: Array<{ slot_start: string; slot_end: string }> = this.db
        .prepare(`
          SELECT slot_start, slot_end FROM chroma_booking_holds
          WHERE resource_id = ?
            AND status = 'active'
            AND expires_at > datetime('now')
            AND slot_start < ?
            AND slot_end > ?
        `)
        .all(resource.resource_id, params.end_date + 'T23:59:59', params.start_date + 'T00:00:00');

      const conflicts = [...bookings, ...holds];

      // Expand rules into concrete slots day by day
      const current = new Date(startDate);
      while (current <= endDate) {
        const dayOfWeek = current.getUTCDay(); // 0=Sun … 6=Sat
        const dateStr = current.toISOString().slice(0, 10); // YYYY-MM-DD

        const dayRules = rules.filter((r) => r.day_of_week === dayOfWeek);

        for (const rule of dayRules) {
          // Parse rule times (HH:MM format)
          const [startH, startM] = rule.start_time.split(':').map(Number);
          const [endH, endM] = rule.end_time.split(':').map(Number);

          const windowStart = new Date(`${dateStr}T${String(startH).padStart(2, '0')}:${String(startM).padStart(2, '0')}:00Z`);
          const windowEnd = new Date(`${dateStr}T${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}:00Z`);

          // Generate slots at duration_minutes intervals
          const slotCursor = new Date(windowStart);
          while (slotCursor.getTime() + duration * 60_000 <= windowEnd.getTime()) {
            const slotStart = slotCursor.toISOString();
            const slotEnd = new Date(slotCursor.getTime() + duration * 60_000).toISOString();

            // Check blackout overlap
            const inBlackout = blackouts.some((b) => {
              const bStart = new Date(b.start_at).getTime();
              const bEnd = new Date(b.end_at).getTime();
              return slotCursor.getTime() < bEnd && (slotCursor.getTime() + duration * 60_000) > bStart;
            });

            // Check booking/hold conflict
            const hasConflict = conflicts.some((c) => {
              const cStart = new Date(c.slot_start).getTime();
              const cEnd = new Date(c.slot_end).getTime();
              return slotCursor.getTime() < cEnd && (slotCursor.getTime() + duration * 60_000) > cStart;
            });

            // Only past-filter: don't return slots in the past
            const isInPast = slotCursor.getTime() < Date.now();

            if (!inBlackout && !hasConflict && !isInPast) {
              slots.push({
                resource_id: resource.resource_id,
                resource_name: resource.name,
                slot_start: slotStart,
                slot_end: slotEnd,
                duration_minutes: duration,
              });
            }

            slotCursor.setTime(slotCursor.getTime() + duration * 60_000);
          }
        }

        current.setUTCDate(current.getUTCDate() + 1);
      }
    }

    // Sort by slot_start, then resource
    slots.sort((a, b) => a.slot_start.localeCompare(b.slot_start) || a.resource_name.localeCompare(b.resource_name));
    return slots;
  }

  /* ── Availability Rule CRUD (Ops) ────────── */

  createRule(rule: {
    resource_id: string;
    service_id?: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    effective_from: string;
    effective_until?: string;
  }): AvailabilityRuleRow {
    const rule_id = randomUUID();
    this.db
      .prepare(`
        INSERT INTO chroma_availability_rules
        (rule_id, resource_id, service_id, day_of_week, start_time, end_time, effective_from, effective_until)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        rule_id,
        rule.resource_id,
        rule.service_id || null,
        rule.day_of_week,
        rule.start_time,
        rule.end_time,
        rule.effective_from,
        rule.effective_until || null,
      );
    return this.db.prepare('SELECT * FROM chroma_availability_rules WHERE rule_id = ?').get(rule_id);
  }

  deleteRule(ruleId: string): void {
    const result = this.db
      .prepare('DELETE FROM chroma_availability_rules WHERE rule_id = ?')
      .run(ruleId);
    if (result.changes === 0) throw new Error('RULE_NOT_FOUND');
  }

  /* ── Blackout Window CRUD (Ops) ──────────── */

  createBlackout(blackout: {
    resource_id?: string;
    location_id?: string;
    start_at: string;
    end_at: string;
    reason?: string;
  }): BlackoutRow {
    const blackout_id = randomUUID();
    this.db
      .prepare(`
        INSERT INTO chroma_blackout_windows
        (blackout_id, resource_id, location_id, start_at, end_at, reason)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(
        blackout_id,
        blackout.resource_id || null,
        blackout.location_id || null,
        blackout.start_at,
        blackout.end_at,
        blackout.reason || null,
      );
    return this.db.prepare('SELECT * FROM chroma_blackout_windows WHERE blackout_id = ?').get(blackout_id);
  }

  deleteBlackout(blackoutId: string): void {
    const result = this.db
      .prepare('DELETE FROM chroma_blackout_windows WHERE blackout_id = ?')
      .run(blackoutId);
    if (result.changes === 0) throw new Error('BLACKOUT_NOT_FOUND');
  }
}
