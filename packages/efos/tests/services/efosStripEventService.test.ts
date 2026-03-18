/**
 * EfosStripEventService — test suite
 *
 * Covers:
 *   - insertStripEvent: basic insert, fields, details_json
 *   - getStripEvents: retrieval, event_type filtering, pagination, ordering
 *   - getStripRatesSeries: grouping by ty, correct metric extraction
 *   - getCacheHitKpis: aggregation of hits/misses/ratio
 *   - getStripsDone: count of strip_done events
 *   - getRecentStripMs: extraction of strip_ms from details_json, ordering, limit
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { migrate } from '../../../../src/db/migrate.js';
import { EfosStripEventService } from '../../src/services/efosStripEventService.js';

let db: InstanceType<typeof Database>;
let service: EfosStripEventService;
const JOB_ID = 'test-strip-job-001';

before(() => {
  db = migrate() as InstanceType<typeof Database>;
  db.pragma('foreign_keys = OFF');
  service = new EfosStripEventService(db);
});

after(() => {
  db.close();
});

beforeEach(() => {
  db.prepare('DELETE FROM efos_strip_events').run();
});

describe('EfosStripEventService', () => {
  describe('insertStripEvent', () => {
    it('inserts a strip event into the DB', () => {
      service.insertStripEvent(JOB_ID, 'strip_decoded', { ty: 0, decode_mib_per_s: 150 });
      const rows = db.prepare('SELECT * FROM efos_strip_events WHERE job_id = ?').all(JOB_ID);
      assert.equal(rows.length, 1);
    });

    it('stores event_type correctly', () => {
      service.insertStripEvent(JOB_ID, 'strip_dither_done', { ty: 1 });
      const row = db.prepare('SELECT event_type FROM efos_strip_events WHERE job_id = ?').get(JOB_ID) as any;
      assert.equal(row.event_type, 'strip_dither_done');
    });

    it('stores details as JSON', () => {
      service.insertStripEvent(JOB_ID, 'strip_done', { ty: 2, strip_ms: 42 });
      const row = db.prepare('SELECT details_json FROM efos_strip_events WHERE job_id = ?').get(JOB_ID) as any;
      const details = JSON.parse(row.details_json);
      assert.equal(details.ty, 2);
      assert.equal(details.strip_ms, 42);
    });

    it('stores optional by field', () => {
      service.insertStripEvent(JOB_ID, 'strip_done', { ty: 0 }, 'worker-1');
      const row = db.prepare('SELECT "by" FROM efos_strip_events WHERE job_id = ?').get(JOB_ID) as any;
      assert.equal(row.by, 'worker-1');
    });

    it('by is null when not provided', () => {
      service.insertStripEvent(JOB_ID, 'strip_done', { ty: 0 });
      const row = db.prepare('SELECT "by" FROM efos_strip_events WHERE job_id = ?').get(JOB_ID) as any;
      assert.equal(row.by, null);
    });
  });

  describe('getStripEvents', () => {
    it('returns events for a job', () => {
      service.insertStripEvent(JOB_ID, 'strip_decoded', { ty: 0 });
      service.insertStripEvent(JOB_ID, 'strip_decoded', { ty: 1 });
      const result = service.getStripEvents(JOB_ID);
      assert.equal(result.events.length, 2);
      assert.equal(result.total, 2);
    });

    it('filters by event_type', () => {
      service.insertStripEvent(JOB_ID, 'strip_decoded', { ty: 0 });
      service.insertStripEvent(JOB_ID, 'strip_dither_done', { ty: 0 });
      service.insertStripEvent(JOB_ID, 'strip_decoded', { ty: 1 });

      const result = service.getStripEvents(JOB_ID, { eventType: 'strip_decoded' });
      assert.equal(result.events.length, 2);
      assert.equal(result.total, 2);
    });

    it('respects limit', () => {
      for (let i = 0; i < 5; i++) {
        service.insertStripEvent(JOB_ID, 'strip_done', { ty: i });
      }
      const result = service.getStripEvents(JOB_ID, { limit: 2 });
      assert.equal(result.events.length, 2);
      assert.equal(result.total, 5);
    });

    it('respects offset', () => {
      for (let i = 0; i < 5; i++) {
        service.insertStripEvent(JOB_ID, 'strip_done', { ty: i });
      }
      const result = service.getStripEvents(JOB_ID, { limit: 2, offset: 3 });
      assert.equal(result.events.length, 2);
      assert.equal(result.total, 5);
    });

    it('returns empty for unknown job', () => {
      const result = service.getStripEvents('nonexistent-job');
      assert.equal(result.events.length, 0);
      assert.equal(result.total, 0);
    });
  });

  describe('getStripRatesSeries', () => {
    it('groups metrics by ty', () => {
      service.insertStripEvent(JOB_ID, 'strip_decoded', { ty: 0, decode_mib_per_s: 100 });
      service.insertStripEvent(JOB_ID, 'strip_dither_done', { ty: 0, dither_mpix_per_s: 200 });
      service.insertStripEvent(JOB_ID, 'strip_cache_status', { ty: 0, hit_ratio: 0.5 });
      service.insertStripEvent(JOB_ID, 'strip_decoded', { ty: 1, decode_mib_per_s: 120 });

      const series = service.getStripRatesSeries(JOB_ID);
      assert.ok(series.length >= 2, `Expected at least 2 entries, got ${series.length}`);

      const ty0 = series.find((s: any) => s.ty === 0) as any;
      assert.ok(ty0);
      assert.equal(ty0.decode_mib_per_s, 100);
      assert.equal(ty0.dither_mpix_per_s, 200);
      assert.equal(ty0.cache_hit_ratio, 0.5);
    });

    it('returns empty for no matching events', () => {
      const series = service.getStripRatesSeries('no-such-job');
      assert.equal(series.length, 0);
    });
  });

  describe('getCacheHitKpis', () => {
    it('aggregates hits and misses from strip_cache_status events', () => {
      service.insertStripEvent(JOB_ID, 'strip_cache_status', { hits: 3, misses: 1 });
      service.insertStripEvent(JOB_ID, 'strip_cache_status', { hits: 5, misses: 2 });

      const kpis = service.getCacheHitKpis(JOB_ID);
      assert.equal(kpis.hits, 8);
      assert.equal(kpis.misses, 3);
      assert.ok(Math.abs(kpis.hit_ratio - 8 / 11) < 0.001);
    });

    it('returns zero ratio for no events', () => {
      const kpis = service.getCacheHitKpis('no-events-job');
      assert.equal(kpis.hits, 0);
      assert.equal(kpis.misses, 0);
      assert.equal(kpis.hit_ratio, 0);
    });
  });

  describe('getStripsDone', () => {
    it('counts strip_done events', () => {
      service.insertStripEvent(JOB_ID, 'strip_done', { ty: 0 });
      service.insertStripEvent(JOB_ID, 'strip_done', { ty: 1 });
      service.insertStripEvent(JOB_ID, 'strip_decoded', { ty: 2 }); // not strip_done

      const count = service.getStripsDone(JOB_ID);
      assert.equal(count, 2);
    });

    it('returns 0 for no strip_done events', () => {
      const count = service.getStripsDone('no-strips-job');
      assert.equal(count, 0);
    });
  });

  describe('getRecentStripMs', () => {
    it('extracts strip_ms values from strip_done events', () => {
      service.insertStripEvent(JOB_ID, 'strip_done', { ty: 0, strip_ms: 100 });
      service.insertStripEvent(JOB_ID, 'strip_done', { ty: 1, strip_ms: 150 });

      const ms = service.getRecentStripMs(JOB_ID);
      assert.ok(ms.length === 2);
      assert.ok(ms.includes(100));
      assert.ok(ms.includes(150));
    });

    it('respects limit', () => {
      for (let i = 0; i < 10; i++) {
        service.insertStripEvent(JOB_ID, 'strip_done', { ty: i, strip_ms: i * 10 });
      }
      const ms = service.getRecentStripMs(JOB_ID, 3);
      assert.equal(ms.length, 3);
    });

    it('returns empty for no strip_done events', () => {
      const ms = service.getRecentStripMs('empty-job');
      assert.equal(ms.length, 0);
    });

    it('skips entries without strip_ms', () => {
      service.insertStripEvent(JOB_ID, 'strip_done', { ty: 0 }); // no strip_ms
      service.insertStripEvent(JOB_ID, 'strip_done', { ty: 1, strip_ms: 42 });

      const ms = service.getRecentStripMs(JOB_ID);
      assert.equal(ms.length, 1);
      assert.equal(ms[0], 42);
    });
  });
});
