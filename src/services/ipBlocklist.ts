/**
 * IP Blocklist & Abuse Detection Service
 *
 * Provides persistent IP blocklisting (survives restarts) with:
 * - In-memory Set cache for hot-path isBlocked() checks
 * - Abuse event recording
 * - Auto-ban escalation: >50 events/hr → 24h → 7d → permanent
 * - Periodic expiry sweep
 */

import type { Database } from 'better-sqlite3';
import { randomUUID } from 'node:crypto';

export interface BlocklistEntry {
  entry_id: string;
  ip_address: string;
  reason: string;
  blocked_at: string;
  expires_at: string | null;
  blocked_by: string;
  note: string | null;
  hit_count: number;
  last_hit_at: string | null;
}

export interface AbuseEvent {
  event_id: string;
  ip_address: string;
  event_type: string;
  occurred_at: string;
  endpoint: string | null;
  metadata: string | null;
}

// Auto-ban thresholds
const AUTO_BAN_THRESHOLD = 50; // events in window
const AUTO_BAN_WINDOW_MS = 3600_000; // 1 hour

// Escalation durations (in hours)
const ESCALATION_DURATIONS = [24, 168]; // 24h, 7d, then permanent

/** Convert JS Date to SQLite datetime format 'YYYY-MM-DD HH:MM:SS' for consistent comparisons. */
function toSqliteDatetime(date: Date): string {
  return date
    .toISOString()
    .replace('T', ' ')
    .replace(/\.\d{3}Z$/, '');
}

export class IpBlocklistService {
  private db: Database;
  private blockedSet: Set<string>;

  constructor(db: Database) {
    this.db = db;
    this.blockedSet = new Set();
    this.refreshCache();
  }

  /** Hot path — O(1) check. */
  isBlocked(ip: string): boolean {
    return this.blockedSet.has(ip);
  }

