// evidenceGuardian.ts
// Chain-of-custody integrity enforcement using SHA-256 hash chains.
// Creates, verifies, and audits integrity checkpoints for workflow executions.

import { randomUUID, createHash } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { AuditSpine } from '../governance/AuditSpine.js';

// ── Types ──

export interface CheckpointOpts {
  trace_id: string;
  execution_id?: string;
  step_id?: string;
  checkpoint_type: 'input_hash' | 'output_hash' | 'decision_hash' | 'evidence_bundle' | 'chain_anchor' | 'custody_transfer';
  entity_type?: string;
  entity_id?: string;
  data: unknown;
  prev_checkpoint_id?: string;
  metadata?: Record<string, unknown>;
}

export interface EvidenceCheckpoint {
  checkpoint_id: string;
  trace_id: string;
  execution_id: string | null;
  step_id: string | null;
  checkpoint_type: string;
  entity_type: string | null;
  entity_id: string | null;
  hash_value: string;
  prev_hash: string | null;
  metadata_json: string;
  verified: number;
  created_at: string;
}

export interface CustodyStep {
  step_id: string;
  checkpoint_type: CheckpointOpts['checkpoint_type'];
  data: unknown;
  entity_type?: string;
  entity_id?: string;
}

export interface CustodyChainVerification {
  valid: boolean;
  chain_length: number;
  broken_at?: string;
  reason?: string;
}

export interface ExecutionAuditReport {
  execution_id: string;
  checkpoints: EvidenceCheckpoint[];
  chain_valid: boolean;
  chain_length: number;
  missing_types: string[];
  broken_at?: string;
}

export class EvidenceGuardian {
  private readonly db: Database;
  private readonly auditSpine: AuditSpine | null;
  private readonly log: { info: (...a: any[]) => void; warn: (...a: any[]) => void; error: (...a: any[]) => void };

  constructor(db: Database, auditSpine?: AuditSpine | null, logger?: any) {
    this.db = db;
    this.auditSpine = auditSpine ?? null;
    this.log = logger ?? { info() {}, warn() {}, error() {} };
  }

