import { randomUUID } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import { ActionRouter } from './ActionRouter.js';
import { PolicyEngine } from './PolicyEngine.js';
import { ReceiptService } from './ReceiptService.js';
import { ModeService } from './ModeService.js';
import type { IntentContext, IntentSpec } from '../domain/intent.js';
import type { CortexMode } from '../domain/policy.js';
import type { PlanSpec, PlanStep } from '../domain/plan.js';
import type { CortexActionStatus, CortexRunRow } from '../storage/cortexRepo.js';
import { CortexRepo } from '../storage/cortexRepo.js';
import { GmailAdapter } from '../adapters/gmail/GmailAdapter.js';
import { MailAdapter } from '../adapters/appleMail/MailAdapter.js';
import { ShortcutsRunner } from '../adapters/shortcuts/ShortcutsRunner.js';
import { LLMService } from '../adapters/llm/LLMService.js';
import { WakeWordDaemon } from '../adapters/wakeword/WakeWordDaemon.js';
import { DraftComposer } from './DraftComposer.js';
import type { EfosActionAdapter } from './efos/EfosActionAdapter.js';
import { RegimeService, DEFAULT_LAMBDA_EV } from './regimeService.js';
import { CheckpointService } from './checkpointService.js';

export interface RunCommandInput {
  text: string;
  source?: 'api' | 'voice' | 'wakeword';
  providerHint?: 'gmail' | 'apple_mail' | 'auto';
  context?: IntentContext;
  dryRun?: boolean;
  voiceConfirmed?: boolean;
  visualConfirmed?: boolean;
  uiConfirmed?: boolean;
  bulkCount?: number;
}

export interface EmailDraftInput {
  provider: 'gmail' | 'mail';
  threadId?: string;
  messageId?: string;
  subject?: string;
  body: string;
  toneProfile?: string;
  constraints?: Record<string, unknown>;
  dryRun?: boolean;
}

function providerForAction(actionId: string): 'gmail' | 'mail' | 'system' | 'efos' | 'unknown' {
  if (actionId.startsWith('gmail.')) return 'gmail';
  if (actionId.startsWith('mail.')) return 'mail';
  if (actionId.startsWith('sys.') || actionId.startsWith('mode.')) return 'system';
  if (actionId.startsWith('efos.')) return 'efos';
  return 'unknown';
}

export class CortexOrchestrator {
  constructor(
    private readonly repo: CortexRepo,
    private readonly modeService: ModeService,
    private readonly actionRouter: ActionRouter,
    private readonly policyEngine: PolicyEngine,
    private readonly receiptService: ReceiptService,
    private readonly gmailAdapter: GmailAdapter,
    private readonly mailAdapter: MailAdapter,
    private readonly shortcutsRunner: ShortcutsRunner,
    private readonly llmService: LLMService,
    private readonly wakeWordDaemon: WakeWordDaemon,
    private readonly draftComposer: DraftComposer,
    private readonly logger: FastifyBaseLogger,
    private readonly regimeService: RegimeService,
    private readonly checkpointService: CheckpointService,
    private readonly efosAdapter?: EfosActionAdapter,
  ) {}

  getStatus(): {
    mode: ReturnType<ModeService['getState']>;
    lastRun: ReturnType<CortexRepo['getLastRun']>;
    health: {
      gmail_oauth_configured: boolean;
      gmail_oauth_missing: string[];
      shortcuts_enabled: boolean;
      shortcuts_required: string[];
      wakeword_running: boolean;
    };
  } {
    const gmailStatus = this.gmailAdapter.getConfigStatus();
    return {
      mode: this.modeService.getState(),
      lastRun: this.repo.getLastRun(),
      health: {
        gmail_oauth_configured: gmailStatus.configured,
        gmail_oauth_missing: gmailStatus.missing,
        shortcuts_enabled: process.env.CORTEX_SHORTCUTS_ENABLED === 'true',
        shortcuts_required: this.shortcutsRunner.listRequiredShortcuts(),
        wakeword_running: this.wakeWordDaemon.isRunning(),
      },
    };
  }

