// verificationAgent.ts
// Specialised agent responsible for asset verification workflows.
// Queries master_assets for certification status and fingerprint data.

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { RoutedIntent } from '../brain/intentRouter.js';
import type { AgentResult } from './index.js';

interface AgentLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
}

export class VerificationAgent {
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

      // Query asset state for verification context
      let assetData: Record<string, unknown> | null = null;
      if (masterId) {
        try {
          assetData = this.db.prepare(
            `SELECT master_id, title, state, lifecycle_phase, fingerprint_hash, created_at, updated_at
             FROM master_assets
             WHERE master_id = ?`,
          ).get(masterId) as Record<string, unknown> | undefined ?? null;
          if (assetData) actions.push('queried_master_asset');
        } catch {
          // Table may not exist in test environments
        }
      }

      // Record verification observation in audit trail
      try {
        this.db.prepare(
          `INSERT INTO cortex_audit_events (event_id, kind, timestamp, subject_id, object_id, action, outcome, detail_json, evidence_sha256, prev_event_hash)
           VALUES (?, 'tool_execution', ?, 'cortex:verification_agent', ?, ?, 'observed', ?, '', '')`,
        ).run(
          randomUUID(),
          new Date().toISOString(),
          masterId ?? 'unknown',
          `verification:${intent.sub_category}`,
          JSON.stringify({
            intent_category: intent.category,
            sub_category: intent.sub_category,
            asset_state: assetData?.state ?? null,
            has_fingerprint: assetData?.fingerprint_hash ? true : false,
          }),
        );
        actions.push('logged_audit_event');
      } catch {
        // Audit logging failure is non-critical
      }

      this.logger.info(
        { agent: 'verification', masterId, actions },
        'VerificationAgent processed intent',
      );

      return {
        agent: 'verification',
        success: true,
        actions,
        summary: `Verification ${intent.sub_category}: ${actions.length} actions taken`,
        data: assetData ? { asset: assetData } : undefined,
      };
    } catch (err: unknown) {
      this.logger.warn(
        { agent: 'verification', error: (err as Error).message },
        'VerificationAgent failed to process intent',
      );
      return {
        agent: 'verification',
        success: false,
        actions,
        summary: `Verification failed: ${(err as Error).message}`,
      };
    }
  }
}
