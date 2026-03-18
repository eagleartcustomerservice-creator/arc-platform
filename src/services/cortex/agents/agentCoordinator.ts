/**
 * Cortex AgentCoordinator — central orchestration layer for the multi-agent system.
 *
 * Primary entry point that delegates commands through the full agent pipeline:
 *   GovernanceAgent.validateRequest() → PlannerAgent.plan() → ExecutionAgent.execute()
 *   → GovernanceAgent.sealExecution() → SecurityAgent.assessThreat()
 */

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import { EventBus, type EventBusStats } from './eventBus.js';
import type { AgentHealthReport, AgentType } from './baseAgent.js';
import { PlannerAgent, type PlanResponse } from './plannerAgent.js';
import { ExecutionAgent, type ExecutionResponse } from './executionAgent.js';
import { GovernanceAgent, type GovernanceProof } from './governanceAgent.js';
import { MarketIntelligenceAgent } from './marketIntelligenceAgent.js';
import { SecurityAgent, type ThreatAssessment, type ThreatLevel } from './securityAgent.js';
import type { CortexSubsystem } from '../index.js';
import type { CortexCommand, CommandResult } from '../commandRouter.js';
import { PolicyGuard } from '../policyGuard.js';
import type { PolicyTuple, PolicySubject, PolicyObject, PolicyAction, PolicyContext } from '../types.js';

// ── Types ──

export interface CoordinatorConfig {
  /** Enable periodic security scanning */
  periodicScanEnabled?: boolean;
  /** Periodic scan interval in ms (default: 60000) */
  periodicScanIntervalMs?: number;
}

export interface CoordinatedResult {
  ok: boolean;
  summary: string;
  trace_id: string;
  coordination_id: string;
  plan?: PlanResponse;
  execution?: ExecutionResponse;
  proof?: GovernanceProof;
  threat?: ThreatAssessment;
  total_time_ms: number;
  agents_involved: string[];
  error?: string;
  error_code?: string;
}

export interface CoordinatorHealth {
  agents: AgentHealthReport[];
  bus: EventBusStats;
  status: 'healthy' | 'degraded' | 'unhealthy';
}

// ── Verb inference (mirrored from CommandRouter) ──

const INTENT_VERB_MAP: Array<{ pattern: RegExp; verb: string; object_type: PolicyObject['object_type'] }> = [
  { pattern: /\b(register|ingest|import|upload)\b.*\b(art|image|asset|file|photo|painting)\b/i, verb: 'asset.ingest.create', object_type: 'asset' },
  { pattern: /\b(certif|issue.*cert|provenance)\b/i, verb: 'asset.certification.issue', object_type: 'asset' },
  { pattern: /\b(derivative|render|generate.*preview|transcode)\b/i, verb: 'derivative.job.create', object_type: 'derivative' },
  { pattern: /\b(licens|grant.*licens|issue.*licens)\b/i, verb: 'license.request.create', object_type: 'license' },
  { pattern: /\b(deliver|package|ship)\b.*\b(licens|asset|file)\b/i, verb: 'license.delivery.package', object_type: 'license' },
  { pattern: /\b(mint|anchor|blockchain|nft|token)\b/i, verb: 'mint.request.create', object_type: 'asset' },
  { pattern: /\b(print|fulfill|order|produce)\b/i, verb: 'order.create', object_type: 'order' },
  { pattern: /\b(health|status|diagnostic|monitor)\b/i, verb: 'ops.health.check', object_type: 'asset' },
];

// ── AgentCoordinator ──

export class AgentCoordinator {
  private readonly bus: EventBus;
  private readonly db: Database;
  private readonly plannerAgent: PlannerAgent;
  private readonly executionAgent: ExecutionAgent;
  private readonly governanceAgent: GovernanceAgent;
  private readonly marketIntelligenceAgent: MarketIntelligenceAgent;
  private readonly securityAgent: SecurityAgent;

