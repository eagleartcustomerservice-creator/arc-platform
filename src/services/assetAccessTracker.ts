/**
 * Asset Access Tracker Service
 *
 * Tracks the full lifecycle of asset access tokens used by providers
 * to fetch print-ready derivatives. Creates an immutable audit trail
 * from token issuance through download to expiry/revocation.
 *
 * Security model:
 * - Raw tokens are never stored — only SHA-256 hashes
 * - Download counter enforced at the DB level
 * - Every fetch recorded with timestamp + metadata
 * - Tokens transition through states: issued → active → exhausted/expired/revoked
 *
 * Used by:
 * - POST /provider/assets/authorize — logs token issuance
 * - GET  /provider/assets/fetch/:token — logs each download, enforces counter
 */

import { createHash, randomUUID } from 'crypto';

// ============================================================
// TYPES
// ============================================================

export interface AccessLogEntry {
  access_id: string;
  token_hash: string;
  order_id: string;
  master_id: string;
  partner_id: string;
  ticket_id: string | null;
  scope: 'print_file' | 'proof_file';
  max_downloads: number;
  download_count: number;
  status: 'issued' | 'active' | 'exhausted' | 'expired' | 'revoked';
  issued_at: string;
  expires_at: string;
  first_fetched_at: string | null;
  last_fetched_at: string | null;
  revoked_at: string | null;
  issued_by: string | null;
  revoked_by: string | null;
  revoke_reason: string | null;
  file_path: string | null;
  file_size_bytes: number | null;
  content_hash_sha256: string | null;
  created_at: string;
  updated_at: string;
}

export interface LogTokenIssuanceParams {
  token: string;
  orderId: string;
  masterId: string;
  partnerId: string;
  ticketId?: string;
  scope?: 'print_file' | 'proof_file';
  maxDownloads: number;
  expiresAt: string;
  issuedBy?: string;
}

export interface RecordFetchResult {
  allowed: boolean;
  access_id: string;
  download_count: number;
  remaining_downloads: number;
  reason?: string;
}

// ============================================================
// SERVICE
// ============================================================

