/**
 * Licensing Deal Room Service — CRM-lite Pipeline
 *
 * Full deal lifecycle: LEAD → QUALIFIED → NEGOTIATION → LEGAL →
 * SIGNING → ACTIVE → RENEWAL → CLOSED_WON / CLOSED_LOST
 *
 * Reuses enterprise_clients (migration 044) as the account entity.
 */

import type { Database } from 'better-sqlite3';
import { randomUUID } from 'crypto';
import type {
  DealStage,
  LicenseDealRow,
  LicenseDealAssetRow,
  LicenseTermsRow,
  LicenseContactRow,
  ContractEventRow,
  DealRoomDTO,
  CreateDealInput,
  UpdateDealInput,
  AttachDealAssetsInput,
  SetTermsInput,
  CreateContactInput,
} from '../types/licensingDealRoom.js';
import { STAGE_TRANSITIONS } from '../types/licensingDealRoom.js';

export class LicensingDealRoomService {
  private db: Database;
  private logger: any;

  constructor(db: Database, logger?: any) {
    this.db = db;
    this.logger = logger ?? console;
  }

  // ═══════════════════════════════════════════════════════════════
  // Deals
  // ═══════════════════════════════════════════════════════════════

  /**
   * Create a new deal. Defaults to LEAD stage.
   */
  createDeal(input: CreateDealInput, actor: string): LicenseDealRow {
    // Verify client exists
    const client = this.db.prepare(
      `SELECT client_id FROM enterprise_clients WHERE client_id = ?`,
    ).get(input.client_id);
    if (!client) {
      throw new Error(`Enterprise client not found: ${input.client_id}`);
    }

    const dealId = randomUUID();
    const now = new Date().toISOString();
    const stage = input.stage ?? 'LEAD';

    this.db.prepare(`
      INSERT INTO license_deals (
        deal_id, client_id, stage, owner_user_id, title,
        estimated_value_cents, currency, close_target_date, probability,
        notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      dealId,
      input.client_id,
      stage,
      input.owner_user_id,
      input.title,
      input.estimated_value_cents ?? 0,
      input.currency ?? 'USD',
      input.close_target_date ?? null,
      input.probability ?? 0,
      input.notes ?? null,
      now,
      now,
    );

    // Emit event
    this.insertEvent(dealId, 'DEAL_CREATED', actor, { stage, title: input.title });

    this.logger.info?.({ dealId, clientId: input.client_id }, 'Deal created');
    return this.db.prepare(
      `SELECT * FROM license_deals WHERE deal_id = ?`,
    ).get(dealId) as LicenseDealRow;
  }

  /**
   * Get the full Deal Room view (composed DTO).
   */
  getDeal(dealId: string): DealRoomDTO | null {
    const deal = this.db.prepare(
      `SELECT * FROM license_deals WHERE deal_id = ?`,
    ).get(dealId) as LicenseDealRow | undefined;
    if (!deal) return null;

    // Load account info
    const account = this.db.prepare(`
      SELECT client_id, organization_name, organization_type
      FROM enterprise_clients WHERE client_id = ?
    `).get(deal.client_id) as { client_id: string; organization_name: string; organization_type: string | null } | undefined;

    // Load contacts
    const contacts = this.db.prepare(
      `SELECT * FROM license_contacts WHERE client_id = ? ORDER BY is_primary DESC, name ASC`,
    ).all(deal.client_id) as LicenseContactRow[];

    // Load assets
    const assets = this.db.prepare(
      `SELECT * FROM license_deal_assets WHERE deal_id = ? ORDER BY created_at ASC`,
    ).all(dealId) as LicenseDealAssetRow[];

    // Load terms
    const terms = this.db.prepare(
      `SELECT * FROM license_terms WHERE deal_id = ?`,
    ).get(dealId) as LicenseTermsRow | undefined;

    // Load events
    const events = this.db.prepare(
      `SELECT * FROM contract_events WHERE deal_id = ? ORDER BY created_at DESC LIMIT 50`,
    ).all(dealId) as ContractEventRow[];

    return {
      deal,
      account: account ?? null,
      contacts,
      assets,
      terms: terms ?? null,
      events,
    };
  }

  listEvents(
    dealId: string,
    filters?: {
      event_type?: string;
      limit?: number;
      offset?: number;
    },
  ): { events: ContractEventRow[]; total: number } {
    const deal = this.db.prepare(
      `SELECT deal_id FROM license_deals WHERE deal_id = ?`,
    ).get(dealId);
    if (!deal) throw new Error(`Deal not found: ${dealId}`);

    let whereSql = `WHERE deal_id = ?`;
    const whereParams: any[] = [dealId];
    if (filters?.event_type) {
      whereSql += ` AND event_type = ?`;
      whereParams.push(filters.event_type);
    }

    const total = (this.db.prepare(
      `SELECT COUNT(*) as cnt FROM contract_events ${whereSql}`,
    ).get(...whereParams) as any)?.cnt ?? 0;

    const limit = Math.min(Math.max(filters?.limit ?? 50, 1), 500);
    const offset = Math.max(filters?.offset ?? 0, 0);

    const events = this.db.prepare(
      `SELECT * FROM contract_events
       ${whereSql}
       ORDER BY created_at DESC, event_id DESC
       LIMIT ? OFFSET ?`,
    ).all(...whereParams, limit, offset) as ContractEventRow[];

    return { events, total };
  }

  /**
   * List deals with optional filters.
   */
  listDeals(filters?: {
    stage?: DealStage;
    owner_user_id?: string;
    client_id?: string;
    limit?: number;
    offset?: number;
  }): { deals: LicenseDealRow[]; total: number } {
    let sql = `SELECT * FROM license_deals WHERE 1=1`;
    let countSql = `SELECT COUNT(*) as cnt FROM license_deals WHERE 1=1`;
    const params: any[] = [];
    const countParams: any[] = [];

    if (filters?.stage) {
      sql += ` AND stage = ?`;
      countSql += ` AND stage = ?`;
      params.push(filters.stage);
      countParams.push(filters.stage);
    }
    if (filters?.owner_user_id) {
      sql += ` AND owner_user_id = ?`;
      countSql += ` AND owner_user_id = ?`;
      params.push(filters.owner_user_id);
      countParams.push(filters.owner_user_id);
    }
    if (filters?.client_id) {
      sql += ` AND client_id = ?`;
      countSql += ` AND client_id = ?`;
      params.push(filters.client_id);
      countParams.push(filters.client_id);
    }

    const total = (this.db.prepare(countSql).get(...countParams) as any)?.cnt ?? 0;

    sql += ` ORDER BY created_at DESC`;
    const limit = filters?.limit ?? 50;
    const offset = filters?.offset ?? 0;
    sql += ` LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const deals = this.db.prepare(sql).all(...params) as LicenseDealRow[];
    return { deals, total };
  }

  /**
   * Update a deal. Validates stage transitions.
   */
  updateDeal(dealId: string, updates: UpdateDealInput, actor: string): LicenseDealRow {
    const existing = this.db.prepare(
      `SELECT * FROM license_deals WHERE deal_id = ?`,
    ).get(dealId) as LicenseDealRow | undefined;
    if (!existing) {
      throw new Error(`Deal not found: ${dealId}`);
    }

    // Stage transition validation
    if (updates.stage && updates.stage !== existing.stage) {
      const allowedNext = STAGE_TRANSITIONS[existing.stage];
      if (!allowedNext.includes(updates.stage)) {
        throw new Error(
          `Invalid stage transition: ${existing.stage} → ${updates.stage}. ` +
          `Allowed: ${allowedNext.join(', ')}`,
        );
      }
    }

    const setClauses: string[] = [];
    const params: any[] = [];

    if (updates.stage !== undefined) { setClauses.push('stage = ?'); params.push(updates.stage); }
    if (updates.title !== undefined) { setClauses.push('title = ?'); params.push(updates.title); }
    if (updates.estimated_value_cents !== undefined) { setClauses.push('estimated_value_cents = ?'); params.push(updates.estimated_value_cents); }
    if (updates.currency !== undefined) { setClauses.push('currency = ?'); params.push(updates.currency); }
    if (updates.close_target_date !== undefined) { setClauses.push('close_target_date = ?'); params.push(updates.close_target_date); }
    if (updates.probability !== undefined) { setClauses.push('probability = ?'); params.push(updates.probability); }
    if (updates.notes !== undefined) { setClauses.push('notes = ?'); params.push(updates.notes); }

    if (setClauses.length === 0) return existing;

    setClauses.push('updated_at = ?');
    params.push(new Date().toISOString());
    params.push(dealId);

    this.db.prepare(`
      UPDATE license_deals SET ${setClauses.join(', ')} WHERE deal_id = ?
    `).run(...params);

    // Emit event
    if (updates.stage && updates.stage !== existing.stage) {
      this.insertEvent(dealId, 'STAGE_CHANGED', actor, {
        from: existing.stage,
        to: updates.stage,
      });
    } else {
      this.insertEvent(dealId, 'DEAL_UPDATED', actor, { ...updates });
    }

    return this.db.prepare(
      `SELECT * FROM license_deals WHERE deal_id = ?`,
    ).get(dealId) as LicenseDealRow;
  }

  // ═══════════════════════════════════════════════════════════════
  // Deal Assets
  // ═══════════════════════════════════════════════════════════════

  /**
   * Attach master assets to a deal.
   */
  attachAssets(dealId: string, input: AttachDealAssetsInput, actor: string): LicenseDealAssetRow[] {
    const deal = this.db.prepare(
      `SELECT deal_id FROM license_deals WHERE deal_id = ?`,
    ).get(dealId);
    if (!deal) {
      throw new Error(`Deal not found: ${dealId}`);
    }

    for (const asset of input.assets) {
      // Verify asset exists
      const master = this.db.prepare(
        `SELECT master_id FROM master_assets WHERE master_id = ?`,
      ).get(asset.asset_id);
      if (!master) {
        throw new Error(`Master asset not found: ${asset.asset_id}`);
      }

      const now = new Date().toISOString();
      this.db.prepare(`
        INSERT OR IGNORE INTO license_deal_assets (deal_id, asset_id, role, created_at)
        VALUES (?, ?, ?, ?)
      `).run(dealId, asset.asset_id, asset.role ?? 'PRIMARY', now);
    }

    this.insertEvent(dealId, 'ASSETS_ATTACHED', actor, {
      asset_ids: input.assets.map((a) => a.asset_id),
    });

    return this.db.prepare(
      `SELECT * FROM license_deal_assets WHERE deal_id = ? ORDER BY created_at ASC`,
    ).all(dealId) as LicenseDealAssetRow[];
  }

  /**
   * Detach an asset from a deal.
   */
  detachAsset(dealId: string, assetId: string, actor: string): void {
    const existing = this.db.prepare(
      `SELECT deal_id FROM license_deal_assets WHERE deal_id = ? AND asset_id = ?`,
    ).get(dealId, assetId);
    if (!existing) {
      throw new Error(`Asset ${assetId} not attached to deal ${dealId}`);
    }

    this.db.prepare(
      `DELETE FROM license_deal_assets WHERE deal_id = ? AND asset_id = ?`,
    ).run(dealId, assetId);

    this.insertEvent(dealId, 'ASSET_DETACHED', actor, { asset_id: assetId });
  }

  // ═══════════════════════════════════════════════════════════════
  // Terms
  // ═══════════════════════════════════════════════════════════════

  /**
   * Set/upsert terms for a deal.
   */
  setTerms(dealId: string, input: SetTermsInput, actor: string): LicenseTermsRow {
    const deal = this.db.prepare(
      `SELECT deal_id FROM license_deals WHERE deal_id = ?`,
    ).get(dealId);
    if (!deal) {
      throw new Error(`Deal not found: ${dealId}`);
    }

    const now = new Date().toISOString();

    // UPSERT — replace existing terms
    this.db.prepare(`
      INSERT INTO license_terms (
        deal_id, scope, territory, start_at, end_at, fee_model,
        fee_cents, revshare_bps, per_location_cents, edition_cap,
        usage_limits_json, renewal_terms_json, special_terms_json,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(deal_id) DO UPDATE SET
        scope = excluded.scope,
        territory = excluded.territory,
        start_at = excluded.start_at,
        end_at = excluded.end_at,
        fee_model = excluded.fee_model,
        fee_cents = excluded.fee_cents,
        revshare_bps = excluded.revshare_bps,
        per_location_cents = excluded.per_location_cents,
        edition_cap = excluded.edition_cap,
        usage_limits_json = excluded.usage_limits_json,
        renewal_terms_json = excluded.renewal_terms_json,
        special_terms_json = excluded.special_terms_json,
        updated_at = excluded.updated_at
    `).run(
      dealId,
      input.scope,
      input.territory ?? null,
      input.start_at ?? null,
      input.end_at ?? null,
      input.fee_model,
      input.fee_cents ?? 0,
      input.revshare_bps ?? null,
      input.per_location_cents ?? null,
      input.edition_cap ?? null,
      input.usage_limits_json ?? null,
      input.renewal_terms_json ?? null,
      input.special_terms_json ?? null,
      now,
      now,
    );

    this.insertEvent(dealId, 'TERMS_UPDATED', actor, { scope: input.scope, fee_model: input.fee_model });

    return this.db.prepare(
      `SELECT * FROM license_terms WHERE deal_id = ?`,
    ).get(dealId) as LicenseTermsRow;
  }

  // ═══════════════════════════════════════════════════════════════
  // Contacts
  // ═══════════════════════════════════════════════════════════════

  /**
   * Create a contact for an enterprise client.
   */
  createContact(input: CreateContactInput): LicenseContactRow {
    const contactId = randomUUID();

    this.db.prepare(`
      INSERT INTO license_contacts (
        contact_id, client_id, name, email, phone, role, is_primary, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `).run(
      contactId,
      input.client_id,
      input.name,
      input.email ?? null,
      input.phone ?? null,
      input.role ?? null,
      input.is_primary ?? 0,
    );

    return this.db.prepare(
      `SELECT * FROM license_contacts WHERE contact_id = ?`,
    ).get(contactId) as LicenseContactRow;
  }

  /**
   * List contacts for a client.
   */
  listContacts(clientId: string): LicenseContactRow[] {
    return this.db.prepare(
      `SELECT * FROM license_contacts WHERE client_id = ? ORDER BY is_primary DESC, name ASC`,
    ).all(clientId) as LicenseContactRow[];
  }

  // ═══════════════════════════════════════════════════════════════
  // Events (private)
  // ═══════════════════════════════════════════════════════════════

  private insertEvent(
    dealId: string,
    eventType: string,
    actor: string,
    payload?: Record<string, unknown>,
  ): void {
    this.db.prepare(`
      INSERT INTO contract_events (event_id, deal_id, event_type, payload_json, actor_user_id, created_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'))
    `).run(
      randomUUID(),
      dealId,
      eventType,
      payload ? JSON.stringify(payload) : null,
      actor,
    );
  }
}