  getWakeWordStatus(): ReturnType<WakeWordDaemon['getStatus']> {
    return this.wakeWordDaemon.getStatus();
  }

  startWakeWord(): ReturnType<WakeWordDaemon['getStatus']> {
    this.wakeWordDaemon.start();
    this.repo.setPreference('wake_word_enabled', true);
    return this.wakeWordDaemon.getStatus();
  }

  stopWakeWord(): ReturnType<WakeWordDaemon['getStatus']> {
    this.wakeWordDaemon.stop();
    this.repo.setPreference('wake_word_enabled', false);
    return this.wakeWordDaemon.getStatus();
  }

  triggerWakeWord(input?: { text?: string; commandWindowSeconds?: number }): { queued: boolean } {
    this.wakeWordDaemon.simulateWake(input?.commandWindowSeconds ?? 10, input?.text);
    return { queued: this.wakeWordDaemon.isRunning() };
  }

  async ingestWakeTranscript(text: string): Promise<void> {
    const normalized = text.trim();
    if (!normalized) return;
    await this.runTextCommand({
      text: normalized,
      source: 'wakeword',
      providerHint: 'auto',
      dryRun: false,
      context: {
        timestampIso: new Date().toISOString(),
      },
    });
  }

  setMode(mode: CortexMode, ttlMinutes?: number): ReturnType<ModeService['getState']> {
    const result = this.modeService.setMode(mode, ttlMinutes);
    try {
      this.checkpointService.createCheckpoint(
        'system',
        'mode.set',
        'mode.set',
        'lightweight',
        { mode, ttlMinutes, timestamp: new Date().toISOString() },
      );
    } catch {
      // non-fatal: checkpoint failure must not break mode switching
    }
    return result;
  }

  getRunDetail(runId: string): ReturnType<CortexRepo['getRunDetail']> {
    return this.repo.getRunDetail(runId);
  }

  async listEmailQueue(options?: {
    limit?: number;
    provider?: 'gmail' | 'mail';
    refresh?: boolean;
  }): Promise<Array<Record<string, unknown>>> {
    const limit = options?.limit ?? 50;
    if (options?.refresh) {
      await this.refreshEmailQueue(limit, options.provider);
    }
    return this.repo.listEmailQueue(limit, options?.provider);
  }

  listDrafts(options?: { limit?: number; provider?: 'gmail' | 'mail' }) {
    return this.repo.listDrafts(options?.limit ?? 100, options?.provider);
  }

  async createEmailDraft(input: EmailDraftInput): Promise<{
    runId: string;
    run: CortexRunRow | null;
    result: ReturnType<CortexRepo['getRunDetail']>;
  }> {
    const intent: IntentSpec = {
      rawText: `create ${input.provider} draft`,
      normalizedText: `create ${input.provider} draft`,
      domain: 'email',
      providerHint: input.provider === 'gmail' ? 'gmail' : 'apple_mail',
      target: input.threadId ? `thread:${input.threadId}` : input.messageId ? `message:${input.messageId}` : 'none',
      goal: 'draft_email',
      constraints: {
        tone: input.toneProfile,
      },
      kind: 'draft_email',
      confidence: 0.95,
      entities: {
        thread_id: input.threadId,
        message_id: input.messageId,
      },
    };

    const plan: PlanSpec = {
      summary: `Create ${input.provider} draft reply`,
      riskTier: 1,
      requiresConfirmation: false,
      steps: [
        {
          stepId: 'step_email_draft',
          actionId: input.provider === 'gmail' ? 'gmail.create_draft_reply' : 'mail.create_draft_reply',
          description: 'Create a draft reply',
          riskTier: 1,
          input: {
            thread_id: input.threadId,
            message_id: input.messageId,
            subject_override: input.subject,
            body: input.body,
            tone_profile: input.toneProfile,
            constraints: input.constraints ?? {},
          },
        },
      ],
    };

    const regimeState = this.regimeService.computeRegime(DEFAULT_LAMBDA_EV);
    const regimeClass = regimeState.regime;
    const mode = this.modeService.getState().mode;
    const runId = this.repo.createRun({
      source: 'api',
      transcript: intent.rawText,
      intent,
      plan,
      mode,
      riskTier: 1,
      regimeClass,
    });

    this.repo.updateRunStatus(runId, 'executing');

    const execution = await this.executePlan(runId, mode, plan.steps, {
      dryRun: input.dryRun === true,
      voiceConfirmed: false,
      visualConfirmed: false,
      uiConfirmed: false,
      bulkCount: 1,
      regimeClass,
    });

    const firstExecuted = execution.executedActions[0];
    if (firstExecuted?.ok) {
      const providerDraftId = typeof firstExecuted.output.draft_id === 'string'
        ? firstExecuted.output.draft_id
        : `draft_${Date.now()}`;
      this.repo.createDraft({
        runId,
        provider: input.provider,
        providerDraftId,
        providerThreadId: input.threadId ?? null,
        providerMessageId: input.messageId ?? null,
        subject: input.subject ?? '',
        body: input.body,
        toneProfile: input.toneProfile ?? null,
        constraints: input.constraints,
      });
    }

    this.finalizeRunStatus(runId, execution.hasFailure, execution.hasPendingConfirmation, execution.hasBlocked);

    const run = this.repo.getRun(runId);
    const result = this.repo.getRunDetail(runId);
    return { runId, run, result };
  }

