/**
 * Verify Cache Service — ETL job etl.arc.passport.verify_cache.build.v1
 *
 * Pre-builds the public verification payload for fast GET /verify/:passportId.
 *
 * Build triggers:
 *   • passport.issued
 *   • passport.status.changed (revoke, supersede, dispute)
 *   • rights.snapshot.updated (from rightsSnapshotter)
 *
 * Cache hit path: ~1ms — single SELECT on verify_cache.
 * Cache miss path: compute on-demand + write to cache (same cost as today).
 *
 * Staleness: when passport status changes, cache is marked stale.
 * The verification route serves stale cache with a `cache_stale: true` flag
 * while the background job rebuilds it.
 */

import { createHash } from 'crypto';
import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';
import { PassportService } from './passportService.js';
import { EtlRunner, EtlError } from './etlRunner.js';

export interface CachedVerifyPayload {
  passport_id: string;
  payload_hash: string;
  built_at: string;
  is_stale: boolean;
  stale_reason: string | null;
  payload: Record<string, unknown>;
}

export class VerifyCacheService {
  private readonly passportService: PassportService;
  private readonly etlRunner: EtlRunner;

  constructor(
    private readonly db: Database,
    private readonly log: FastifyBaseLogger,
  ) {
    this.passportService = new PassportService(db, log);
    this.etlRunner = new EtlRunner(db, log);
  }

  // ─── Read (cache hit path) ─────────────────────────────────────────────────

  /**
   * Get the cached verify payload for a passport.
   * Returns null if no cache entry exists (caller should compute on-demand).
   */
  getCached(passportId: string): CachedVerifyPayload | null {
    const row = this.db.prepare(`
      SELECT passport_id, payload_json, payload_hash, built_at, is_stale, stale_reason
      FROM verify_cache WHERE passport_id = ?
    `).get(passportId) as any;

    if (!row) return null;

    return {
      passport_id: row.passport_id,
      payload_hash: row.payload_hash,
      built_at: row.built_at,
      is_stale: row.is_stale === 1,
      stale_reason: row.stale_reason ?? null,
      payload: JSON.parse(row.payload_json),
    };
  }

  // ─── Build (ETL job handler) ───────────────────────────────────────────────

  /**
   * Build or rebuild the verify cache for a single passport.
   * Runs as ETL job etl.arc.passport.verify_cache.build.v1.
   *
   * Idempotency key includes passport_hash so rebuilds are triggered
   * only when the passport content actually changes.
   */
  async buildForPassport(
    passportId: string,
    opts?: { correlationId?: string; forceRebuild?: boolean },
  ): Promise<{ cached: boolean; payload_hash: string }> {
    // Get current passport hash from latest version to anchor the idempotency key
    const meta = this.db.prepare(
      `SELECT pv.passport_hash FROM passports p
       JOIN passport_versions pv ON pv.version_id = p.current_version_id
       WHERE p.passport_id = ?`,
    ).get(passportId) as any;

    // If no version found yet, fall back to status-based key
    const hashAnchor = meta?.passport_hash ?? passportId;

    if (!this.db.prepare(`SELECT passport_id FROM passports WHERE passport_id = ?`).get(passportId)) {
      throw new EtlError('E_DEP_NOT_READY', `Passport ${passportId} not found`);
    }

    const idempotencyKey = opts?.forceRebuild
      ? `etl.arc.passport.verify_cache.build.v1|passport:${passportId}|${hashAnchor}|v1|force:${Date.now()}`
      : `etl.arc.passport.verify_cache.build.v1|passport:${passportId}|${hashAnchor}|v1`;

    const result = await this.etlRunner.run({
      jobName: 'etl.arc.passport.verify_cache.build.v1',
      entityType: 'passport',
      entityId: passportId,
      idempotencyKey,
      retryPolicy: 'default',
      correlationId: opts?.correlationId,
      handler: async () => {
        return this._buildPayload(passportId);
      },
    });

    if (result.status === 'duplicate' && result.result) {
      return result.result as { cached: boolean; payload_hash: string };
    }
    if (result.status === 'succeeded' && result.result) {
      return result.result as { cached: boolean; payload_hash: string };
    }

    throw new Error(`verify_cache build failed: ${result.errorCode} — ${result.errorMessage}`);
  }

  /**
   * Core payload builder — calls PassportService.verifyPassport() and
   * writes the result to verify_cache.
   */
  private _buildPayload(passportId: string): { cached: boolean; payload_hash: string } {
    // Compute the full verify payload using existing PassportService logic
    let verifyResult: any;
    try {
      verifyResult = this.passportService.verifyPassport(passportId);
    } catch (err: any) {
      throw new EtlError('E_BUG', `verifyPassport failed: ${err.message}`);
    }

    const payloadJson = JSON.stringify(verifyResult);
    const payloadHash = createHash('sha256').update(payloadJson).digest('hex');
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO verify_cache (passport_id, payload_json, payload_hash, built_at, is_stale, updated_at)
      VALUES (?, ?, ?, ?, 0, ?)
      ON CONFLICT(passport_id) DO UPDATE SET
        payload_json  = excluded.payload_json,
        payload_hash  = excluded.payload_hash,
        built_at      = excluded.built_at,
        is_stale      = 0,
        stale_reason  = NULL,
        updated_at    = excluded.updated_at
    `).run(passportId, payloadJson, payloadHash, now, now);

    this.log.info({ passportId, payloadHash }, 'verify_cache built');
    return { cached: true, payload_hash: payloadHash };
  }

  // ─── Invalidation ─────────────────────────────────────────────────────────

  /**
   * Mark a passport's verify cache as stale.
   * Called from passportService after revoke/supersede/dispute,
   * and from rightsSnapshotter when a rights snapshot changes.
   */
  markStale(passportId: string, reason: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE verify_cache
      SET is_stale = 1, stale_reason = ?, updated_at = ?
      WHERE passport_id = ?
    `).run(reason, now, passportId);
  }

  /**
   * Rebuild all stale cache entries (background sweep job).
   * Returns count of rebuilt entries.
   */
  async rebuildStale(opts?: { limit?: number }): Promise<number> {
    const limit = opts?.limit ?? 50;
    const stale = this.db.prepare(`
      SELECT passport_id FROM verify_cache WHERE is_stale = 1 LIMIT ?
    `).all(limit) as any[];

    let rebuilt = 0;
    for (const row of stale) {
      try {
        await this.buildForPassport(row.passport_id, { forceRebuild: true });
        rebuilt++;
      } catch (err: any) {
        this.log.warn({ passportId: row.passport_id, err: err.message }, 'Failed to rebuild stale verify cache');
      }
    }
    return rebuilt;
  }

  // ─── Stats ────────────────────────────────────────────────────────────────

  getStats(): {
    total: number;
    stale: number;
    fresh: number;
    oldest_built_at: string | null;
  } {
    const row = this.db.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(is_stale) as stale,
        MIN(built_at) as oldest_built_at
      FROM verify_cache
    `).get() as any;

    const total = row?.total ?? 0;
    const stale = row?.stale ?? 0;
    return {
      total,
      stale,
      fresh: total - stale,
      oldest_built_at: row?.oldest_built_at ?? null,
    };
  }
}
