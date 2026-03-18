/**
 * Cortex GovernanceAgent — policy evaluation + audit trail + proof sealing.
 *
 * Composes over PolicyEngine, CortexAuditWriter, CortexEvidenceLinker,
 * ProofPacketReporter, CortexChainAnchorer, MemoryService, and PolicyGuard.
 */

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import { BaseAgent } from './baseAgent.js';
import type { EventBus } from './eventBus.js';
import type { PolicyEngine } from '../policyEngine.js';
import type { CortexAuditWriter } from '../auditWriter.js';
import type { CortexEvidenceLinker } from '../evidenceLinker.js';
import type { ProofPacketReporter } from '../proofPacketReporter.js';
import type { CortexChainAnchorer } from '../chainAnchorer.js';
import type { MemoryService } from '../memoryService.js';
import { PolicyGuard, type PolicyGuardSubject, type PolicyGuardContext } from '../policyGuard.js';
import type { PolicyTuple, PolicyDecision, CortexRequest } from '../types.js';

// ── Types ──

export interface GovernanceValidation {
  ok: boolean;
  decision: PolicyDecision;
  decision_id: string;
  trace_id: string;
  guard_allowed: boolean;
  guard_reason?: string;
  error?: string;
}

export interface GovernanceProof {
  proof_sha256: string;
  compliance_sha256: string;
  chain_sha256: string;
  trace_id: string;
}

// ── GovernanceAgent ──

export class GovernanceAgent extends BaseAgent {
  private readonly policy: PolicyEngine;
  private readonly audit: CortexAuditWriter;
  private readonly evidence: CortexEvidenceLinker;
  private readonly reporter: ProofPacketReporter;
  private readonly chainAnchorer: CortexChainAnchorer;
  private readonly memory: MemoryService;
  private readonly policyGuard: PolicyGuard;

  constructor(
    bus: EventBus,
    db: Database,
    policy: PolicyEngine,
    audit: CortexAuditWriter,
    evidence: CortexEvidenceLinker,
    reporter: ProofPacketReporter,
    chainAnchorer: CortexChainAnchorer,
    memory: MemoryService,
  ) {
    super('agent_governance', 'governance', 'Policy evaluation, audit trail, and proof sealing', bus, db);
    this.policy = policy;
    this.audit = audit;
    this.evidence = evidence;
    this.reporter = reporter;
    this.chainAnchorer = chainAnchorer;
    this.memory = memory;
    this.policyGuard = new PolicyGuard();
  }

  initialize(): void {
    // Auto-seal on workflow completion
    this.subscribe('execution.workflow_complete', (event) => {
      const traceId = event.payload.trace_id as string;
      if (traceId) {
        try {
          this.sealExecution(traceId);
        } catch {
          this.recordError();
        }
      }
    });

    // Close failed traces
    this.subscribe('execution.workflow_failed', (event) => {
      const traceId = event.payload.trace_id as string;
      if (traceId) {
        try {
          this.closeFailedTrace(traceId);
        } catch {
          this.recordError();
        }
      }
    });

    this.setStatus('ready');
  }

  /**
   * Validate a request: open audit trace, evaluate policy, record decision.
   */
  validateRequest(
    tuple: PolicyTuple,
    traceId: string,
    intentText?: string,
    guardSubject?: PolicyGuardSubject,
    guardContext?: PolicyGuardContext,
  ): GovernanceValidation {
    this.setStatus('busy');

    try {
      const requestId = `req_${randomUUID()}`;
      const decisionId = `dec_${randomUUID()}`;

      // Build CortexRequest for audit
      const req: CortexRequest = {
        trace_id: traceId,
        request_id: requestId,
        intent_text: intentText,
        tuple,
      };

      // Open audit trace
      this.audit.openTrace(req);

      // Evaluate policy
      const decision = this.policy.evaluate(tuple);

      // Write decision to audit
      this.audit.writeDecision(traceId, decisionId, tuple, decision);

      // Declare evidence requirements
      if (decision.obligations.length > 0) {
        this.evidence.declareRequiredEvidence({
          trace_id: traceId,
          decision_id: decisionId,
          obligations: decision.obligations,
        });
      }

      // Record governance decision in memory
      try {
        this.memory.recordGovernanceDecision({
          decision_id: decisionId,
          policy_version: decision.policy_version,
          subject_id: tuple.subject.principal_id,
          subject_kind: tuple.subject.principal_type,
          action: tuple.action.verb,
          object_id: tuple.object.object_id,
          decision_result: decision.effect,
          reason_codes: decision.reason_codes,
          obligations: decision.obligations,
          trace_id: traceId,
        });
      } catch {
        // Best-effort memory
      }

      // Check policy guard if subject provided
      let guardAllowed = true;
      let guardReason: string | undefined;

      if (guardSubject) {
        // We need an intent to evaluate — use verb as fallback
        const guardResult = this.policyGuard.evaluate(
          'UNKNOWN' as any,
          guardSubject,
          guardContext,
        );
        guardAllowed = guardResult.allowed;
        guardReason = guardResult.reason;
      }

      this.emit('governance.decision', {
        trace_id: traceId,
        decision_id: decisionId,
        effect: decision.effect,
        guard_allowed: guardAllowed,
      }, traceId);

      if (decision.effect === 'deny') {
        this.emit('governance.violation', {
          trace_id: traceId,
          verb: tuple.action.verb,
          reason_codes: decision.reason_codes,
        }, traceId);
      }

      this.setStatus('ready');
      return {
        ok: decision.effect !== 'deny',
        decision,
        decision_id: decisionId,
        trace_id: traceId,
        guard_allowed: guardAllowed,
        guard_reason: guardReason,
      };
    } catch (err: unknown) {
      this.recordError();
      const msg = err instanceof Error ? err.message : String(err);

      this.setStatus('ready');
      return {
        ok: false,
        decision: {
          policy_version: 'v1',
          effect: 'deny',
          reason_codes: ['GOVERNANCE_ERROR'],
          obligations: [],
        },
        decision_id: `dec_${randomUUID()}`,
        trace_id: traceId,
        guard_allowed: false,
        error: msg,
      };
    }
  }

  /**
   * Seal a completed execution: generate proof packet, compliance report, chain anchor.
   */
  sealExecution(traceId: string): GovernanceProof {
    this.setStatus('busy');

    try {
      const proof = this.evidence.generateProofPacket(traceId);
      const compliance = this.reporter.generate(traceId);
      const chain = this.chainAnchorer.appendForTrace(traceId, proof.manifest_sha256, {
        compliance_report_sha256: compliance.report_sha256,
      });

      this.audit.closeTrace(traceId, 'closed');

      this.setStatus('ready');
      return {
        proof_sha256: proof.manifest_sha256,
        compliance_sha256: compliance.report_sha256,
        chain_sha256: chain.chain_sha256,
        trace_id: traceId,
      };
    } catch (err: unknown) {
      this.recordError();
      this.setStatus('ready');
      throw err;
    }
  }

  /**
   * Close a failed audit trace.
   */
  closeFailedTrace(traceId: string): void {
    try {
      this.audit.closeTrace(traceId, 'failed');
    } catch {
      this.recordError();
    }
  }

  /**
   * Get governance summary from memory.
   */
  getGovernanceSummary(windowHours?: number) {
    return this.memory.getGovernanceSummary(windowHours);
  }
}
