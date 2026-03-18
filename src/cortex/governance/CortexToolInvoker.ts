import { randomUUID, createHash } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type {
  PolicyRequest,
  ToolDefinition,
  Obligation,
  ObligationType,
} from './types.js';
import { ToolRegistry } from './ToolRegistry.js';
import { CortexPolicyService, type PolicyEvaluationResult } from './CortexPolicyService.js';

/**
 * CortexToolInvoker — enterprise wrapper for tool execution.
 *
 * Process chain:
 *   1. Registry check — tool must exist in allowlist
 *   2. Policy evaluation via CortexPolicyService
 *   3. Obligation precondition enforcement
 *   4. Idempotency key generation + dedup check
 *   5. Execute (delegate to caller-provided executor)
 *   6. Write cortex_tool_invocations record
 *   7. Link evidence if produced
 *
 * Callers provide an executor function that actually performs the work.
 * The invoker handles all governance bookkeeping around it.
 */

export interface InvocationRequest {
  /** The tool_id from the registry (e.g. 'arccore.asset.record.create') */
  tool_id: string;
  /** Full policy request context */
  policy_request: PolicyRequest;
  /** Input payload for the tool */
  input: Record<string, unknown>;
  /** Pre-resolved evidence refs (for obligation preconditions) */
  evidence_refs?: string[];
  /** Approval ticket ID (for approval obligations) */
  approval_ticket_id?: string;
  /** Backup attestation hash (for break-glass obligations) */
  backup_attestation_hash?: string;
}

export interface InvocationResult {
  ok: boolean;
  invocation_id: string;
  trace_id: string;
  decision_id: string;
  tool_id: string;
  status: 'success' | 'error' | 'denied' | 'skipped';
  output: Record<string, unknown>;
  obligations_enforced: ObligationType[];
  idempotency_key: string | null;
  latency_ms: number;
  error?: string;
}

/** Executor function type: receives tool + input, returns output or throws */
export type ToolExecutor = (
  tool: ToolDefinition,
  input: Record<string, unknown>,
  context: { trace_id: string; idempotency_key: string | null },
) => Record<string, unknown> | Promise<Record<string, unknown>>;

export class CortexToolInvoker {
  constructor(
    private readonly registry: ToolRegistry,
    private readonly policyService: CortexPolicyService,
    private readonly db: Database,
  ) {}

