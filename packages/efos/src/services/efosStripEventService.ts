/**
 * EFOS Strip Event Service
 *
 * DB service for the efos_strip_events table — powers the DB-backed
 * EventSink in the pipeline and the admin dashboard query endpoints.
 *
 * Event types emitted by the tile source:
 *   strip_decoded, strip_color_done, strip_dither_done,
 *   strip_tiles_cached, strip_cache_status, strip_done, tile_sample
 */

import type Database from 'better-sqlite3';
import { newId, nowIso } from './efosUtil.js';

export class EfosStripEventService {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  // ── Insert ───────────────────────────────────────────────────────

  /**
   * Insert a strip event. Called by the DB-backed EventSink.
   */
  insertStripEvent(
    jobId: string,
    eventType: string,
    details: Record<string, unknown>,
    by?: string,
  ): void {
    const stmt = this.db.prepare(`
      INSERT INTO efos_strip_events (event_id, job_id, event_type, at, by, details_json)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      newId(),
      jobId,
      eventType,
      nowIso(),
      by ?? null,
      JSON.stringify(details),
    );
  }

  // ── Dashboard Queries ────────────────────────────────────────────

  /**
   * Get strip events for a job, optionally filtered by event_type.
   * Ordered by `at` descending (newest first).
   */
  getStripEvents(
    jobId: string,
    opts: { eventType?: string; limit?: number; offset?: number } = {},
  ): { events: unknown[]; total: number } {
    const limit = opts.limit ?? 50;
    const offset = opts.offset ?? 0;

    let countSql = 'SELECT COUNT(*) as total FROM efos_strip_events WHERE job_id = ?';
    let dataSql = 'SELECT * FROM efos_strip_events WHERE job_id = ?';
    const params: unknown[] = [jobId];

    if (opts.eventType) {
      countSql += ' AND event_type = ?';
      dataSql += ' AND event_type = ?';
      params.push(opts.eventType);
    }

    dataSql += ' ORDER BY at DESC LIMIT ? OFFSET ?';

    const countRow = this.db.prepare(countSql).get(...params) as { total: number };
    const events = this.db.prepare(dataSql).all(...params, limit, offset);

    return { events, total: countRow.total };
  }

  /**
   * Get strip rates series for sparkline charts.
   * Groups strip_decoded, strip_dither_done, strip_cache_status by strip ty.
   * Returns one row per strip with decode MiB/s, dither MPix/s, cache hit ratio.
   */
  getStripRatesSeries(jobId: string): unknown[] {
    // Pivot strip events by ty (from details_json)
    const rows = this.db.prepare(`
      SELECT
        json_extract(details_json, '$.ty') as ty,
        event_type,
        at,
        details_json
      FROM efos_strip_events
      WHERE job_id = ?
        AND event_type IN ('strip_decoded', 'strip_dither_done', 'strip_cache_status')
      ORDER BY json_extract(details_json, '$.ty') ASC, at ASC
    `).all(jobId) as Array<{ ty: number; event_type: string; at: string; details_json: string }>;

    // Group by ty
    const byTy = new Map<number, { at: string; decode_mib_per_s: number | null; dither_mpix_per_s: number | null; cache_hit_ratio: number | null }>();

    for (const row of rows) {
      const ty = row.ty;
      if (!byTy.has(ty)) {
        byTy.set(ty, { at: row.at, decode_mib_per_s: null, dither_mpix_per_s: null, cache_hit_ratio: null });
      }
      const entry = byTy.get(ty)!;
      const details = JSON.parse(row.details_json || '{}');

      if (row.event_type === 'strip_decoded') {
        entry.decode_mib_per_s = details.decode_mib_per_s ?? null;
        entry.at = row.at;
      } else if (row.event_type === 'strip_dither_done') {
        entry.dither_mpix_per_s = details.dither_mpix_per_s ?? null;
      } else if (row.event_type === 'strip_cache_status') {
        entry.cache_hit_ratio = details.hit_ratio ?? null;
      }
    }

    return Array.from(byTy.entries()).map(([ty, data]) => ({
      ty,
      ...data,
    }));
  }

  /**
   * Get cache hit KPIs for a job.
   * Aggregates hits/misses from strip_cache_status events' details_json.
   */
  getCacheHitKpis(jobId: string): { hits: number; misses: number; hit_ratio: number } {
    const rows = this.db.prepare(`
      SELECT details_json
      FROM efos_strip_events
      WHERE job_id = ? AND event_type = 'strip_cache_status'
    `).all(jobId) as Array<{ details_json: string }>;

    let hits = 0;
    let misses = 0;
    for (const row of rows) {
      const details = JSON.parse(row.details_json || '{}');
      hits += (details.hits ?? 0);
      misses += (details.misses ?? 0);
    }

    const total = hits + misses;
    return {
      hits,
      misses,
      hit_ratio: total > 0 ? hits / total : 0,
    };
  }

  /**
   * Count completed strips for a job (strip_done events).
   */
  getStripsDone(jobId: string): number {
    const row = this.db.prepare(`
      SELECT COUNT(*) as count
      FROM efos_strip_events
      WHERE job_id = ? AND event_type = 'strip_done'
    `).get(jobId) as { count: number };
    return row.count;
  }

  /**
   * Get recent strip durations for ETA calculation.
   * Extracts strip_ms from details_json of strip_done events.
   */
  getRecentStripMs(jobId: string, limit: number = 20): number[] {
    const rows = this.db.prepare(`
      SELECT details_json
      FROM efos_strip_events
      WHERE job_id = ? AND event_type = 'strip_done'
      ORDER BY at DESC
      LIMIT ?
    `).all(jobId, limit) as Array<{ details_json: string }>;

    return rows
      .map((r) => {
        const details = JSON.parse(r.details_json || '{}');
        return details.strip_ms as number | undefined;
      })
      .filter((ms): ms is number => typeof ms === 'number');
  }
}