export class AssetAccessTracker {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Hash a token for storage. Raw tokens are never persisted.
   */
  static hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  /**
   * Log token issuance. Called when POST /provider/assets/authorize succeeds.
   */
  logIssuance(params: LogTokenIssuanceParams): AccessLogEntry {
    const accessId = `AAL-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const tokenHash = AssetAccessTracker.hashToken(params.token);
    const now = new Date().toISOString();

    this.db
      .prepare(
        `
      INSERT INTO asset_access_log (
        access_id, token_hash,
        order_id, master_id, partner_id, ticket_id,
        scope, max_downloads, download_count, status,
        issued_at, expires_at, issued_by,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'issued', ?, ?, ?, ?, ?)
    `,
      )
      .run(
        accessId,
        tokenHash,
        params.orderId,
        params.masterId,
        params.partnerId,
        params.ticketId || null,
        params.scope || 'print_file',
        params.maxDownloads,
        now,
        params.expiresAt,
        params.issuedBy || null,
        now,
        now,
      );

    this.logger.info(
      {
        access_id: accessId,
        order_id: params.orderId,
        partner_id: params.partnerId,
        max_downloads: params.maxDownloads,
        scope: params.scope || 'print_file',
      },
      'Asset access token issued',
    );

    return this.getByAccessId(accessId)!;
  }

  /**
   * Record a fetch attempt. Enforces the download counter.
   *
   * Returns whether the fetch is allowed and the updated counts.
   * The caller should only stream the file if allowed === true.
   */
  recordFetch(
    token: string,
    fileDetails?: {
      filePath?: string;
      fileSizeBytes?: number;
      contentHashSha256?: string;
    },
  ): RecordFetchResult {
    const tokenHash = AssetAccessTracker.hashToken(token);
    const now = new Date().toISOString();

    // Look up access log entry
    const entry: any = this.db.prepare(`SELECT * FROM asset_access_log WHERE token_hash = ?`).get(tokenHash);

    if (!entry) {
      return {
        allowed: false,
        access_id: '',
        download_count: 0,
        remaining_downloads: 0,
        reason: 'Token not found in access log',
      };
    }

    // Check if revoked
    if (entry.status === 'revoked') {
      return {
        allowed: false,
        access_id: entry.access_id,
        download_count: entry.download_count,
        remaining_downloads: 0,
        reason: 'Token has been revoked',
      };
    }

    // Check if expired (time-based)
    if (new Date(entry.expires_at) <= new Date(now)) {
      // Mark as expired
      this.db
        .prepare(`UPDATE asset_access_log SET status = 'expired', updated_at = ? WHERE access_id = ?`)
        .run(now, entry.access_id);

      return {
        allowed: false,
        access_id: entry.access_id,
        download_count: entry.download_count,
        remaining_downloads: 0,
        reason: 'Token has expired',
      };
    }

    // Check download counter
    if (entry.download_count >= entry.max_downloads) {
      // Mark as exhausted if not already
      if (entry.status !== 'exhausted') {
        this.db
          .prepare(`UPDATE asset_access_log SET status = 'exhausted', updated_at = ? WHERE access_id = ?`)
          .run(now, entry.access_id);
      }

      return {
        allowed: false,
        access_id: entry.access_id,
        download_count: entry.download_count,
        remaining_downloads: 0,
        reason: `Download limit reached (${entry.max_downloads} max)`,
      };
    }

    // Allowed — increment counter
    const newCount = entry.download_count + 1;
    const isFirstFetch = entry.download_count === 0;
    const newStatus = newCount >= entry.max_downloads ? 'exhausted' : 'active';

    // Build update with optional file details
    let updateSql = `
      UPDATE asset_access_log SET
        download_count = ?,
        status = ?,
        last_fetched_at = ?,
        updated_at = ?
    `;
    const updateParams: any[] = [newCount, newStatus, now, now];

    if (isFirstFetch) {
      updateSql += `, first_fetched_at = ?`;
      updateParams.push(now);
    }

    if (fileDetails?.filePath && isFirstFetch) {
      updateSql += `, file_path = ?`;
      updateParams.push(fileDetails.filePath);
    }
    if (fileDetails?.fileSizeBytes && isFirstFetch) {
      updateSql += `, file_size_bytes = ?`;
      updateParams.push(fileDetails.fileSizeBytes);
    }
    if (fileDetails?.contentHashSha256 && isFirstFetch) {
      updateSql += `, content_hash_sha256 = ?`;
      updateParams.push(fileDetails.contentHashSha256);
    }

    updateSql += ` WHERE access_id = ?`;
    updateParams.push(entry.access_id);

    this.db.prepare(updateSql).run(...updateParams);

    this.logger.info(
      {
        access_id: entry.access_id,
        order_id: entry.order_id,
        download_count: newCount,
        max_downloads: entry.max_downloads,
        status: newStatus,
      },
      'Asset fetch recorded',
    );

    return {
      allowed: true,
      access_id: entry.access_id,
      download_count: newCount,
      remaining_downloads: entry.max_downloads - newCount,
    };
  }

  /**
   * Revoke a token. Prevents any further downloads.
   */
  revoke(token: string, revokedBy?: string, reason?: string): boolean {
    const tokenHash = AssetAccessTracker.hashToken(token);
    const now = new Date().toISOString();

    const result = this.db
      .prepare(
        `
      UPDATE asset_access_log
      SET status = 'revoked', revoked_at = ?, revoked_by = ?, revoke_reason = ?, updated_at = ?
      WHERE token_hash = ? AND status NOT IN ('revoked', 'expired')
    `,
      )
      .run(now, revokedBy || null, reason || null, now, tokenHash);

    if (result.changes > 0) {
      this.logger.info({ token_hash: tokenHash.slice(0, 12) + '...', reason }, 'Token revoked');
      return true;
    }
    return false;
  }

  /**
   * Revoke by token hash (when the raw token is not available).
   */
  revokeByHash(tokenHash: string, revokedBy?: string, reason?: string): boolean {
    const now = new Date().toISOString();

    const result = this.db
      .prepare(
        `
      UPDATE asset_access_log
      SET status = 'revoked', revoked_at = ?, revoked_by = ?, revoke_reason = ?, updated_at = ?
      WHERE token_hash = ? AND status NOT IN ('revoked', 'expired')
    `,
      )
      .run(now, revokedBy || null, reason || null, now, tokenHash);

    return result.changes > 0;
  }

  /**
   * Get access log entry by access_id.
   */
  getByAccessId(accessId: string): AccessLogEntry | null {
    const row: any = this.db.prepare(`SELECT * FROM asset_access_log WHERE access_id = ?`).get(accessId);

    return row || null;
  }

  /**
   * Get access log entry by token hash.
   */
  getByTokenHash(tokenHash: string): AccessLogEntry | null {
    const row: any = this.db.prepare(`SELECT * FROM asset_access_log WHERE token_hash = ?`).get(tokenHash);

    return row || null;
  }

  /**
   * Get access log entry by raw token.
   */
  getByToken(token: string): AccessLogEntry | null {
    return this.getByTokenHash(AssetAccessTracker.hashToken(token));
  }

  /**
   * Get all access log entries for an order.
   */
  getByOrderId(orderId: string): AccessLogEntry[] {
    return this.db.prepare(`SELECT * FROM asset_access_log WHERE order_id = ? ORDER BY issued_at DESC`).all(orderId);
  }

  /**
   * Get all access log entries for a partner.
   */
  getByPartnerId(partnerId: string, status?: string): AccessLogEntry[] {
    let query = `SELECT * FROM asset_access_log WHERE partner_id = ?`;
    const params: any[] = [partnerId];

    if (status) {
      query += ` AND status = ?`;
      params.push(status);
    }

    query += ` ORDER BY issued_at DESC`;
    return this.db.prepare(query).all(...params);
  }

  /**
   * Expire all tokens that have passed their expiry time.
   * Call this periodically (e.g., via cron) to maintain clean state.
   */
  expireStaleTokens(): number {
    const now = new Date().toISOString();

    const result = this.db
      .prepare(
        `
      UPDATE asset_access_log
      SET status = 'expired', updated_at = ?
      WHERE status IN ('issued', 'active')
        AND expires_at <= ?
    `,
      )
      .run(now, now);

    if (result.changes > 0) {
      this.logger.info({ expired_count: result.changes }, 'Stale tokens expired');
    }

    return result.changes;
  }

  /**
   * Get audit summary for an order — used for compliance reporting.
   */
  getAuditSummary(orderId: string): {
    total_tokens: number;
    total_downloads: number;
    active_tokens: number;
    revoked_tokens: number;
    entries: AccessLogEntry[];
  } {
    const entries = this.getByOrderId(orderId);

    return {
      total_tokens: entries.length,
      total_downloads: entries.reduce((sum, e) => sum + e.download_count, 0),
      active_tokens: entries.filter((e) => e.status === 'issued' || e.status === 'active').length,
      revoked_tokens: entries.filter((e) => e.status === 'revoked').length,
      entries,
    };
  }
}

export default AssetAccessTracker;