  async runTextCommand(input: RunCommandInput): Promise<{
    runId: string;
    run: CortexRunRow | null;
    result: ReturnType<CortexRepo['getRunDetail']>;
  }> {
    const source = input.source ?? 'api';
    const text = input.text.trim();
    const intent = this.llmService.parseIntent(text, input.context);
    if (input.providerHint) {
      intent.providerHint = input.providerHint;
    }
    const currentModeState = this.modeService.getState();
    const regimeState = this.regimeService.computeRegime(DEFAULT_LAMBDA_EV);
    const regimeClass = regimeState.regime;

    const plan = this.actionRouter.plan(intent);
    const runId = this.repo.createRun({
      source,
      transcript: text,
      intent,
      plan,
      mode: currentModeState.mode,
      riskTier: plan.riskTier,
      regimeClass,
    });

    this.repo.updateRunStatus(runId, 'executing');

    if (intent.kind === 'set_mode') {
      const nextMode = intent.entities.mode;
      if (nextMode === 'listen' || nextMode === 'draft' || nextMode === 'execute') {
        const ttlMinutes = typeof intent.entities.minutes === 'number' ? intent.entities.minutes : undefined;
        const modeState = this.modeService.setMode(nextMode, ttlMinutes);
        const actionRunId = this.repo.createAction({
          runId,
          actionId: 'mode.set',
          provider: 'system',
          riskTier: 0,
          status: 'executed',
          policyOutcome: 'allow',
          policyReason: 'POLICY_ALLOW',
          actionInput: { mode: nextMode, ttl_minutes: ttlMinutes },
        });
        this.repo.updateActionResult({
          actionRunId,
          status: 'executed',
          policyOutcome: 'allow',
          policyReason: 'POLICY_ALLOW',
          output: { mode: modeState.mode, execute_expires_at: modeState.executeExpiresAt },
        });
        this.receiptService.record({
          runId,
          actionRunId,
          actionId: 'mode.set',
          ok: true,
          output: { mode: modeState.mode, execute_expires_at: modeState.executeExpiresAt },
          summary: `Mode changed to ${modeState.mode}`,
        });

        this.repo.updateRunStatus(runId, 'completed');
        const run = this.repo.getRun(runId);
        const result = this.repo.getRunDetail(runId);
        return { runId, run, result };
      }

      this.repo.updateRunStatus(runId, 'failed', 'INVALID_MODE_REQUEST');
      const run = this.repo.getRun(runId);
      const result = this.repo.getRunDetail(runId);
      return { runId, run, result };
    }

    const execution = await this.executePlan(runId, currentModeState.mode, plan.steps, {
      dryRun: input.dryRun === true,
      voiceConfirmed: input.voiceConfirmed === true,
      visualConfirmed: input.visualConfirmed === true,
      uiConfirmed: input.uiConfirmed === true,
      bulkCount: input.bulkCount ?? 1,
      regimeClass,
    });
    let hasFailure = execution.hasFailure;
    let hasPendingConfirmation = execution.hasPendingConfirmation;
    let hasBlocked = execution.hasBlocked;

    if (intent.kind === 'inbox_scan') {
      const inboxLoop = await this.processInboxScanLoop(runId, currentModeState.mode, intent, execution, {
        dryRun: input.dryRun === true,
        voiceConfirmed: input.voiceConfirmed === true,
        visualConfirmed: input.visualConfirmed === true,
        uiConfirmed: input.uiConfirmed === true,
        regimeClass,
      });
      hasFailure = hasFailure || inboxLoop.hasFailure;
      hasPendingConfirmation = hasPendingConfirmation || inboxLoop.hasPendingConfirmation;
      hasBlocked = hasBlocked || inboxLoop.hasBlocked;
    }

    this.finalizeRunStatus(runId, hasFailure, hasPendingConfirmation, hasBlocked);

    const run = this.repo.getRun(runId);
    const result = this.repo.getRunDetail(runId);
    return { runId, run, result };
  }

