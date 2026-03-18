/**
 * CortexKernel — unified capability-based module boundary.
 *
 * Composes four subsystems:
 *   1. CapabilityRegistry — general-purpose capability registration + discovery
 *   2. ExecutionBus — middleware-based execution pipeline
 *   3. PolicyGate — governance enforcement middleware
 *   4. GovernanceService — existing 7-stage tool invocation pipeline
 *
 * Two execution paths:
 *   - request()  — governance-routed (ToolRegistry → ToolInvoker pipeline)
 *   - invoke()   — capability-routed (CapabilityRegistry → ExecutionBus pipeline)
 *
 * Both paths converge on policy evaluation and audit recording.
 */

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { GovernanceService } from '../governance/index.js';
import type { ToolExecutor, InvocationRequest, InvocationResult } from '../governance/CortexToolInvoker.js';
import type {
  ToolDefinition,
  GovernanceDomain,
  GovernanceVerb,
  PolicySubject,
} from '../governance/types.js';
import type { CortexMemoryEngine } from '../core/MemoryEngine.js';
import type { CortexTelemetry } from '../infrastructure/telemetry.js';
import type { KnowledgeEngine } from '../knowledge/knowledgeEngine.js';
import type { GoalManager } from '../goals/GoalManager.js';
import type { GoalScheduler } from '../goals/GoalScheduler.js';
import type { SimulationEngine } from '../simulation/index.js';
import type { EventBus } from '../../core/events/eventBus.js';
import type { MemoryService } from '../memory/memoryService.js';
import { CapabilityRegistry, type CapabilityInfo, type CapabilityQuery } from './CapabilityRegistry.js';
import { ExecutionBus, type BusResponse } from './ExecutionBus.js';
import { createPolicyGate, createAuditMiddleware } from './PolicyGate.js';
import { KernelMetricsCollector, createMetricsMiddleware, type KernelMetricsSnapshot } from './metricsMiddleware.js';

// ── Types ──

export interface KernelDeps {
  db: Database;
  governance: GovernanceService;
  eventBus?: EventBus;
  knowledgeEngine?: KnowledgeEngine;
  goalManager?: GoalManager;
  goalScheduler?: GoalScheduler;
  telemetry?: CortexTelemetry;
  simulationEngine?: SimulationEngine;
  memoryEngine?: CortexMemoryEngine;
  memoryService?: MemoryService;
  logger?: KernelLogger;
}

export interface KernelLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
  error: (obj: Record<string, unknown>, msg: string) => void;
}

export interface KernelRequest {
  /** Governance verb or tool_id to invoke (e.g. 'analytics.fraud.assess' or 'cortex.agent.fraud') */
  capability: string;
  /** Input payload passed to the executor */
  input: Record<string, unknown>;
  /** Override the default cortex:system subject */
  subject?: PolicySubject;
  /** Evidence refs for obligation preconditions */
  evidence_refs?: string[];
  /** Trace ID — propagated from CortexEngine pipeline */
  trace_id?: string;
}

export interface KernelResponse {
  ok: boolean;
  invocation_id: string;
  tool_id: string;
  status: 'success' | 'error' | 'denied' | 'skipped';
  output: Record<string, unknown>;
  latency_ms: number;
  trace_id?: string;
  error?: string;
}

export interface DiscoverOptions {
  domain?: GovernanceDomain;
  risk_tier?: 0 | 1 | 2;
  provider?: string;
}

export interface DiscoveredCapability {
  tool_id: string;
  verb: GovernanceVerb;
  domain?: GovernanceDomain;
  provider: string;
  description: string;
  risk_tier: 0 | 1 | 2;
  has_executor: boolean;
}

export interface KernelHealth {
  governance: {
    tool_count: number;
    chain_valid: boolean;
    chain_head: string;
  };
  executors_registered: number;
  capabilities: {
    total: number;
    active: number;
    modules: string[];
  };
  bus: {
    middleware: string[];
  };
  kernel_metrics?: KernelMetricsSnapshot;
  telemetry?: {
    error_rate: number;
    p95_ms: number;
  };
  knowledge?: {
    stats: Record<string, unknown>;
  };
  goals?: {
    overdue_count: number;
  };
}

// ── Default Subject ──

const CORTEX_SYSTEM_SUBJECT: PolicySubject = {
  kind: 'agent',
  id: 'cortex:system',
  roles: ['cortex_agent'],
  capabilities: ['cap:ops.admin_api.write', 'cap:ops.admin_api.read'],
};

// ── Kernel ──

export class CortexKernel {
  readonly governance: GovernanceService;
  readonly capabilities: CapabilityRegistry;
  readonly bus: ExecutionBus;
  readonly metrics: KernelMetricsCollector;