  /**
   * Invoke a tool through the full governance chain.
   */
  async invoke(
    request: InvocationRequest,
    executor: ToolExecutor,
  ): Promise<InvocationResult> {
    const invocationId = `inv_${randomUUID()}`;
    const startTime = Date.now();

    // ── 1. Registry check ──
    const tool = this.registry.get(request.tool_id);
    if (!tool) {
      return this.buildResult(invocationId, request.tool_id, 'error', {}, null, 0, {
        error: `Tool not in registry: ${request.tool_id}`,
        trace_id: '',
        decision_id: '',
      });
    }

    // ── 2. Policy evaluation ──
    const policyResult = this.policyService.evaluate(request.policy_request);

    if (policyResult.effect === 'deny') {
      this.writeInvocation(invocationId, policyResult.trace_id, request, tool, 'skipped', 0, null, null,
        null, policyResult.reason, policyResult.obligations);
      return this.buildResult(invocationId, request.tool_id, 'denied', {}, null, 0, {
        error: policyResult.reason,
        trace_id: policyResult.trace_id,
        decision_id: policyResult.decision_id,
      });
    }

    // ── 3. Obligation precondition enforcement ──
    const obligationCheck = this.enforceObligationPreconditions(
      policyResult.obligations,
      request,
    );
    if (!obligationCheck.ok) {
      this.writeInvocation(invocationId, policyResult.trace_id, request, tool, 'skipped', 0, null, null,
        null, obligationCheck.reason!, policyResult.obligations);
      return this.buildResult(invocationId, request.tool_id, 'denied', {}, null, 0, {
        error: obligationCheck.reason!,
        trace_id: policyResult.trace_id,
        decision_id: policyResult.decision_id,
      });
    }

    // ── 4. Idempotency key ──
    const idempotencyKey = this.computeIdempotencyKey(tool, request.input);

    // Check for recent duplicate
    if (idempotencyKey) {
      const duplicate = this.checkIdempotency(idempotencyKey, tool);
      if (duplicate) {
        return this.buildResult(invocationId, request.tool_id, 'skipped',
          { deduplicated: true, original_invocation_id: duplicate },
          idempotencyKey, 0, {
            trace_id: policyResult.trace_id,
            decision_id: policyResult.decision_id,
          });
      }
    }

    // ── 5. Execute ──
    let output: Record<string, unknown> = {};
    let status: 'success' | 'error' = 'success';
    let errorMsg: string | undefined;

    try {
      output = await executor(tool, request.input, {
        trace_id: policyResult.trace_id,
        idempotency_key: idempotencyKey,
      });
    } catch (err: unknown) {
      status = 'error';
      errorMsg = err instanceof Error ? err.message : String(err);
    }

    const latencyMs = Date.now() - startTime;

    // ── 6. Compute output hash + write invocation ──
    const inputHash = createHash('sha256')
      .update(JSON.stringify(request.input))
      .digest('hex');
    const outputHash = createHash('sha256')
      .update(JSON.stringify(output))
      .digest('hex');

    this.writeInvocation(
      invocationId, policyResult.trace_id, request, tool,
      status, latencyMs, idempotencyKey, inputHash, outputHash,
      errorMsg ?? null, policyResult.obligations,
    );

    // ── 7. Link evidence if produced ──
    if (status === 'success' && request.evidence_refs) {
      for (const evidenceId of request.evidence_refs) {
        this.linkEvidence(policyResult.trace_id, policyResult.decision_id, invocationId, evidenceId, 'produced');
      }
    }

    return this.buildResult(
      invocationId, request.tool_id, status, output, idempotencyKey, latencyMs,
      {
        error: errorMsg,
        trace_id: policyResult.trace_id,
        decision_id: policyResult.decision_id,
        obligations_enforced: obligationCheck.enforced,
      },
    );
  }

  /**
   * Query invocations for a trace.
   */
  getInvocationsByTrace(traceId: string): unknown[] {
    try {
      return this.db.prepare(`
        SELECT * FROM cortex_tool_invocations
        WHERE trace_id = ? ORDER BY invoked_at_utc ASC
      `).all(traceId);
    } catch {
      return [];
    }
  }

  // ── Obligation precondition checks ──

  private enforceObligationPreconditions(
    obligations: Obligation[],
    request: InvocationRequest,
  ): { ok: boolean; reason?: string; enforced: ObligationType[] } {
    const enforced: ObligationType[] = [];

    for (const obl of obligations) {
      switch (obl.type) {
        case 'approval': {
          if (!request.approval_ticket_id) {
            return {
              ok: false,
              reason: `Obligation 'approval' requires approval_ticket_id (type: ${(obl.params as Record<string, unknown>).approval_type ?? 'general'})`,
              enforced,
            };
          }
          enforced.push('approval');
          break;
        }
        case 'backup_attestation': {
          if (!request.backup_attestation_hash) {
            return {
              ok: false,
              reason: `Obligation 'backup_attestation' requires backup_attestation_hash`,
              enforced,
            };
          }
          enforced.push('backup_attestation');
          break;
        }
        case 'evidence': {
          const required = (obl.params as Record<string, unknown>).required as string[] | undefined;
          if (required && required.length > 0 && (!request.evidence_refs || request.evidence_refs.length === 0)) {
            return {
              ok: false,
              reason: `Obligation 'evidence' requires evidence_refs for: ${required.join(', ')}`,
              enforced,
            };
          }
          enforced.push('evidence');
          break;
        }
        case 'rights_proof': {
          // Rights proof is checked by the compliance service post-execution
          enforced.push('rights_proof');
          break;
        }
        // Post-execution obligations (watermark, downsample, expiry, audit, log, hash)
        // are not preconditions — they are enforced after execution
        default:
          enforced.push(obl.type);
          break;
      }
    }

    return { ok: true, enforced };
  }

