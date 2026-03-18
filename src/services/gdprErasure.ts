/**
 * GDPR Right to Erasure Service (Article 17)
 *
 * Strategy: Anonymize immutable records, delete deletable records.
 * All operations run in a single database transaction.
 *
 * Immutable tables (anonymize PII → 'REDACTED'):
 *   - audit_events.actor_person_id
 *   - domain_event.actor_id
 *   - financial_transactions.from_person_id / to_person_id  (trigger must be temporarily dropped)
 *   - ledger_entries.posted_by
 *
 * Deletable tables (FK-aware deletion order):
 *   1. shipments (FK → print_jobs ON DELETE RESTRICT, FK → marketplace_orders ON DELETE RESTRICT)
 *   2. print_jobs (FK → marketplace_orders ON DELETE RESTRICT)
 *   3. marketplace_orders (FK → checkout_sessions)
 *   4. checkout_sessions (FK → carts)
 *   5. cart_items (FK → carts ON DELETE CASCADE — but explicit for audit)
 *   6. carts
 *   7. payouts (payee_id)
 *   8. split_configurations (person_id)
 *   9. tokens (owner_person_id → reassign to 'REDACTED')
 *   10. capture_sessions (photographer_person_id)
 *   11. master_assets (creator_person_id — anonymize, keep for provenance)
 *   12. sessions / refresh_tokens
 *   13. people — final delete
 */

import type { Database } from 'better-sqlite3';
import { randomUUID } from 'node:crypto';

export interface ErasureResult {
  ok: boolean;
  erasure_id: string;
  person_id: string;
  status: 'completed' | 'failed';
  tables_affected: string[];
  rows_affected: number;
  error?: string;
}

export interface ErasureLogEntry {
  erasure_id: string;
  person_id: string;
  requested_at: string;
  completed_at: string | null;
  status: string;
  tables_affected: string;
  rows_affected: number;
  error_details: string | null;
  performed_by: string;
}

const REDACTED = 'REDACTED';
const GDPR_NOTE = '[GDPR ERASED]';

/**
 * Execute GDPR erasure for a single person.
 * Returns detailed manifest of what was affected.
 */