  private readonly db: Database;
  private readonly executors = new Map<string, ToolExecutor>();
  private readonly memoryEngine: CortexMemoryEngine | null;
  private readonly telemetry: CortexTelemetry | null;
  private readonly knowledgeEngine: KnowledgeEngine | null;
  private readonly goalManager: GoalManager | null;
  private readonly logger: KernelLogger;

  constructor(deps: KernelDeps) {
    this.db = deps.db;
    this.governance = deps.governance;
    this.memoryEngine = deps.memoryEngine ?? null;
    this.telemetry = deps.telemetry ?? null;
    this.knowledgeEngine = deps.knowledgeEngine ?? null;
    this.goalManager = deps.goalManager ?? null;
    this.logger = deps.logger ?? {
      info: () => {},
      warn: () => {},
      error: () => {},
    };

    // Initialize subsystems
    this.capabilities = new CapabilityRegistry();
    this.bus = new ExecutionBus();
    this.metrics = new KernelMetricsCollector();

    // Wire default middleware: metrics → policy → audit
    // Metrics wraps the entire chain so it captures total latency including policy/audit overhead
    this.bus.use('metrics', createMetricsMiddleware(this.metrics));
    this.bus.use('policy_gate', createPolicyGate(deps.governance));
    this.bus.use('audit', createAuditMiddleware(deps.governance));
  }

  // ══════════════════════════════════════════════════════════════════
  //  Governance-Routed Execution (ToolRegistry → ToolInvoker pipeline)
  // ══════════════════════════════════════════════════════════════════

  /**
   * Register an executor function for a verb or tool_id.
   * Used for governance-routed tools (agent adapters, etc).
   */
  registerExecutor(verbOrToolId: string, executor: ToolExecutor): void {
    this.executors.set(verbOrToolId, executor);
  }

  /**
   * Governance-routed request — resolves from ToolRegistry,
   * executes through GovernanceService.invokeTool() 7-stage pipeline.
   *
   * Use for operations that need full governance: policy evaluation,
   * obligation enforcement, idempotency dedup, hash-chained audit.
   */
  async request(req: KernelRequest): Promise<KernelResponse> {
    const start = performance.now();

    // 1. Resolve tool from governance registry
    const tool = this.governance.getTool(req.capability);
    if (!tool) {
      return {
        ok: false,
        invocation_id: randomUUID(),
        tool_id: req.capability,
        status: 'error',
        output: {},
        latency_ms: Math.round((performance.now() - start) * 100) / 100,
        error: `Unknown capability: ${req.capability}`,
      };
    }

    // 2. Build invocation request
    const subject = req.subject ?? CORTEX_SYSTEM_SUBJECT;
    const traceId = req.trace_id ?? randomUUID();
    const invocationReq: InvocationRequest = {
      tool_id: tool.tool_id,
      policy_request: {
        subject,
        object: {
          kind: 'system',
          id: (req.input.master_id as string)
            ?? (req.input.entity_id as string)
            ?? 'system',
        },
        action: tool.verb,
        context: {
          channel: 'kernel',
          timestamp: new Date().toISOString(),
          purpose: 'agent_dispatch',
          session_id: traceId,
        },
      },
      input: req.input,
      evidence_refs: req.evidence_refs,
    };

    // 3. Find executor
    const executor = this.executors.get(tool.tool_id)
      ?? this.executors.get(tool.verb)
      ?? this.noopExecutor;

    // 4. Invoke through governance pipeline
    let result: InvocationResult;
    try {
      result = await this.governance.invokeTool(invocationReq, executor);
    } catch (err: unknown) {
      const latency = Math.round((performance.now() - start) * 100) / 100;
      this.logger.error(
        { tool_id: tool.tool_id, trace_id: traceId, error: (err as Error).message },
        'Kernel governance request failed',
      );
      return {
        ok: false,
        invocation_id: randomUUID(),
        tool_id: tool.tool_id,
        status: 'error',
        output: {},
        latency_ms: latency,
        trace_id: traceId,
        error: (err as Error).message,
      };
    }

    // 5. Record in memory
    if (this.memoryEngine && result.ok) {
      try {
        this.memoryEngine.remember(
          `kernel:${tool.tool_id}`,
          'tool_invocation',
          {
            tool_id: tool.tool_id,
            invocation_id: result.invocation_id,
            trace_id: traceId,
            status: result.status,
          },
          1800,
        );
      } catch {
        // Memory recording is non-critical
      }
    }

    const latency = Math.round((performance.now() - start) * 100) / 100;
    this.logger.info(
      { tool_id: tool.tool_id, trace_id: traceId, status: result.status, latency_ms: latency },
      'Kernel governance request completed',
    );

    return {
      ok: result.ok,
      invocation_id: result.invocation_id,
      tool_id: result.tool_id,
      status: result.status,
      output: result.output,
      latency_ms: latency,
      trace_id: traceId,
      error: result.error,
    };
  }

