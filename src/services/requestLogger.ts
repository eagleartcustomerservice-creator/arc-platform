/**
 * Request Logger Service (P6)
 *
 * Provides buffered request logging and performance metrics:
 * - Buffered batch writes (every 5s or 100 entries)
 * - Query by time range, path, status
 * - Hourly rollup with percentile calculation (p50/p95/p99)
 * - Slow query detection
 * - Error rate analysis
 */

import type { Database } from 'better-sqlite3';
import { randomUUID } from 'node:crypto';

export interface RequestLogEntry {
  log_id: string;
  timestamp: string;
  method: string;
  path: string;
  status_code: number;
  response_time_ms: number;
  ip_address: string | null;
  actor_id: string | null;
  user_agent: string | null;
  error_code: string | null;
  correlation_id: string | null;
}

export interface RequestMetric {
  metric_id: string;
  period_start: string;
  period_end: string;
  path_pattern: string;
  request_count: number;
  error_count: number;
  p50_ms: number | null;
  p95_ms: number | null;
  p99_ms: number | null;
  avg_ms: number | null;
}

/** Convert JS Date to SQLite datetime format 'YYYY-MM-DD HH:MM:SS'. */
function _toSqliteDatetime(date: Date): string {
  return date
    .toISOString()
    .replace('T', ' ')
    .replace(/\.\d{3}Z$/, '');
}

const BUFFER_FLUSH_SIZE = 100;
const BUFFER_FLUSH_INTERVAL_MS = 5_000;

export class RequestLoggerService {
  private db: Database;
  private buffer: RequestLogEntry[] = [];
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private insertStmt: any;

