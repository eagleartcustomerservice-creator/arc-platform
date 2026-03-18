/**
 * Cortex Command Router — structured command broker for the ARC platform.
 *
 * Converts high-level requests (natural language, structured commands, or
 * system events) into governed workflow executions through the Cortex pipeline.
 *
 * Process chain:
 *   Request → Parse Command → Validate Permissions → Plan → Queue → Execute → Report
 *
 * The Command Router is the single entry point for all Cortex operations.
 * It unifies:
 *   - Natural language intent ("Register this artwork and prepare licensing")
 *   - Structured commands ({ domain: 'asset', action: 'ingest', params: {...} })
 *   - System events (anomaly detected, threshold crossed, schedule triggered)
 *   - Inter-AI requests (dataset licensing negotiation)
 *
 * Every command produces a CommandResult with:
 *   - Human-readable summary (what happened, in plain English)
 *   - Machine-readable trace (trace_id, job_id, outputs)
 *   - Governance proof (compliance, evidence, chain anchor)
 */

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type {
  PolicyTuple, PolicySubject, PolicyObject, PolicyAction, PolicyContext,
  CortexRequest, PolicyDecision, WorkflowSpec,
} from './types.js';
import type { CortexPlanner, PlanResult } from './planner.js';
import type { PolicyEngine } from './policyEngine.js';
import type { WorkflowRunner } from './workflowRunner.js';
import type { WorkflowStore } from './workflowLoader.js';
import type { CortexAuditWriter } from './auditWriter.js';
import type { CortexEvidenceLinker } from './evidenceLinker.js';
import type { ProofPacketReporter } from './proofPacketReporter.js';
import type { CortexChainAnchorer } from './chainAnchorer.js';
import type { ExecutionQueue } from './executionQueue.js';
import type { PriorityTier } from './executionQueue.js';

// ── Types ──

export type CommandSource = 'user' | 'system' | 'schedule' | 'inter_ai' | 'webhook';

export type CommandMode = 'sync' | 'async';

export interface CortexCommand {
  /** Natural language or structured intent */
  intent: string;
  /** Explicit recipe name (bypasses intent parsing) */
  recipe?: string;
  /** Explicit workflow ID (bypasses planning entirely) */
  workflow_id?: string;
  /** Desired output slots for goal-based planning */
  desired_outputs?: string[];
  /** Who is issuing the command */
  subject: PolicySubject;
  /** What the command operates on */
  object?: Partial<PolicyObject>;
  /** Execution context */
  context?: Partial<PolicyContext>;
  /** Command source */
  source?: CommandSource;
  /** Sync (wait for result) or async (queue and return job_id) */
  mode?: CommandMode;
  /** Priority override */
  priority_tier?: PriorityTier;
  /** Additional payload data passed to workflow steps */
  payload?: Record<string, unknown>;
}

export interface CommandResult {
  ok: boolean;
  /** Human-readable summary of what happened */
  summary: string;
  /** Trace ID for audit trail */
  trace_id: string;
  /** Job ID if async */
  job_id?: string;
  /** Planning reasoning */
  reasoning?: string[];
  /** Tool sequence that was (or will be) executed */
  tool_sequence?: string[];
  /** Policy decision */
  decision?: PolicyDecision;
  /** Workflow outputs (sync mode only) */
  outputs?: Record<string, unknown>;
  /** Governance proof hashes (sync mode only) */
  proof?: {
    proof_sha256: string;
    compliance_sha256: string;
    chain_sha256: string;
  };
  /** Error details if failed */
  error?: string;
  error_code?: string;
}

// ── Command history table ──

const COMMAND_HISTORY_DDL = `
  CREATE TABLE IF NOT EXISTS cortex_command_history (
    command_id TEXT PRIMARY KEY,
    trace_id TEXT NOT NULL,
    job_id TEXT,
    intent TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'user',
    mode TEXT NOT NULL DEFAULT 'sync',
    subject_id TEXT NOT NULL,
    workflow_id TEXT,
    recipe TEXT,
    status TEXT NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending','planning','executing','completed','failed','queued')),
    summary TEXT,
    error_message TEXT,
    tool_sequence_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    completed_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_jch_subject
    ON cortex_command_history (subject_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_jch_trace
    ON cortex_command_history (trace_id);
`;

// ── Verb inference from intent keywords ──