  // ══════════════════════════════════════════════════════════════════
  //  Capability-Routed Execution (CapabilityRegistry → ExecutionBus)
  // ══════════════════════════════════════════════════════════════════

  /**
   * Capability-routed invocation — resolves from CapabilityRegistry,
   * executes through ExecutionBus middleware chain.
   *
   * Use for module-to-module calls: memory, knowledge, workflows, etc.
   * Capabilities with a governance_verb get automatic PolicyGate enforcement.
   */
  async invoke(capability: string, input: Record<string, unknown>, caller = 'kernel'): Promise<BusResponse> {
    const cap = this.capabilities.get(capability);
    if (!cap) {
      return {
        ok: false,
        request_id: randomUUID(),
        capability,
        output: {},
        latency_ms: 0,
        middleware_applied: [],
        error: `Unknown capability: ${capability}`,
      };
    }

    if (!cap.active) {
      return {
        ok: false,
        request_id: randomUUID(),
        capability,
        output: {},
        latency_ms: 0,
        middleware_applied: [],
        error: `Capability deactivated: ${capability}`,
      };
    }

    const response = await this.bus.execute(
      { capability, input, caller },
      cap,
    );

    // Record in memory
    if (this.memoryEngine && response.ok) {
      try {
        this.memoryEngine.remember(
          `kernel:${capability}`,
          'capability_invocation',
          {
            capability,
            request_id: response.request_id,
            caller,
          },
          1800,
        );
      } catch {
        // Non-critical
      }
    }

    if (response.ok) {
      this.logger.info(
        { capability, caller, latency_ms: response.latency_ms },
        'Kernel capability invoked',
      );
    } else {
      this.logger.warn(
        { capability, caller, error: response.error },
        'Kernel capability failed',
      );
    }

    return response;
  }

  // ══════════════════════════════════════════════════════════════════
  //  Discovery + Health
  // ══════════════════════════════════════════════════════════════════

  /**
   * Discover governance-registered tools.
   * Annotates each with `has_executor`.
   */
  discover(opts?: DiscoverOptions): DiscoveredCapability[] {
    let tools = this.governance.registry.getAll();

    if (opts?.domain) {
      tools = tools.filter((t) => t.domain === opts.domain);
    }
    if (opts?.risk_tier !== undefined) {
      tools = tools.filter((t) => t.risk_tier === opts.risk_tier);
    }
    if (opts?.provider) {
      tools = tools.filter((t) => t.provider === opts.provider);
    }

    return tools.map((t) => ({
      tool_id: t.tool_id,
      verb: t.verb,
      domain: t.domain,
      provider: t.provider,
      description: t.description,
      risk_tier: t.risk_tier,
      has_executor: this.executors.has(t.tool_id) || this.executors.has(t.verb),
    }));
  }

  /**
   * List module capabilities registered on the CapabilityRegistry.
   */
  listCapabilities(opts?: CapabilityQuery): CapabilityInfo[] {
    return this.capabilities.query(opts);
  }

  /**
   * Search capabilities by name prefix.
   */
  searchCapabilities(prefix: string): CapabilityInfo[] {
    return this.capabilities.query({ prefix, active_only: true });
  }

  /**
   * Aggregate health status from all kernel subsystems.
   */
  health(): KernelHealth {
    const summary = this.governance.getSummary();

    const result: KernelHealth = {
      governance: {
        tool_count: summary.tool_count,
        chain_valid: summary.chain_valid,
        chain_head: summary.chain_head,
      },
      executors_registered: this.executors.size,
      capabilities: {
        total: this.capabilities.count(),
        active: this.capabilities.activeCount(),
        modules: this.capabilities.modules(),
      },
      bus: {
        middleware: this.bus.listMiddleware(),
      },
    };

    result.kernel_metrics = this.metrics.snapshot();

    if (this.telemetry) {
      const metrics = this.telemetry.getMetrics();
      result.telemetry = {
        error_rate: metrics.error_rate,
        p95_ms: metrics.p95_pipeline_ms,
      };
    }

    if (this.knowledgeEngine) {
      try {
        result.knowledge = { stats: this.knowledgeEngine.getStats() };
      } catch {
        // Knowledge stats are non-critical
      }
    }

    if (this.goalManager) {
      try {
        const overdue = this.goalManager.getOverdue?.() ?? [];
        result.goals = { overdue_count: overdue.length };
      } catch {
        result.goals = { overdue_count: 0 };
      }
    }

    return result;
  }

  /** No-op executor for governance tools without a registered handler */
  private noopExecutor: ToolExecutor = (
    _tool: ToolDefinition,
    input: Record<string, unknown>,
  ): Record<string, unknown> => {
    return { ...input, _noop: true };
  };
}
