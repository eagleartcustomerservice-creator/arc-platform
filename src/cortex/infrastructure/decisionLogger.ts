// decisionLogger.ts
// Records decisions made by Cortex into the cortex_audit_events table.

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';

export interface DecisionRecord {
  decisionId: string;
  action: string;
  confidence: number;
  reasoningTrace?: any;
  timestamp: string;
}

export class DecisionLogger {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  public log(record: DecisionRecord): void {
    try {
      this.db.prepare(
        `INSERT INTO cortex_audit_events (event_id, kind, timestamp, subject_id, object_id, action, outcome, detail_json, evidence_sha256, prev_event_hash)
         VALUES (?, 'policy_decision', ?, 'cortex:engine', ?, ?, 'logged', ?, '', '')`,
      ).run(
        randomUUID(),
        record.timestamp,
        record.decisionId,
        record.action,
        JSON.stringify({
          confidence: record.confidence,
          trace: record.reasoningTrace ?? null,
        }),
      );
    } catch {
      // Decision logging must never throw — failures are silently dropped
    }
  }
}