const INTENT_VERB_MAP: Array<{ pattern: RegExp; verb: string; object_type: PolicyObject['object_type'] }> = [
  // Asset operations
  { pattern: /\b(register|ingest|import|upload)\b.*\b(art|image|asset|file|photo|painting)\b/i, verb: 'asset.ingest.create', object_type: 'asset' },
  { pattern: /\b(certif|issue.*cert|provenance)\b/i, verb: 'asset.certification.issue', object_type: 'asset' },
  { pattern: /\b(hash|fingerprint|verify.*integrity)\b/i, verb: 'asset.ingest.compute_hashes', object_type: 'asset' },
  { pattern: /\b(metadata|extract.*data|normalize)\b/i, verb: 'asset.metadata.extract', object_type: 'asset' },

  // Derivative operations
  { pattern: /\b(derivative|render|generate.*preview|transcode)\b/i, verb: 'derivative.job.create', object_type: 'derivative' },
  { pattern: /\b(watermark)\b/i, verb: 'derivative.watermark.apply', object_type: 'derivative' },
  { pattern: /\b(downsample|resize|scale)\b/i, verb: 'derivative.downsample.apply', object_type: 'derivative' },

  // Licensing
  { pattern: /\b(licens|grant.*licens|issue.*licens)\b/i, verb: 'license.request.create', object_type: 'license' },
  { pattern: /\b(deliver|package|ship)\b.*\b(licens|asset|file)\b/i, verb: 'license.delivery.package', object_type: 'license' },
  { pattern: /\b(contract|agreement|terms)\b/i, verb: 'license.contract.generate', object_type: 'license' },

  // Listing / marketplace
  { pattern: /\b(list|publish|marketplace|sell)\b/i, verb: 'listing.create', object_type: 'listing' },

  // Mint / blockchain
  { pattern: /\b(mint|anchor|blockchain|nft|token)\b/i, verb: 'mint.request.create', object_type: 'asset' },

  // Print / fulfillment
  { pattern: /\b(print|fulfill|order|produce)\b/i, verb: 'order.create', object_type: 'order' },

  // Ops
  { pattern: /\b(health|status|diagnostic|monitor)\b/i, verb: 'ops.health.check', object_type: 'asset' },
  { pattern: /\b(migrat|schema|database.*update)\b/i, verb: 'ops.migrations.plan', object_type: 'asset' },
];

// ── Summary generation ──

function generateSummary(
  intent: string,
  result: { ok: boolean; toolSequence: string[]; error?: string },
): string {
  if (!result.ok) {
    if (result.error?.includes('CORTEX_POLICY_DENY')) {
      return `Request denied by policy: "${intent}". The current permissions do not allow this operation.`;
    }
    if (result.error?.includes('CORTEX_WORKFLOW_TIMEOUT')) {
      return `The operation timed out while processing: "${intent}". The workflow exceeded its time limit.`;
    }
    if (result.error?.includes('CORTEX_CIRCUIT_OPEN')) {
      return `The downstream service is temporarily unavailable. The request "${intent}" has been queued for retry.`;
    }
    return `Failed to execute: "${intent}". ${result.error ?? 'Unknown error occurred.'}`;
  }

  const stepCount = result.toolSequence.length;
  const domains = new Set(result.toolSequence.map((t) => {
    const parts = t.split('.');
    return parts[0] === 'arc' ? parts[1] : parts[0].replace('arccore', '');
  }));

  const domainList = Array.from(domains).filter(Boolean).join(', ');

  if (stepCount === 0) {
    return `Completed: "${intent}". No workflow steps were required.`;
  }

  if (stepCount === 1) {
    return `Completed: "${intent}". Executed 1 operation across ${domainList}.`;
  }

  return `Completed: "${intent}". Executed ${stepCount} operations across ${domainList}. All governance checks passed.`;
}

// ── Command Router ──

export interface CommandRouterDeps {
  db: Database;
  planner: CortexPlanner;
  policy: PolicyEngine;
  workflowRunner: WorkflowRunner;
  workflows: WorkflowStore;
  audit: CortexAuditWriter;
  evidence: CortexEvidenceLinker;
  reporter: ProofPacketReporter;
  chainAnchorer: CortexChainAnchorer;
  executionQueue: ExecutionQueue;
}

export class CommandRouter {
  private readonly db: Database;

  constructor(private readonly deps: CommandRouterDeps) {
    this.db = deps.db;
    this.ensureTable();
  }