export function requestErasure(db: Database, personId: string, performedBy: string): ErasureResult {
  const erasureId = randomUUID();

  // Verify person exists
  const person: any = db.prepare('SELECT person_id FROM people WHERE person_id = ?').get(personId);
  if (!person) {
    return {
      ok: false,
      erasure_id: erasureId,
      person_id: personId,
      status: 'failed',
      tables_affected: [],
      rows_affected: 0,
      error: 'PERSON_NOT_FOUND',
    };
  }

  const tablesAffected: string[] = [];
  let totalRows = 0;

  try {
    // Disable FK checks for the erasure (PRAGMA cannot run inside a transaction)
    db.pragma('foreign_keys = OFF');

    // Run everything in a single transaction
    const runErasure = db.transaction(() => {
      // ── 1. Anonymize immutable tables ────────────────────────

      // audit_events — no immutability trigger, safe to UPDATE
      const auditResult = db
        .prepare(
          `
        UPDATE audit_events
        SET actor_person_id = ?, note = ?
        WHERE actor_person_id = ?
      `,
        )
        .run(REDACTED, GDPR_NOTE, personId);
      if (auditResult.changes > 0) {
        tablesAffected.push('audit_events');
        totalRows += auditResult.changes;
      }

      // domain_event — no immutability trigger
      const domainResult = db
        .prepare(
          `
        UPDATE domain_event
        SET actor_id = ?
        WHERE actor_id = ?
      `,
        )
        .run(REDACTED, personId);
      if (domainResult.changes > 0) {
        tablesAffected.push('domain_event');
        totalRows += domainResult.changes;
      }

      // financial_transactions — immutability trigger blocks from_person_id/to_person_id updates
      // Must temporarily drop and recreate the trigger within this transaction.
      db.exec('DROP TRIGGER IF EXISTS trg_financial_transactions_immutable_fields');

      const ftFromResult = db
        .prepare(
          `
        UPDATE financial_transactions SET from_person_id = ? WHERE from_person_id = ?
      `,
        )
        .run(REDACTED, personId);
      const ftToResult = db
        .prepare(
          `
        UPDATE financial_transactions SET to_person_id = ? WHERE to_person_id = ?
      `,
        )
        .run(REDACTED, personId);

      // Recreate the trigger
      db.exec(`
        CREATE TRIGGER IF NOT EXISTS trg_financial_transactions_immutable_fields
        BEFORE UPDATE ON financial_transactions
        FOR EACH ROW
        BEGIN
          SELECT CASE
            WHEN NEW.event_id IS OLD.event_id
             AND NEW.transaction_type IS OLD.transaction_type
             AND NEW.related_order_id IS OLD.related_order_id
             AND NEW.related_transfer_id IS OLD.related_transfer_id
             AND NEW.from_person_id IS OLD.from_person_id
             AND NEW.to_person_id IS OLD.to_person_id
             AND NEW.amount_usd IS OLD.amount_usd
             AND NEW.currency IS OLD.currency
             AND NEW.payment_method IS OLD.payment_method
             AND NEW.external_reference IS OLD.external_reference
             AND NEW.description IS OLD.description
             AND NEW.created_at IS OLD.created_at
            THEN NULL
            ELSE RAISE(ABORT, 'FINANCIAL_TRANSACTIONS_IMMUTABLE_FIELDS')
          END;
        END
      `);

      const ftChanges = (ftFromResult.changes || 0) + (ftToResult.changes || 0);
      if (ftChanges > 0) {
        tablesAffected.push('financial_transactions');
        totalRows += ftChanges;
      }

      // ledger_entries — no trigger
      const ledgerResult = db
        .prepare(
          `
        UPDATE ledger_entries SET posted_by = ? WHERE posted_by = ?
      `,
        )
        .run(REDACTED, personId);
      if (ledgerResult.changes > 0) {
        tablesAffected.push('ledger_entries');
        totalRows += ledgerResult.changes;
      }

      // ── 2. Delete in FK dependency order ─────────────────────

      // Get this person's marketplace orders (needed for cascading deletes)
      const orders: any[] = db
        .prepare(`SELECT order_id FROM marketplace_orders WHERE buyer_person_id = ?`)
        .all(personId);
      const orderIds = orders.map((o: any) => o.order_id);

      if (orderIds.length > 0) {
        // Delete shipments for this person's orders
        for (const orderId of orderIds) {
          const shipmentResult = db.prepare(`DELETE FROM shipments WHERE marketplace_order_id = ?`).run(orderId);
          if (shipmentResult.changes > 0) {
            if (!tablesAffected.includes('shipments')) tablesAffected.push('shipments');
            totalRows += shipmentResult.changes;
          }

          // Delete print_jobs for this person's orders
          const printJobResult = db.prepare(`DELETE FROM print_jobs WHERE marketplace_order_id = ?`).run(orderId);
          if (printJobResult.changes > 0) {
            if (!tablesAffected.includes('print_jobs')) tablesAffected.push('print_jobs');
            totalRows += printJobResult.changes;
          }
        }
      }

      // Delete marketplace_orders
      const ordersResult = db.prepare(`DELETE FROM marketplace_orders WHERE buyer_person_id = ?`).run(personId);
      if (ordersResult.changes > 0) {
        tablesAffected.push('marketplace_orders');
        totalRows += ordersResult.changes;
      }

      // Delete checkout_sessions
      const checkoutResult = db.prepare(`DELETE FROM checkout_sessions WHERE person_id = ?`).run(personId);
      if (checkoutResult.changes > 0) {
        tablesAffected.push('checkout_sessions');
        totalRows += checkoutResult.changes;
      }

      // Delete cart_items + carts
      const carts: any[] = db.prepare(`SELECT cart_id FROM carts WHERE person_id = ?`).all(personId);
      for (const cart of carts) {
        const cartItemResult = db.prepare(`DELETE FROM cart_items WHERE cart_id = ?`).run(cart.cart_id);
        if (cartItemResult.changes > 0) {
          if (!tablesAffected.includes('cart_items')) tablesAffected.push('cart_items');
          totalRows += cartItemResult.changes;
        }
      }
      const cartsResult = db.prepare(`DELETE FROM carts WHERE person_id = ?`).run(personId);
      if (cartsResult.changes > 0) {
        tablesAffected.push('carts');
        totalRows += cartsResult.changes;
      }

      // Delete payouts
      const payoutsResult = db.prepare(`DELETE FROM payouts WHERE payee_id = ?`).run(personId);
      if (payoutsResult.changes > 0) {
        tablesAffected.push('payouts');
        totalRows += payoutsResult.changes;
      }

      // Delete split_configurations
      try {
        const splitResult = db.prepare(`DELETE FROM split_configurations WHERE person_id = ?`).run(personId);
        if (splitResult.changes > 0) {
          tablesAffected.push('split_configurations');
          totalRows += splitResult.changes;
        }
      } catch {
        // Table may not exist
      }

      // Tokens: reassign ownership to REDACTED sentinel
      const tokensResult = db
        .prepare(`UPDATE tokens SET owner_person_id = ? WHERE owner_person_id = ?`)
        .run(REDACTED, personId);
      if (tokensResult.changes > 0) {
        tablesAffected.push('tokens');
        totalRows += tokensResult.changes;
      }

      // Capture sessions: anonymize photographer
      try {
        const captureResult = db
          .prepare(`UPDATE capture_sessions SET photographer_person_id = ? WHERE photographer_person_id = ?`)
          .run(REDACTED, personId);
        if (captureResult.changes > 0) {
          tablesAffected.push('capture_sessions');
          totalRows += captureResult.changes;
        }
      } catch {
        // Table may not have photographer_person_id column
      }

      // Master assets: anonymize creator (keep for provenance chain)
      const mastersResult = db
        .prepare(`UPDATE master_assets SET creator_person_id = ? WHERE creator_person_id = ?`)
        .run(REDACTED, personId);
      if (mastersResult.changes > 0) {
        tablesAffected.push('master_assets');
        totalRows += mastersResult.changes;
      }

      // Sessions & refresh tokens
      try {
        const sessionsResult = db.prepare(`DELETE FROM sessions WHERE person_id = ?`).run(personId);
        if (sessionsResult.changes > 0) {
          tablesAffected.push('sessions');
          totalRows += sessionsResult.changes;
        }
      } catch {
        // sessions table may not exist
      }

      try {
        const refreshResult = db.prepare(`DELETE FROM refresh_tokens WHERE person_id = ?`).run(personId);
        if (refreshResult.changes > 0) {
          tablesAffected.push('refresh_tokens');
          totalRows += refreshResult.changes;
        }
      } catch {
        // refresh_tokens table may not exist
      }

      // ── 3. Delete the person record ──────────────────────────
      const personResult = db.prepare(`DELETE FROM people WHERE person_id = ?`).run(personId);
      if (personResult.changes > 0) {
        tablesAffected.push('people');
        totalRows += personResult.changes;
      }

      // ── 4. Log the erasure ───────────────────────────────────
      db.prepare(
        `
        INSERT INTO gdpr_erasure_log (erasure_id, person_id, requested_at, completed_at, status, tables_affected, rows_affected, performed_by)
        VALUES (?, ?, datetime('now'), datetime('now'), 'completed', ?, ?, ?)
      `,
      ).run(erasureId, personId, JSON.stringify(tablesAffected), totalRows, performedBy);
    });

    runErasure();

    // Re-enable FK checks
    db.pragma('foreign_keys = ON');

    return {
      ok: true,
      erasure_id: erasureId,
      person_id: personId,
      status: 'completed',
      tables_affected: tablesAffected,
      rows_affected: totalRows,
    };
  } catch (err: any) {
    // Re-enable FK checks even on failure
    try {
      db.pragma('foreign_keys = ON');
    } catch {
      /* ignore */
    }
    // Log failure
    try {
      db.prepare(
        `
        INSERT INTO gdpr_erasure_log (erasure_id, person_id, requested_at, status, tables_affected, rows_affected, error_details, performed_by)
        VALUES (?, ?, datetime('now'), 'failed', '[]', 0, ?, ?)
      `,
      ).run(erasureId, personId, err.message, performedBy);
    } catch {
      // If logging fails too, nothing we can do
    }

    return {
      ok: false,
      erasure_id: erasureId,
      person_id: personId,
      status: 'failed',
      tables_affected: [],
      rows_affected: 0,
      error: err.message,
    };
  }
}

/**
 * Get erasure log entries for a person.
 */
export function getErasureLog(db: Database, personId: string): ErasureLogEntry[] {
  return db
    .prepare(
      `
    SELECT * FROM gdpr_erasure_log WHERE person_id = ? ORDER BY requested_at DESC
  `,
    )
    .all(personId) as ErasureLogEntry[];
}

/**
 * Get a single erasure log entry by ID.
 */
export function getErasureById(db: Database, erasureId: string): ErasureLogEntry | null {
  return (
    (db
      .prepare(
        `
    SELECT * FROM gdpr_erasure_log WHERE erasure_id = ?
  `,
      )
      .get(erasureId) as ErasureLogEntry) || null
  );
}
