/**
 * Token Blacklist Service
 *
 * Provides two-layer access token revocation:
 * 1. JTI-based revocation — specific tokens blocked by JTI in token_blacklist table
 * 2. iat-based blanket revocation — all tokens for a person issued before a recorded
 *    timestamp are rejected (via person_revocations table). This closes the gap where
 *    revokeAllForPerson() previously only updated existing blacklist entries, leaving
 *    active tokens with unknown JTIs still valid.
 *
 * In-memory Set/Map caches are used for the hot path (isRevoked, isRevokedByTimestamp)
 * matching the same pattern as IpBlocklistService.
 */

import type { Database } from 'better-sqlite3';

export class TokenBlacklistService {
  private db: Database;
  private revokedSet: Set<string>;
  /** Maps personId → epoch seconds before which all tokens are revoked. */
  private revocationMap: Map<string, number>;

  constructor(db: Database) {
    this.db = db;
    this.revokedSet = new Set();
    this.revocationMap = new Map();
    this.refreshCache();
  }

  /** Hot path — O(1) JTI check. */
  isRevoked(jti: string | undefined): boolean {
    if (!jti) return false;
    return this.revokedSet.has(jti);
  }

  /**
   * Hot path — O(1) iat-based check.
   * Returns true if the token was issued before the person's last blanket revocation.
   */
  isRevokedByTimestamp(personId: string, iat: number | undefined): boolean {
    if (!personId || iat === undefined) return false;
    const revokedBefore = this.revocationMap.get(personId);
    return revokedBefore !== undefined && iat < revokedBefore;
  }

  /** Revoke a single token by JTI. */
  revoke(jti: string, personId: string, expiresAt: string, reason: string): void {
    this.db
      .prepare(
        `
      INSERT OR IGNORE INTO token_blacklist (jti, person_id, expires_at, reason)
      VALUES (?, ?, ?, ?)
    `,
      )
      .run(jti, personId, expiresAt, reason);

    this.revokedSet.add(jti);
  }

  /**
   * Revoke all tokens for a person by recording a revocation timestamp.
   * Any token with iat < revoked_all_before will be rejected by isRevokedByTimestamp().
   * This supplements (but does not replace) the existing JTI blacklist entries.
   */
  revokeAllForPerson(personId: string, reason: string): number {
    // Update existing JTI blacklist entries for this person (preserves original behavior)
    const result = this.db
      .prepare(
        `
      UPDATE token_blacklist SET reason = ? WHERE person_id = ?
    `,
      )
      .run(reason, personId);

    // Record blanket revocation timestamp — all tokens issued before this moment are invalid
    const now = new Date().toISOString();
    this.db
      .prepare(
        `
      INSERT INTO person_revocations (person_id, revoked_all_before, reason, created_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(person_id) DO UPDATE SET
        revoked_all_before = excluded.revoked_all_before,
        reason = excluded.reason,
        created_at = excluded.created_at
    `,
      )
      .run(personId, now, reason, now);

    // Update in-memory cache immediately so the change takes effect without waiting for a refresh
    this.revocationMap.set(personId, Math.floor(new Date(now).getTime() / 1000));

    return result.changes;
  }

  /** Remove expired entries from DB and refresh cache. */
  sweepExpired(): number {
    const result = this.db
      .prepare(
        `
      DELETE FROM token_blacklist WHERE expires_at <= datetime('now')
    `,
      )
      .run();

    if (result.changes > 0) {
      this.refreshCache();
    }

    return result.changes;
  }

  /** Refresh in-memory caches from database. */
  refreshCache(): void {
    const rows: any[] = this.db
      .prepare(
        `
      SELECT jti FROM token_blacklist WHERE expires_at > datetime('now')
    `,
      )
      .all();

    this.revokedSet = new Set(rows.map((r: any) => r.jti));

    // Load person-level revocation timestamps
    let revocationRows: any[] = [];
    try {
      revocationRows = this.db
        .prepare(`SELECT person_id, revoked_all_before FROM person_revocations`)
        .all();
    } catch {
      // Table may not exist in older DB instances before migration 215 runs
    }

    this.revocationMap = new Map(
      revocationRows.map((r: any) => [
        r.person_id,
        Math.floor(new Date(r.revoked_all_before).getTime() / 1000),
      ]),
    );
  }

  /** Get count of active blacklist entries. */
  getStats(): { active: number; person_revocations: number } {
    const row: any = this.db
      .prepare(
        `
      SELECT COUNT(*) as c FROM token_blacklist WHERE expires_at > datetime('now')
    `,
      )
      .get();

    let personRevocations = 0;
    try {
      const pr: any = this.db.prepare(`SELECT COUNT(*) as c FROM person_revocations`).get();
      personRevocations = pr?.c || 0;
    } catch {
      // Table may not exist before migration 215
    }

    return { active: row?.c || 0, person_revocations: personRevocations };
  }
}