  private async executePlan(
    runId: string,
    mode: CortexMode,
    steps: PlanStep[],
    options: {
      dryRun: boolean;
      voiceConfirmed: boolean;
      visualConfirmed: boolean;
      uiConfirmed: boolean;
      bulkCount: number;
      regimeClass?: string;
    },
  ): Promise<{
    hasFailure: boolean;
    hasPendingConfirmation: boolean;
    hasBlocked: boolean;
    executedActions: Array<{ actionId: string; ok: boolean; output: Record<string, unknown> }>;
  }> {
    let hasFailure = false;
    let hasPendingConfirmation = false;
    let hasBlocked = false;
    const executedActions: Array<{ actionId: string; ok: boolean; output: Record<string, unknown> }> = [];

    for (const step of steps) {
      const provider = providerForAction(step.actionId);
      const actionRunId = this.repo.createAction({
        runId,
        actionId: step.actionId,
        provider,
        riskTier: step.riskTier,
        status: 'planned',
        policyOutcome: 'allow',
        policyReason: 'PLANNED',
        actionInput: step.input,
      });

      const policy = this.policyEngine.evaluate({
        actionId: step.actionId,
        riskTier: step.riskTier,
        mode,
        bulkCount: options.bulkCount,
        voiceConfirmed: options.voiceConfirmed,
        visualConfirmed: options.visualConfirmed,
        uiConfirmed: options.uiConfirmed,
        regimeClass: options.regimeClass,
      });

      if (policy.outcome === 'deny') {
        hasBlocked = true;
        this.updateBlockedAction(runId, actionRunId, step.actionId, 'blocked', policy.reason);
        continue;
      }

      if (policy.outcome === 'needs_confirmation') {
        hasPendingConfirmation = true;
        this.updateBlockedAction(runId, actionRunId, step.actionId, 'pending_confirmation', policy.reason, {
          requires_voice_confirmation: policy.requiresVoiceConfirmation,
          requires_visual_confirmation: policy.requiresVisualConfirmation,
          required_mode: policy.requiredMode,
        });
        continue;
      }

      // Inject run_id for EFOS actions so they can link back to the Cortex run
      const stepInput = step.actionId.startsWith('efos.') ? { ...step.input, run_id: runId } : step.input;
      const executionResult = await this.executeAction(step.actionId, stepInput, options.dryRun);
      const status: CortexActionStatus = options.dryRun ? 'simulated' : (executionResult.ok ? 'executed' : 'failed');
      if (!executionResult.ok) {
        hasFailure = true;
      }

      this.repo.updateActionResult({
        actionRunId,
        status,
        policyOutcome: policy.outcome,
        policyReason: policy.reason,
        output: executionResult.output,
        errorText: executionResult.error ?? null,
      });

      this.receiptService.record({
        runId,
        actionRunId,
        actionId: step.actionId,
        ok: executionResult.ok,
        output: executionResult.output,
        error: executionResult.error,
      });

      executedActions.push({
        actionId: step.actionId,
        ok: executionResult.ok,
        output: executionResult.output,
      });
    }

    return {
      hasFailure,
      hasPendingConfirmation,
      hasBlocked,
      executedActions,
    };
  }