  // ── Idempotency ──

  private computeIdempotencyKey(
    tool: ToolDefinition,
    input: Record<string, unknown>,
  ): string | null {
    if (!tool.idempotency?.key_fields || tool.idempotency.key_fields.length === 0) {
      return null;
    }

    const parts: string[] = [tool.tool_id];
    for (const field of tool.idempotency.key_fields) {
      const val = input[field];
      parts.push(val !== undefined && val !== null ? String(val) : '');
    }

    return createHash('sha256').update(parts.join('|')).digest('hex');
  }

  private checkIdempotency(key: string, tool: ToolDefinition): string | null {
    if (!tool.idempotency) return null;

    try {
      const windowSeconds = tool.idempotency.window_seconds;
      const row = this.db.prepare(`
        SELECT invocation_id FROM cortex_tool_invocations
        WHERE idempotency_key = ? AND status = 'success'
          AND invoked_at_utc >= datetime('now', ?)
        LIMIT 1
      `).get(key, `-${windowSeconds} seconds`) as { invocation_id: string } | undefined;

      return row?.invocation_id ?? null;
    } catch {
      return null;
    }
  }

  // ── DB writers ──

  private writeInvocation(
    invocationId: string,
    traceId: string,
    request: InvocationRequest,
    tool: ToolDefinition,
    status: 'success' | 'error' | 'skipped',
    latencyMs: number,
    idempotencyKey: string | null,
    inputHash: string | null,
    outputHash: string | null,
    errorMsg: string | null,
    obligations: Obligation[],
  ): void {
    try {
      const verb = tool.verb;
      const domain = tool.domain ?? verb.split('.')[0];

      this.db.prepare(`
        INSERT INTO cortex_tool_invocations
          (invocation_id, trace_id, tool_id, domain, verb, invoked_at_utc,
           idempotency_key, status, latency_ms, input_hash, output_hash,
           error_code, error_message, obligations_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        invocationId,
        traceId,
        request.tool_id,
        domain,
        verb,
        new Date().toISOString(),
        idempotencyKey,
        status,
        latencyMs,
        inputHash,
        outputHash,
        errorMsg ? 'TOOL_ERROR' : null,
        errorMsg,
        JSON.stringify(obligations.map((o) => ({ type: o.type, enforced_by: o.enforced_by }))),
      );
    } catch {
      // Table may not exist yet
    }
  }

  private linkEvidence(
    traceId: string,
    decisionId: string,
    invocationId: string,
    evidenceId: string,
    role: 'required' | 'produced' | 'attached' | 'consumed',
  ): void {
    try {
      this.db.prepare(`
        INSERT INTO cortex_evidence_links
          (link_id, trace_id, decision_id, invocation_id, evidence_id, role, created_at_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        `el_${randomUUID()}`,
        traceId,
        decisionId,
        invocationId,
        evidenceId,
        role,
        new Date().toISOString(),
      );
    } catch {
      // Table may not exist yet
    }
  }

  // ── Result builder ──

  private buildResult(
    invocationId: string,
    toolId: string,
    status: 'success' | 'error' | 'denied' | 'skipped',
    output: Record<string, unknown>,
    idempotencyKey: string | null,
    latencyMs: number,
    extra: {
      error?: string;
      trace_id: string;
      decision_id: string;
      obligations_enforced?: ObligationType[];
    },
  ): InvocationResult {
    return {
      ok: status === 'success' || status === 'skipped',
      invocation_id: invocationId,
      trace_id: extra.trace_id,
      decision_id: extra.decision_id,
      tool_id: toolId,
      status,
      output,
      obligations_enforced: extra.obligations_enforced ?? [],
      idempotency_key: idempotencyKey,
      latency_ms: latencyMs,
      error: extra.error,
    };
  }
}
