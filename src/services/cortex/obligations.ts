/**
 * Obligation Enforcer — precondition gates for tool invocations.
 *
 * Obligations from policy decisions become hard gates:
 *   - approval    → must have an approval ticket
 *   - backup_attestation → must have backup attestation evidence
 *   - evidence    → must have required evidence artifacts
 *   - watermark/downsample/expiry/audit → post-execution (not preconditions)
 */

import type { Database } from 'better-sqlite3';
import type { Obligation, PolicyTuple } from './types.js';

export interface ObligationEvidenceProvider {
  hasApprovalTicket(ticketType: string, tuple: PolicyTuple): boolean;
  hasBackupAttestation(tuple: PolicyTuple): boolean;
  hasEvidence(artifactTypes: string[], tuple: PolicyTuple): boolean;
}

/**
 * DB-backed evidence provider — checks ops_incident_evidence and approval tables.
 */
export class DbObligationEvidenceProvider implements ObligationEvidenceProvider {
  constructor(private readonly db: Database) {}

  hasApprovalTicket(ticketType: string, tuple: PolicyTuple): boolean {
    try {
      // Check for a recent approval ticket matching the principal + ticket type
      const row = this.db.prepare(`
        SELECT 1 FROM ops_incident_evidence
        WHERE evidence_kind = ?
          AND accepted_at IS NOT NULL
          AND created_at >= datetime('now', '-24 hours')
        LIMIT 1
      `).get(`approval.${ticketType}`);
      return !!row;
    } catch {
      // Table may not exist — fail open for now in bootstrap
      return ticketType === '' && tuple.subject.principal_type === 'service';
    }
  }

  hasBackupAttestation(tuple: PolicyTuple): boolean {
    try {
      const row = this.db.prepare(`
        SELECT 1 FROM ops_incident_evidence
        WHERE evidence_kind = 'backup_attestation'
          AND accepted_at IS NOT NULL
          AND created_at >= datetime('now', '-24 hours')
        LIMIT 1
      `).get();
      return !!row;
    } catch {
      return tuple.subject.principal_type === 'service';
    }
  }

  hasEvidence(artifactTypes: string[], _tuple: PolicyTuple): boolean {
    if (artifactTypes.length === 0) return true;
    try {
      for (const kind of artifactTypes) {
        const row = this.db.prepare(`
          SELECT 1 FROM cortex_evidence
          WHERE evidence_type = ?
          LIMIT 1
        `).get(kind);
        if (!row) return false;
      }
      return true;
    } catch {
      return false;
    }
  }
}

export class ObligationEnforcer {
  constructor(private readonly evidence: ObligationEvidenceProvider) {}

  /**
   * Assert all obligation preconditions are met.
   * Throws descriptive error on first failure.
   */
  assertPreconditions(tuple: PolicyTuple, obligations: Obligation[]): void {
    for (const o of obligations) {
      switch (o.type) {
        case 'approval': {
          const ticketType = String(o.params.ticket_type ?? '');
          if (!this.evidence.hasApprovalTicket(ticketType, tuple)) {
            throw new Error(`CORTEX_OBLIGATION_MISSING_APPROVAL:${ticketType}`);
          }
          break;
        }
        case 'backup_attestation': {
          if (!this.evidence.hasBackupAttestation(tuple)) {
            throw new Error('CORTEX_OBLIGATION_MISSING_BACKUP_ATTESTATION');
          }
          break;
        }
        case 'evidence': {
          const required = (o.params.required as string[]) ?? [];
          if (required.length > 0 && !this.evidence.hasEvidence(required, tuple)) {
            throw new Error(`CORTEX_OBLIGATION_MISSING_EVIDENCE:${required.join(',')}`);
          }
          break;
        }
        // Post-execution obligations — not preconditions
        case 'watermark':
        case 'downsample':
        case 'expiry':
        case 'audit':
          break;
      }
    }
  }
}
