import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';
import { createHash, randomUUID } from 'node:crypto';

export type AgentSource = 'hotkey' | 'voice' | 'api';
export type AgentMode = 'listen' | 'draft' | 'execute';
export type AgentRiskTier = 'low' | 'medium' | 'high' | 'critical';
export type AgentPolicyOutcome = 'allow' | 'deny' | 'needs_approval';
export type AgentActionStatus =
  | 'planned'
  | 'blocked'
  | 'pending_approval'
  | 'simulated'
  | 'executed'
  | 'failed';
export type AgentRunStatus =
  | 'planned'
  | 'awaiting_approval'
  | 'executing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface AgentCatalogAction {
  actionId: string;
  category: 'email' | 'system' | 'dev';
  adapter: 'api' | 'shortcut' | 'applescript' | 'ui_automation' | 'local';
  description: string;
  riskTier: AgentRiskTier;
  destructive: boolean;
  requiresApproval: boolean;
  requiresSecondConfirmation: boolean;
  enabled: boolean;
  config: Record<string, unknown>;
}

export interface AgentModeState {
  mode: AgentMode;
  executeExpiresAt: string | null;
  wakeWordEnabled: boolean;
  commandWindowMs: number;
}

export interface SetAgentModeInput {
  mode: AgentMode;
  actorPersonId?: string;
  reason?: string;
  executeForMinutes?: number;
}

export interface CreateAgentRunInput {
  source: AgentSource;
  rawIntent: string;
  parsedIntent?: Record<string, unknown>;
  plan?: Record<string, unknown>;
  riskTier?: AgentRiskTier;
  mode?: AgentMode;
  commandWindowMs?: number;
  actorPersonId?: string;
}

