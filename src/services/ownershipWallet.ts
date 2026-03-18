/**
 * OwnershipWalletService — Unified Wallet Abstraction
 *
 * Aggregates all ownership, licensing, and fractional holdings into a single
 * wallet model per person. Supports custodial, external, and multisig wallets.
 *
 * Key operations:
 * - Wallet lifecycle (create, update, verify)
 * - Holdings management (add, remove, sync from source tables)
 * - Ownership transfer (atomic two-wallet transaction)
 * - Transaction history and stats
 */

import { randomUUID } from 'node:crypto';

// ── Types ────────────────────────────────────────────────────────────────────

export interface OwnershipWallet {
  wallet_id: string;
  person_id: string;
  wallet_type: 'custodial' | 'external' | 'multisig';
  external_address: string | null;
  verification_status: 'unverified' | 'pending' | 'verified' | 'revoked';
  metadata_json: string;
  created_at: string;
  updated_at: string;
}

export interface WalletHolding {
  holding_id: string;
  wallet_id: string;
  master_id: string;
  holding_type: 'full_ownership' | 'fractional' | 'licensed';
  quantity: number;
  fractional_pct: number | null;
  acquired_at: string;
  source_ref: string | null;
  metadata_json: string;
}

export interface WalletTransaction {
  transaction_id: string;
  wallet_id: string;
  counterparty_wallet_id: string | null;
  master_id: string | null;
  transaction_type: TransactionType;
  amount_usd: number | null;
  quantity: number | null;
  metadata_json: string;
  created_at: string;
}

export type TransactionType =
  | 'acquisition'
  | 'transfer'
  | 'sale'
  | 'license_grant'
  | 'license_revoke'
  | 'fractionalization'
  | 'dividend'
  | 'royalty';

// ── Service ──────────────────────────────────────────────────────────────────

export class OwnershipWalletService {
  constructor(
    private db: any,
    private logger?: any,
  ) {}

  // ── Wallet Lifecycle ──────────────────────────────────────────────────────

