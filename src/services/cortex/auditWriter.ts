/**
 * Cortex Audit Writer — writes to the v2 audit spine tables.
 *
 * Tables: cortex_traces, cortex_policy_decisions, cortex_tool_invocations,
 *         cortex_evidence, cortex_evidence_links, cortex_audit_chain
 *
 * Uses sync better-sqlite3 matching the existing codebase pattern.
 * All writes are best-effort (table may not exist during early bootstrap).
 */

import { createHash } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type {
  CortexRequest,
  PolicyDecision,
  ToolInvocationEnvelope,
  ToolInvocationResult,
} from './types.js';

export class CortexAuditWriter {
  private lastChainId: string | null = null;
  private lastChainHash: string = '0'.repeat(64);

  constructor(private readonly db: Database) {
    this.initializeChainHead();
  }

  /**
   * Open a trace for a Cortex request.
   */
  openTrace(req: CortexRequest): void {
    try {
      this.db.prepare(`
        INSERT INTO cortex_traces (
          trace_id, created_at_utc, principal_type, principal_id, org_id,
          source_channel, intent_text, risk_level, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')
      `).run(
        req.trace_id,
        req.tuple.context.time_utc,
        req.tuple.subject.principal_type,
        req.tuple.subject.principal_id,
        req.tuple.subject.org_id ?? null,
        req.tuple.context.channel,
        req.intent_text ?? null,
        req.tuple.context.risk_level ?? 'medium',
      );
    } catch {
      // Table may not exist yet
    }
  }

  /**
   * Write policy decision record.
   */
  writeDecision(
    traceId: string,
    decisionId: string,
    tuple: CortexRequest['tuple'],
    decision: PolicyDecision,
  ): void {
    const now = new Date().toISOString();
    try {
      this.db.prepare(`
        INSERT INTO cortex_policy_decisions (
          decision_id, subject_id, subject_kind, object_id, object_kind,
          action, outcome, reason, risk_tier, obligations_json,
          requires_human, context_json, trace_id,
          subject_json, object_json, action_json,
          policy_id, reason_codes_json, evidence_required_json,
          created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        decisionId,
        tuple.subject.principal_id,
        tuple.subject.principal_type,
        tuple.object.object_id,
        tuple.object.object_type,
        tuple.action.verb,
        decision.effect,
        decision.reason_codes.join('; '),
        decision.effect === 'deny' ? 2 : decision.obligations.length > 0 ? 1 : 0,
        JSON.stringify(decision.obligations),
        0,
        JSON.stringify(tuple.context),
        traceId,
        JSON.stringify(tuple.subject),
        JSON.stringify(tuple.object),
        JSON.stringify(tuple.action),
        decision.policy_id ?? null,
        JSON.stringify(decision.reason_codes),
        JSON.stringify([]),
        now,
      );
    } catch {
      // Table may not exist yet
    }

    // Append to hash chain
    this.appendChain(traceId, decisionId, decision, now);
  }

  /**
   * Write tool invocation record.
   */
  writeInvocation<TPayload>(
    traceId: string,
    invocationId: string,
    envelope: ToolInvocationEnvelope<TPayload>,
    result: ToolInvocationResult,
    toolMeta: { domain: string; verb: string },
  ): void {
    const inputHash = createHash('sha256')
      .update(JSON.stringify(envelope.payload))
      .digest('hex');
    const outputHash = result.output
      ? createHash('sha256').update(JSON.stringify(result.output)).digest('hex')
      : null;

    try {
      this.db.prepare(`
        INSERT INTO cortex_tool_invocations (
          invocation_id, trace_id, tool_id, domain, verb, invoked_at_utc,
          idempotency_key, status, latency_ms, input_hash, output_hash,
          error_code, error_message, obligations_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]')
      `).run(
        invocationId,
        traceId,
        envelope.tool_id,
        toolMeta.domain,
        toolMeta.verb,
        new Date().toISOString(),
        envelope.idempotency_key,
        result.status,
        result.latency_ms ?? null,
        inputHash,
        outputHash,
        result.error_code ?? null,
        result.error_message ?? null,
      );
    } catch {
      // Table may not exist yet
    }
  }

  /**
   * Link evidence to a trace/invocation.
   */
  linkEvidence(
    linkId: string,
    traceId: string,
    decisionId: string | null,
    invocationId: string | null,
    evidenceId: string,
    role: 'required' | 'produced' | 'attached' | 'consumed',
  ): void {
    try {
      this.db.prepare(`
        INSERT INTO cortex_evidence_links
          (link_id, trace_id, decision_id, invocation_id, evidence_id, role, created_at_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(linkId, traceId, decisionId, invocationId, evidenceId, role, new Date().toISOString());
    } catch {
      // Table may not exist yet
    }
  }

  /**
   * Close a trace.
   */
  closeTrace(traceId: string, status: 'closed' | 'failed'): void {
    try {
      this.db.prepare(
        `UPDATE cortex_traces SET status = ?, closed_at_utc = ? WHERE trace_id = ?`,
      ).run(status, new Date().toISOString(), traceId);
    } catch {
      // Best effort
    }
  }

  /**
   * Query recent traces by principal.
   */
  getTracesByPrincipal(principalId: string, limit = 50): unknown[] {
    try {
      return this.db.prepare(`
        SELECT * FROM cortex_traces WHERE principal_id = ?
        ORDER BY created_at_utc DESC LIMIT ?
      `).all(principalId, limit);
    } catch {
      return [];
    }
  }

  /**
   * Get invocations for a trace.
   */
  getInvocationsByTrace(traceId: string): unknown[] {
    try {
      return this.db.prepare(`
        SELECT * FROM cortex_tool_invocations WHERE trace_id = ?
        ORDER BY invoked_at_utc ASC
      `).all(traceId);
    } catch {
      return [];
    }
  }

  // ── Hash chain ──

  private appendChain(
    traceId: string,
    decisionId: string,
    decision: PolicyDecision,
    now: string,
  ): void {
    const chainId = `ac_${decisionId.replace('dec_', '')}`;
    const payloadStr = JSON.stringify({
      trace_id: traceId,
      decision_id: decisionId,
      effect: decision.effect,
      reason_codes: decision.reason_codes,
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
