/**
 * Contract → Rights Reducer
 *
 * The core automation: when a signed contract envelope is reduced,
 * rights grants are issued for each asset in the deal based on the terms.
 *
 * Idempotent: if the envelope is already SIGNED_REDUCED, returns no-op.
 *
 * Process:
 *   1. Load envelope (must be SIGNED)
 *   2. Load deal + terms + deal_assets
 *   3. For each asset: create arc_rights_grants entry
 *   4. Transition deal to ACTIVE
 *   5. Mark envelope SIGNED_REDUCED
 */

import type { Database } from 'better-sqlite3';
import { randomUUID } from 'crypto';
import type {
  ContractSignatureRow,
  LicenseDealRow,
  LicenseTermsRow,
  LicenseDealAssetRow,
  ReducerResult,
} from '../types/licensingDealRoom.js';

export class ContractToRightsReducer {
  private db: Database;
  private logger: any;

  constructor(db: Database, logger?: any) {
    this.db = db;
    this.logger = logger ?? console;
  }

  reduce(envelopeId: string): ReducerResult {
    // 1. Load envelope
    const envelope = this.db.prepare(
      `SELECT * FROM contract_signatures WHERE envelope_id = ?`,
    ).get(envelopeId) as ContractSignatureRow | undefined;

    if (!envelope) {
      return { ok: false, reason: 'ENVELOPE_NOT_FOUND' };
    }

    // 2. Idempotency check
    if (envelope.status === 'SIGNED_REDUCED') {
      return { ok: true, idempotent: true };
    }

    // 3. Must be SIGNED
    if (envelope.status !== 'SIGNED') {
      return { ok: false, reason: 'NOT_SIGNED' };
    }

    // 4. Load deal
    const deal = this.db.prepare(
      `SELECT * FROM license_deals WHERE deal_id = ?`,
    ).get(envelope.deal_id) as LicenseDealRow | undefined;
    if (!deal) {
      return { ok: false, reason: 'DEAL_NOT_FOUND' };
    }

    // 5. Load terms
    const terms = this.db.prepare(
      `SELECT * FROM license_terms WHERE deal_id = ?`,
    ).get(deal.deal_id) as LicenseTermsRow | undefined;
    if (!terms) {
      return { ok: false, reason: 'NO_TERMS' };
    }

    // 6. Load deal assets
    const dealAssets = this.db.prepare(
      `SELECT * FROM license_deal_assets WHERE deal_id = ?`,
    ).all(deal.deal_id) as LicenseDealAssetRow[];
    if (dealAssets.length === 0) {
      return { ok: false, reason: 'NO_ASSETS' };
    }

    // 7. Transaction boundary
    const txn = this.db.transaction(() => {
      let grantsIssued = 0;

      for (const asset of dealAssets) {
        // Map scope → right_type
        const rightType = this.mapScopeToRightType(terms.scope);

        const grantId = randomUUID();
        const now = new Date().toISOString();

        // Check if arc_rights_grants table exists (it should from migration 097)
        const tableExists = this.db.prepare(
          `SELECT name FROM sqlite_master WHERE type='table' AND name='arc_rights_grants'`,
        ).get();

        if (tableExists) {
          this.db.prepare(`
            INSERT INTO arc_rights_grants (
              grant_id, master_asset_id, right_type, grantee_type, grantee_id,
              territory, valid_from, valid_until, max_editions,
              status, granted_by, source_contract_doc_id, created_at
            ) VALUES (?, ?, ?, 'institution', ?, ?, ?, ?, ?, 'active', 'system:contract-reducer', ?, ?)
          `).run(
            grantId,
            asset.asset_id,
            rightType,
            deal.client_id,
            terms.territory ?? 'WORLDWIDE',
            terms.start_at ?? now,
            terms.end_at ?? null,
            terms.edition_cap ?? null,
            envelope.doc_id,
            now,
          );
        }

        // Emit event
        this.db.prepare(`
          INSERT INTO contract_events (event_id, deal_id, event_type, payload_json, actor_user_id, created_at)
          VALUES (?, ?, 'RIGHTS_GRANT_ISSUED', ?, 'system:contract-reducer', datetime('now'))
        `).run(
          randomUUID(),
          deal.deal_id,
          JSON.stringify({
            grant_id: grantId,
            asset_id: asset.asset_id,
            right_type: rightType,
            grantee_id: deal.client_id,
          }),
        );

        grantsIssued++;
      }

      // Transition deal to ACTIVE (if not already)
      if (deal.stage !== 'ACTIVE' && deal.stage !== 'CLOSED_WON') {
        this.db.prepare(
          `UPDATE license_deals SET stage = 'ACTIVE', updated_at = ? WHERE deal_id = ?`,
        ).run(new Date().toISOString(), deal.deal_id);
      }

      // Mark envelope SIGNED_REDUCED
      this.db.prepare(
        `UPDATE contract_signatures SET status = 'SIGNED_REDUCED' WHERE envelope_id = ?`,
      ).run(envelopeId);

      return grantsIssued;
    });

    try {
      const grantsIssued = txn();
      this.logger.info?.({ envelopeId, dealId: deal.deal_id, grantsIssued }, 'Contract reduced to rights grants');
      return { ok: true, grants_issued: grantsIssued };
    } catch (err) {
      this.logger.error?.({ envelopeId, error: (err as Error).message }, 'Reducer failed');
      return { ok: false, reason: `REDUCER_ERROR: ${(err as Error).message}` };
    }
  }

  private mapScopeToRightType(scope: string): string {
    switch (scope) {
      case 'PRINT': return 'PRINT';
      case 'DISPLAY':
      case 'COMMERCIAL':
      case 'EDITORIAL':
      case 'DIGITAL':
        return 'LICENSE';
      default:
        return 'LICENSE';
    }
  }
}