  /** Block an IP address. */
  block(
    ip: string,
    reason: 'manual' | 'rate_limit' | 'abuse' | 'geographic',
    blockedBy: string,
    opts?: { expiresAt?: string; note?: string },
  ): BlocklistEntry {
    const entryId = randomUUID();

    // Upsert: if already blocked, update
    const existing: any = this.db.prepare('SELECT entry_id FROM ip_blocklist WHERE ip_address = ?').get(ip);

    if (existing) {
      this.db
        .prepare(
          `
        UPDATE ip_blocklist
        SET reason = ?, blocked_at = datetime('now'), expires_at = ?, blocked_by = ?, note = ?
        WHERE ip_address = ?
      `,
        )
        .run(reason, opts?.expiresAt || null, blockedBy, opts?.note || null, ip);
    } else {
      this.db
        .prepare(
          `
        INSERT INTO ip_blocklist (entry_id, ip_address, reason, blocked_by, expires_at, note)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
        )
        .run(entryId, ip, reason, blockedBy, opts?.expiresAt || null, opts?.note || null);
    }

    this.blockedSet.add(ip);

    return this.db.prepare('SELECT * FROM ip_blocklist WHERE ip_address = ?').get(ip) as BlocklistEntry;
  }

  /** Unblock an IP address. */
  unblock(ip: string): boolean {
    const result = this.db.prepare('DELETE FROM ip_blocklist WHERE ip_address = ?').run(ip);
    this.blockedSet.delete(ip);
    return result.changes > 0;
  }

  /** List blocked IPs with optional filters. */
  list(opts?: { reason?: string; active?: boolean }): BlocklistEntry[] {
    let sql = 'SELECT * FROM ip_blocklist WHERE 1=1';
    const params: any[] = [];

    if (opts?.reason) {
      sql += ' AND reason = ?';
      params.push(opts.reason);
    }

    if (opts?.active) {
      sql += " AND (expires_at IS NULL OR expires_at > datetime('now'))";
    }

    sql += ' ORDER BY blocked_at DESC';
    return this.db.prepare(sql).all(...params) as BlocklistEntry[];
  }

  /** Record an abuse event. */
  recordAbuseEvent(
    ip: string,
    eventType: 'rate_limit_exceeded' | 'auth_failure' | 'suspicious_pattern' | 'blocked_request',
    endpoint?: string,
    metadata?: Record<string, any>,
  ): void {
    const eventId = randomUUID();
    this.db
      .prepare(
        `
      INSERT INTO abuse_events (event_id, ip_address, event_type, endpoint, metadata)
      VALUES (?, ?, ?, ?, ?)
    `,
      )
      .run(eventId, ip, eventType, endpoint || null, metadata ? JSON.stringify(metadata) : null);

    // Increment hit count if blocked
    this.db
      .prepare(
        `
      UPDATE ip_blocklist SET hit_count = hit_count + 1, last_hit_at = datetime('now')
      WHERE ip_address = ?
    `,
      )
      .run(ip);
  }

  /** Get abuse events for an IP. */
  getAbuseEvents(ip: string, opts?: { since?: string; limit?: number }): AbuseEvent[] {
    let sql = 'SELECT * FROM abuse_events WHERE ip_address = ?';
    const params: any[] = [ip];

    if (opts?.since) {
      sql += ' AND occurred_at >= ?';
      params.push(opts.since);
    }

    sql += ' ORDER BY occurred_at DESC';

    if (opts?.limit) {
      sql += ' LIMIT ?';
      params.push(opts.limit);
    }

    return this.db.prepare(sql).all(...params) as AbuseEvent[];
  }

  /** Get all abuse events with optional filters. */
  listAbuseEvents(opts?: { eventType?: string; since?: string; limit?: number }): AbuseEvent[] {
    let sql = 'SELECT * FROM abuse_events WHERE 1=1';
    const params: any[] = [];

    if (opts?.eventType) {
      sql += ' AND event_type = ?';
      params.push(opts.eventType);
    }

    if (opts?.since) {
      sql += ' AND occurred_at >= ?';
      params.push(opts.since);
    }

    sql += ' ORDER BY occurred_at DESC';

    if (opts?.limit) {
      sql += ' LIMIT ?';
      params.push(opts.limit);
    }

    return this.db.prepare(sql).all(...params) as AbuseEvent[];
  }

  /**
   * Check if an IP should be auto-banned based on abuse event threshold.
   * Returns true if the IP was newly blocked.
   */
  autoBlockCheck(ip: string): boolean {
    if (this.isBlocked(ip)) return false;

    const since = toSqliteDatetime(new Date(Date.now() - AUTO_BAN_WINDOW_MS));
    const count: any = this.db
      .prepare(
        `
      SELECT COUNT(*) as c FROM abuse_events
      WHERE ip_address = ? AND occurred_at >= ?
    `,
      )
      .get(ip, since);

    if ((count?.c || 0) < AUTO_BAN_THRESHOLD) return false;

    // Determine escalation level
    const previousBlocks: any = this.db
      .prepare(
        `
      SELECT COUNT(*) as c FROM abuse_events
      WHERE ip_address = ? AND event_type = 'blocked_request'
    `,
      )
      .get(ip);
    const level = Math.min(previousBlocks?.c || 0, ESCALATION_DURATIONS.length);

    let expiresAt: string | undefined;
    if (level < ESCALATION_DURATIONS.length) {
      const hours = ESCALATION_DURATIONS[level];
      expiresAt = toSqliteDatetime(new Date(Date.now() + hours * 3600_000));
    }
    // else: permanent (no expiresAt)

    this.block(ip, 'abuse', 'system', {
      expiresAt,
      note: `Auto-ban level ${level + 1}: ${expiresAt ? `expires ${expiresAt}` : 'permanent'}`,
    });

    return true;
  }

  /** Sweep expired entries from cache. */
  sweepExpired(): number {
    const result = this.db
      .prepare(
        `
      DELETE FROM ip_blocklist
      WHERE expires_at IS NOT NULL AND expires_at <= datetime('now')
    `,
      )
      .run();

    if (result.changes > 0) {
      this.refreshCache();
    }

    return result.changes;
  }

  /** Refresh in-memory cache from database. */
  refreshCache(): void {
    const rows: any[] = this.db
      .prepare(
        `
      SELECT ip_address FROM ip_blocklist
      WHERE expires_at IS NULL OR expires_at > datetime('now')
    `,
      )
      .all();

    this.blockedSet = new Set(rows.map((r: any) => r.ip_address));
  }
}
