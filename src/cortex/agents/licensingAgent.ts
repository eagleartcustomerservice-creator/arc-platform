// licensingAgent.ts
// Handles licensing-related observations such as querying license grants
// and recording licensing state changes.

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { RoutedIntent } from '../brain/intentRouter.js';
import type { AgentResult } from './index.js';

interface AgentLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
}

export class LicensingAgent {
  private readonly db: Database;
  private readonly logger: AgentLogger;

  constructor(db: Database, logger: AgentLogger) {
    this.db = db;
    this.logger = logger;
  }

  async handle(intent: RoutedIntent): Promise<AgentResult> {
    const actions: string[] = [];
    try {
      const masterId = intent.entities.master_id ?? intent.entities.entity_id ?? null;
      const personId = intent.entities.person_id ?? null;

      // Query license grants for current rights state
      let grants: Record<string, unknown>[] = [];
      if (masterId) {
        try {
          grants = this.db.prepare(
            `SELECT grant_id, master_id, licensee_person_id, license_type, status, granted_at, expires_at
             FROM license_grants
             WHERE master_id = ?
             ORDER BY granted_at DESC LIMIT 10`,
          ).all(masterId) as Record<string, unknown>[];
          if (grants.length > 0) actions.push(`found_${grants.length}_grants`);
        } catch {
          // Table may not exist in test environments
        }
      } else if (personId) {
        try {
          grants = this.db.prepare(
            `SELECT grant_id, master_id, licensee_person_id, license_type, status, granted_at, expires_at
             FROM license_grants
             WHERE licensee_person_id = ?
             ORDER BY granted_at DESC LIMIT 10`,
          ).all(personId) as Record<string, unknown>[];
          if (grants.length > 0) actions.push(`found_${grants.length}_grants`);
        } catch {
          // Table may not exist
        }
      }

      // Record licensing observation in audit trail
      try {
        this.db.prepare(
          `INSERT INTO cortex_audit_events (event_id, kind, timestamp, subject_id, object_id, action, outcome, detail_json, evidence_sha256, prev_event_hash)
           VALUES (?, 'tool_execution', ?, 'cortex:licensing_agent', ?, ?, 'observed', ?, '', '')`,
        ).run(
          randomUUID(),
          new Date().toISOString(),
          masterId ?? personId ?? 'unknown',
          `licensing:${intent.sub_category}`,
          JSON.stringify({
            intent_category: intent.category,
            sub_category: intent.sub_category,
            active_grants: grants.length,
          }),
        );
        actions.push('logged_audit_event');
      } catch {
        // Audit logging failure is non-critical
      }

      this.logger.info(
        { agent: 'licensing', masterId, personId, actions },
        'LicensingAgent processed intent',
      );

      return {
        agent: 'licensing',
        success: true,
        actions,
        summary: `Licensing ${intent.sub_category}: ${grants.length} grants found`,
        data: grants.length > 0 ? { grants } : undefined,
      };
    } catch (err: unknown) {
      this.logger.warn(
        { agent: 'licensing', error: (err as Error).message },
        'LicensingAgent failed to process intent',
      );
      return {
        agent: 'licensing',
        success: false,
        actions,
        summary: `Licensing assessment failed: ${(err as Error).message}`,
      };
    }
  }
}
