/**
 * Cortex Tool Invoker — registry + policy + audit + evidence + tool adapter.
 *
 * Process chain:
 *   1. Registry check (tool must be in allowlist)
 *   2. Role gate (principal must have required roles)
 *   3. Obligation preconditions (approval tickets, backup attestation, evidence)
 *   4. Schema validation (optional Ajv gate)
 *   5. Idempotency key computation + dedup check
 *   6. Execute via DomainToolRouter
 *   7. Write cortex_tool_invocations audit record
 *   8. Extract + link evidence from tool output
 *
 * Tool adapters are per-domain: arc-core, cms, ops.
 */

import { createHash, randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type {
  CortexRequest,
  PolicyDecision,
  ToolInvocationEnvelope,
  ToolInvocationResult,
  ToolSpec,
} from './types.js';
import type { ToolRegistry } from './toolRegistry.js';
import type { CortexAuditWriter } from './auditWriter.js';
import type { ObligationEnforcer } from './obligations.js';
import type { ToolPayloadValidator } from './validator.js';
import type { CortexEvidenceLinker } from './evidenceLinker.js';
import type { ToolAdapter } from './adapters/arcCoreAdapter.js';

/**
 * Routes tool invocations to domain-specific adapters.
 */
export class DomainToolRouter implements ToolAdapter {
  private adapters = new Map<string, ToolAdapter>();

  register(domain: string, adapter: ToolAdapter): void {
    this.adapters.set(domain, adapter);
  }

  invoke<TPayload, TOut>(
    spec: ToolSpec,
    envelope: ToolInvocationEnvelope<TPayload>,
  ): ToolInvocationResult<TOut> {
    const adapter = this.adapters.get(spec.domain);
    if (!adapter) {
      throw new Error(`CORTEX_NO_TOOL_ADAPTER_FOR_DOMAIN:${spec.domain}`);
    }
    return adapter.invoke<TPayload, TOut>(spec, envelope);
  }
}

// ── Helpers ──

function stableIdempotencyKey(spec: ToolSpec, payload: Record<string, unknown>): string {
  const obj: Record<string, unknown> = {};
  for (const k of spec.idempotency.key_fields) {
    obj[k] = payload[k];
  }
  return createHash('sha256').update(`${spec.tool_id}:${JSON.stringify(obj)}`).digest('hex');
}

function requireRoles(spec: ToolSpec, principalRoles: string[]): void {
  const ok = spec.auth.required_roles.some((r) => principalRoles.includes(r));
  if (!ok) throw new Error('CORTEX_TOOL_ROLE_FORBIDDEN');
}

// ── Main Invoker ──

export class CortexToolInvoker {
  private validator?: ToolPayloadValidator;

  constructor(
    private readonly registry: ToolRegistry,
    private readonly toolRouter: DomainToolRouter,
    private readonly audit: CortexAuditWriter,
    private readonly obligationEnforcer: ObligationEnforcer,
    private readonly db: Database,
    private readonly evidence?: CortexEvidenceLinker,
  ) {}

  /**
   * Set an optional schema validator. Called before execution.
   */
  setValidator(validator: ToolPayloadValidator): void {
    this.validator = validator;
  }

  /**
   * Invoke a tool through the full governance chain.
   *
   * @param req        - Cortex request (trace_id, tuple, etc.)
   * @param decision   - Policy decision (effect, obligations)
   * @param decisionId - Decision ID for evidence linking
   * @param toolId     - Canonical tool ID from registry
   * @param payload    - Tool input payload
   */
  invoke<TPayload extends Record<string, unknown>, TOut>(
    req: CortexRequest,
    decision: PolicyDecision,
    toolId: string,
    payload: TPayload,
    decisionId?: string,
  ): ToolInvocationResult<TOut> {
    const spec = this.registry.mustGet(toolId);

    // 1. Role gate
    requireRoles(spec, req.tuple.subject.roles);

    // 2. Obligation preconditions
    this.obligationEnforcer.assertPreconditions(req.tuple, decision.obligations);

    // 3. Schema validation (optional)
    if (this.validator) {
      this.validator.validate(spec, payload);
    }

    // 4. Idempotency key + dedup
    const idempotencyKey = stableIdempotencyKey(spec, payload);
    const existing = this.checkIdempotency(idempotencyKey, spec);
    if (existing) {
      return {
        invocation_id: existing,
        status: 'success',
        output: { deduplicated: true, original_invocation_id: existing } as unknown as TOut,
      } as ToolInvocationResult<TOut>;
    }

    // 5. Build envelope
    const envelope: ToolInvocationEnvelope<TPayload> = {
      tool_id: spec.tool_id,
      request_id: req.request_id,
      idempotency_key: idempotencyKey,
      principal: req.tuple.subject,
      payload,
    };

    // 6. Execute + audit
    const invocationId = `inv_${randomUUID()}`;
    const start = Date.now();

    try {
      const result = this.toolRouter.invoke<TPayload, TOut>(spec, envelope);
      result.invocation_id = invocationId;
      result.latency_ms = Date.now() - start;

      this.audit.writeInvocation(
        req.trace_id, invocationId, envelope, result,
        { domain: spec.domain, verb: spec.verb },
      );

      // 8. Extract + link evidence from successful tool output
      if (this.evidence && result.status === 'success' && result.output) {
        try {
          this.evidence.extractAndLinkFromInvocation({
            trace_id: req.trace_id,
            decision_id: decisionId,
            invocation_id: invocationId,
            tool_id: spec.tool_id,
            output: result.output as Record<string, unknown>,
          });
        } catch {
          // Evidence linking is best-effort
        }
      }

      return result;
    } catch (err: unknown) {
      const result: ToolInvocationResult<TOut> = {
        invocation_id: invocationId,
        status: 'error',
        latency_ms: Date.now() - start,
        error_code: 'CORTEX_TOOL_INVOKE_ERROR',
        error_message: err instanceof Error ? err.message : String(err),
      };

      this.audit.writeInvocation(
        req.trace_id, invocationId, envelope, result,
        { domain: spec.domain, verb: spec.verb },
      );

      throw err;
    }
  }

  private checkIdempotency(key: string, spec: ToolSpec): string | null {
    try {
      const windowSeconds = spec.idempotency.window_seconds;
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
}
