/**
 * Compliance Export API
 *
 * Provides endpoints for regulatory compliance, audit exports,
 * and GDPR data portability.
 *
 * Endpoints:
 *   GET /ops/compliance/summary           — Compliance readiness dashboard
 *   GET /ops/compliance/audit-export      — Export audit events (NDJSON)
 *   GET /ops/compliance/financial-export  — Export ledger entries (NDJSON)
 *   GET /ops/compliance/user-data/:id     — GDPR Article 20 data portability
 *   GET /ops/compliance/data-retention    — Data retention report
 *
 * All endpoints require cap:compliance.export.read except user-data
 * which requires cap:compliance.user_data.read.
 */

import { FastifyPluginAsync } from 'fastify';
import { CAPABILITIES } from '../auth/capabilities.js';
import { requireCapability } from '../auth/guard.js';
import { requestErasure, getErasureLog } from '../services/gdprErasure.js';

interface AuditExportQuery {
  from?: string; // ISO date string (default: 30 days ago)
  to?: string; // ISO date string (default: now)
  action?: string; // Filter by action type
  actor?: string; // Filter by actor_person_id
  limit?: string; // Max rows (default: 10000)
}

interface FinancialExportQuery {
  from?: string;
  to?: string;
  account_code?: string;
  limit?: string;
}

const complianceRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;

  // ════════════════════════════════════════════════════════════════
  // GET /ops/compliance/summary — Compliance readiness dashboard
  // ════════════════════════════════════════════════════════════════

  fastify.get(
    '/ops/compliance/summary',
    { preHandler: requireCapability(CAPABILITIES.COMPLIANCE_EXPORT_READ) },
    async (_request, reply) => {
      // Audit events stats
      const auditStats: any = db
        .prepare(
          `
        SELECT
          COUNT(*) as total_events,
          MIN(timestamp) as earliest_event,
          MAX(timestamp) as latest_event,
          COUNT(DISTINCT actor_person_id) as unique_actors,
          COUNT(DISTINCT action) as action_types
        FROM audit_events
      `,
        )
        .get() || { total_events: 0 };

      // Domain events stats
      const domainStats: any = db
        .prepare(
          `
        SELECT
          COUNT(*) as total_events,
          MIN(occurred_at) as earliest_event,
          MAX(occurred_at) as latest_event,
          COUNT(DISTINCT event_type) as event_types,
          COUNT(DISTINCT aggregate_type) as aggregate_types
        FROM domain_event
      `,
        )
        .get() || { total_events: 0 };

      // Ledger stats
      const ledgerStats: any = db
        .prepare(
          `
        SELECT
          COUNT(*) as total_entries,
          COUNT(DISTINCT transaction_id) as total_transactions,
          MIN(posted_at) as earliest_posting,
          MAX(posted_at) as latest_posting,
          SUM(CASE WHEN reconciled = 1 THEN 1 ELSE 0 END) as reconciled_entries,
          SUM(CASE WHEN reconciled = 0 THEN 1 ELSE 0 END) as unreconciled_entries
        FROM ledger_entries
      `,
        )
        .get() || { total_entries: 0 };

      // Financial transactions
      const txStats: any = db
        .prepare(
          `
        SELECT
          COUNT(*) as total,
          SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending,
          SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
          SUM(CASE WHEN status = 'reversed' THEN 1 ELSE 0 END) as reversed
        FROM financial_transactions
      `,
        )
        .get() || { total: 0 };

      // People (data subjects)
      const peopleStats: any = db
        .prepare(
          `
        SELECT
          COUNT(*) as total_people,
          COUNT(DISTINCT identity_type) as roles
        FROM people
      `,
        )
        .get() || { total_people: 0 };

      // Backup status
      let backupInfo: any = { available: false };
      try {
        const { checkBackupStatus } = await import('../services/backupMonitor.js');
        backupInfo = checkBackupStatus(db, fastify.log);
      } catch {
        // backupMonitor may not be available
      }

      // Migration count
      const migrationCount: any = db
        .prepare(
          `
        SELECT COUNT(*) as count FROM schema_migrations
      `,
        )
        .get() || { count: 0 };

      // Compliance checklist
      const checklist = {
        audit_trail: auditStats.total_events > 0,
        event_sourcing: domainStats.total_events > 0,
        double_entry_ledger: ledgerStats.total_entries > 0,
        financial_immutability: true, // enforced by triggers
        non_repudiation: auditStats.total_events > 0, // signature_hash field
        data_portability_api: true, // this endpoint
        backup_system: backupInfo.litestream?.configured || false,
        access_logging: true, // asset_access_log table
        schema_versioning: migrationCount.count >= 50,
      };

      const readiness = Object.values(checklist).filter(Boolean).length;
      const total = Object.values(checklist).length;
      const readinessPercent = Math.round((readiness / total) * 100);

      return reply.send({
        ok: true,
        readiness: {
          score: `${readiness}/${total}`,
          percent: readinessPercent,
          grade: readinessPercent >= 90 ? 'A+' : readinessPercent >= 75 ? 'A' : readinessPercent >= 60 ? 'B' : 'C',
        },
        checklist,
        stats: {
          audit_events: {
            total: auditStats.total_events,
            earliest: auditStats.earliest_event,
            latest: auditStats.latest_event,
            unique_actors: auditStats.unique_actors,
            action_types: auditStats.action_types,
          },
          domain_events: {
            total: domainStats.total_events,
            earliest: domainStats.earliest_event,
            latest: domainStats.latest_event,
            event_types: domainStats.event_types,
            aggregate_types: domainStats.aggregate_types,
          },
          ledger: {
            total_entries: ledgerStats.total_entries,
            total_transactions: ledgerStats.total_transactions,
            reconciled: ledgerStats.reconciled_entries,
            unreconciled: ledgerStats.unreconciled_entries,
          },
          financial_transactions: txStats,
          data_subjects: {
            total: peopleStats.total_people,
            roles: peopleStats.roles,
          },
          schema_migrations: migrationCount.count,
        },
        backup: {
          litestream_configured: backupInfo.litestream?.configured || false,
          last_backup: backupInfo.last_backup || null,
        },
        generated_at: new Date().toISOString(),
      });
    },
  );

  // ════════════════════════════════════════════════════════════════
  // GET /ops/compliance/audit-export — Export audit events (NDJSON)
  // ════════════════════════════════════════════════════════════════

  fastify.get(
    '/ops/compliance/audit-export',
    { preHandler: requireCapability(CAPABILITIES.COMPLIANCE_EXPORT_READ) },
    async (request, reply) => {
      const query = request.query as AuditExportQuery;
      const from = query.from || new Date(Date.now() - 30 * 86400000).toISOString();
      const to = query.to || new Date().toISOString();
      const limit = Math.min(parseInt(query.limit || '10000'), 50000);

      let sql = `
        SELECT
          event_id, timestamp, actor_person_id, action,
          object_type, object_id, reason_code, note,
          before_snapshot_json, after_snapshot_json,
          ip_ref, device_ref, signature_hash
        FROM audit_events
        WHERE timestamp >= ? AND timestamp <= ?
      `;
      const params: any[] = [from, to];

      if (query.action) {
        sql += ' AND action = ?';
        params.push(query.action);
      }
      if (query.actor) {
        sql += ' AND actor_person_id = ?';
        params.push(query.actor);
      }

      sql += ' ORDER BY timestamp ASC LIMIT ?';
      params.push(limit);

      const rows = db.prepare(sql).all(...params);

      // NDJSON format for streaming compatibility
      const ndjson = rows
        .map((row: any) =>
          JSON.stringify({
            event_id: row.event_id,
            timestamp: row.timestamp,
            actor: row.actor_person_id,
            action: row.action,
            object_type: row.object_type,
            object_id: row.object_id,
            reason_code: row.reason_code,
            note: row.note,
            before: row.before_snapshot_json ? JSON.parse(row.before_snapshot_json) : null,
            after: row.after_snapshot_json ? JSON.parse(row.after_snapshot_json) : null,
            ip: row.ip_ref,
            device: row.device_ref,
            signature: row.signature_hash,
          }),
        )
        .join('\n');

      return reply
        .header('Content-Type', 'application/x-ndjson')
        .header(
          'Content-Disposition',
          `attachment; filename="audit-export-${from.slice(0, 10)}-to-${to.slice(0, 10)}.ndjson"`,
        )
        .header('X-Export-Row-Count', rows.length.toString())
        .header('X-Export-From', from)
        .header('X-Export-To', to)
        .send(ndjson + (ndjson.length > 0 ? '\n' : ''));
    },
  );

  // ════════════════════════════════════════════════════════════════
  // GET /ops/compliance/financial-export — Export ledger (NDJSON)
  // ════════════════════════════════════════════════════════════════

  fastify.get(
    '/ops/compliance/financial-export',
    { preHandler: requireCapability(CAPABILITIES.COMPLIANCE_EXPORT_READ) },
    async (request, reply) => {
      const query = request.query as FinancialExportQuery;
      const from = query.from || new Date(Date.now() - 90 * 86400000).toISOString();
      const to = query.to || new Date().toISOString();
      const limit = Math.min(parseInt(query.limit || '10000'), 50000);

      let sql = `
        SELECT
          le.entry_id, le.transaction_id, le.entry_type,
          le.account_code, ca.account_name, ca.account_type,
          le.amount_cents, le.order_id, le.payout_id,
          le.stripe_payment_intent_id, le.stripe_transfer_id,
          le.posted_at, le.posted_by, le.description,
          le.reconciled, le.reconciliation_id
        FROM ledger_entries le
        LEFT JOIN chart_of_accounts ca ON le.account_code = ca.account_code
        WHERE le.posted_at >= ? AND le.posted_at <= ?
      `;
      const params: any[] = [from, to];

      if (query.account_code) {
        sql += ' AND le.account_code = ?';
        params.push(query.account_code);
      }

      sql += ' ORDER BY le.posted_at ASC LIMIT ?';
      params.push(limit);

      const rows = db.prepare(sql).all(...params);

      const ndjson = rows
        .map((row: any) =>
          JSON.stringify({
            entry_id: row.entry_id,
            transaction_id: row.transaction_id,
            type: row.entry_type,
            account_code: row.account_code,
            account_name: row.account_name,
            account_type: row.account_type,
            amount_cents: row.amount_cents,
            order_id: row.order_id,
            payout_id: row.payout_id,
            stripe_pi: row.stripe_payment_intent_id,
            stripe_transfer: row.stripe_transfer_id,
            posted_at: row.posted_at,
            posted_by: row.posted_by,
            description: row.description,
            reconciled: !!row.reconciled,
            reconciliation_id: row.reconciliation_id,
          }),
        )
        .join('\n');

      return reply
        .header('Content-Type', 'application/x-ndjson')
        .header(
          'Content-Disposition',
          `attachment; filename="financial-export-${from.slice(0, 10)}-to-${to.slice(0, 10)}.ndjson"`,
        )
        .header('X-Export-Row-Count', rows.length.toString())
        .header('X-Export-From', from)
        .header('X-Export-To', to)
        .send(ndjson + (ndjson.length > 0 ? '\n' : ''));
    },
  );

  // ════════════════════════════════════════════════════════════════
  // GET /ops/compliance/user-data/:person_id — GDPR Data Portability
  // ════════════════════════════════════════════════════════════════

  fastify.get(
    '/ops/compliance/user-data/:person_id',
    { preHandler: requireCapability(CAPABILITIES.COMPLIANCE_USER_DATA_READ) },
    async (request, reply) => {
      const { person_id } = request.params as { person_id: string };

      // ── Person profile ──────────────────────────────────────
      const person: any = db
        .prepare(
          `
        SELECT person_id, full_name, identity_type, email,
               wallet_address, verified, tier, created_at, updated_at
        FROM people WHERE person_id = ?
      `,
        )
        .get(person_id);

      if (!person) {
        return reply.code(404).send({
          ok: false,
          error: 'PERSON_NOT_FOUND',
          message: `No person found with ID: ${person_id}`,
        });
      }

      // ── Master assets (created by this person) ──────────────
      const assets: any[] = db
        .prepare(
          `
        SELECT master_id, title, state, era_id,
               fingerprint_hash, created_at, updated_at
        FROM master_assets WHERE creator_person_id = ?
        ORDER BY created_at DESC
      `,
        )
        .all(person_id);

      // ── Tokens owned ────────────────────────────────────────
      const tokens: any[] = db
        .prepare(
          `
        SELECT token_id, master_id, edition_type, edition_number,
               status, created_at
        FROM tokens WHERE owner_person_id = ?
        ORDER BY created_at DESC
      `,
        )
        .all(person_id);

      // ── Orders placed ───────────────────────────────────────
      const orders: any[] = db
        .prepare(
          `
        SELECT order_id, order_number, status, total_usd, created_at
        FROM marketplace_orders WHERE buyer_person_id = ?
        ORDER BY created_at DESC
      `,
        )
        .all(person_id);

      // ── Financial transactions ──────────────────────────────
      const transactions: any[] = db
        .prepare(
          `
        SELECT transaction_id, transaction_type, amount_usd,
               status, payment_method, created_at
        FROM financial_transactions
        WHERE from_person_id = ? OR to_person_id = ?
        ORDER BY created_at DESC
      `,
        )
        .all(person_id, person_id);

      // ── Payouts received ────────────────────────────────────
      const payouts: any[] = db
        .prepare(
          `
        SELECT payout_id, gross_amount_cents, net_amount_cents,
               fees_cents, currency, status, created_at
        FROM payouts WHERE payee_id = ?
        ORDER BY created_at DESC
      `,
        )
        .all(person_id);

      // ── Audit events (actions by this person) ───────────────
      const auditEvents: any[] = db
        .prepare(
          `
        SELECT event_id, timestamp, action, object_type,
               object_id, note
        FROM audit_events WHERE actor_person_id = ?
        ORDER BY timestamp DESC LIMIT 1000
      `,
        )
        .all(person_id);

      // ── Sessions ────────────────────────────────────────────
      let sessions: any[] = [];
      try {
        sessions = db
          .prepare(
            `
          SELECT session_id, created_at, last_used_at, ip_address,
                 user_agent, revoked
          FROM sessions WHERE person_id = ?
          ORDER BY created_at DESC
        `,
          )
          .all(person_id);
      } catch {
        // sessions table may not exist
      }

      // ── Enterprise agreements (if any) ──────────────────────
      let agreements: any[] = [];
      try {
        agreements = db
          .prepare(
            `
          SELECT agreement_id, license_type, territory, status,
                 start_date, end_date, created_at
          FROM enterprise_agreements WHERE client_id IN (
            SELECT client_id FROM enterprise_clients WHERE contact_person_id = ?
          )
          ORDER BY created_at DESC
        `,
          )
          .all(person_id);
      } catch {
        // enterprise tables may not exist
      }

      // ── Carts & cart items ────────────────────────────────────
      let carts: any[] = [];
      try {
        const rawCarts: any[] = db
          .prepare(
            `
          SELECT cart_id, session_id, created_at, updated_at, expires_at
          FROM carts WHERE person_id = ?
          ORDER BY created_at DESC
        `,
          )
          .all(person_id);

        carts = rawCarts.map((cart) => {
          const items: any[] = db
            .prepare(
              `
            SELECT cart_item_id, token_id, quantity, item_type, added_at
            FROM cart_items WHERE cart_id = ?
            ORDER BY added_at
          `,
            )
            .all(cart.cart_id);
          return { ...cart, items };
        });
      } catch {
        // cart tables may not exist
      }

      // ── Capture sessions (as photographer) ────────────────────
      let captureSessions: any[] = [];
      try {
        captureSessions = db
          .prepare(
            `
          SELECT session_id, master_id, session_type,
                 raw_file_count, processed_file_count, status,
                 started_at, completed_at, notes, created_at
          FROM capture_sessions_v2 WHERE photographer_person_id = ?
          ORDER BY created_at DESC
        `,
          )
          .all(person_id);
      } catch {
        // capture_sessions_v2 may not exist
      }

      // ── Wishlist ──────────────────────────────────────────────
      let wishlist: any[] = [];
      try {
        wishlist = db
          .prepare(
            `
          SELECT wishlist_id, token_id, added_at
          FROM collector_wishlists WHERE person_id = ?
          ORDER BY added_at DESC
        `,
          )
          .all(person_id);
      } catch {
        // wishlist table may not exist
      }

      // ── MFA status ────────────────────────────────────────────
      let mfaStatus: any = null;
      try {
        const mfaRecord: any = db
          .prepare(
            `
          SELECT mfa_id, algorithm, digits, period,
                 verified_at, enabled_at, created_at
          FROM mfa_secrets WHERE person_id = ?
        `,
          )
          .get(person_id);

        if (mfaRecord) {
          const backupCodeCount: any = db
            .prepare(
              `
            SELECT COUNT(*) as total,
                   SUM(CASE WHEN used_at IS NOT NULL THEN 1 ELSE 0 END) as used
            FROM mfa_backup_codes WHERE person_id = ?
          `,
            )
            .get(person_id);

          mfaStatus = {
            enabled: !!mfaRecord.enabled_at,
            verified_at: mfaRecord.verified_at,
            enabled_at: mfaRecord.enabled_at,
            created_at: mfaRecord.created_at,
            backup_codes_total: backupCodeCount?.total ?? 0,
            backup_codes_used: backupCodeCount?.used ?? 0,
          };
        }
      } catch {
        // MFA tables may not exist
      }

      // ── Developer / API keys ──────────────────────────────────
      let developerData: any = null;
      try {
        const devAccount: any = db
          .prepare(
            `
          SELECT developer_id, company_name, tier, status, created_at
          FROM developer_accounts WHERE person_id = ?
        `,
          )
          .get(person_id);

        if (devAccount) {
          const apiKeys: any[] = db
            .prepare(
              `
            SELECT key_id, key_prefix, key_name, key_type,
                   is_active, scopes, last_used_at, expires_at,
                   created_at, revoked_at
            FROM api_keys WHERE developer_id = ?
            ORDER BY created_at DESC
          `,
            )
            .all(devAccount.developer_id);

          developerData = {
            account: devAccount,
            api_keys: apiKeys,
          };
        }
      } catch {
        // developer tables may not exist
      }

      // ── Assemble complete sections list ───────────────────────
      const allSections = [
        'profile',
        'assets',
        'tokens',
        'orders',
        'transactions',
        'payouts',
        'audit_trail',
        'sessions',
        'agreements',
        'carts',
        'capture_sessions',
        'wishlist',
        'mfa_status',
        'developer_data',
      ];

      // Data completeness: count non-empty sections
      const sectionData: Record<string, any> = {
        profile: person,
        assets: { count: assets.length, items: assets },
        tokens: { count: tokens.length, items: tokens },
        orders: { count: orders.length, items: orders },
        transactions: { count: transactions.length, items: transactions },
        payouts: { count: payouts.length, items: payouts },
        audit_trail: { count: auditEvents.length, items: auditEvents },
        sessions: { count: sessions.length, items: sessions },
        agreements: { count: agreements.length, items: agreements },
        carts: { count: carts.length, items: carts },
        capture_sessions: { count: captureSessions.length, items: captureSessions },
        wishlist: { count: wishlist.length, items: wishlist },
        mfa_status: mfaStatus,
        developer_data: developerData,
      };

      const populatedSections = allSections.filter((s) => {
        const val = sectionData[s];
        if (!val) return false;
        if (typeof val === 'object' && 'count' in val) return val.count > 0;
        return true;
      });

      const exportData = {
        export_metadata: {
          format: 'GDPR Article 20 — Data Portability',
          person_id,
          generated_at: new Date().toISOString(),
          sections: allSections,
          data_completeness: {
            total_sections: allSections.length,
            populated_sections: populatedSections.length,
            populated: populatedSections,
          },
        },
        ...sectionData,
      };

      return reply
        .header('Content-Type', 'application/json')
        .header(
          'Content-Disposition',
          `attachment; filename="user-data-${person_id}-${new Date().toISOString().slice(0, 10)}.json"`,
        )
        .send(exportData);
    },
  );

  // ════════════════════════════════════════════════════════════════
  // GET /ops/compliance/data-retention — Data retention report
  // ════════════════════════════════════════════════════════════════

  fastify.get(
    '/ops/compliance/data-retention',
    { preHandler: requireCapability(CAPABILITIES.COMPLIANCE_EXPORT_READ) },
    async (_request, reply) => {
      const tables: any[] = db
        .prepare(
          `
        SELECT name FROM sqlite_master WHERE type='table' ORDER BY name
      `,
        )
        .all();

      const retention: any[] = [];

      for (const table of tables) {
        const name = table.name;
        // Skip internal SQLite tables
        if (name.startsWith('sqlite_')) continue;

        let rowCount = 0;
        let earliestRecord: string | null = null;
        let latestRecord: string | null = null;

        try {
          const countRow: any = db.prepare(`SELECT COUNT(*) as c FROM "${name}"`).get();
          rowCount = countRow?.c || 0;
        } catch {
          continue;
        }

        // Try to find date columns
        const dateColumns = ['created_at', 'timestamp', 'occurred_at', 'posted_at', 'analyzed_at', 'issued_at'];
        for (const col of dateColumns) {
          try {
            const earliest: any = db
              .prepare(`SELECT MIN("${col}") as d FROM "${name}" WHERE "${col}" IS NOT NULL`)
              .get();
            const latest: any = db.prepare(`SELECT MAX("${col}") as d FROM "${name}" WHERE "${col}" IS NOT NULL`).get();
            if (earliest?.d) {
              earliestRecord = earliest.d;
              latestRecord = latest?.d || null;
              break;
            }
          } catch {
            continue;
          }
        }

        // Calculate age
        let ageDescription: string | null = null;
        if (earliestRecord) {
          const ageDays = Math.floor((Date.now() - new Date(earliestRecord).getTime()) / 86400000);
          if (ageDays > 365) {
            ageDescription = `${Math.floor(ageDays / 365)}y ${ageDays % 365}d`;
          } else {
            ageDescription = `${ageDays}d`;
          }
        }

        // Classify retention policy
        let retentionPolicy = 'indefinite';
        let retentionReason = 'No automated retention policy';

        if (['audit_events', 'domain_event', 'ledger_entries'].includes(name)) {
          retentionPolicy = 'permanent';
          retentionReason = 'Immutable audit/financial records — legally required';
        } else if (['sessions', 'refresh_tokens'].includes(name)) {
          retentionPolicy = '90 days recommended';
          retentionReason = 'Session data — can be purged after expiry';
        } else if (['api_request_logs'].includes(name)) {
          retentionPolicy = '365 days recommended';
          retentionReason = 'API audit trail — retain for billing/compliance';
        } else if (['error_events', 'error_contexts'].includes(name)) {
          retentionPolicy = '180 days recommended';
          retentionReason = 'Error diagnostics — can be purged after analysis';
        }

        retention.push({
          table: name,
          row_count: rowCount,
          earliest_record: earliestRecord,
          latest_record: latestRecord,
          data_age: ageDescription,
          retention_policy: retentionPolicy,
          retention_reason: retentionReason,
        });
      }

      // Sort by row count descending
      retention.sort((a, b) => b.row_count - a.row_count);

      const totalRows = retention.reduce((sum, t) => sum + t.row_count, 0);

      return reply.send({
        ok: true,
        total_tables: retention.length,
        total_rows: totalRows,
        tables: retention,
        generated_at: new Date().toISOString(),
      });
    },
  );
  // ════════════════════════════════════════════════════════════════
  // POST /ops/compliance/erasure/:person_id — GDPR Article 17 Erasure
  // ════════════════════════════════════════════════════════════════

  fastify.post(
    // schema: exempt — action endpoint (person_id in URL, no body)
    '/ops/compliance/erasure/:person_id',
    { preHandler: requireCapability(CAPABILITIES.COMPLIANCE_USER_DATA_DELETE) },
    async (request, reply) => {
      const { person_id } = request.params as { person_id: string };
      const actor = (request as any).actor;
      const performedBy = actor?.actor_person_id || 'unknown';

      const result = requestErasure(db, person_id, performedBy);

      if (!result.ok) {
        const code = result.error === 'PERSON_NOT_FOUND' ? 404 : 500;
        return reply.code(code).send(result);
      }

      return reply.code(200).send(result);
    },
  );

  // ════════════════════════════════════════════════════════════════
  // GET /ops/compliance/erasure/:person_id/log — GDPR erasure audit log
  // ════════════════════════════════════════════════════════════════

  fastify.get(
    '/ops/compliance/erasure/:person_id/log',
    { preHandler: requireCapability(CAPABILITIES.COMPLIANCE_USER_DATA_READ) },
    async (request, reply) => {
      const { person_id } = request.params as { person_id: string };
      const entries = getErasureLog(db, person_id);

      return reply.send({
        ok: true,
        person_id,
        entries,
        count: entries.length,
      });
    },
  );
};

export default complianceRoutes;
