/**
 * Rights Ledger Lite Service — Per-Asset Rights Enforcement
 *
 * Simple, direct enforcement: does this asset have a PRINT/LICENSE/MINT
 * grant that is currently active?
 *
 * Enforcement function:
 *   checkRight(masterAssetId, rightType) → { granted, grant_id, reason }
 *
 * Called at every commerce choke point alongside assertAllowed().
 */

import type { Database } from 'better-sqlite3';
import { randomUUID } from 'crypto';
import {
  type ArcRightsGrant,
  type CreateRightsGrantInput,
  type CheckRightResult,
  type RightType,
  type GranteeType,
} from '../types/trustGate.js';

export class RightsLedgerService {
  private db: Database;
  private logger: any;

  constructor(db: Database, logger?: any) {
    this.db = db;
    this.logger = logger ?? console;
  }

  /**
   * Create a rights grant for a master asset.
   * Validates master exists, prevents duplicate active grants of same type.
   */
  createGrant(input: CreateRightsGrantInput): ArcRightsGrant {
    // Verify master exists
    const master = this.db.prepare(
      `SELECT master_id FROM master_assets WHERE master_id = ?`,
    ).get(input.master_asset_id);
    if (!master) {
      throw new Error(`Master asset not found: ${input.master_asset_id}`);
    }

    // Check for duplicate active grant of the same type for the same grantee
    const existing = this.db.prepare(`
      SELECT grant_id FROM arc_rights_grants
      WHERE master_asset_id = ? AND right_type = ? AND grantee_type = ?
        AND status = 'active'
        AND (grantee_id IS NULL OR grantee_id = ?)
    `).get(
      input.master_asset_id,
      input.right_type,
      input.grantee_type,
      input.grantee_id ?? null,
    );
    if (existing) {
      throw new Error(
        `Active ${input.right_type} grant already exists for asset ${input.master_asset_id}`,
      );
    }

    const grantId = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO arc_rights_grants (
        grant_id, master_asset_id, right_type, grantee_type, grantee_id,
        territory, max_editions, valid_from, valid_until,
        granted_by, granted_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      grantId,
      input.master_asset_id,
      input.right_type,
      input.grantee_type,
      input.grantee_id ?? null,
      input.territory ?? 'WORLDWIDE',
      input.max_editions ?? null,
      input.valid_from ?? now,
      input.valid_until ?? null,
      input.granted_by,
      now,
      now,
      now,
    );

    return this.db.prepare(
      `SELECT * FROM arc_rights_grants WHERE grant_id = ?`,
    ).get(grantId) as ArcRightsGrant;
  }

  /**
   * Get grants for a master asset with optional filters.
   */
  getGrants(
    masterAssetId: string,
    filters?: { right_type?: RightType; grantee_type?: GranteeType; status?: string },
  ): ArcRightsGrant[] {
    let sql = `SELECT * FROM arc_rights_grants WHERE master_asset_id = ?`;
    const params: any[] = [masterAssetId];

    if (filters?.right_type) {
      sql += ` AND right_type = ?`;
      params.push(filters.right_type);
    }
    if (filters?.grantee_type) {
      sql += ` AND grantee_type = ?`;
      params.push(filters.grantee_type);
    }
    if (filters?.status) {
      sql += ` AND status = ?`;
      params.push(filters.status);
    }

    sql += ` ORDER BY created_at DESC`;
    return this.db.prepare(sql).all(...params) as ArcRightsGrant[];
  }

  /**
   * The enforcement function. Called at every commerce choke point.
   *
   * Checks:
   *   - status = 'active'
   *   - valid_from <= now
   *   - valid_until IS NULL OR > now
   *   - editions_used < max_editions (if max_editions set)
   */
  checkRight(
    masterAssetId: string,
    rightType: RightType,
    granteeType?: GranteeType,
    granteeId?: string,
  ): CheckRightResult {
    const now = new Date().toISOString();

    let sql = `
      SELECT grant_id FROM arc_rights_grants
      WHERE master_asset_id = ?
        AND right_type = ?
        AND status = 'active'
        AND valid_from <= ?
        AND (valid_until IS NULL OR valid_until > ?)
        AND (max_editions IS NULL OR editions_used < max_editions)
    `;
    const params: any[] = [masterAssetId, rightType, now, now];

    if (granteeType) {
      sql += ` AND grantee_type = ?`;
      params.push(granteeType);
    }
    if (granteeId) {
      sql += ` AND (grantee_id IS NULL OR grantee_id = ?)`;
      params.push(granteeId);
    }

    sql += ` LIMIT 1`;

    const row = this.db.prepare(sql).get(...params) as { grant_id: string } | undefined;

    if (!row) {
      return {
        granted: false,
        reason: `No active ${rightType} grant found for asset ${masterAssetId}`,
      };
    }

    return {
      granted: true,
      grant_id: row.grant_id,
      reason: 'Granted',
    };
  }

  /**
   * Increment edition count for a grant.
   * Auto-exhausts when editions_used >= max_editions.
   */
  incrementEditionCount(grantId: string): ArcRightsGrant {
    const grant = this.db.prepare(
      `SELECT * FROM arc_rights_grants WHERE grant_id = ?`,
    ).get(grantId) as ArcRightsGrant | undefined;
    if (!grant) {
      throw new Error(`Grant not found: ${grantId}`);
    }
    if (grant.status !== 'active') {
      throw new Error(`Grant ${grantId} is not active (status: ${grant.status})`);
    }

    const now = new Date().toISOString();
    const newCount = grant.editions_used + 1;

    // Check if this exhausts the grant
    const newStatus = grant.max_editions !== null && newCount >= grant.max_editions
      ? 'exhausted'
      : 'active';

    this.db.prepare(`
      UPDATE arc_rights_grants
      SET editions_used = ?, status = ?, updated_at = ?
      WHERE grant_id = ?
    `).run(newCount, newStatus, now, grantId);

    return this.db.prepare(
      `SELECT * FROM arc_rights_grants WHERE grant_id = ?`,
    ).get(grantId) as ArcRightsGrant;
  }

  /**
   * Revoke a grant.
   */
  revokeGrant(grantId: string, reason: string, revokedBy: string): ArcRightsGrant {
    const grant = this.db.prepare(
      `SELECT * FROM arc_rights_grants WHERE grant_id = ?`,
    ).get(grantId) as ArcRightsGrant | undefined;
    if (!grant) {
      throw new Error(`Grant not found: ${grantId}`);
    }
    if (grant.status === 'revoked') {
      throw new Error(`Grant ${grantId} is already revoked`);
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE arc_rights_grants
      SET status = 'revoked', revoked_at = ?, revocation_reason = ?, updated_at = ?
      WHERE grant_id = ?
    `).run(now, reason, now, grantId);

    return this.db.prepare(
      `SELECT * FROM arc_rights_grants WHERE grant_id = ?`,
    ).get(grantId) as ArcRightsGrant;
  }
}