  private updateBlockedAction(
    runId: string,
    actionRunId: string,
    actionId: string,
    status: 'blocked' | 'pending_confirmation',
    reason: string,
    output: Record<string, unknown> = {},
  ): void {
    this.repo.updateActionResult({
      actionRunId,
      status,
      policyOutcome: status === 'blocked' ? 'deny' : 'needs_confirmation',
      policyReason: reason,
      output,
      errorText: null,
    });

    this.receiptService.record({
      runId,
      actionRunId,
      actionId,
      ok: false,
      output,
      error: reason,
      summary: `${actionId} ${status}: ${reason}`,
    });
  }

  private async executeAction(actionId: string, input: Record<string, unknown>, dryRun: boolean): Promise<{
    ok: boolean;
    output: Record<string, unknown>;
    error?: string;
  }> {
    if (actionId.startsWith('gmail.')) {
      return this.gmailAdapter.execute(actionId, input, dryRun);
    }
    if (actionId.startsWith('mail.')) {
      return this.mailAdapter.execute(actionId, input, dryRun);
    }
    if (actionId.startsWith('efos.') && this.efosAdapter) {
      return this.efosAdapter.execute(actionId, input, dryRun);
    }

    if (actionId === 'sys.notify') {
      if (dryRun) {
        return {
          ok: true,
          output: { simulated: true, actionId },
        };
      }
      const title = typeof input.title === 'string' ? input.title : 'Cortex';
      const message = typeof input.message === 'string' ? input.message : 'Action completed';
      const result = await this.shortcutsRunner.run({
        action: 'sys.notify',
        payload: { title, message },
      });
      return {
        ok: result.ok,
        output: {
          ...result.output,
          result: result.result,
        },
        error: result.error,
      };
    }

    if (actionId === 'sys.open_app') {
      if (dryRun) {
        return {
          ok: true,
          output: { simulated: true, actionId },
        };
      }
      const appName = typeof input.app_name === 'string' ? input.app_name : '';
      const result = await this.shortcutsRunner.run({
        action: 'sys.open_app',
        payload: { appName },
      });
      return {
        ok: result.ok,
        output: {
          ...result.output,
          result: result.result,
        },
        error: result.error,
      };
    }

    if (actionId === 'sys.get_clipboard_text') {
      if (dryRun) {
        return {
          ok: true,
          output: { simulated: true, actionId },
        };
      }
      const result = await this.shortcutsRunner.run({
        action: 'sys.get_clipboard_text',
        payload: {},
      });
      return {
        ok: result.ok,
        output: {
          ...result.output,
          result: result.result,
        },
        error: result.error,
      };
    }

    if (actionId === 'sys.set_clipboard_text') {
      if (dryRun) {
        return {
          ok: true,
          output: { simulated: true, actionId },
        };
      }
      const text = typeof input.text === 'string' ? input.text : '';
      const result = await this.shortcutsRunner.run({
        action: 'sys.set_clipboard_text',
        payload: { text },
      });
      return {
        ok: result.ok,
        output: {
          ...result.output,
          result: result.result,
        },
        error: result.error,
      };
    }

    this.logger.warn({ actionId }, 'Unhandled Cortex action');
    return {
      ok: false,
      output: {},
      error: 'UNHANDLED_ACTION',
    };
  }