  /**
   * Create an integrity checkpoint by hashing the provided data.
   */
  checkpoint(opts: CheckpointOpts): string {
    const checkpointId = randomUUID();
    const hashValue = this.computeHash(opts.data);
    const now = new Date().toISOString();

    // Resolve prev_hash from previous checkpoint
    let prevHash: string | null = null;
    if (opts.prev_checkpoint_id) {
      const prev = this.getCheckpointById(opts.prev_checkpoint_id);
      prevHash = prev?.hash_value ?? null;
    } else {
      // Get last checkpoint for this trace
      const last = this.getLastCheckpoint(opts.trace_id);
      prevHash = last?.hash_value ?? null;
    }

    this.db.prepare(`
      INSERT INTO cortex_evidence_checkpoints
        (checkpoint_id, trace_id, execution_id, step_id, checkpoint_type,
         entity_type, entity_id, hash_value, prev_hash, metadata_json, verified, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      checkpointId,
      opts.trace_id,
      opts.execution_id ?? null,
      opts.step_id ?? null,
      opts.checkpoint_type,
      opts.entity_type ?? null,
      opts.entity_id ?? null,
      hashValue,
      prevHash,
      JSON.stringify(opts.metadata ?? {}),
      now,
    );

    this.log.info({ checkpoint_id: checkpointId, type: opts.checkpoint_type, trace_id: opts.trace_id }, 'Checkpoint created');

    return checkpointId;
  }

  /**
   * Verify a checkpoint by recomputing the hash of the original data.
   */
  verifyCheckpoint(checkpointId: string, originalData?: unknown): { valid: boolean; reason?: string } {
    const cp = this.getCheckpointById(checkpointId);
    if (!cp) {
      return { valid: false, reason: 'Checkpoint not found' };
    }

    if (originalData !== undefined) {
      const recomputed = this.computeHash(originalData);
      if (recomputed !== cp.hash_value) {
        return { valid: false, reason: 'Hash mismatch — data has been modified' };
      }
    }

    // Mark as verified
    this.db.prepare(`
      UPDATE cortex_evidence_checkpoints SET verified = 1 WHERE checkpoint_id = ?
    `).run(checkpointId);

    return { valid: true };
  }

  /**
   * Build a custody chain for a trace from ordered steps.
   */
  createCustodyChain(traceId: string, steps: CustodyStep[]): string {
    const chainId = randomUUID();
    let prevCheckpointId: string | undefined;

    for (const step of steps) {
      const cpId = this.checkpoint({
        trace_id: traceId,
        step_id: step.step_id,
        checkpoint_type: step.checkpoint_type,
        entity_type: step.entity_type,
        entity_id: step.entity_id,
        data: step.data,
        prev_checkpoint_id: prevCheckpointId,
        metadata: { chain_id: chainId },
      });
      prevCheckpointId = cpId;
    }

    // Anchor to audit spine
    if (this.auditSpine) {
      const anchorHash = this.computeHash({ chain_id: chainId, trace_id: traceId, steps: steps.length });
      this.checkpoint({
        trace_id: traceId,
        checkpoint_type: 'chain_anchor',
        data: { chain_id: chainId, audit_chain_head: this.auditSpine.getChainHead() },
        prev_checkpoint_id: prevCheckpointId,
        metadata: { chain_id: chainId, anchor_hash: anchorHash },
      });
    }

    this.log.info({ chain_id: chainId, trace_id: traceId, steps: steps.length }, 'Custody chain created');

    return chainId;
  }

  /**
   * Verify the integrity of an entire custody chain for a trace.
   */
  verifyCustodyChain(traceId: string): CustodyChainVerification {
    const checkpoints = this.getCheckpoints(traceId);

    if (checkpoints.length === 0) {
      return { valid: true, chain_length: 0 };
    }

    // Walk the chain: each checkpoint's prev_hash should match the prior checkpoint's hash_value
    for (let i = 1; i < checkpoints.length; i++) {
      const current = checkpoints[i];
      const previous = checkpoints[i - 1];

      if (current.prev_hash && current.prev_hash !== previous.hash_value) {
        return {
          valid: false,
          chain_length: checkpoints.length,
          broken_at: current.checkpoint_id,
          reason: `Chain break at checkpoint ${i}: prev_hash mismatch`,
        };
      }
    }

    return { valid: true, chain_length: checkpoints.length };
  }

  /**
   * Full integrity audit of a workflow execution.
   */
  auditExecution(executionId: string): ExecutionAuditReport {
    const checkpoints = this.db.prepare(`
      SELECT * FROM cortex_evidence_checkpoints
      WHERE execution_id = ?
      ORDER BY created_at ASC
    `).all(executionId) as EvidenceCheckpoint[];

    // Verify chain
    let chainValid = true;
    let brokenAt: string | undefined;

    for (let i = 1; i < checkpoints.length; i++) {
      if (checkpoints[i].prev_hash && checkpoints[i].prev_hash !== checkpoints[i - 1].hash_value) {
        chainValid = false;
        brokenAt = checkpoints[i].checkpoint_id;
        break;
      }
    }

    // Check for expected checkpoint types
    const presentTypes = new Set(checkpoints.map((c) => c.checkpoint_type));
    const expectedTypes = ['input_hash', 'output_hash'];
    const missingTypes = expectedTypes.filter((t) => !presentTypes.has(t));

    return {
      execution_id: executionId,
      checkpoints,
      chain_valid: chainValid,
      chain_length: checkpoints.length,
      missing_types: missingTypes,
      broken_at: brokenAt,
    };
  }

  /**
   * Get all checkpoints for a trace, ordered by creation time.
   */
  getCheckpoints(traceId: string): EvidenceCheckpoint[] {
    return this.db.prepare(`
      SELECT * FROM cortex_evidence_checkpoints
      WHERE trace_id = ?
      ORDER BY created_at ASC
    `).all(traceId) as EvidenceCheckpoint[];
  }

  // ── Internal ──

  private getCheckpointById(checkpointId: string): EvidenceCheckpoint | null {
    return (this.db.prepare(
      'SELECT * FROM cortex_evidence_checkpoints WHERE checkpoint_id = ?',
    ).get(checkpointId) as EvidenceCheckpoint | undefined) ?? null;
  }

  private getLastCheckpoint(traceId: string): EvidenceCheckpoint | null {
    return (this.db.prepare(`
      SELECT * FROM cortex_evidence_checkpoints
      WHERE trace_id = ?
      ORDER BY created_at DESC
      LIMIT 1
    `).get(traceId) as EvidenceCheckpoint | undefined) ?? null;
  }

  private computeHash(data: unknown): string {
    const serialized = typeof data === 'string' ? data : JSON.stringify(data);
    return createHash('sha256').update(serialized).digest('hex');
  }
}