export interface AgentRunSummary {
  runId: string;
  source: AgentSource;
  rawIntent: string;
  status: AgentRunStatus;
  riskTier: AgentRiskTier;
  mode: AgentMode;
  commandWindowMs: number;
  actorPersonId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExecuteAgentActionInput {
  runId: string;
  actionId: string;
  actorPersonId?: string;
  dryRun?: boolean;
  secondConfirmation?: boolean;
  approvalToken?: string;
  input?: Record<string, unknown>;
}

export interface AgentRunDetail {
  run: AgentRunSummary;
  actions: Array<{
    actionRunId: string;
    actionId: string;
    status: AgentActionStatus;
    policyOutcome: AgentPolicyOutcome;
    policyReason: string | null;
    dryRun: boolean;
    input: Record<string, unknown>;
    output: Record<string, unknown>;
    createdAt: string;
    executedAt: string | null;
  }>;
  decisions: Array<{
    decisionId: string;
    actionRunId: string;
    actionId: string;
    outcome: AgentPolicyOutcome;
    reason: string;
    riskTier: AgentRiskTier;
    metadata: Record<string, unknown>;
    createdAt: string;
  }>;
  receipts: Array<{
    receiptId: string;
    actionRunId: string;
    actionId: string;
    status: Exclude<AgentActionStatus, 'planned'>;
    checksumSha256: string;
    input: Record<string, unknown>;
    output: Record<string, unknown>;
    createdAt: string;
  }>;
  confirmations: Array<{
    challengeId: string;
    actionRunId: string | null;
    actionId: string;
    challengeType: 'voice' | 'visual';
    status: 'pending' | 'confirmed' | 'expired' | 'cancelled';
    confirmedBy: string | null;
    createdAt: string;
    confirmedAt: string | null;
  }>;
  auditLog: Array<{
    auditId: string;
    actionRunId: string | null;
    actorPersonId: string | null;
    eventType: string;
    details: Record<string, unknown>;
    createdAt: string;
  }>;
}

export interface ExecuteAgentActionResult {
  run: AgentRunSummary;
  action: {
    actionRunId: string;
    actionId: string;
    status: AgentActionStatus;
    policyOutcome: AgentPolicyOutcome;
    policyReason: string;
    dryRun: boolean;
  };
  decision: {
    decisionId: string;
    outcome: AgentPolicyOutcome;
    reason: string;
  };
  receipt: {
    receiptId: string;
    checksumSha256: string;
    status: Exclude<AgentActionStatus, 'planned'>;
  };
}

type CatalogRow = {
  action_id: string;
  category: 'email' | 'system' | 'dev';
  adapter: 'api' | 'shortcut' | 'applescript' | 'ui_automation' | 'local';
  description: string;
  risk_tier: AgentRiskTier;
  destructive: number;
  requires_approval: number;
  requires_second_confirmation: number;
  enabled: number;
  config_json: string | null;
};

type RunRow = {
  run_id: string;
  source: AgentSource;
  raw_intent: string;
  status: AgentRunStatus;
  risk_tier: AgentRiskTier;
  mode: string;
  command_window_ms: number;
  actor_person_id: string | null;
  created_at: string;
  updated_at: string;
};

type PolicyEvaluation = {
  outcome: AgentPolicyOutcome;
  reason: string;
  metadata: Record<string, unknown>;
};

class CortexRuntimeError extends Error {
  constructor(
    public readonly code:
      | 'RUN_NOT_FOUND'
      | 'ACTION_NOT_FOUND'
      | 'ACTION_DISABLED'
      | 'INVALID_INPUT'
      | 'INVALID_MODE',
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = 'CortexRuntimeError';
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function asMode(value: unknown, fallback: AgentMode): AgentMode {
  if (value === 'listen' || value === 'draft' || value === 'execute') return value;
  return fallback;
}

function pickRiskTier(plan: Record<string, unknown> | undefined, fallback: AgentRiskTier): AgentRiskTier {
  const candidate = plan?.risk_tier;
  if (candidate === 'low' || candidate === 'medium' || candidate === 'high' || candidate === 'critical') {
    return candidate;
  }
  return fallback;
}

function parseConfirmationFlags(payload: Record<string, unknown>): { voice: boolean; visual: boolean } {
  const nested = payload.confirmations;
  const nestedRecord =
    typeof nested === 'object' && nested !== null ? (nested as Record<string, unknown>) : undefined;
  const voice = payload.confirm_voice === true || nestedRecord?.voice === true;
  const visual = payload.confirm_visual === true || nestedRecord?.visual === true;
  return { voice, visual };
}

export class CortexRuntimeService {
  constructor(
    private readonly db: Database,
    private readonly logger: FastifyBaseLogger,
  ) {}

  listCatalog(options: { category?: string; includeDisabled?: boolean } = {}): AgentCatalogAction[] {
    const includeDisabled = options.includeDisabled === true;
    const filters: string[] = [];
    const params: unknown[] = [];
    if (options.category) {
      filters.push('category = ?');
      params.push(options.category);
    }
    if (!includeDisabled) {
      filters.push('enabled = 1');
    }
    const whereClause = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';
    const rows = this.db
      .prepare(
        `SELECT
          action_id, category, adapter, description, risk_tier, destructive,
          requires_approval, requires_second_confirmation, enabled, config_json
         FROM agent_command_catalog
         ${whereClause}
         ORDER BY category ASC, action_id ASC`,
      )
      .all(...params) as CatalogRow[];
    return rows.map((row) => this.mapCatalogRow(row));
  }

  getModeState(actorPersonId?: string): AgentModeState {
    const mode = this.getEffectiveMode(actorPersonId);
    const executeExpiresAt = this.getScopedPreferenceValue<string | null>('execute_mode_expires_at', actorPersonId);
    const wakeWordEnabled = this.getBooleanPreference('wake_word_enabled', actorPersonId, true);
    const commandWindowMs = this.getNumberPreference('wake_word_command_window_ms', actorPersonId, 10_000);
    return {
      mode,
      executeExpiresAt: executeExpiresAt ?? null,
      wakeWordEnabled,
      commandWindowMs,
    };
  }

  setMode(input: SetAgentModeInput): AgentModeState {
    const nextMode = asMode(input.mode, 'draft');
    if (nextMode !== input.mode) {
      throw new CortexRuntimeError('INVALID_MODE', 'mode must be one of listen|draft|execute', 400);
    }
    const actorPersonId = input.actorPersonId;
    const previousMode = this.getEffectiveMode(actorPersonId);
    const now = nowIso();

    let executeExpiresAt: string | null = null;
    if (nextMode === 'execute') {
      const defaultMinutes = this.getNumberPreference('execute_mode_timeout_minutes', actorPersonId, 10);
      const requestedMinutes = Math.max(1, Math.min(input.executeForMinutes ?? defaultMinutes, 120));
      executeExpiresAt = new Date(Date.now() + requestedMinutes * 60_000).toISOString();
    }

    this.setScopedPreferenceValue('agent_mode', nextMode, actorPersonId);
    this.setScopedPreferenceValue('execute_mode_expires_at', executeExpiresAt, actorPersonId);
    this.writeModeTransition({
      actorPersonId: actorPersonId ?? null,
      previousMode,
      nextMode,
      reason: input.reason ?? 'manual',
      executeExpiresAt,
      createdAt: now,
    });

    this.writeAuditEvent({
      runId: null,
      actorPersonId: actorPersonId ?? null,
      eventType: 'mode.changed',
      details: { previous_mode: previousMode, next_mode: nextMode, execute_expires_at: executeExpiresAt },
    });

    return this.getModeState(actorPersonId);
  }

  createRun(input: CreateAgentRunInput): AgentRunSummary {
    const rawIntent = input.rawIntent?.trim();
    if (!rawIntent) {
      throw new CortexRuntimeError('INVALID_INPUT', 'rawIntent is required', 400);
    }

    const actorPersonId = input.actorPersonId;
    const modeState = this.getModeState(actorPersonId);
    const runMode = input.mode ? asMode(input.mode, modeState.mode) : modeState.mode;
    const commandWindowMs =
      input.commandWindowMs ??
      (input.source === 'voice' ? modeState.commandWindowMs : this.getNumberPreference('wake_word_command_window_ms', actorPersonId, 10_000));

    const runId = `run_${randomUUID().slice(0, 12)}`;
    const createdAt = nowIso();
    const riskTier = pickRiskTier(input.plan, input.riskTier ?? 'low');

    this.db
      .prepare(
        `INSERT INTO agent_runs (
          run_id, source, raw_intent, parsed_intent_json, plan_json, status,
          risk_tier, mode, command_window_ms, actor_person_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        runId,
        input.source,
        rawIntent,
        input.parsedIntent ? JSON.stringify(input.parsedIntent) : null,
        input.plan ? JSON.stringify(input.plan) : null,
        'planned',
        riskTier,
        runMode,
        commandWindowMs,
        actorPersonId ?? null,
        createdAt,
        createdAt,
      );

    this.writeAuditEvent({
      runId,
      actorPersonId: actorPersonId ?? null,
      eventType: 'run.created',
      details: {
        source: input.source,
        mode: runMode,
        risk_tier: riskTier,
        command_window_ms: commandWindowMs,
      },
    });

    return this.getRunOrThrow(runId);
  }

  listRuns(limit = 20, offset = 0): AgentRunSummary[] {
    const safeLimit = Math.max(1, Math.min(limit, 200));
    const safeOffset = Math.max(0, offset);
    const rows = this.db
      .prepare(
        `SELECT
          run_id, source, raw_intent, status, risk_tier, mode, command_window_ms,
          actor_person_id, created_at, updated_at
         FROM agent_runs
         ORDER BY created_at DESC
         LIMIT ? OFFSET ?`,
      )
      .all(safeLimit, safeOffset) as RunRow[];
    return rows.map((row) => this.mapRunRow(row));
  }

  getRunDetail(runId: string): AgentRunDetail | null {
    const runRow = this.db
      .prepare(
        `SELECT
          run_id, source, raw_intent, status, risk_tier, mode, command_window_ms,
          actor_person_id, created_at, updated_at
         FROM agent_runs
         WHERE run_id = ?`,
      )
      .get(runId) as RunRow | undefined;
    if (!runRow) return null;

    const actions = this.db
      .prepare(
        `SELECT
          action_run_id, action_id, status, policy_outcome, policy_reason, dry_run,
          input_json, output_json, created_at, executed_at
         FROM agent_actions
         WHERE run_id = ?
         ORDER BY created_at ASC`,
      )
      .all(runId) as Array<{
      action_run_id: string;
      action_id: string;
      status: AgentActionStatus;
      policy_outcome: AgentPolicyOutcome;
      policy_reason: string | null;
      dry_run: number;
      input_json: string | null;
      output_json: string | null;
      created_at: string;
      executed_at: string | null;
    }>;

    const decisions = this.db
      .prepare(
        `SELECT
          decision_id, action_run_id, action_id, outcome, reason, risk_tier, metadata_json, created_at
         FROM agent_policy_decisions
         WHERE run_id = ?
         ORDER BY created_at ASC`,
      )
      .all(runId) as Array<{
      decision_id: string;
      action_run_id: string;
      action_id: string;
      outcome: AgentPolicyOutcome;
      reason: string;
      risk_tier: AgentRiskTier;
      metadata_json: string | null;
      created_at: string;
    }>;

    const receipts = this.db
      .prepare(
        `SELECT
          receipt_id, action_run_id, action_id, status, checksum_sha256,
          input_json, output_json, created_at
         FROM agent_receipts
         WHERE run_id = ?
         ORDER BY created_at ASC`,
      )
      .all(runId) as Array<{
      receipt_id: string;
      action_run_id: string;
      action_id: string;
      status: Exclude<AgentActionStatus, 'planned'>;
      checksum_sha256: string;
      input_json: string | null;
      output_json: string | null;
      created_at: string;
    }>;

    const confirmations = this.db
      .prepare(
        `SELECT
          challenge_id, action_run_id, action_id, challenge_type, status,
          confirmed_by, created_at, confirmed_at
         FROM agent_confirmation_challenges
         WHERE run_id = ?
         ORDER BY created_at ASC`,
      )
      .all(runId) as Array<{
      challenge_id: string;
      action_run_id: string | null;
      action_id: string;
      challenge_type: 'voice' | 'visual';
      status: 'pending' | 'confirmed' | 'expired' | 'cancelled';
      confirmed_by: string | null;
      created_at: string;
      confirmed_at: string | null;
    }>;

    const auditLog = this.db
      .prepare(
        `SELECT
          audit_id, action_run_id, actor_person_id, event_type, details_json, created_at
         FROM agent_audit_log
         WHERE run_id = ?
         ORDER BY created_at ASC`,
      )
      .all(runId) as Array<{
      audit_id: string;
      action_run_id: string | null;
      actor_person_id: string | null;
      event_type: string;
      details_json: string | null;
      created_at: string;
    }>;

    return {
      run: this.mapRunRow(runRow),
      actions: actions.map((row) => ({
        actionRunId: row.action_run_id,
        actionId: row.action_id,
        status: row.status,
        policyOutcome: row.policy_outcome,
        policyReason: row.policy_reason,
        dryRun: row.dry_run === 1,
        input: safeJsonParse(row.input_json, {}),
        output: safeJsonParse(row.output_json, {}),
        createdAt: row.created_at,
        executedAt: row.executed_at,
      })),
      decisions: decisions.map((row) => ({
        decisionId: row.decision_id,
        actionRunId: row.action_run_id,
        actionId: row.action_id,
        outcome: row.outcome,
        reason: row.reason,
        riskTier: row.risk_tier,
        metadata: safeJsonParse(row.metadata_json, {}),
        createdAt: row.created_at,
      })),
      receipts: receipts.map((row) => ({
        receiptId: row.receipt_id,
        actionRunId: row.action_run_id,
        actionId: row.action_id,
        status: row.status,
        checksumSha256: row.checksum_sha256,
        input: safeJsonParse(row.input_json, {}),
        output: safeJsonParse(row.output_json, {}),
        createdAt: row.created_at,
      })),
      confirmations: confirmations.map((row) => ({
        challengeId: row.challenge_id,
        actionRunId: row.action_run_id,
        actionId: row.action_id,
        challengeType: row.challenge_type,
        status: row.status,
        confirmedBy: row.confirmed_by,
        createdAt: row.created_at,
        confirmedAt: row.confirmed_at,
      })),
      auditLog: auditLog.map((row) => ({
        auditId: row.audit_id,
        actionRunId: row.action_run_id,
        actorPersonId: row.actor_person_id,
        eventType: row.event_type,
        details: safeJsonParse(row.details_json, {}),
        createdAt: row.created_at,
      })),
    };
  }

  executeAction(input: ExecuteAgentActionInput): ExecuteAgentActionResult {
    const actionId = input.actionId?.trim();
    if (!actionId) {
      throw new CortexRuntimeError('INVALID_INPUT', 'actionId is required', 400);
    }

    const run = this.getRunOrThrow(input.runId);
    const actorPersonId = input.actorPersonId ?? run.actorPersonId ?? undefined;
    const mode = this.getEffectiveMode(actorPersonId);
    const actionRow = this.db
      .prepare(
        `SELECT
          action_id, category, adapter, description, risk_tier, destructive,
          requires_approval, requires_second_confirmation, enabled, config_json
         FROM agent_command_catalog
         WHERE action_id = ?`,
      )
      .get(actionId) as CatalogRow | undefined;

    if (!actionRow) {
      throw new CortexRuntimeError('ACTION_NOT_FOUND', `Unknown action: ${actionId}`, 404);
    }

    const action = this.mapCatalogRow(actionRow);
    if (!action.enabled) {
      throw new CortexRuntimeError('ACTION_DISABLED', `Action is disabled: ${actionId}`, 409);
    }

    const now = nowIso();
    const actionRunId = `act_${randomUUID().slice(0, 12)}`;
    const decisionId = `dec_${randomUUID().slice(0, 12)}`;
    const receiptId = `rcpt_${randomUUID().slice(0, 12)}`;
    const dryRun = input.dryRun !== false;
    const normalizedInput = input.input ?? {};
    const policy = this.evaluatePolicy({
      action,
      mode,
      input: normalizedInput,
      actorPersonId,
      approvalToken: input.approvalToken,
      secondConfirmation: input.secondConfirmation === true,
    });

    let status: Exclude<AgentActionStatus, 'planned'> = 'blocked';
    let outputPayload: Record<string, unknown> = {};
    let runStatus: AgentRunStatus = 'failed';

    if (policy.outcome === 'needs_approval') {
      status = 'pending_approval';
      runStatus = 'awaiting_approval';
      outputPayload = { queued_for_approval: true };
    } else if (policy.outcome === 'allow') {
      try {
        outputPayload = this.executeDeterministicAction(action, normalizedInput, dryRun, actorPersonId);
        status = dryRun ? 'simulated' : 'executed';
        runStatus = 'completed';
      } catch (error: any) {
        status = 'failed';
        runStatus = 'failed';
        outputPayload = {
          error: 'EXECUTION_FAILED',
          reason: error?.message ?? 'Execution failed',
        };
      }
    }

    const checksumPayload = JSON.stringify({
      run_id: run.runId,
      action_run_id: actionRunId,
      action_id: action.actionId,
      status,
      policy_outcome: policy.outcome,
      input: normalizedInput,
      output: outputPayload,
      created_at: now,
    });
    const checksumSha256 = createHash('sha256').update(checksumPayload).digest('hex');

    const executeTxn = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO agent_actions (
            action_run_id, run_id, action_id, status, policy_outcome, policy_reason,
            dry_run, input_json, output_json, created_at, executed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          actionRunId,
          run.runId,
          action.actionId,
          status,
          policy.outcome,
          policy.reason,
          dryRun ? 1 : 0,
          JSON.stringify(normalizedInput),
          JSON.stringify(outputPayload),
          now,
          status === 'pending_approval' ? null : now,
        );

      this.db
        .prepare(
          `INSERT INTO agent_policy_decisions (
            decision_id, run_id, action_run_id, action_id, outcome, reason,
            risk_tier, metadata_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          decisionId,
          run.runId,
          actionRunId,
          action.actionId,
          policy.outcome,
          policy.reason,
          action.riskTier,
          JSON.stringify(policy.metadata),
          now,
        );

      if (action.actionId === 'gmail.send_draft') {
        const confirmations = parseConfirmationFlags(normalizedInput);
        this.persistConfirmationChallenges({
          runId: run.runId,
          actionRunId,
          actionId: action.actionId,
          actorPersonId: actorPersonId ?? null,
          voiceConfirmed: confirmations.voice,
          visualConfirmed: confirmations.visual,
          createdAt: now,
        });
      }

      this.db
        .prepare(
          `INSERT INTO agent_receipts (
            receipt_id, run_id, action_run_id, action_id, status, input_json,
            output_json, checksum_sha256, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          receiptId,
          run.runId,
          actionRunId,
          action.actionId,
          status,
          JSON.stringify(normalizedInput),
          JSON.stringify(outputPayload),
          checksumSha256,
          now,
        );

      this.db.prepare('UPDATE agent_runs SET status = ?, updated_at = ? WHERE run_id = ?').run(runStatus, now, run.runId);
      if (!dryRun && action.actionId === 'safety.lockdown') {
        this.persistModeChange({
          actorPersonId: actorPersonId ?? null,
          nextMode: 'listen',
          reason: 'safety.lockdown',
          executeExpiresAt: null,
          createdAt: now,
        });
      }

      this.writeAuditEvent({
        runId: run.runId,
        actionRunId,
        actorPersonId: actorPersonId ?? run.actorPersonId,
        eventType: 'action.processed',
        details: {
          mode,
          action_id: action.actionId,
          status,
          policy_outcome: policy.outcome,
          dry_run: dryRun,
          receipt_id: receiptId,
        },
      });
    });
    executeTxn();

    const updatedRun = this.getRunOrThrow(run.runId);
    return {
      run: updatedRun,
      action: {
        actionRunId,
        actionId: action.actionId,
        status,
        policyOutcome: policy.outcome,
        policyReason: policy.reason,
        dryRun,
      },
      decision: {
        decisionId,
        outcome: policy.outcome,
        reason: policy.reason,
      },
      receipt: {
        receiptId,
        checksumSha256,
        status,
      },
    };
  }

  isCortexRuntimeError(error: unknown): error is CortexRuntimeError {
    return error instanceof CortexRuntimeError;
  }

  private getRunOrThrow(runId: string): AgentRunSummary {
    const row = this.db
      .prepare(
        `SELECT
          run_id, source, raw_intent, status, risk_tier, mode, command_window_ms,
          actor_person_id, created_at, updated_at
         FROM agent_runs
         WHERE run_id = ?`,
      )
      .get(runId) as RunRow | undefined;
    if (!row) {
      throw new CortexRuntimeError('RUN_NOT_FOUND', `Unknown run: ${runId}`, 404);
    }
    return this.mapRunRow(row);
  }

  private mapCatalogRow(row: CatalogRow): AgentCatalogAction {
    return {
      actionId: row.action_id,
      category: row.category,
      adapter: row.adapter,
      description: row.description,
      riskTier: row.risk_tier,
      destructive: row.destructive === 1,
      requiresApproval: row.requires_approval === 1,
      requiresSecondConfirmation: row.requires_second_confirmation === 1,
      enabled: row.enabled === 1,
      config: safeJsonParse(row.config_json, {}),
    };
  }

  private mapRunRow(row: RunRow): AgentRunSummary {
    const mode = asMode(row.mode, 'draft');
    const commandWindowMs =
      typeof row.command_window_ms === 'number' && Number.isFinite(row.command_window_ms)
        ? row.command_window_ms
        : 10_000;
    return {
      runId: row.run_id,
      source: row.source,
      rawIntent: row.raw_intent,
      status: row.status,
      riskTier: row.risk_tier,
      mode,
      commandWindowMs,
      actorPersonId: row.actor_person_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private evaluatePolicy(input: {
    action: AgentCatalogAction;
    mode: AgentMode;
    input: Record<string, unknown>;
    actorPersonId?: string;
    approvalToken?: string;
    secondConfirmation: boolean;
  }): PolicyEvaluation {
    const { action, mode, input: payload, actorPersonId, approvalToken, secondConfirmation } = input;
    const dualSendConfirmRequired = this.getBooleanPreference('require_dual_confirmation_send', actorPersonId, true);
    const confirmations = parseConfirmationFlags(payload);
    const dualConfirmed = confirmations.voice && confirmations.visual;
    const isTierTwo = action.riskTier === 'high' || action.riskTier === 'critical';

    if (action.destructive) {
      return {
        outcome: 'deny',
        reason: 'DESTRUCTIVE_ACTIONS_DISABLED_V0_1',
        metadata: { action_id: action.actionId },
      };
    }

    if (action.adapter === 'ui_automation') {
      const uiAutomationAllowed = this.getBooleanPreference('allow_ui_automation_beta', actorPersonId, false);
      if (!uiAutomationAllowed) {
        return {
          outcome: 'deny',
          reason: 'UI_AUTOMATION_DISABLED_ON_BETA_OS',
          metadata: { adapter: action.adapter },
        };
      }
    }

    if (mode === 'listen' && !action.actionId.startsWith('safety.')) {
      return {
        outcome: 'deny',
        reason: 'EXECUTION_DISABLED_IN_LISTEN_MODE',
        metadata: { required_mode: 'draft_or_execute' },
      };
    }

    if (mode === 'draft' && isTierTwo) {
      return {
        outcome: 'needs_approval',
        reason: 'EXECUTE_MODE_REQUIRED',
        metadata: { required_mode: 'execute', current_mode: mode },
      };
    }

    if (action.actionId === 'gmail.send_draft' && dualSendConfirmRequired) {
      const missing: Array<'voice' | 'visual'> = [];
      if (!confirmations.voice) missing.push('voice');
      if (!confirmations.visual) missing.push('visual');
      if (missing.length > 0) {
        return {
          outcome: 'needs_approval',
          reason: 'DUAL_CONFIRMATION_REQUIRED',
          metadata: {
            missing_confirmations: missing,
            confirmations,
          },
        };
      }
    }

    if (action.requiresSecondConfirmation && !secondConfirmation && !(action.actionId === 'gmail.send_draft' && dualConfirmed)) {
      return {
        outcome: 'needs_approval',
        reason: 'SECOND_CONFIRMATION_REQUIRED',
        metadata: { action_id: action.actionId },
      };
    }

    if (action.requiresApproval && !approvalToken) {
      return {
        outcome: 'needs_approval',
        reason: 'APPROVAL_TOKEN_REQUIRED',
        metadata: { action_id: action.actionId },
      };
    }

    return {
      outcome: 'allow',
      reason: 'POLICY_ALLOW',
      metadata: {
        mode,
        approval_token_present: typeof approvalToken === 'string' && approvalToken.length > 0,
      },
    };
  }

  private executeDeterministicAction(
    action: AgentCatalogAction,
    input: Record<string, unknown>,
    dryRun: boolean,
    actorPersonId?: string,
  ): Record<string, unknown> {
    if (dryRun) {
      return {
        simulated: true,
        action_id: action.actionId,
        adapter: action.adapter,
      };
    }

    switch (action.actionId) {
      case 'gmail.list_unread':
        return { provider: 'gmail', threads: [], query: input.query ?? null };
      case 'gmail.get_thread':
      case 'gmail.summarize_thread': {
        const threadId = typeof input.thread_id === 'string' ? input.thread_id.trim() : '';
        if (!threadId) throw new Error('thread_id is required');
        return { provider: 'gmail', thread_id: threadId, fetched: true };
      }
      case 'gmail.create_draft_reply':
      case 'mail.create_draft_reply':
        return {
          drafted: true,
          draft_id: `draft_${randomUUID().slice(0, 10)}`,
          provider: action.actionId.startsWith('gmail.') ? 'gmail' : 'mail',
        };
      case 'gmail.update_draft': {
        const draftId = typeof input.draft_id === 'string' ? input.draft_id.trim() : '';
        if (!draftId) throw new Error('draft_id is required');
        return { updated: true, draft_id: draftId };
      }
      case 'gmail.apply_label':
      case 'gmail.archive':
      case 'mail.move_message':
      case 'mail.flag_message':
      case 'mail.mark_read':
        return { applied: true };
      case 'gmail.send_draft': {
        const draftId = typeof input.draft_id === 'string' ? input.draft_id.trim() : '';
        if (!draftId) throw new Error('draft_id is required');
        return { sent: true, draft_id: draftId, message_id: `msg_${randomUUID().slice(0, 10)}` };
      }
      case 'mail.get_selected_message':
        return { provider: 'mail', selected: null };
      case 'mail.get_inbox_messages':
        return { provider: 'mail', messages: [], limit: input.limit ?? 20 };
      case 'sys.open_app': {
        const appName = typeof input.app_name === 'string' ? input.app_name.trim() : '';
        if (!appName) throw new Error('app_name is required');
        return { opened: true, app_name: appName };
      }
      case 'sys.run_shortcut': {
        const shortcutName = typeof input.shortcut_name === 'string' ? input.shortcut_name.trim() : '';
        if (!shortcutName) throw new Error('shortcut_name is required');
        return { queued: true, shortcut_name: shortcutName };
      }
      case 'sys.get_frontmost_app':
        return { app_name: 'unknown' };
      case 'sys.get_clipboard_text':
        return { text: '' };
      case 'sys.notify':
        return { notified: true };
      case 'safety.require_confirmation': {
        const options = Array.isArray(input.options) ? input.options : [];
        return {
          challenge_id: `confirm_${randomUUID().slice(0, 10)}`,
          prompt: typeof input.prompt === 'string' ? input.prompt : '',
          options_count: options.length,
        };
      }
      case 'safety.lockdown':
        this.persistModeChange({
          actorPersonId: actorPersonId ?? null,
          nextMode: 'listen',
          reason: 'safety.lockdown',
          executeExpiresAt: null,
          createdAt: nowIso(),
        });
        return { mode: 'listen', locked_down: true };
      default:
        return { queued: true, action_id: action.actionId };
    }
  }

  private getEffectiveMode(actorPersonId?: string): AgentMode {
    const configuredMode = asMode(this.getScopedPreferenceValue<string>('agent_mode', actorPersonId) ?? 'draft', 'draft');
    if (configuredMode !== 'execute') {
      return configuredMode;
    }

    const expiresAtRaw = this.getScopedPreferenceValue<string | null>('execute_mode_expires_at', actorPersonId);
    if (!expiresAtRaw) {
      return configuredMode;
    }
    const expiryMs = Date.parse(expiresAtRaw);
    if (Number.isFinite(expiryMs) && Date.now() < expiryMs) {
      return configuredMode;
    }

    const now = nowIso();
    this.persistModeChange({
      actorPersonId: actorPersonId ?? null,
      nextMode: 'draft',
      reason: 'execute_timeout',
      executeExpiresAt: null,
      createdAt: now,
    });
    return 'draft';
  }

  private persistModeChange(input: {
    actorPersonId: string | null;
    nextMode: AgentMode;
    reason: string;
    executeExpiresAt: string | null;
    createdAt: string;
  }): void {
    const previousMode = asMode(this.getScopedPreferenceValue<string>('agent_mode', input.actorPersonId ?? undefined) ?? 'draft', 'draft');
    this.setScopedPreferenceValue('agent_mode', input.nextMode, input.actorPersonId ?? undefined);
    this.setScopedPreferenceValue(
      'execute_mode_expires_at',
      input.executeExpiresAt,
      input.actorPersonId ?? undefined,
    );
    this.writeModeTransition({
      actorPersonId: input.actorPersonId,
      previousMode,
      nextMode: input.nextMode,
      reason: input.reason,
      executeExpiresAt: input.executeExpiresAt,
      createdAt: input.createdAt,
    });
  }

  private writeModeTransition(input: {
    actorPersonId: string | null;
    previousMode: AgentMode;
    nextMode: AgentMode;
    reason: string;
    executeExpiresAt: string | null;
    createdAt: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO agent_mode_transitions (
          transition_id, actor_person_id, previous_mode, next_mode, reason, execute_expires_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        `mtrx_${randomUUID().slice(0, 12)}`,
        input.actorPersonId,
        input.previousMode,
        input.nextMode,
        input.reason,
        input.executeExpiresAt,
        input.createdAt,
      );
  }

  private persistConfirmationChallenges(input: {
    runId: string;
    actionRunId: string;
    actionId: string;
    actorPersonId: string | null;
    voiceConfirmed: boolean;
    visualConfirmed: boolean;
    createdAt: string;
  }): void {
    const write = this.db.prepare(
      `INSERT INTO agent_confirmation_challenges (
        challenge_id, run_id, action_run_id, action_id, challenge_type, status, confirmed_by, created_at, confirmed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    write.run(
      `chlg_${randomUUID().slice(0, 12)}`,
      input.runId,
      input.actionRunId,
      input.actionId,
      'voice',
      input.voiceConfirmed ? 'confirmed' : 'pending',
      input.voiceConfirmed ? input.actorPersonId : null,
      input.createdAt,
      input.voiceConfirmed ? input.createdAt : null,
    );
    write.run(
      `chlg_${randomUUID().slice(0, 12)}`,
      input.runId,
      input.actionRunId,
      input.actionId,
      'visual',
      input.visualConfirmed ? 'confirmed' : 'pending',
      input.visualConfirmed ? input.actorPersonId : null,
      input.createdAt,
      input.visualConfirmed ? input.createdAt : null,
    );
  }

  private getScopedPreferenceValue<T>(key: string, actorPersonId?: string): T | null {
    const scope = actorPersonId ? 'actor' : 'global';
    const scopeId = actorPersonId ?? '';
    const actorScoped = this.db
      .prepare(
        `SELECT value_json
         FROM agent_preferences
         WHERE scope = ? AND scope_id = ? AND key = ?`,
      )
      .get(scope, scopeId, key) as { value_json: string } | undefined;
    if (actorScoped) {
      const parsed = safeJsonParse<{ value?: T }>(actorScoped.value_json, {});
      return parsed.value ?? null;
    }

    const globalScoped = this.db
      .prepare(
        `SELECT value_json
         FROM agent_preferences
         WHERE scope = 'global' AND scope_id = '' AND key = ?`,
      )
      .get(key) as { value_json: string } | undefined;
    if (!globalScoped) return null;
    const parsed = safeJsonParse<{ value?: T }>(globalScoped.value_json, {});
    return parsed.value ?? null;
  }

  private setScopedPreferenceValue(key: string, value: unknown, actorPersonId?: string): void {
    const scope = actorPersonId ? 'actor' : 'global';
    const scopeId = actorPersonId ?? '';
    const existing = this.db
      .prepare(
        `SELECT preference_id
         FROM agent_preferences
         WHERE scope = ? AND scope_id = ? AND key = ?`,
      )
      .get(scope, scopeId, key) as { preference_id: string } | undefined;

    if (existing) {
      this.db
        .prepare('UPDATE agent_preferences SET value_json = ?, updated_at = ? WHERE preference_id = ?')
        .run(JSON.stringify({ value }), nowIso(), existing.preference_id);
      return;
    }

    this.db
      .prepare(
        `INSERT INTO agent_preferences (
          preference_id, scope, scope_id, key, value_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(`pref_${randomUUID().slice(0, 12)}`, scope, scopeId, key, JSON.stringify({ value }), nowIso());
  }

  private getBooleanPreference(key: string, actorPersonId: string | undefined, fallback: boolean): boolean {
    const value = this.getScopedPreferenceValue<unknown>(key, actorPersonId);
    if (typeof value === 'boolean') return value;
    return fallback;
  }

  private getNumberPreference(key: string, actorPersonId: string | undefined, fallback: number): number {
    const value = this.getScopedPreferenceValue<unknown>(key, actorPersonId);
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    return fallback;
  }

  private writeAuditEvent(input: {
    runId: string | null;
    actionRunId?: string;
    actorPersonId: string | null;
    eventType: string;
    details: Record<string, unknown>;
  }): void {
    this.db
      .prepare(
        `INSERT INTO agent_audit_log (
          audit_id, run_id, action_run_id, actor_person_id, event_type, details_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        `jaud_${randomUUID().slice(0, 12)}`,
        input.runId,
        input.actionRunId ?? null,
        input.actorPersonId,
        input.eventType,
        JSON.stringify(input.details),
        nowIso(),
      );

    this.logger.info(
      {
        run_id: input.runId,
        action_run_id: input.actionRunId ?? null,
        actor_person_id: input.actorPersonId,
        event_type: input.eventType,
      },
      'Cortex runtime audit event',
    );
  }
}