  private ensureTable(): void {
    this.db.exec(COMMAND_HISTORY_DDL);
  }

  /**
   * Execute a Cortex command through the full governed pipeline.
   *
   * This is THE entry point for all Cortex operations.
   */
  execute(command: CortexCommand): CommandResult {
    const commandId = `cmd_${randomUUID()}`;
    const traceId = `trc_${randomUUID()}`;
    const source = command.source ?? 'user';
    const mode = command.mode ?? 'sync';

    // 1. Build the policy tuple from command
    const tuple = this.buildTuple(command);

    // Record command
    this.recordCommand(commandId, traceId, command, source, mode);

    // 2. Plan the workflow
    let planResult: PlanResult;
    let workflowSpec: WorkflowSpec | null = null;

    this.updateCommandStatus(commandId, 'planning');

    if (command.workflow_id) {
      // Explicit workflow — load directly, skip planning
      try {
        workflowSpec = this.deps.workflows.load(command.workflow_id);
        planResult = {
          ok: true,
          spec: workflowSpec,
          reasoning: ['Explicit workflow_id provided, skipping planning'],
          tool_sequence: workflowSpec.steps.map((s) => s.tool_id),
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return this.failCommand(commandId, traceId, command.intent, 'WORKFLOW_NOT_FOUND', msg);
      }
    } else if (command.recipe) {
      planResult = this.deps.planner.planFromRecipe(command.recipe, tuple);
    } else if (command.desired_outputs?.length) {
      planResult = this.deps.planner.planFromGoals(command.desired_outputs, tuple);
    } else {
      planResult = this.deps.planner.plan(command.intent, tuple);
    }

    if (!planResult.ok || !planResult.spec) {
      return this.failCommand(
        commandId, traceId, command.intent,
        planResult.error ?? 'PLANNING_FAILED',
        planResult.reasoning.join('; '),
      );
    }

    workflowSpec = planResult.spec;

    // 3. Async mode: queue the job and return immediately
    if (mode === 'async') {
      const job = this.deps.executionQueue.submit({
        workflow_id: workflowSpec.workflow_id,
        tuple,
        payload: command.payload,
        priority_tier: command.priority_tier,
      });

      this.updateCommandStatus(commandId, 'queued', undefined, job.job_id);

      return {
        ok: true,
        summary: `Queued: "${command.intent}". Job ${job.job_id} submitted with ${planResult.tool_sequence.length} planned steps.`,
        trace_id: job.trace_id,
        job_id: job.job_id,
        reasoning: planResult.reasoning,
        tool_sequence: planResult.tool_sequence,
      };
    }

    // 4. Sync mode: execute immediately through the governed pipeline
    this.updateCommandStatus(commandId, 'executing');

    const requestId = `req_${randomUUID()}`;
    const req: CortexRequest = {
      trace_id: traceId,
      request_id: requestId,
      intent_text: command.intent,
      tuple,
    };

    // Open audit trace
    this.deps.audit.openTrace(req);

    // Policy decision
    const decision = this.deps.policy.evaluate(tuple);
    const decisionId = `dec_${randomUUID()}`;
    this.deps.audit.writeDecision(traceId, decisionId, tuple, decision);

    // Declare evidence requirements
    if (decision.obligations.length > 0) {
      this.deps.evidence.declareRequiredEvidence({
        trace_id: traceId,
        decision_id: decisionId,
        obligations: decision.obligations,
      });
    }

    if (decision.effect === 'deny') {
      this.deps.audit.closeTrace(traceId, 'failed');
      return this.failCommand(
        commandId, traceId, command.intent,
        'POLICY_DENIED',
        decision.reason_codes.join(', '),
        decision,
      );
    }

    // Execute workflow
    try {
      const ctx = this.deps.workflowRunner.run(workflowSpec, req, decision, decisionId);

      // Canonical close: proof → compliance → chain anchor
      const proof = this.deps.evidence.generateProofPacket(traceId);
      const compliance = this.deps.reporter.generate(traceId);
      const chain = this.deps.chainAnchorer.appendForTrace(traceId, proof.manifest_sha256, {
        compliance_report_sha256: compliance.report_sha256,
      });

      this.deps.audit.closeTrace(traceId, 'closed');

      const summary = generateSummary(command.intent, {
        ok: true,
        toolSequence: planResult.tool_sequence,
      });

      this.completeCommand(commandId, summary, planResult.tool_sequence);

      return {
        ok: true,
        summary,
        trace_id: traceId,
        reasoning: planResult.reasoning,
        tool_sequence: planResult.tool_sequence,
        decision,
        outputs: ctx,
        proof: {
          proof_sha256: proof.manifest_sha256,
          compliance_sha256: compliance.report_sha256,
          chain_sha256: chain.chain_sha256,
        },
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      this.deps.audit.closeTrace(traceId, 'failed');
      return this.failCommand(
        commandId, traceId, command.intent,
        'EXECUTION_FAILED', errorMsg, decision,
        planResult.tool_sequence,
      );
    }
  }

  // ── Tuple builder ──

  private buildTuple(command: CortexCommand): PolicyTuple {
    // Infer verb from intent if not provided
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
    // If recipe or workflow_id is provided, use a generic verb
    if (command.recipe || command.workflow_id) {
      return command.recipe?.includes('ingest') ? 'asset.ingest.create'
        : command.recipe?.includes('license') ? 'license.request.create'
        : command.recipe?.includes('mint') ? 'mint.request.create'
        : command.recipe?.includes('print') ? 'order.create'
        : command.recipe?.includes('cms') ? 'cms.page.create'
        : 'ops.health.check';
    }

    // Match intent against known patterns
    for (const entry of INTENT_VERB_MAP) {
      if (entry.pattern.test(command.intent)) {
        return entry.verb;
      }
    }

    // Default to health check for unknown intents
    return 'ops.health.check';
  }

  // ── Command history ──

  private recordCommand(
    commandId: string, traceId: string,
    command: CortexCommand, source: CommandSource, mode: CommandMode,
  ): void {
    try {
      this.db.prepare(`
        INSERT INTO cortex_command_history
          (command_id, trace_id, intent, source, mode, subject_id,
           workflow_id, recipe, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
      `).run(
        commandId, traceId, command.intent, source, mode,
        command.subject.principal_id,
        command.workflow_id ?? null,
        command.recipe ?? null,
        new Date().toISOString(),
      );
    } catch {
      // Best-effort — command history is observability, not correctness-critical
    }
  }

  private updateCommandStatus(commandId: string, status: string, error?: string, jobId?: string): void {
    try {
      if (jobId) {
        this.db.prepare(
          'UPDATE cortex_command_history SET status = ?, job_id = ? WHERE command_id = ?',
        ).run(status, jobId, commandId);
      } else if (error) {
        this.db.prepare(
          'UPDATE cortex_command_history SET status = ?, error_message = ? WHERE command_id = ?',
        ).run(status, error, commandId);
      } else {
        this.db.prepare(
          'UPDATE cortex_command_history SET status = ? WHERE command_id = ?',
        ).run(status, commandId);
      }
    } catch {
      // Best-effort
    }
  }

  private completeCommand(commandId: string, summary: string, toolSequence: string[]): void {
    try {
      this.db.prepare(`
        UPDATE cortex_command_history
        SET status = 'completed', summary = ?, tool_sequence_json = ?, completed_at = ?
        WHERE command_id = ?
      `).run(summary, JSON.stringify(toolSequence), new Date().toISOString(), commandId);
    } catch {
      // Best-effort
    }
  }

  private failCommand(
    commandId: string, traceId: string, intent: string,
    errorCode: string, errorMsg: string,
    decision?: PolicyDecision, toolSequence?: string[],
  ): CommandResult {
    const summary = generateSummary(intent, {
      ok: false,
      toolSequence: toolSequence ?? [],
      error: errorMsg,
    });

    this.updateCommandStatus(commandId, 'failed', errorMsg);

    return {
      ok: false,
      summary,
      trace_id: traceId,
      decision,
      error: errorMsg,
      error_code: errorCode,
      tool_sequence: toolSequence,
    };
  }

  // ── Query ──

  /**
   * Get command history for a principal.
   */
  getHistory(principalId: string, limit: number = 50): unknown[] {
    return this.db.prepare(`
      SELECT * FROM cortex_command_history
      WHERE subject_id = ?
      ORDER BY created_at DESC
      LIMIT ?
    `).all(principalId, Math.min(limit, 200));
  }

  /**
   * Get a single command by ID.
   */
  getCommand(commandId: string): unknown {
    return this.db.prepare(
      'SELECT * FROM cortex_command_history WHERE command_id = ?',
    ).get(commandId) ?? null;
  }
}
