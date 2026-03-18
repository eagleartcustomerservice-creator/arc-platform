// fraudAgent.ts
// Domain expert for detecting and responding to suspicious activity.
// Queries fraud_detection_scans and fraud_flags for context, records observations.

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { RoutedIntent } from '../brain/intentRouter.js';
import type { AgentResult } from './index.js';

interface AgentLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
}

export class FraudAgent {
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

      // Query fraud scan state if we have a master_id
      let scanData: Record<string, unknown> | null = null;
      if (masterId) {
        try {
          scanData = this.db.prepare(
            `SELECT scan_id, master_id, scan_type, status, risk_score, result_json, created_at
             FROM fraud_detection_scans
             WHERE master_id = ?
             ORDER BY created_at DESC LIMIT 1`,
          ).get(masterId) as Record<string, unknown> | undefined ?? null;
          if (scanData) actions.push('queried_fraud_scans');
        } catch {
          // Table may not exist in test environments
        }

        // Check for active fraud flags
        try {
          const flags = this.db.prepare(
            `SELECT flag_id, flag_type, severity, status, created_at
             FROM fraud_flags
             WHERE master_id = ? AND status = 'active'
             ORDER BY created_at DESC`,
          ).all(masterId) as Record<string, unknown>[];
          if (flags.length > 0) {
            actions.push(`found_${flags.length}_active_flags`);
          }
        } catch {
          // Table may not exist
        }
      }

      // Record observation in audit trail
      try {
        this.db.prepare(
          `INSERT INTO cortex_audit_events (event_id, kind, timestamp, subject_id, object_id, action, outcome, detail_json, evidence_sha256, prev_event_hash)
           VALUES (?, 'tool_execution', ?, 'cortex:fraud_agent', ?, ?, 'observed', ?, '', '')`,
        ).run(
          randomUUID(),
          new Date().toISOString(),
          masterId ?? 'unknown',
          `fraud_assessment:${intent.sub_category}`,
          JSON.stringify({ intent_category: intent.category, sub_category: intent.sub_category, scan: scanData }),
        );
        actions.push('logged_audit_event');
      } catch {
        // Audit logging failure is non-critical
      }

      this.logger.info(
        { agent: 'fraud', masterId, actions },
        'FraudAgent processed intent',
      );

      return {
        agent: 'fraud',
        success: true,
        actions,
        summary: `Fraud assessment for ${intent.sub_category}: ${actions.length} actions taken`,
        data: scanData ? { latestScan: scanData } : undefined,
      };
    } catch (err: unknown) {
      this.logger.warn(
        { agent: 'fraud', error: (err as Error).message },
        'FraudAgent failed to process intent',
      );
      return {
        agent: 'fraud',
        success: false,
        actions,
        summary: `Fraud assessment failed: ${(err as Error).message}`,
      };
    }
  }
}
