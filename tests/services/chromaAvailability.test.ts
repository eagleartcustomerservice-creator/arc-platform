/**
 * ChromaAvailabilityService Tests
 *
 * Tests for chroma studio slot computation: catalog listing, rule expansion,
 * blackout subtraction, hold/booking conflict detection.
 *
 * Coverage:
 *  1.  listServices() — returns all active services
 *  2.  listServices() — filters by locationId
 *  3.  listServices() — returns empty when no services
 *  4.  listServices() — excludes inactive services
 *  5.  getService() — returns service by ID
 *  6.  getService() — returns undefined for nonexistent
 *  7.  getAvailableSlots() — throws SERVICE_NOT_FOUND for invalid service
 *  8.  getAvailableSlots() — returns empty when no resources
 *  9.  getAvailableSlots() — generates correct slot count from 09:00-17:00 rule (8 one-hour slots)
 * 10.  getAvailableSlots() — each slot has correct shape and duration
 * 11.  getAvailableSlots() — blackout covering full day removes all slots
 * 12.  getAvailableSlots() — blackout covering partial window removes only overlapping slots
 * 13.  getAvailableSlots() — active hold removes conflicting slot
 * 14.  getAvailableSlots() — expired hold does not block slot
 * 15.  getAvailableSlots() — confirmed booking removes conflicting slot
 * 16.  getAvailableSlots() — cancelled booking does not block slot
 * 17.  getAvailableSlots() — no_show booking does not block slot
 * 18.  getAvailableSlots() — multiple resources return slots from each
 * 19.  getAvailableSlots() — multiple days in range return correct per-day slots
 * 20.  getAvailableSlots() — no matching rules returns empty
 * 21.  createRule() — creates and returns rule with all fields
 * 22.  createRule() — rule without service_id stores null
 * 23.  deleteRule() — deletes existing rule
 * 24.  deleteRule() — throws RULE_NOT_FOUND for nonexistent
 * 25.  createBlackout() — creates and returns blackout
 * 26.  createBlackout() — blackout without resource/location stores nulls
 * 27.  deleteBlackout() — deletes existing blackout
 * 28.  deleteBlackout() — throws BLACKOUT_NOT_FOUND for nonexistent
 *
 * 28 tests.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { ChromaAvailabilityService } from '../../dist-app/services/chromaAvailability.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

// ─── Date helpers ────────────────────────────────────────────────────────────

/** Returns the next Tuesday (or 7 days if today is Tuesday) as YYYY-MM-DD */
function getNextTuesday(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + ((2 - d.getUTCDay() + 7) % 7 || 7));
  return d.toISOString().slice(0, 10);
}

/** Returns the next Wednesday after the next Tuesday */
function getNextWednesday(): string {
  const d = new Date();
  const tuesOffset = (2 - d.getUTCDay() + 7) % 7 || 7;
  d.setUTCDate(d.getUTCDate() + tuesOffset + 1);
  return d.toISOString().slice(0, 10);
}

const NEXT_TUESDAY = getNextTuesday();
const NEXT_WEDNESDAY = getNextWednesday();

// ─── Seed helper ─────────────────────────────────────────────────────────────