  createWallet(
    personId: string,
    opts?: {
      walletType?: OwnershipWallet['wallet_type'];
      externalAddress?: string;
      metadata?: Record<string, unknown>;
    },
  ): OwnershipWallet {
    const walletId = randomUUID();
    const now = new Date().toISOString();
    const metadataJson = opts?.metadata ? JSON.stringify(opts.metadata) : '{}';

    this.db
      .prepare(
        `INSERT INTO ownership_wallets
           (wallet_id, person_id, wallet_type, external_address, metadata_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        walletId,
        personId,
        opts?.walletType ?? 'custodial',
        opts?.externalAddress ?? null,
        metadataJson,
        now,
        now,
      );

    // If external address provided, optionally sync to people.wallet_address
    if (opts?.externalAddress) {
      this.db
        .prepare(`UPDATE people SET wallet_address = ? WHERE person_id = ? AND wallet_address IS NULL`)
        .run(opts.externalAddress, personId);
    }

    this.logActivity(walletId, 'wallet_created', 'wallet', walletId, personId);
    this.logger?.info({ wallet_id: walletId, person_id: personId }, 'Ownership wallet created');

    return this.db
      .prepare(`SELECT * FROM ownership_wallets WHERE wallet_id = ?`)
      .get(walletId);
  }

  getWallet(personId: string): OwnershipWallet | null {
    return this.db
      .prepare(`SELECT * FROM ownership_wallets WHERE person_id = ?`)
      .get(personId) ?? null;
  }

  getWalletById(walletId: string): OwnershipWallet | null {
    return this.db
      .prepare(`SELECT * FROM ownership_wallets WHERE wallet_id = ?`)
      .get(walletId) ?? null;
  }

  updateWallet(
    walletId: string,
    fields: {
      externalAddress?: string;
      verificationStatus?: OwnershipWallet['verification_status'];
      metadata?: Record<string, unknown>;
    },
  ): OwnershipWallet {
    const existing = this.getWalletById(walletId);
    if (!existing) throw new Error('Wallet not found');

    const now = new Date().toISOString();
    const updates: string[] = ['updated_at = ?'];
    const values: any[] = [now];

    if (fields.externalAddress !== undefined) {
      updates.push('external_address = ?');
      values.push(fields.externalAddress);
    }
    if (fields.verificationStatus !== undefined) {
      updates.push('verification_status = ?');
      values.push(fields.verificationStatus);
    }
    if (fields.metadata !== undefined) {
      updates.push('metadata_json = ?');
      values.push(JSON.stringify(fields.metadata));
    }

    values.push(walletId);
    this.db
      .prepare(`UPDATE ownership_wallets SET ${updates.join(', ')} WHERE wallet_id = ?`)
      .run(...values);

    this.logActivity(walletId, 'wallet_updated', 'wallet', walletId, existing.person_id);

    return this.getWalletById(walletId)!;
  }

  // ── Holdings ──────────────────────────────────────────────────────────────

  getHoldings(
    walletId: string,
    opts?: { holdingType?: WalletHolding['holding_type'] },
  ): (WalletHolding & { title?: string })[] {
    let sql = `SELECT wh.*, ma.title
               FROM wallet_holdings wh
               LEFT JOIN master_assets ma ON ma.master_id = wh.master_id
               WHERE wh.wallet_id = ?`;
    const params: any[] = [walletId];

    if (opts?.holdingType) {
      sql += ` AND wh.holding_type = ?`;
      params.push(opts.holdingType);
    }
    sql += ` ORDER BY wh.acquired_at DESC`;

    return this.db.prepare(sql).all(...params);
  }

  addHolding(
    walletId: string,
    holding: {
      masterId: string;
      holdingType: WalletHolding['holding_type'];
      quantity?: number;
      fractionalPct?: number;
      sourceRef?: string;
      metadata?: Record<string, unknown>;
    },
  ): WalletHolding {
    const holdingId = randomUUID();
    const now = new Date().toISOString();
    const metadataJson = holding.metadata ? JSON.stringify(holding.metadata) : '{}';

    this.db
      .prepare(
        `INSERT INTO wallet_holdings
           (holding_id, wallet_id, master_id, holding_type, quantity,
            fractional_pct, acquired_at, source_ref, metadata_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(wallet_id, master_id, holding_type) DO UPDATE SET
           quantity = excluded.quantity,
           fractional_pct = excluded.fractional_pct,
           source_ref = excluded.source_ref,
           metadata_json = excluded.metadata_json`,
      )
      .run(
        holdingId,
        walletId,
        holding.masterId,
        holding.holdingType,
        holding.quantity ?? 1,
        holding.fractionalPct ?? null,
        now,
        holding.sourceRef ?? null,
        metadataJson,
      );

    this.logActivity(walletId, 'holding_added', 'holding', holdingId);

    return this.db
      .prepare(`SELECT * FROM wallet_holdings WHERE wallet_id = ? AND master_id = ? AND holding_type = ?`)
      .get(walletId, holding.masterId, holding.holdingType);
  }

  removeHolding(walletId: string, masterId: string, holdingType: string): boolean {
    const result = this.db
      .prepare(
        `DELETE FROM wallet_holdings
         WHERE wallet_id = ? AND master_id = ? AND holding_type = ?`,
      )
      .run(walletId, masterId, holdingType);

    if (result.changes > 0) {
      this.logActivity(walletId, 'holding_removed', 'holding', masterId);
    }
    return result.changes > 0;
  }

  // ── Transactions ──────────────────────────────────────────────────────────

  recordTransaction(tx: {
    walletId: string;
    counterpartyWalletId?: string;
    masterId?: string;
    transactionType: TransactionType;
    amountUsd?: number;
    quantity?: number;
    metadata?: Record<string, unknown>;
  }): WalletTransaction {
    const transactionId = randomUUID();
    const now = new Date().toISOString();
    const metadataJson = tx.metadata ? JSON.stringify(tx.metadata) : '{}';

    this.db
      .prepare(
        `INSERT INTO wallet_transactions
           (transaction_id, wallet_id, counterparty_wallet_id, master_id,
            transaction_type, amount_usd, quantity, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        transactionId,
        tx.walletId,
        tx.counterpartyWalletId ?? null,
        tx.masterId ?? null,
        tx.transactionType,
        tx.amountUsd ?? null,
        tx.quantity ?? null,
        metadataJson,
        now,
      );

    this.logActivity(tx.walletId, 'transaction_recorded', 'transaction', transactionId);

    return this.db
      .prepare(`SELECT * FROM wallet_transactions WHERE transaction_id = ?`)
      .get(transactionId);
  }

  // ── Ownership Transfer ────────────────────────────────────────────────────

  transferOwnership(
    fromWalletId: string,
    toWalletId: string,
    masterId: string,
    opts?: { holdingType?: WalletHolding['holding_type']; amountUsd?: number; quantity?: number },
  ): { fromTx: WalletTransaction; toTx: WalletTransaction } {
    const holdingType = opts?.holdingType ?? 'full_ownership';

    const result = this.db.transaction(() => {
      // Verify source holding exists
      const sourceHolding: WalletHolding | undefined = this.db
        .prepare(
          `SELECT * FROM wallet_holdings
           WHERE wallet_id = ? AND master_id = ? AND holding_type = ?`,
        )
        .get(fromWalletId, masterId, holdingType);

      if (!sourceHolding) throw new Error('Source holding not found');

      // Remove from source
      this.db
        .prepare(
          `DELETE FROM wallet_holdings
           WHERE wallet_id = ? AND master_id = ? AND holding_type = ?`,
        )
        .run(fromWalletId, masterId, holdingType);

      // Add to target
      const holdingId = randomUUID();
      const now = new Date().toISOString();
      this.db
        .prepare(
          `INSERT INTO wallet_holdings
             (holding_id, wallet_id, master_id, holding_type, quantity,
              fractional_pct, acquired_at, source_ref)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(wallet_id, master_id, holding_type) DO UPDATE SET
             quantity = wallet_holdings.quantity + excluded.quantity`,
        )
        .run(
          holdingId,
          toWalletId,
          masterId,
          holdingType,
          opts?.quantity ?? sourceHolding.quantity,
          sourceHolding.fractional_pct,
          now,
          `transfer:${fromWalletId}`,
        );

      // Record transactions for both sides
      const fromTxId = randomUUID();
      const toTxId = randomUUID();

      this.db
        .prepare(
          `INSERT INTO wallet_transactions
             (transaction_id, wallet_id, counterparty_wallet_id, master_id,
              transaction_type, amount_usd, quantity, created_at)
           VALUES (?, ?, ?, ?, 'transfer', ?, ?, ?)`,
        )
        .run(fromTxId, fromWalletId, toWalletId, masterId, opts?.amountUsd ?? null, opts?.quantity ?? sourceHolding.quantity, now);

      this.db
        .prepare(
          `INSERT INTO wallet_transactions
             (transaction_id, wallet_id, counterparty_wallet_id, master_id,
              transaction_type, amount_usd, quantity, created_at)
           VALUES (?, ?, ?, ?, 'acquisition', ?, ?, ?)`,
        )
        .run(toTxId, toWalletId, fromWalletId, masterId, opts?.amountUsd ?? null, opts?.quantity ?? sourceHolding.quantity, now);

      this.logActivity(fromWalletId, 'transfer_sent', 'holding', masterId);
      this.logActivity(toWalletId, 'transfer_received', 'holding', masterId);

      const fromTx: WalletTransaction = this.db
        .prepare(`SELECT * FROM wallet_transactions WHERE transaction_id = ?`)
        .get(fromTxId);
      const toTx: WalletTransaction = this.db
        .prepare(`SELECT * FROM wallet_transactions WHERE transaction_id = ?`)
        .get(toTxId);

      return { fromTx, toTx };
    })();

    this.logger?.info({ from: fromWalletId, to: toWalletId, master_id: masterId }, 'Ownership transferred');
    return result;
  }

  // ── Transaction History ───────────────────────────────────────────────────

  getTransactionHistory(
    walletId: string,
    filters?: { transactionType?: TransactionType; limit?: number; offset?: number },
  ): WalletTransaction[] {
    let sql = `SELECT * FROM wallet_transactions WHERE wallet_id = ?`;
    const params: any[] = [walletId];

    if (filters?.transactionType) {
      sql += ` AND transaction_type = ?`;
      params.push(filters.transactionType);
    }
    sql += ` ORDER BY created_at DESC`;
    sql += ` LIMIT ? OFFSET ?`;
    params.push(filters?.limit ?? 50, filters?.offset ?? 0);

    return this.db.prepare(sql).all(...params);
  }

  // ── Stats ─────────────────────────────────────────────────────────────────

  getWalletStats(walletId: string): {
    holdings_count: number;
    by_type: Record<string, number>;
    total_transactions: number;
    total_tx_value_usd: number;
  } {
    const holdingsCount: any = this.db
      .prepare(`SELECT COUNT(*) as c FROM wallet_holdings WHERE wallet_id = ?`)
      .get(walletId);

    const byType: any[] = this.db
      .prepare(
        `SELECT holding_type, COUNT(*) as c FROM wallet_holdings
         WHERE wallet_id = ? GROUP BY holding_type`,
      )
      .all(walletId);

    const txCount: any = this.db
      .prepare(`SELECT COUNT(*) as c FROM wallet_transactions WHERE wallet_id = ?`)
      .get(walletId);

    const txValue: any = this.db
      .prepare(
        `SELECT COALESCE(SUM(amount_usd), 0) as total
         FROM wallet_transactions WHERE wallet_id = ?`,
      )
      .get(walletId);

    const byTypeMap: Record<string, number> = {};
    for (const row of byType) {
      byTypeMap[row.holding_type] = row.c;
    }

    return {
      holdings_count: holdingsCount?.c ?? 0,
      by_type: byTypeMap,
      total_transactions: txCount?.c ?? 0,
      total_tx_value_usd: txValue?.total ?? 0,
    };
  }

  // ── Sync Holdings from Source Tables ──────────────────────────────────────

  syncHoldings(walletId: string): { added: number; removed: number } {
    const wallet = this.getWalletById(walletId);
    if (!wallet) throw new Error('Wallet not found');

    const result = this.db.transaction(() => {
      // Get current holdings
      const current: WalletHolding[] = this.db
        .prepare(`SELECT * FROM wallet_holdings WHERE wallet_id = ?`)
        .all(walletId);
      const currentKeys = new Set(current.map((h) => `${h.master_id}:${h.holding_type}`));

      const newKeys = new Set<string>();
      let added = 0;

      // Sync from asset_ownership (full ownership)
      try {
        const ownerships: any[] = this.db
          .prepare(
            `SELECT master_id FROM asset_ownership
             WHERE owner_person_id = ? AND transferred_at IS NULL`,
          )
          .all(wallet.person_id);

        for (const o of ownerships) {
          const key = `${o.master_id}:full_ownership`;
          newKeys.add(key);
          if (!currentKeys.has(key)) {
            this.addHolding(walletId, {
              masterId: o.master_id,
              holdingType: 'full_ownership',
              sourceRef: 'sync:asset_ownership',
            });
            added++;
          }
        }
      } catch { /* table may not exist */ }

      // Sync from fractional_shareholders
      try {
        const fractions: any[] = this.db
          .prepare(
            `SELECT fs.listing_id, fs.shares_owned, fl.master_id, fl.total_shares
             FROM fractional_shareholders fs
             JOIN fractional_listings fl ON fl.listing_id = fs.listing_id
             WHERE fs.person_id = ?`,
          )
          .all(wallet.person_id);

        for (const f of fractions) {
          const key = `${f.master_id}:fractional`;
          newKeys.add(key);
          if (!currentKeys.has(key)) {
            this.addHolding(walletId, {
              masterId: f.master_id,
              holdingType: 'fractional',
              quantity: f.shares_owned,
              fractionalPct: f.total_shares > 0 ? (f.shares_owned / f.total_shares) * 100 : 0,
              sourceRef: `sync:fractional:${f.listing_id}`,
            });
            added++;
          }
        }
      } catch { /* table may not exist */ }

      // Sync from arc_rights_grants (licensed)
      try {
        const grants: any[] = this.db
          .prepare(
            `SELECT master_id FROM arc_rights_grants
             WHERE grantee_person_id = ? AND status = 'active'`,
          )
          .all(wallet.person_id);

        for (const g of grants) {
          const key = `${g.master_id}:licensed`;
          newKeys.add(key);
          if (!currentKeys.has(key)) {
            this.addHolding(walletId, {
              masterId: g.master_id,
              holdingType: 'licensed',
              sourceRef: 'sync:arc_rights_grants',
            });
            added++;
          }
        }
      } catch { /* table may not exist */ }

      // Remove holdings that no longer exist in source
      let removed = 0;
      for (const h of current) {
        const key = `${h.master_id}:${h.holding_type}`;
        if (!newKeys.has(key) && h.source_ref?.startsWith('sync:')) {
          this.removeHolding(walletId, h.master_id, h.holding_type);
          removed++;
        }
      }

      return { added, removed };
    })();

    this.logActivity(walletId, 'holding_synced', 'wallet', walletId, wallet.person_id);
    this.logger?.info({ wallet_id: walletId, ...result }, 'Holdings synced');
    return result;
  }

  // ── Activity Log ──────────────────────────────────────────────────────────

  private logActivity(
    walletId: string,
    action: string,
    entityType: string,
    entityId: string,
    actorPersonId?: string,
  ): void {
    try {
      this.db
        .prepare(
          `INSERT INTO wallet_activity_log
             (wallet_id, action, entity_type, entity_id, actor_person_id)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(walletId, action, entityType, entityId, actorPersonId ?? null);
    } catch { /* non-fatal */ }
  }
}
