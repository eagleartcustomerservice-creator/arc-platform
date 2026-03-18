import { randomUUID, createHash } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type {
  PolicyRequest,
  PolicyDecisionV2,
  Obligation,
} from './types.js';
import { PolicyDecisionPoint } from './PolicyDecisionPoint.js';

/**
 * CortexPolicyService — enterprise policy evaluator with full trace model.
 *
 * Wraps PolicyDecisionPoint and writes to the v2 audit spine tables:
 *   cortex_traces          — one per request
 *   cortex_policy_decisions — enriched with trace context
 *   cortex_audit_chain     — tamper-evident hash chain
 *
 * Returns { effect, obligations, reason_codes, trace_id, decision_id }.
 */

export interface PolicyEvaluationResult {
  effect: 'allow' | 'deny' | 'allow_with_obligations';
  obligations: Obligation[];
  reason: string;
  reason_codes: string[];
  risk_tier: 0 | 1 | 2;
  requires_human_approval: boolean;
  trace_id: string;
  decision_id: string;
  audit_chain_id: string;
}

export class CortexPolicyService {
  private lastChainId: string | null = null;
  private lastChainHash: string = '0'.repeat(64);

  constructor(
    private readonly pdp: PolicyDecisionPoint,
    private readonly db: Database,
  ) {
    this.initializeChainHead();
  }

  /**
   * Evaluate a policy request, write trace + decision + chain entry.
   */
  evaluate(request: PolicyRequest): PolicyEvaluationResult {
    const traceId = `tr_${randomUUID()}`;
    const decisionId = `pd_${randomUUID()}`;
    const now = new Date().toISOString();

    // ── Write trace ──
    this.writeTrace(traceId, request, now);

    // ── Evaluate policy ──
    const decision = this.pdp.evaluate(request);

    // ── Write enriched decision ──
    this.writeDecision(decisionId, traceId, request, decision, now);

    // ── Append to hash chain ──
    const chainId = this.appendChain(traceId, decisionId, decision, now);

    // ── Close trace ──
    this.closeTrace(traceId, decision.outcome === 'deny' ? 'failed' : 'closed', now);

    return {
      effect: decision.outcome,
      obligations: decision.obligations,
      reason: decision.reason,
      reason_codes: decision.reason_codes ?? [],
      risk_tier: decision.risk_tier,
      requires_human_approval: decision.requires_human_approval,
      trace_id: traceId,
      decision_id: decisionId,
      audit_chain_id: chainId,
    };
  }

  /**
   * Dry-run evaluate — no trace/decision written.
   */
  evaluateDryRun(request: PolicyRequest): PolicyDecisionV2 {
    return this.pdp.evaluate(request);
  }

  /**
   * Query recent traces for a principal.
   */
  getTracesByPrincipal(principalId: string, limit = 50): unknown[] {
    try {
      return this.db.prepare(`
        SELECT * FROM cortex_traces
        WHERE principal_id = ?
        ORDER BY created_at_utc DESC LIMIT ?
      `).all(principalId, limit);
    } catch {
      return [];
    }
  }

  /**
   * Get a single trace with its decisions.
   */
  getTraceDetail(traceId: string): { trace: unknown; decisions: unknown[] } | null {
    try {
      const trace = this.db.prepare(`SELECT * FROM cortex_traces WHERE trace_id = ?`).get(traceId);
      if (!trace) return null;
      const decisions = this.db.prepare(
        `SELECT * FROM cortex_policy_decisions WHERE trace_id = ? ORDER BY created_at ASC`,
      ).all(traceId);
      return { trace, decisions };
    } catch {
      return null;
    }
  }

  // ── Internal writers ──

  private writeTrace(traceId: string, request: PolicyRequest, now: string): void {
    try {
      this.db.prepare(`
        INSERT INTO cortex_traces
          (trace_id, created_at_utc, principal_type, principal_id, org_id,
           source_channel, intent_text, risk_level, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')
      `).run(
        traceId,
        now,
        request.subject.kind,
        request.subject.id,
        request.subject.org_id ?? null,
        request.context.channel,
        `${request.action} on ${request.object.kind}:${request.object.id}`,
        request.context.risk_level ?? 'medium',
      );
    } catch {
      // Table may not exist yet
    }
  }

  private closeTrace(traceId: string, status: 'closed' | 'failed', now: string): void {
    try {
      this.db.prepare(`
        UPDATE cortex_traces SET status = ?, closed_at_utc = ? WHERE trace_id = ?
      `).run(status, now, traceId);
    } catch {
      // Best effort
    }
  }

  private writeDecision(
    decisionId: string,
    traceId: string,
    request: PolicyRequest,
    decision: PolicyDecisionV2,
    now: string,
  ): void {
    try {
      this.db.prepare(`
        INSERT INTO cortex_policy_decisions
          (decision_id, subject_id, subject_kind, object_id, object_kind,
           action, outcome, reason, risk_tier, obligations_json,
           requires_human, context_json, trace_id,
           subject_json, object_json, action_json,
           policy_id, reason_codes_json, evidence_required_json,
           created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        decisionId,
        request.subject.id,
        request.subject.kind,
        request.object.id,
        request.object.kind,
        request.action,
        decision.outcome,
        decision.reason,
        decision.risk_tier,
        JSON.stringify(decision.obligations),
        decision.requires_human_approval ? 1 : 0,
        JSON.stringify(request.context),
        traceId,
        JSON.stringify(request.subject),
        JSON.stringify(request.object),
        JSON.stringify({ verb: request.action }),
        decision.policy_id ?? null,
        JSON.stringify(decision.reason_codes ?? []),
        JSON.stringify(decision.evidence_required ?? []),
        now,
      );
    } catch {
      // Table may not exist yet
    }
  }

  private appendChain(
    traceId: string,
    decisionId: string,
    decision: PolicyDecisionV2,
    now: string,
  ): string {
    const chainId = `ac_${randomUUID()}`;
    const payloadStr = JSON.stringify({
      trace_id: traceId,
      decision_id: decisionId,
      outcome: decision.outcome,
      reason_codes: decision.reason_codes ?? [],
      obligations: decision.obligations.map((o) => o.type),
    });
    const payloadSha256 = createHash('sha256').update(payloadStr).digest('hex');

    const chainInput = `${this.lastChainHash}|${payloadSha256}|${now}`;
    const chainSha256 = createHash('sha256').update(chainInput).digest('hex');

    try {
      this.db.prepare(`
        INSERT INTO cortex_audit_chain
          (chain_id, created_at_utc, trace_id, prev_chain_id, payload_sha256, chain_sha256)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(chainId, now, traceId, this.lastChainId, payloadSha256, chainSha256);

      this.lastChainId = chainId;
      this.lastChainHash = chainSha256;
    } catch {
      // Table may not exist yet
    }

    return chainId;
  }

  private initializeChainHead(): void {
    try {
      const last = this.db.prepare(`
        SELECT chain_id, chain_sha256 FROM cortex_audit_chain
        ORDER BY created_at_utc DESC LIMIT 1
      `).get() as { chain_id: string; chain_sha256: string } | undefined;

      if (last) {
        this.lastChainId = last.chain_id;
        this.lastChainHash = last.chain_sha256;
      }
    } catch {
      // Table may not exist yet
    }
  }
}