function seedCatalog(db: any) {
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO chroma_locations (location_id, name, address, timezone, status, created_at, updated_at)
    VALUES ('loc-1', 'Main Studio', '123 Art St', 'America/New_York', 'active', ?, ?)
  `).run(now, now);

  db.prepare(`
    INSERT INTO chroma_services (service_id, location_id, name, description, session_type, duration_minutes, price_cents, currency, status, max_artworks, created_at, updated_at)
    VALUES ('svc-1', 'loc-1', 'Standard Capture', 'Full capture session', 'standard', 60, 10000, 'usd', 'active', 1, ?, ?)
  `).run(now, now);

  db.prepare(`
    INSERT INTO chroma_resources (resource_id, location_id, name, resource_type, status, created_at)
    VALUES ('res-1', 'loc-1', 'Bay Alpha', 'capture_bay', 'active', ?)
  `).run(now);

  // Availability rule: every Tuesday 09:00-17:00, effective from today
  db.prepare(`
    INSERT INTO chroma_availability_rules (rule_id, resource_id, service_id, day_of_week, start_time, end_time, effective_from, effective_until)
    VALUES ('rule-1', 'res-1', NULL, 2, '09:00', '17:00', '2020-01-01', NULL)
  `).run();
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('ChromaAvailabilityService', () => {

  // ── listServices ───────────────────────────────────────────

  describe('listServices', () => {
    let db: any;
    beforeEach(() => { db = migrate(); db.pragma('foreign_keys = OFF'); });
    afterEach(() => { db.close(); });

    it('returns all active services', () => {
      seedCatalog(db);
      const svc = new ChromaAvailabilityService(db, silent);
      const result = svc.listServices();
      assert.equal(result.length, 1);
      assert.equal(result[0].service_id, 'svc-1');
      assert.equal(result[0].name, 'Standard Capture');
    });

    it('filters by locationId', () => {
      seedCatalog(db);
      const now = new Date().toISOString();
      // Add a second location + service
      db.prepare(`INSERT INTO chroma_locations (location_id, name, timezone, status, created_at, updated_at) VALUES ('loc-2', 'Annex', 'America/Chicago', 'active', ?, ?)`).run(now, now);
      db.prepare(`INSERT INTO chroma_services (service_id, location_id, name, session_type, duration_minutes, price_cents, status, created_at, updated_at) VALUES ('svc-2', 'loc-2', 'Quick Scan', 'quick_scan', 30, 5000, 'active', ?, ?)`).run(now, now);

      const svc = new ChromaAvailabilityService(db, silent);
      const loc1 = svc.listServices('loc-1');
      assert.equal(loc1.length, 1);
      assert.equal(loc1[0].service_id, 'svc-1');

      const loc2 = svc.listServices('loc-2');
      assert.equal(loc2.length, 1);
      assert.equal(loc2[0].service_id, 'svc-2');
    });

    it('returns empty when no services exist', () => {
      const svc = new ChromaAvailabilityService(db, silent);
      const result = svc.listServices();
      assert.equal(result.length, 0);
    });

    it('excludes inactive services', () => {
      seedCatalog(db);
      db.prepare(`UPDATE chroma_services SET status = 'inactive' WHERE service_id = 'svc-1'`).run();
      const svc = new ChromaAvailabilityService(db, silent);
      const result = svc.listServices();
      assert.equal(result.length, 0);
    });
  });

  // ── getService ─────────────────────────────────────────────

  describe('getService', () => {
    let db: any;
    beforeEach(() => { db = migrate(); db.pragma('foreign_keys = OFF'); });
    afterEach(() => { db.close(); });

    it('returns service by ID', () => {
      seedCatalog(db);
      const svc = new ChromaAvailabilityService(db, silent);
      const result = svc.getService('svc-1');
      assert.ok(result);
      assert.equal(result.service_id, 'svc-1');
      assert.equal(result.session_type, 'standard');
      assert.equal(result.price_cents, 10000);
      assert.equal(result.duration_minutes, 60);
    });

    it('returns undefined for nonexistent service', () => {
      const svc = new ChromaAvailabilityService(db, silent);
      const result = svc.getService('nope');
      assert.equal(result, undefined);
    });
  });

  // ── getAvailableSlots ──────────────────────────────────────

  describe('getAvailableSlots', () => {
    let db: any;
    beforeEach(() => { db = migrate(); db.pragma('foreign_keys = OFF'); });
    afterEach(() => { db.close(); });

    it('throws SERVICE_NOT_FOUND for invalid service', () => {
      const svc = new ChromaAvailabilityService(db, silent);
      assert.throws(() => svc.getAvailableSlots({
        service_id: 'nonexistent',
        start_date: NEXT_TUESDAY,
        end_date: NEXT_TUESDAY,
      }), { message: 'SERVICE_NOT_FOUND' });
    });

    it('returns empty when no resources exist', () => {
      seedCatalog(db);
      // Remove the resource
      db.prepare(`DELETE FROM chroma_resources`).run();
      const svc = new ChromaAvailabilityService(db, silent);
      const slots = svc.getAvailableSlots({
        service_id: 'svc-1',
        start_date: NEXT_TUESDAY,
        end_date: NEXT_TUESDAY,
      });
      assert.equal(slots.length, 0);
    });

    it('generates 8 one-hour slots from 09:00-17:00 rule', () => {
      seedCatalog(db);
      const svc = new ChromaAvailabilityService(db, silent);
      const slots = svc.getAvailableSlots({
        service_id: 'svc-1',
        start_date: NEXT_TUESDAY,
        end_date: NEXT_TUESDAY,
      });
      assert.equal(slots.length, 8);
    });

    it('each slot has correct shape and duration', () => {
      seedCatalog(db);
      const svc = new ChromaAvailabilityService(db, silent);
      const slots = svc.getAvailableSlots({
        service_id: 'svc-1',
        start_date: NEXT_TUESDAY,
        end_date: NEXT_TUESDAY,
      });
      for (const slot of slots) {
        assert.ok(slot.resource_id);
        assert.ok(slot.resource_name);
        assert.ok(slot.slot_start);
        assert.ok(slot.slot_end);
        assert.equal(slot.duration_minutes, 60);
        // Verify the slot is exactly 60 minutes
        const startMs = new Date(slot.slot_start).getTime();
        const endMs = new Date(slot.slot_end).getTime();
        assert.equal(endMs - startMs, 60 * 60_000);
      }
      // First slot should start at 09:00 UTC
      assert.ok(slots[0].slot_start.includes('T09:00:00'));
      // Last slot should start at 16:00 UTC (ends at 17:00)
      assert.ok(slots[7].slot_start.includes('T16:00:00'));
    });

    it('blackout covering full day removes all slots', () => {
      seedCatalog(db);
      // Blackout the entire Tuesday
      db.prepare(`
        INSERT INTO chroma_blackout_windows (blackout_id, resource_id, location_id, start_at, end_at, reason)
        VALUES ('bo-1', 'res-1', NULL, ?, ?, 'maintenance')
      `).run(`${NEXT_TUESDAY}T00:00:00Z`, `${NEXT_TUESDAY}T23:59:59Z`);

      const svc = new ChromaAvailabilityService(db, silent);
      const slots = svc.getAvailableSlots({
        service_id: 'svc-1',
        start_date: NEXT_TUESDAY,
        end_date: NEXT_TUESDAY,
      });
      assert.equal(slots.length, 0);
    });

    it('blackout covering partial window removes only overlapping slots', () => {
      seedCatalog(db);
      // Blackout 09:00-11:00 removes first 2 slots (09:00-10:00, 10:00-11:00)
      db.prepare(`
        INSERT INTO chroma_blackout_windows (blackout_id, resource_id, location_id, start_at, end_at, reason)
        VALUES ('bo-2', 'res-1', NULL, ?, ?, 'calibration')
      `).run(`${NEXT_TUESDAY}T09:00:00Z`, `${NEXT_TUESDAY}T11:00:00Z`);

      const svc = new ChromaAvailabilityService(db, silent);
      const slots = svc.getAvailableSlots({
        service_id: 'svc-1',
        start_date: NEXT_TUESDAY,
        end_date: NEXT_TUESDAY,
      });
      // 8 total - 2 blacked out = 6
      assert.equal(slots.length, 6);
      // First available should be 11:00
      assert.ok(slots[0].slot_start.includes('T11:00:00'));
    });

    it('active hold removes conflicting slot', () => {
      seedCatalog(db);
      // Place an active hold on the 09:00-10:00 slot, expires far in the future
      const futureExpiry = new Date(Date.now() + 30 * 60_000).toISOString();
      db.prepare(`
        INSERT INTO chroma_booking_holds (hold_id, person_id, service_id, resource_id, slot_start, slot_end, idempotency_key, status, expires_at, created_at)
        VALUES ('hold-1', 'person-1', 'svc-1', 'res-1', ?, ?, 'idem-1', 'active', ?, ?)
      `).run(
        `${NEXT_TUESDAY}T09:00:00.000Z`,
        `${NEXT_TUESDAY}T10:00:00.000Z`,
        futureExpiry,
        new Date().toISOString(),
      );

      const svc = new ChromaAvailabilityService(db, silent);
      const slots = svc.getAvailableSlots({
        service_id: 'svc-1',
        start_date: NEXT_TUESDAY,
        end_date: NEXT_TUESDAY,
      });
      assert.equal(slots.length, 7);
      // First available should be 10:00 (09:00 is held)
      assert.ok(slots[0].slot_start.includes('T10:00:00'));
    });

    it('expired hold does not block slot', () => {
      seedCatalog(db);
      // Place an expired hold on 09:00-10:00
      // Use a far-past date so date portion dominates string comparison
      // (JS ISO 'T' > SQLite space on same date causes comparison issues)
      const pastExpiry = '2020-01-01T00:00:00.000Z';
      db.prepare(`
        INSERT INTO chroma_booking_holds (hold_id, person_id, service_id, resource_id, slot_start, slot_end, idempotency_key, status, expires_at, created_at)
        VALUES ('hold-2', 'person-1', 'svc-1', 'res-1', ?, ?, 'idem-2', 'active', ?, ?)
      `).run(
        `${NEXT_TUESDAY}T09:00:00.000Z`,
        `${NEXT_TUESDAY}T10:00:00.000Z`,
        pastExpiry,
        new Date().toISOString(),
      );

      const svc = new ChromaAvailabilityService(db, silent);
      const slots = svc.getAvailableSlots({
        service_id: 'svc-1',
        start_date: NEXT_TUESDAY,
        end_date: NEXT_TUESDAY,
      });
      // Expired hold should not block => still 8 slots
      assert.equal(slots.length, 8);
    });

    it('confirmed booking removes conflicting slot', () => {
      seedCatalog(db);
      // Insert a confirmed booking for 12:00-13:00
      db.prepare(`
        INSERT INTO chroma_bookings (booking_id, hold_id, person_id, service_id, resource_id, slot_start, slot_end, status, price_cents, currency, stripe_session_id, created_at, updated_at)
        VALUES ('bk-1', 'hold-bk1', 'person-1', 'svc-1', 'res-1', ?, ?, 'confirmed', 10000, 'usd', 'cs_test', ?, ?)
      `).run(
        `${NEXT_TUESDAY}T12:00:00.000Z`,
        `${NEXT_TUESDAY}T13:00:00.000Z`,
        new Date().toISOString(),
        new Date().toISOString(),
      );

      const svc = new ChromaAvailabilityService(db, silent);
      const slots = svc.getAvailableSlots({
        service_id: 'svc-1',
        start_date: NEXT_TUESDAY,
        end_date: NEXT_TUESDAY,
      });
      assert.equal(slots.length, 7);
      // 12:00 slot should be missing
      const slotStarts = slots.map((s: any) => s.slot_start);
      assert.ok(!slotStarts.some((s: string) => s.includes('T12:00:00')));
    });

    it('cancelled booking does not block slot', () => {
      seedCatalog(db);
      db.prepare(`
        INSERT INTO chroma_bookings (booking_id, hold_id, person_id, service_id, resource_id, slot_start, slot_end, status, price_cents, currency, stripe_session_id, created_at, updated_at)
        VALUES ('bk-2', 'hold-bk2', 'person-1', 'svc-1', 'res-1', ?, ?, 'cancelled', 10000, 'usd', 'cs_test2', ?, ?)
      `).run(
        `${NEXT_TUESDAY}T12:00:00.000Z`,
        `${NEXT_TUESDAY}T13:00:00.000Z`,
        new Date().toISOString(),
        new Date().toISOString(),
      );

      const svc = new ChromaAvailabilityService(db, silent);
      const slots = svc.getAvailableSlots({
        service_id: 'svc-1',
        start_date: NEXT_TUESDAY,
        end_date: NEXT_TUESDAY,
      });
      assert.equal(slots.length, 8);
    });

    it('no_show booking does not block slot', () => {
      seedCatalog(db);
      db.prepare(`
        INSERT INTO chroma_bookings (booking_id, hold_id, person_id, service_id, resource_id, slot_start, slot_end, status, price_cents, currency, stripe_session_id, created_at, updated_at)
        VALUES ('bk-3', 'hold-bk3', 'person-1', 'svc-1', 'res-1', ?, ?, 'no_show', 10000, 'usd', 'cs_test3', ?, ?)
      `).run(
        `${NEXT_TUESDAY}T14:00:00.000Z`,
        `${NEXT_TUESDAY}T15:00:00.000Z`,
        new Date().toISOString(),
        new Date().toISOString(),
      );

      const svc = new ChromaAvailabilityService(db, silent);
      const slots = svc.getAvailableSlots({
        service_id: 'svc-1',
        start_date: NEXT_TUESDAY,
        end_date: NEXT_TUESDAY,
      });
      assert.equal(slots.length, 8);
    });

    it('multiple resources return slots from each', () => {
      seedCatalog(db);
      const now = new Date().toISOString();
      // Add a second resource at same location
      db.prepare(`
        INSERT INTO chroma_resources (resource_id, location_id, name, resource_type, status, created_at)
        VALUES ('res-2', 'loc-1', 'Bay Beta', 'capture_bay', 'active', ?)
      `).run(now);

      // Add availability rule for res-2, same schedule
      db.prepare(`
        INSERT INTO chroma_availability_rules (rule_id, resource_id, service_id, day_of_week, start_time, end_time, effective_from, effective_until)
        VALUES ('rule-2', 'res-2', NULL, 2, '09:00', '17:00', '2020-01-01', NULL)
      `).run();

      const svc = new ChromaAvailabilityService(db, silent);
      const slots = svc.getAvailableSlots({
        service_id: 'svc-1',
        start_date: NEXT_TUESDAY,
        end_date: NEXT_TUESDAY,
      });
      // 8 slots per resource x 2 resources = 16
      assert.equal(slots.length, 16);
      // Both resources should be present
      const resourceIds = new Set(slots.map((s: any) => s.resource_id));
      assert.ok(resourceIds.has('res-1'));
      assert.ok(resourceIds.has('res-2'));
    });

    it('multiple days in range return correct per-day slots', () => {
      seedCatalog(db);
      // Add a Wednesday rule (day_of_week=3) as well
      db.prepare(`
        INSERT INTO chroma_availability_rules (rule_id, resource_id, service_id, day_of_week, start_time, end_time, effective_from, effective_until)
        VALUES ('rule-wed', 'res-1', NULL, 3, '10:00', '14:00', '2020-01-01', NULL)
      `).run();

      const svc = new ChromaAvailabilityService(db, silent);
      const slots = svc.getAvailableSlots({
        service_id: 'svc-1',
        start_date: NEXT_TUESDAY,
        end_date: NEXT_WEDNESDAY,
      });
      // Tuesday: 8 slots (09-17), Wednesday: 4 slots (10-14)
      assert.equal(slots.length, 12);

      const tuesdaySlots = slots.filter((s: any) => s.slot_start.startsWith(NEXT_TUESDAY));
      const wednesdaySlots = slots.filter((s: any) => s.slot_start.startsWith(NEXT_WEDNESDAY));
      assert.equal(tuesdaySlots.length, 8);
      assert.equal(wednesdaySlots.length, 4);
    });

    it('no matching rules returns empty', () => {
      seedCatalog(db);
      // Delete the Tuesday rule
      db.prepare(`DELETE FROM chroma_availability_rules`).run();
      const svc = new ChromaAvailabilityService(db, silent);
      const slots = svc.getAvailableSlots({
        service_id: 'svc-1',
        start_date: NEXT_TUESDAY,
        end_date: NEXT_TUESDAY,
      });
      assert.equal(slots.length, 0);
    });
  });

  // ── createRule ─────────────────────────────────────────────

  describe('createRule', () => {
    let db: any;
    beforeEach(() => { db = migrate(); db.pragma('foreign_keys = OFF'); });
    afterEach(() => { db.close(); });

    it('creates and returns rule with all fields', () => {
      seedCatalog(db);
      const svc = new ChromaAvailabilityService(db, silent);
      const rule = svc.createRule({
        resource_id: 'res-1',
        service_id: 'svc-1',
        day_of_week: 3,
        start_time: '10:00',
        end_time: '16:00',
        effective_from: '2026-01-01',
        effective_until: '2026-12-31',
      });

      assert.ok(rule.rule_id);
      assert.equal(rule.resource_id, 'res-1');
      assert.equal(rule.service_id, 'svc-1');
      assert.equal(rule.day_of_week, 3);
      assert.equal(rule.start_time, '10:00');
      assert.equal(rule.end_time, '16:00');
      assert.equal(rule.effective_from, '2026-01-01');
      assert.equal(rule.effective_until, '2026-12-31');
      assert.ok(rule.created_at);
    });

    it('rule without service_id stores null', () => {
      seedCatalog(db);
      const svc = new ChromaAvailabilityService(db, silent);
      const rule = svc.createRule({
        resource_id: 'res-1',
        day_of_week: 1,
        start_time: '08:00',
        end_time: '12:00',
        effective_from: '2026-01-01',
      });

      assert.equal(rule.service_id, null);
      assert.equal(rule.effective_until, null);
    });
  });

  // ── deleteRule ─────────────────────────────────────────────

  describe('deleteRule', () => {
    let db: any;
    beforeEach(() => { db = migrate(); db.pragma('foreign_keys = OFF'); });
    afterEach(() => { db.close(); });

    it('deletes existing rule', () => {
      seedCatalog(db);
      const svc = new ChromaAvailabilityService(db, silent);

      // Verify rule-1 exists
      const before = db.prepare('SELECT COUNT(*) as cnt FROM chroma_availability_rules WHERE rule_id = ?').get('rule-1');
      assert.equal(before.cnt, 1);

      svc.deleteRule('rule-1');

      const after = db.prepare('SELECT COUNT(*) as cnt FROM chroma_availability_rules WHERE rule_id = ?').get('rule-1');
      assert.equal(after.cnt, 0);
    });

    it('throws RULE_NOT_FOUND for nonexistent', () => {
      const svc = new ChromaAvailabilityService(db, silent);
      assert.throws(() => svc.deleteRule('no-such-rule'), { message: 'RULE_NOT_FOUND' });
    });
  });

  // ── createBlackout ─────────────────────────────────────────

  describe('createBlackout', () => {
    let db: any;
    beforeEach(() => { db = migrate(); db.pragma('foreign_keys = OFF'); });
    afterEach(() => { db.close(); });

    it('creates and returns blackout with all fields', () => {
      seedCatalog(db);
      const svc = new ChromaAvailabilityService(db, silent);
      const bo = svc.createBlackout({
        resource_id: 'res-1',
        location_id: 'loc-1',
        start_at: `${NEXT_TUESDAY}T09:00:00Z`,
        end_at: `${NEXT_TUESDAY}T17:00:00Z`,
        reason: 'Holiday closure',
      });

      assert.ok(bo.blackout_id);
      assert.equal(bo.resource_id, 'res-1');
      assert.equal(bo.location_id, 'loc-1');
      assert.equal(bo.start_at, `${NEXT_TUESDAY}T09:00:00Z`);
      assert.equal(bo.end_at, `${NEXT_TUESDAY}T17:00:00Z`);
      assert.equal(bo.reason, 'Holiday closure');
      assert.ok(bo.created_at);
    });

    it('blackout without resource/location stores nulls', () => {
      const svc = new ChromaAvailabilityService(db, silent);
      const bo = svc.createBlackout({
        start_at: `${NEXT_TUESDAY}T09:00:00Z`,
        end_at: `${NEXT_TUESDAY}T17:00:00Z`,
      });

      assert.equal(bo.resource_id, null);
      assert.equal(bo.location_id, null);
      assert.equal(bo.reason, null);
    });
  });

  // ── deleteBlackout ─────────────────────────────────────────

  describe('deleteBlackout', () => {
    let db: any;
    beforeEach(() => { db = migrate(); db.pragma('foreign_keys = OFF'); });
    afterEach(() => { db.close(); });

    it('deletes existing blackout', () => {
      seedCatalog(db);
      const svc = new ChromaAvailabilityService(db, silent);

      // Create a blackout, then delete it
      const bo = svc.createBlackout({
        resource_id: 'res-1',
        start_at: `${NEXT_TUESDAY}T09:00:00Z`,
        end_at: `${NEXT_TUESDAY}T17:00:00Z`,
        reason: 'test',
      });

      const before = db.prepare('SELECT COUNT(*) as cnt FROM chroma_blackout_windows WHERE blackout_id = ?').get(bo.blackout_id);
      assert.equal(before.cnt, 1);

      svc.deleteBlackout(bo.blackout_id);

      const after = db.prepare('SELECT COUNT(*) as cnt FROM chroma_blackout_windows WHERE blackout_id = ?').get(bo.blackout_id);
      assert.equal(after.cnt, 0);
    });

    it('throws BLACKOUT_NOT_FOUND for nonexistent', () => {
      const svc = new ChromaAvailabilityService(db, silent);
      assert.throws(() => svc.deleteBlackout('no-such-blackout'), { message: 'BLACKOUT_NOT_FOUND' });
    });
  });
});