  constructor(
    subsystem: CortexSubsystem,
    db: Database,
    config?: CoordinatorConfig,
  ) {
    this.db = db;
    this.bus = new EventBus();

    // Instantiate all agents
    this.plannerAgent = new PlannerAgent(
      this.bus, db, subsystem.planner,
    );

    this.executionAgent = new ExecutionAgent(
      this.bus, db,
      subsystem.workflowRunner,
      subsystem.invoker,
      subsystem.evidence,
      subsystem.memory,
    );

    this.governanceAgent = new GovernanceAgent(
      this.bus, db,
      subsystem.policy,
      subsystem.audit,
      subsystem.evidence,
      subsystem.reporter,
      subsystem.chainAnchorer,
      subsystem.memory,
    );

    this.marketIntelligenceAgent = new MarketIntelligenceAgent(
      this.bus, db, subsystem.memory,
    );

    this.securityAgent = new SecurityAgent(
      this.bus, db,
      subsystem.systemMonitor,
      subsystem.circuitBreaker,
      subsystem.memory,
    );

    // Initialize all agents
    this.plannerAgent.initialize();
    this.executionAgent.initialize();
    this.governanceAgent.initialize();
    this.marketIntelligenceAgent.initialize();
    this.securityAgent.initialize();

    // Wire event persistence
    this.bus.onAny((event) => {
      try {
        db.prepare(`
          INSERT INTO cortex_agent_events (event_id, event_type, source_agent, trace_id, payload_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          event.event_id,
          event.event_type,
          event.source_agent,
          event.trace_id ?? null,
          JSON.stringify(event.payload),
          event.timestamp,
        );
      } catch {
        // Best-effort persistence
      }
    });

    // Optional periodic security scanning
    if (config?.periodicScanEnabled) {
      this.securityAgent.startPeriodicScan(config.periodicScanIntervalMs);
    }

    // Ensure coordination table exists
    this.ensureTables();
  }

  /**
   * Execute a command through the full agent pipeline.
   */
  execute(command: CortexCommand): CoordinatedResult {
    const startMs = Date.now();
    const coordinationId = `coord_${randomUUID()}`;
    const traceId = `trc_${randomUUID()}`;
    const agentsInvolved: string[] = [];

    // Emit command received
    this.bus.emit('command.received', 'coordinator', {
      coordination_id: coordinationId,
      intent: command.intent,
      source: command.source ?? 'user',
    }, traceId);

    try {
      // 1. Build PolicyTuple (reuse CommandRouter pattern)
      const tuple = this.buildTuple(command);
      const guardSubject = PolicyGuard.fromPolicySubject(command.subject);

      // 2. Governance validation
      agentsInvolved.push('governance');
      const validation = this.governanceAgent.validateRequest(
        tuple, traceId, command.intent, guardSubject,
      );

      if (!validation.ok) {
        return this.failCoordination(coordinationId, traceId, command.intent,
          validation.error ?? 'Policy denied',
          validation.decision.reason_codes.join(', '),
          agentsInvolved, startMs);
      }

      // 3. Plan
      agentsInvolved.push('planner');
      const planResponse = this.plannerAgent.plan({
        intent: command.intent,
        recipe: command.recipe,
        desired_outputs: command.desired_outputs,
        tuple,
        guard_subject: guardSubject,
        trace_id: traceId,
      });

      if (!planResponse.ok || !planResponse.spec) {
        return this.failCoordination(coordinationId, traceId, command.intent,
          planResponse.error ?? 'Planning failed',
          planResponse.error_code ?? 'PLANNING_FAILED',
          agentsInvolved, startMs, planResponse);
      }

      // 4. Execute
      agentsInvolved.push('execution');
      const executionResponse = this.executionAgent.execute({
        spec: planResponse.spec,
        tuple,
        decision: validation.decision,
        decision_id: validation.decision_id,
        trace_id: traceId,
        intent_text: command.intent,
        payload: command.payload,
      });

      if (!executionResponse.ok) {
        // Close failed trace
        this.governanceAgent.closeFailedTrace(traceId);

        return this.failCoordination(coordinationId, traceId, command.intent,
          executionResponse.error ?? 'Execution failed',
          executionResponse.error_code ?? 'EXECUTION_FAILED',
          agentsInvolved, startMs, planResponse, executionResponse);
      }

      // 5. Seal execution (proof + compliance + chain)
      let proof: GovernanceProof | undefined;
      try {
        proof = this.governanceAgent.sealExecution(traceId);
      } catch {
        // Proof sealing is best-effort — execution still succeeded
      }

      // 6. Threat assessment
      agentsInvolved.push('security');
      let threat: ThreatAssessment | undefined;
      try {
        threat = this.securityAgent.assessThreat();
      } catch {
        // Threat assessment is best-effort
      }

      const totalTimeMs = Date.now() - startMs;

      // Record coordination
      this.recordCoordination(coordinationId, traceId, agentsInvolved, {
        plan: planResponse,
        execution: executionResponse,
        proof,
        threat,
        totalTimeMs,
        status: 'completed',
      });

      // Emit completion
      this.bus.emit('command.completed', 'coordinator', {
        coordination_id: coordinationId,
        trace_id: traceId,
        total_time_ms: totalTimeMs,
      }, traceId);

      const stepCount = planResponse.tool_sequence.length;
      const summary = `Completed: "${command.intent}". Executed ${stepCount} operation${stepCount !== 1 ? 's' : ''} through ${agentsInvolved.length} agents. All governance checks passed.`;

      return {
        ok: true,
        summary,
        trace_id: traceId,
        coordination_id: coordinationId,
        plan: planResponse,
        execution: executionResponse,
        proof,
        threat,
        total_time_ms: totalTimeMs,
        agents_involved: agentsInvolved,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return this.failCoordination(coordinationId, traceId, command.intent,
        msg, 'COORDINATOR_ERROR', agentsInvolved, startMs);
    }
  }

  /**
   * Get aggregate health from all agents + bus stats.
   */
  getHealth(): CoordinatorHealth {
    const agents = [
      this.plannerAgent.getHealth(),
      this.executionAgent.getHealth(),
      this.governanceAgent.getHealth(),
      this.marketIntelligenceAgent.getHealth(),
      this.securityAgent.getHealth(),
    ];

    const hasShutdown = agents.some((a) => a.status === 'shutdown');
    const hasDegraded = agents.some((a) => a.status === 'degraded');

    return {
      agents,
      bus: this.bus.stats(),
      status: hasShutdown ? 'unhealthy' : hasDegraded ? 'degraded' : 'healthy',
    };
  }

  /**
   * Look up a specific agent by type.
   */
  getAgent(type: AgentType) {
    switch (type) {
      case 'planner': return this.plannerAgent;
      case 'execution': return this.executionAgent;
      case 'governance': return this.governanceAgent;
      case 'market_intelligence': return this.marketIntelligenceAgent;
      case 'security': return this.securityAgent;
      default: return undefined;
    }
  }

  /**
   * Graceful shutdown: shut down all agents and clear the bus.
   */
  shutdown(): void {
    this.plannerAgent.shutdown();
    this.executionAgent.shutdown();
    this.governanceAgent.shutdown();
    this.marketIntelligenceAgent.shutdown();
    this.securityAgent.shutdown();
    this.bus.clear();
  }

  // ── Private helpers ──

  private buildTuple(command: CortexCommand): PolicyTuple {
    const verb = this.inferVerb(command);

    const subject: PolicySubject = command.subject;
    const object: PolicyObject = {
      object_type: command.object?.object_type ?? 'asset',
      object_id: command.object?.object_id ?? `pending_${randomUUID().slice(0, 8)}`,
      classification: command.object?.classification,
      provenance: command.object?.provenance,
    };
    const action: PolicyAction = { verb };
    const context: PolicyContext = {
      purpose: command.context?.purpose ?? 'internal_ops',
      destination: command.context?.destination ?? 'internal',
      channel: command.context?.channel ?? (command.source === 'user' ? 'portal' : 'automation'),
      geo: command.context?.geo,
      time_utc: command.context?.time_utc ?? new Date().toISOString(),
      license_id: command.context?.license_id,
      risk_level: command.context?.risk_level,
    };

    return { subject, object, action, context };
  }

  private inferVerb(command: CortexCommand): string {
    if (command.recipe || command.workflow_id) {
      return command.recipe?.includes('ingest') ? 'asset.ingest.create'
        : command.recipe?.includes('license') ? 'license.request.create'
        : command.recipe?.includes('mint') ? 'mint.request.create'
        : 'ops.health.check';
    }

    for (const entry of INTENT_VERB_MAP) {
      if (entry.pattern.test(command.intent)) {
        return entry.verb;
      }
    }

    return 'ops.health.check';
  }

  private failCoordination(
    coordinationId: string, traceId: string, intent: string,
    error: string, errorCode: string,
    agentsInvolved: string[], startMs: number,
    plan?: PlanResponse, execution?: ExecutionResponse,
  ): CoordinatedResult {
    const totalTimeMs = Date.now() - startMs;

    this.recordCoordination(coordinationId, traceId, agentsInvolved, {
      plan, execution, totalTimeMs, status: 'failed',
    });

    this.bus.emit('command.failed', 'coordinator', {
      coordination_id: coordinationId,
      trace_id: traceId,
      error,
      error_code: errorCode,
    }, traceId);

    return {
      ok: false,
      summary: `Failed: "${intent}". ${error}`,
      trace_id: traceId,
      coordination_id: coordinationId,
      plan,
      execution,
      total_time_ms: totalTimeMs,
      agents_involved: agentsInvolved,
      error,
      error_code: errorCode,
    };
  }

  private recordCoordination(
    coordinationId: string, traceId: string,
    agentsInvolved: string[],
    data: {
      plan?: PlanResponse;
      execution?: ExecutionResponse;
      proof?: GovernanceProof;
      threat?: ThreatAssessment;
      totalTimeMs: number;
      status: string;
    },
  ): void {
    try {
      this.db.prepare(`
        INSERT INTO cortex_agent_coordination
          (coordination_id, trace_id, agents_involved_json, plan_result_json,
           execution_result_json, governance_result_json, threat_level,
           total_time_ms, status, completed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        coordinationId,
        traceId,
        JSON.stringify(agentsInvolved),
        data.plan ? JSON.stringify({ ok: data.plan.ok, reasoning: data.plan.reasoning, tool_sequence: data.plan.tool_sequence }) : null,
        data.execution ? JSON.stringify({ ok: data.execution.ok, steps_completed: data.execution.steps_completed }) : null,
        data.proof ? JSON.stringify(data.proof) : null,
        data.threat?.threat_level ?? 'none',
        data.totalTimeMs,
        data.status,
        data.status === 'completed' || data.status === 'failed' ? new Date().toISOString() : null,
      );
    } catch {
      // Best-effort
    }
  }

  private ensureTables(): void {
    try {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS cortex_agent_state (
          agent_id TEXT PRIMARY KEY,
          agent_type TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'initializing',
          description TEXT,
          events_processed INTEGER NOT NULL DEFAULT 0,
          events_emitted INTEGER NOT NULL DEFAULT 0,
          error_count INTEGER NOT NULL DEFAULT 0,
          last_activity TEXT,
          started_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS cortex_agent_events (
          event_id TEXT PRIMARY KEY,
          event_type TEXT NOT NULL,
          source_agent TEXT NOT NULL,
          trace_id TEXT,
          payload_json TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS cortex_agent_coordination (
          coordination_id TEXT PRIMARY KEY,
          command_id TEXT,
          trace_id TEXT NOT NULL,
          agents_involved_json TEXT NOT NULL DEFAULT '[]',
          plan_result_json TEXT,
          execution_result_json TEXT,
          governance_result_json TEXT,
          threat_level TEXT DEFAULT 'none',
          total_time_ms INTEGER,
          status TEXT NOT NULL DEFAULT 'pending',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          completed_at TEXT
        );
      `);
    } catch {
      // Best-effort — tables should exist via migration
    }
  }
}