  private finalizeRunStatus(
    runId: string,
    hasFailure: boolean,
    hasPendingConfirmation: boolean,
    hasBlocked: boolean,
  ): void {
    if (hasFailure || hasBlocked) {
      this.repo.updateRunStatus(runId, 'failed');
      return;
    }
    if (hasPendingConfirmation) {
      this.repo.updateRunStatus(runId, 'awaiting_confirmation');
      return;
    }
    this.repo.updateRunStatus(runId, 'completed');
  }

  private async processInboxScanLoop(
    runId: string,
    mode: CortexMode,
    intent: IntentSpec,
    baseExecution: {
      hasFailure: boolean;
      hasPendingConfirmation: boolean;
      hasBlocked: boolean;
      executedActions: Array<{ actionId: string; ok: boolean; output: Record<string, unknown> }>;
    },
    options: {
      dryRun: boolean;
      voiceConfirmed: boolean;
      visualConfirmed: boolean;
      uiConfirmed: boolean;
      regimeClass?: string;
    },
  ): Promise<{
    hasFailure: boolean;
    hasPendingConfirmation: boolean;
    hasBlocked: boolean;
  }> {
    const requestedLimit =
      typeof intent.entities.inbox_limit === 'number' && Number.isFinite(intent.entities.inbox_limit)
        ? Math.max(1, Math.min(Math.floor(intent.entities.inbox_limit), 20))
        : 20;
    const draftLimit =
      typeof intent.entities.draft_limit === 'number' && Number.isFinite(intent.entities.draft_limit)
        ? Math.max(1, Math.min(Math.floor(intent.entities.draft_limit), 20))
        : 5;
    const tone = typeof intent.entities.tone === 'string' ? intent.entities.tone : 'concise';
    const wantsAutoDraft = intent.entities.auto_draft === true;
    const draftCreationEnabled = process.env.CORTEX_GMAIL_DRAFT_CREATION_ENABLED === 'true';

    let hasFailure = false;
    let hasPendingConfirmation = false;
    let hasBlocked = false;

    const firstListOutput = baseExecution.executedActions.find((action) => action.actionId === 'gmail.list_unread')?.output;
    let unreadThreads = this.extractGmailThreads(firstListOutput?.threads);

    if (unreadThreads.length === 0 && !options.dryRun) {
      const refreshActionRunId = this.repo.createAction({
        runId,
        actionId: 'gmail.refresh_unread',
        provider: 'gmail',
        riskTier: 0,
        status: 'planned',
        policyOutcome: 'allow',
        policyReason: 'PLANNED',
        actionInput: {
          query: 'is:unread',
          limit: requestedLimit,
        },
      });

      const refreshResult = await this.gmailAdapter.refreshUnreadQueue(requestedLimit, 'is:unread');
      this.repo.updateActionResult({
        actionRunId: refreshActionRunId,
        status: refreshResult.simulated ? 'simulated' : 'executed',
        policyOutcome: 'allow',
        policyReason: 'POLICY_ALLOW',
        output: {
          simulated: refreshResult.simulated,
          reason: refreshResult.reason,
          count: refreshResult.items.length,
        },
      });
      this.receiptService.record({
        runId,
        actionRunId: refreshActionRunId,
        actionId: 'gmail.refresh_unread',
        ok: true,
        output: {
          simulated: refreshResult.simulated,
          reason: refreshResult.reason,
          count: refreshResult.items.length,
        },
        summary: `Fetched ${refreshResult.items.length} unread Gmail items.`,
      });

      unreadThreads = refreshResult.items.map((item) => ({
        threadId: item.providerThreadId ?? '',
        messageId: item.providerMessageId,
        from: item.from,
        subject: item.subject,
        dateIso: item.dateIso,
        snippet: item.snippet,
      }));
    }

    if (unreadThreads.length > 0) {
      this.repo.upsertEmailItems(
        unreadThreads.map((thread) => ({
          provider: 'gmail',
          providerMessageId: thread.messageId,
          providerThreadId: thread.threadId,
          from: thread.from,
          subject: thread.subject,
          dateIso: thread.dateIso,
          snippet: thread.snippet,
          riskHint: null,
          labels: [],
        })),
      );
    }

    if (!wantsAutoDraft || unreadThreads.length === 0) {
      return {
        hasFailure,
        hasPendingConfirmation,
        hasBlocked,
      };
    }

    const targetThreads = unreadThreads.slice(0, draftLimit);
    for (const thread of targetThreads) {
      if (!thread.threadId) continue;

      let summaryThread: Record<string, unknown> | undefined;
      if (!options.dryRun) {
        const summaryExecution = await this.executePlan(
          runId,
          mode,
          [
            {
              stepId: `step_gmail_summary_${thread.threadId}`,
              actionId: 'gmail.summarize_thread',
              description: 'Fetch thread context for summary.',
              riskTier: 0,
              input: {
                thread_id: thread.threadId,
              },
            },
          ],
          {
            dryRun: false,
            voiceConfirmed: options.voiceConfirmed,
            visualConfirmed: options.visualConfirmed,
            uiConfirmed: options.uiConfirmed,
            bulkCount: 1,
            regimeClass: options.regimeClass,
          },
        );
        hasFailure = hasFailure || summaryExecution.hasFailure;
        hasPendingConfirmation = hasPendingConfirmation || summaryExecution.hasPendingConfirmation;
        hasBlocked = hasBlocked || summaryExecution.hasBlocked;

        summaryThread = summaryExecution.executedActions.find((action) => action.actionId === 'gmail.summarize_thread')
          ?.output?.thread as Record<string, unknown> | undefined;
      }

      const draftBody = this.draftComposer.composeFromSummary({
        tone,
        from: typeof summaryThread?.from === 'string' ? summaryThread.from : thread.from,
        subject: typeof summaryThread?.subject === 'string' ? summaryThread.subject : thread.subject,
        snippet: typeof summaryThread?.snippet === 'string' ? summaryThread.snippet : thread.snippet,
      });

      const suggestionActionRunId = this.repo.createAction({
        runId,
        actionId: 'gmail.propose_draft_reply',
        provider: 'gmail',
        riskTier: 0,
        status: 'planned',
        policyOutcome: 'allow',
        policyReason: 'PLANNED',
        actionInput: {
          thread_id: thread.threadId,
          tone_profile: tone,
        },
      });
      this.repo.updateActionResult({
        actionRunId: suggestionActionRunId,
        status: 'executed',
        policyOutcome: 'allow',
        policyReason: 'POLICY_ALLOW',
        output: {
          mode: draftCreationEnabled ? 'draft_creation_enabled' : 'suggestion_only',
          thread_id: thread.threadId,
          suggested_body: draftBody,
        },
      });
      this.receiptService.record({
        runId,
        actionRunId: suggestionActionRunId,
        actionId: 'gmail.propose_draft_reply',
        ok: true,
        output: {
          mode: draftCreationEnabled ? 'draft_creation_enabled' : 'suggestion_only',
          thread_id: thread.threadId,
          suggested_body: draftBody,
        },
        summary: `Proposed Gmail draft for thread ${thread.threadId}`,
      });

      if (!draftCreationEnabled) continue;

      const draftExecution = await this.executePlan(
        runId,
        mode,
        [
          {
            stepId: `step_gmail_draft_${thread.threadId}`,
            actionId: 'gmail.create_draft_reply',
            description: 'Create Gmail draft from summarized thread.',
            riskTier: 1,
            input: {
              thread_id: thread.threadId,
              body: draftBody,
              tone_profile: tone,
              constraints: {
                generated_from: 'inbox_scan_loop',
              },
            },
          },
        ],
        {
          dryRun: options.dryRun,
          voiceConfirmed: options.voiceConfirmed,
          visualConfirmed: options.visualConfirmed,
          uiConfirmed: options.uiConfirmed,
          bulkCount: 1,
          regimeClass: options.regimeClass,
        },
      );
      hasFailure = hasFailure || draftExecution.hasFailure;
      hasPendingConfirmation = hasPendingConfirmation || draftExecution.hasPendingConfirmation;
      hasBlocked = hasBlocked || draftExecution.hasBlocked;

      const draftOutput = draftExecution.executedActions.find((action) => action.actionId === 'gmail.create_draft_reply')
        ?.output;
      const draftDetails =
        draftOutput?.draft && typeof draftOutput.draft === 'object' && !Array.isArray(draftOutput.draft)
          ? (draftOutput.draft as Record<string, unknown>)
          : null;

      if (!options.dryRun && draftDetails) {
        const providerDraftId =
          typeof draftDetails.draftId === 'string' && draftDetails.draftId.trim().length > 0
            ? draftDetails.draftId
            : `gmail_draft_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
        this.repo.createDraft({
          runId,
          provider: 'gmail',
          providerDraftId,
          providerThreadId:
            typeof draftDetails.threadId === 'string' && draftDetails.threadId.trim().length > 0
              ? draftDetails.threadId
              : thread.threadId,
          providerMessageId:
            typeof draftDetails.messageId === 'string' && draftDetails.messageId.trim().length > 0
              ? draftDetails.messageId
              : thread.messageId,
          subject: thread.subject,
          body: draftBody,
          toneProfile: tone,
          constraints: {
            generated_from: 'inbox_scan_loop',
          },
        });
      }
    }

    return {
      hasFailure,
      hasPendingConfirmation,
      hasBlocked,
    };
  }

  private extractGmailThreads(input: unknown): Array<{
    threadId: string;
    messageId: string;
    from: string;
    subject: string;
    dateIso: string;
    snippet: string;
  }> {
    if (!Array.isArray(input)) return [];
    const parsed: Array<{
      threadId: string;
      messageId: string;
      from: string;
      subject: string;
      dateIso: string;
      snippet: string;
    }> = [];
    for (const row of input) {
      if (!row || typeof row !== 'object') continue;
      const record = row as Record<string, unknown>;
      const messageId = typeof record.messageId === 'string' ? record.messageId.trim() : '';
      const threadId = typeof record.threadId === 'string' ? record.threadId.trim() : '';
      if (!messageId || !threadId) continue;
      parsed.push({
        threadId,
        messageId,
        from: typeof record.from === 'string' ? record.from : '',
        subject: typeof record.subject === 'string' ? record.subject : '',
        dateIso: typeof record.dateIso === 'string' ? record.dateIso : new Date().toISOString(),
        snippet: typeof record.snippet === 'string' ? record.snippet : '',
      });
    }
    return parsed;
  }

  private async refreshEmailQueue(limit: number, provider?: 'gmail' | 'mail'): Promise<void> {
    const normalized: Array<{
      provider: 'gmail' | 'mail';
      providerMessageId: string;
      providerThreadId: string | null;
      from: string;
      subject: string;
      dateIso: string;
      snippet: string;
      riskHint: string | null;
      labels?: string[];
    }> = [];

    if (!provider || provider === 'gmail') {
      const gmailQueue = await this.gmailAdapter.refreshUnreadQueue(limit, 'is:unread');
      normalized.push(...gmailQueue.items);
    }

    if (!provider || provider === 'mail') {
      const mailResult = await this.mailAdapter.execute('mail.get_inbox_messages', { limit }, false);
      const messages = Array.isArray(mailResult.output.messages)
        ? (mailResult.output.messages as Array<Record<string, unknown>>)
        : [];
      for (const message of messages) {
        const providerMessageId = typeof message.messageId === 'string'
          ? message.messageId
          : `mail_msg_${Date.now()}_${Math.random()}`;
        normalized.push({
          provider: 'mail',
          providerMessageId,
          providerThreadId: null,
          from: typeof message.from === 'string' ? message.from : '',
          subject: typeof message.subject === 'string' ? message.subject : '',
          dateIso: typeof message.dateIso === 'string' ? message.dateIso : new Date().toISOString(),
          snippet: typeof message.snippet === 'string' ? message.snippet : '',
          riskHint: null,
          labels: [],
        });
      }
    }

    this.repo.upsertEmailItems(normalized);
  }

}