  constructor(db: Database) {
    this.db = db;
    this.insertStmt = db.prepare(`
      INSERT INTO request_log (log_id, timestamp, method, path, status_code, response_time_ms, ip_address, actor_id, user_agent, error_code, correlation_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
  }

  /** Start the periodic flush timer. */
  start(): void {
    if (this.flushTimer) return;
    this.flushTimer = setInterval(() => this.flush(), BUFFER_FLUSH_INTERVAL_MS);
  }

  /** Stop the periodic flush timer and flush remaining entries. */
  stop(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    try { this.flush(); } catch { /* already handled inside flush() */ }
  }

  /** Non-blocking: add entry to buffer. Flushes when buffer is full. */
  log(entry: Omit<RequestLogEntry, 'log_id'>): void {
    const logEntry: RequestLogEntry = {
      log_id: randomUUID(),
      ...entry,
    };
    this.buffer.push(logEntry);

    if (this.buffer.length >= BUFFER_FLUSH_SIZE) {
      this.flush();
    }
  }

  /** Flush all buffered entries to DB in a single transaction. */
  flush(): number {
    if (this.buffer.length === 0) return 0;

    const entries = [...this.buffer];
    this.buffer = [];

    const insertMany = this.db.transaction((items: RequestLogEntry[]) => {
      for (const e of items) {
        this.insertStmt.run(
          e.log_id,
          e.timestamp,
          e.method,
          e.path,
          e.status_code,
          e.response_time_ms,
          e.ip_address,
          e.actor_id,
          e.user_agent,
          e.error_code,
          e.correlation_id,
        );
      }
    });

    try {
      insertMany(entries);
    } catch (err: any) {
      // Log DB errors but never crash the server — request logs are observability
      // data and must not take down the process if the table is corrupt or full.
      console.error('[RequestLogger] flush failed, dropping %d entries: %s', entries.length, err?.message);
      return 0;
    }
    return entries.length;
  }

  /** Query request logs with filters. */
  query(opts?: {
    since?: string;
    until?: string;
    path?: string;
    minStatus?: number;
    method?: string;
    limit?: number;
  }): RequestLogEntry[] {
    let sql = 'SELECT * FROM request_log WHERE 1=1';
    const params: any[] = [];

    if (opts?.since) {
      sql += ' AND timestamp >= ?';
      params.push(opts.since);
    }

    if (opts?.until) {
      sql += ' AND timestamp <= ?';
      params.push(opts.until);
    }

    if (opts?.path) {
      sql += ' AND path LIKE ?';
      params.push(opts.path.includes('%') ? opts.path : `%${opts.path}%`);
    }

    if (opts?.minStatus) {
      sql += ' AND status_code >= ?';
      params.push(opts.minStatus);
    }

    if (opts?.method) {
      sql += ' AND method = ?';
      params.push(opts.method);
    }

    sql += ' ORDER BY timestamp DESC';

    if (opts?.limit) {
      sql += ' LIMIT ?';
      params.push(opts.limit);
    } else {
      sql += ' LIMIT 500'; // sensible default
    }

    return this.db.prepare(sql).all(...params) as RequestLogEntry[];
  }

  /** Get slow requests above a threshold. */
  getSlowQueries(thresholdMs: number, limit: number = 50): RequestLogEntry[] {
    return this.db
      .prepare(
        `
      SELECT * FROM request_log
      WHERE response_time_ms >= ?
      ORDER BY response_time_ms DESC
      LIMIT ?
    `,
      )
      .all(thresholdMs, limit) as RequestLogEntry[];
  }

  /** Get error rate for a period. */
  getErrorRate(since: string): { total: number; errors: number; rate: number } {
    const row: any = this.db
      .prepare(
        `
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END) as errors
      FROM request_log
      WHERE timestamp >= ?
    `,
      )
      .get(since);

    const total = row?.total || 0;
    const errors = row?.errors || 0;
    const rate = total > 0 ? errors / total : 0;

    return { total, errors, rate };
  }

  /** Compute percentile from a sorted array of numbers. */
  private percentile(sorted: number[], p: number): number {
    if (sorted.length === 0) return 0;
    const idx = Math.ceil(sorted.length * (p / 100)) - 1;
    return sorted[Math.max(0, Math.min(idx, sorted.length - 1))];
  }

  /** Rollup raw request_log entries into request_metrics for a given period. */
  rollupMetrics(periodStart: string, periodEnd: string): number {
    // Get distinct path patterns for the period
    const paths: any[] = this.db
      .prepare(
        `
      SELECT DISTINCT path FROM request_log
      WHERE timestamp >= ? AND timestamp < ?
    `,
      )
      .all(periodStart, periodEnd);

    let metricsCreated = 0;

    for (const { path } of paths) {
      // Normalize path to pattern (replace UUIDs and numeric IDs)
      const pathPattern = path
        .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
        .replace(/\/\d+(?=\/|$)/g, '/:id');

      // Check if metric already exists for this period+pattern
      const existing: any = this.db
        .prepare(
          `
        SELECT metric_id FROM request_metrics
        WHERE period_start = ? AND path_pattern = ?
      `,
        )
        .get(periodStart, pathPattern);

      if (existing) continue;

      // Get response times for this path pattern
      const rows: any[] = this.db
        .prepare(
          `
        SELECT response_time_ms, status_code FROM request_log
        WHERE timestamp >= ? AND timestamp < ? AND path = ?
        ORDER BY response_time_ms ASC
      `,
        )
        .all(periodStart, periodEnd, path);

      if (rows.length === 0) continue;

      const times = rows.map((r: any) => r.response_time_ms).sort((a: number, b: number) => a - b);
      const errorCount = rows.filter((r: any) => r.status_code >= 400).length;
      const avg = times.reduce((s: number, v: number) => s + v, 0) / times.length;

      this.db
        .prepare(
          `
        INSERT INTO request_metrics (metric_id, period_start, period_end, path_pattern, request_count, error_count, p50_ms, p95_ms, p99_ms, avg_ms)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        )
        .run(
          randomUUID(),
          periodStart,
          periodEnd,
          pathPattern,
          rows.length,
          errorCount,
          this.percentile(times, 50),
          this.percentile(times, 95),
          this.percentile(times, 99),
          Math.round(avg * 100) / 100,
        );

      metricsCreated++;
    }

    return metricsCreated;
  }

  /** Query aggregated metrics. */
  getMetrics(opts?: { since?: string; path?: string; limit?: number }): RequestMetric[] {
    let sql = 'SELECT * FROM request_metrics WHERE 1=1';
    const params: any[] = [];

    if (opts?.since) {
      sql += ' AND period_start >= ?';
      params.push(opts.since);
    }

    if (opts?.path) {
      sql += ' AND path_pattern LIKE ?';
      params.push(`%${opts.path}%`);
    }

    sql += ' ORDER BY period_start DESC';

    if (opts?.limit) {
      sql += ' LIMIT ?';
      params.push(opts.limit);
    } else {
      sql += ' LIMIT 100';
    }

    return this.db.prepare(sql).all(...params) as RequestMetric[];
  }

  /** Get buffer size (for monitoring). */
  getBufferSize(): number {
    return this.buffer.length;
  }
}
