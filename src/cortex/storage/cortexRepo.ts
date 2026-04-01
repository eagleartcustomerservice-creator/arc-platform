import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';
import type { IntentSpec } from '../domain/intent.js';
import type { PlanSpec } from '../domain/plan.js';
import type { CortexMode, CortexRiskTier } from '../domain/policy.js';

export type CortexRunStatus = 'planned' | 'awaiting_confirmation' | 'executing' | 'completed' | 'failed';
export type CortexActionStatus =
  | 'planned'
  | 'blocked'
  | 'pending_confirmation'
  | 'simulated'
  | 'executed'
  | 'failed';

export interface CortexRunRow {
  runId: string;
  source: 'api' | 'voice' | 'wakeword';
  transcript: string;
  intent: IntentSpec;
  plan: PlanSpec;
  mode: CortexMode;
  status: CortexRunStatus;
  riskTier: CortexRiskTier;
  regimeClass?: string;
  errorText: string | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

export interface CortexActionRow {
  actionRunId: string;
  runId: string;
  actionId: string;
  provider: 'gmail' | 'mail' | 'system' | 'efos' | 'unknown';
  riskTier: CortexRiskTier;
  status: CortexActionStatus;
  policyOutcome: 'allow' | 'deny' | 'needs_confirmation';
  policyReason: string;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  errorText: string | null;
  createdAt: string;
  executedAt: string | null;
}

export interface CortexReceiptRow {
  receiptId: string;
  runId: string;
  actionRunId: string;
  actionId: string;
  ok: boolean;
  summary: string;
  output: Record<string, unknown>;
  errorText: string | null;
  createdAt: string;
}

export interface CortexEmailQueueItem {
  provider: 'gmail' | 'mail';
  providerMessageId: string;
  providerThreadId: string | null;
  from: string;
  subject: string;
  dateIso: string;
  snippet: string;
  riskHint: string | null;
  labels?: string[];
}

export interface CortexDraftRow {
  draftId: string;
  runId: string | null;
  provider: 'gmail' | 'mail';
  providerDraftId: string;
  providerThreadId: string | null;
  providerMessageId: string | null;
  subject: string;
  body: string;
  status: 'draft' | 'queued_send' | 'sent' | 'cancelled';
  toneProfile: string | null;
  constraints: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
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

function parsePrefValue<T>(raw: string | null, fallback: T): T {
  const parsed = safeJsonParse<Record<string, unknown> | T>(raw, fallback);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'value' in (parsed as Record<string, unknown>)) {
    return (parsed as Record<string, unknown>).value as T;
  }
  return parsed as T;
}

export class CortexRepo {
  private readonly safeLogger: FastifyBaseLogger;

  constructor(
    private readonly db: Database,
    logger?: FastifyBaseLogger,
  ) {
    this.safeLogger =
      logger ??
      ({
        info: () => {},
        warn: () => {},
        error: () => {},
      } as unknown as FastifyBaseLogger);
  }

  getPreference<T>(key: string, fallback: T): T {
    const row = this.db
      .prepare('SELECT value_json FROM cortex_prefs WHERE pref_key = ?')
      .get(key) as { value_json: string | null } | undefined;
    return parsePrefValue(row?.value_json ?? null, fallback);
  }

  setPreference(key: string, value: unknown): void {
    const valueJson = JSON.stringify({ value });
    const timestamp = nowIso();
    this.db
      .prepare(
        `INSERT INTO cortex_prefs (pref_key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(pref_key)
         DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      )
      .run(key, valueJson, timestamp);
  }

  // v0.1 compatibility methods from the requested skeleton.
  async upsertPref(key: string, value: unknown): Promise<void> {
    this.setPreference(key, value);
  }

  async getPref<T>(key: string): Promise<T | null> {
    const row = this.db
      .prepare('SELECT value_json FROM cortex_prefs WHERE pref_key = ?')
      .get(key) as { value_json: string | null } | undefined;
    if (!row) return null;
    return parsePrefValue<T | null>(row.value_json, null);
  }

  async finishRun(runId: string, status: string, error?: string | null): Promise<void> {
    const mapped =
      status === 'running'
        ? 'executing'
        : status === 'succeeded'
          ? 'completed'
          : status === 'blocked'
            ? 'awaiting_confirmation'
            : status === 'failed'
              ? 'failed'
              : (status as CortexRunStatus);
    this.updateRunStatus(runId, mapped, error ?? null);
  }

  async finishAction(actionId: string, status: string, error?: string | null): Promise<void> {
    const mappedStatus: CortexActionStatus =
      status === 'running'
        ? 'planned'
        : status === 'succeeded'
          ? 'executed'
          : status === 'blocked'
            ? 'blocked'
            : status === 'failed'
              ? 'failed'
              : (status as CortexActionStatus);

    this.db
      .prepare(
        `UPDATE cortex_actions
         SET status = ?, error_text = ?, executed_at = datetime('now')
         WHERE action_run_id = ?`,
      )
      .run(mappedStatus, error ?? null, actionId);
  }

  createRun(
    input:
      | {
          source: 'api' | 'voice' | 'wakeword';
          transcript: string;
          intent: IntentSpec;
          plan: PlanSpec;
          mode: CortexMode;
          status?: CortexRunStatus;
          riskTier?: CortexRiskTier;
          regimeClass?: string;
        }
      | {
          id: string;
          mode: string;
          wake_source: string;
          transcript?: string | null;
          intent_json?: string | null;
          plan_json?: string | null;
          status: string;
        },
  ): string {
    if ('id' in input) {
      const runId = input.id;
      const createdAt = nowIso();
      const source = input.wake_source === 'wakeword' ? 'wakeword' : input.wake_source === 'manual' ? 'voice' : 'api';
      const status =
        input.status === 'running'
          ? 'executing'
          : input.status === 'succeeded'
            ? 'completed'
            : input.status === 'blocked'
              ? 'awaiting_confirmation'
              : input.status === 'failed'
                ? 'failed'
                : 'planned';
      this.db
        .prepare(
          `INSERT INTO cortex_runs (
            run_id, source, transcript, intent_json, plan_json, mode, status, risk_tier,
            error_text, created_at, updated_at, finished_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          runId,
          source,
          input.transcript ?? '',
          input.intent_json ?? null,
          input.plan_json ?? null,
          input.mode as CortexMode,
          status,
          0,
          null,
          createdAt,
          createdAt,
          null,
        );
      return runId;
    }

    const runId = `jrun_${randomUUID().slice(0, 12)}`;
    const createdAt = nowIso();
    this.db
      .prepare(
        `INSERT INTO cortex_runs (
          run_id, source, transcript, intent_json, plan_json, mode, status, risk_tier,
          error_text, created_at, updated_at, finished_at, regime_class
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        runId,
        input.source,
        input.transcript,
        JSON.stringify(input.intent),
        JSON.stringify(input.plan),
        input.mode,
        input.status ?? 'planned',
        input.riskTier ?? input.plan.riskTier,
        null,
        createdAt,
        createdAt,
        null,
        input.regimeClass ?? null,
      );
    return runId;
  }

  updateRunStatus(runId: string, status: CortexRunStatus, errorText?: string | null): void {
    const updatedAt = nowIso();
    const finishedAt = status === 'completed' || status === 'failed' ? updatedAt : null;
    this.db
      .prepare(
        `UPDATE cortex_runs
         SET status = ?, error_text = ?, updated_at = ?, finished_at = ?
         WHERE run_id = ?`,
      )
      .run(status, errorText ?? null, updatedAt, finishedAt, runId);
  }

  getRun(runId: string): CortexRunRow | null {
    const row = this.db
      .prepare(
        `SELECT run_id, source, transcript, intent_json, plan_json, mode, status, risk_tier,
                error_text, created_at, updated_at, finished_at, regime_class
         FROM cortex_runs
         WHERE run_id = ?`,
      )
      .get(runId) as
      | {
          run_id: string;
          source: 'api' | 'voice' | 'wakeword';
          transcript: string;
          intent_json: string | null;
          plan_json: string | null;
          mode: CortexMode;
          status: CortexRunStatus;
          risk_tier: CortexRiskTier;
          regime_class: string | null;
          error_text: string | null;
          created_at: string;
          updated_at: string;
          finished_at: string | null;
        }
      | undefined;

    if (!row) return null;
    return {
      runId: row.run_id,
      source: row.source,
      transcript: row.transcript,
      intent: safeJsonParse<IntentSpec>(row.intent_json, {
        rawText: row.transcript,
        normalizedText: row.transcript.toLowerCase(),
        providerHint: 'auto',
        target: 'none',
        goal: 'custom',
        constraints: {},
        domain: 'unknown',
        kind: 'custom',
        confidence: 0,
        entities: {},
      }),
      plan: safeJsonParse<PlanSpec>(row.plan_json, {
        summary: '',
        riskTier: row.risk_tier,
        requiresConfirmation: false,
        steps: [],
      }),
      mode: row.mode,
      status: row.status,
      riskTier: row.risk_tier,
      regimeClass: row.regime_class ?? undefined,
      errorText: row.error_text,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      finishedAt: row.finished_at,
    };
  }

  getLastRun(): CortexRunRow | null {
    const row = this.db
      .prepare('SELECT run_id FROM cortex_runs ORDER BY created_at DESC LIMIT 1')
      .get() as { run_id: string } | undefined;
    if (!row) return null;
    return this.getRun(row.run_id);
  }

  createAction(
    input:
      | {
          runId: string;
          actionId: string;
          provider: 'gmail' | 'mail' | 'system' | 'efos' | 'unknown';
          riskTier: CortexRiskTier;
          status?: CortexActionStatus;
          policyOutcome?: 'allow' | 'deny' | 'needs_confirmation';
          policyReason?: string;
          actionInput: Record<string, unknown>;
        }
      | {
          id: string;
          run_id: string;
          action_name: string;
          args_json: string;
          status: string;
        },
  ): string {
    if ('run_id' in input) {
      const actionRunId = input.id;
      const createdAt = nowIso();
      const mappedStatus: CortexActionStatus =
        input.status === 'running'
          ? 'planned'
          : input.status === 'succeeded'
            ? 'executed'
            : input.status === 'blocked'
              ? 'blocked'
              : input.status === 'failed'
                ? 'failed'
                : 'planned';

      this.db
        .prepare(
          `INSERT INTO cortex_actions (
            action_run_id, run_id, action_id, provider, risk_tier, status,
            policy_outcome, policy_reason, input_json, output_json, error_text, created_at, executed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          actionRunId,
          input.run_id,
          input.action_name,
          input.action_name.startsWith('gmail.') ? 'gmail' : input.action_name.startsWith('mail.') ? 'mail' : 'system',
          0,
          mappedStatus,
          'allow',
          'POLICY_ALLOW',
          input.args_json,
          JSON.stringify({}),
          null,
          createdAt,
          null,
        );
      return actionRunId;
    }

    const actionRunId = `jact_${randomUUID().slice(0, 12)}`;
    const createdAt = nowIso();
    this.db
      .prepare(
        `INSERT INTO cortex_actions (
          action_run_id, run_id, action_id, provider, risk_tier, status,
          policy_outcome, policy_reason, input_json, output_json, error_text,
          created_at, executed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        actionRunId,
        input.runId,
        input.actionId,
        input.provider,
        input.riskTier,
        input.status ?? 'planned',
        input.policyOutcome ?? 'allow',
        input.policyReason ?? 'POLICY_ALLOW',
        JSON.stringify(input.actionInput),
        JSON.stringify({}),
        null,
        createdAt,
        null,
      );
    return actionRunId;
  }

  updateActionResult(input: {
    actionRunId: string;
    status: CortexActionStatus;
    policyOutcome: 'allow' | 'deny' | 'needs_confirmation';
    policyReason: string;
    output: Record<string, unknown>;
    errorText?: string | null;
  }): void {
    const executedAt = nowIso();
    this.db
      .prepare(
        `UPDATE cortex_actions
         SET status = ?, policy_outcome = ?, policy_reason = ?, output_json = ?, error_text = ?, executed_at = ?
         WHERE action_run_id = ?`,
      )
      .run(
        input.status,
        input.policyOutcome,
        input.policyReason,
        JSON.stringify(input.output),
        input.errorText ?? null,
        executedAt,
        input.actionRunId,
      );
  }

  createReceipt(
    input:
      | {
          runId: string;
          actionRunId: string;
          actionId: string;
          ok: boolean;
          summary: string;
          output: Record<string, unknown>;
          errorText?: string | null;
        }
      | {
          id: string;
          action_id: string;
          output_json: string;
          summary: string;
        },
  ): string {
    if ('action_id' in input) {
      const actionRow = this.db
        .prepare('SELECT run_id, action_id FROM cortex_actions WHERE action_run_id = ?')
        .get(input.action_id) as { run_id: string; action_id: string } | undefined;
      if (!actionRow) {
        throw new Error(`ACTION_NOT_FOUND:${input.action_id}`);
      }
      this.db
        .prepare(
          `INSERT INTO cortex_receipts (
            receipt_id, run_id, action_run_id, action_id, ok, summary, output_json, error_text, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
        )
        .run(
          input.id,
          actionRow.run_id,
          input.action_id,
          actionRow.action_id,
          1,
          input.summary,
          input.output_json,
          null,
        );
      return input.id;
    }

    const receiptId = `jrcpt_${randomUUID().slice(0, 12)}`;
    const createdAt = nowIso();
    this.db
      .prepare(
        `INSERT INTO cortex_receipts (
          receipt_id, run_id, action_run_id, action_id, ok, summary, output_json, error_text, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        receiptId,
        input.runId,
        input.actionRunId,
        input.actionId,
        input.ok ? 1 : 0,
        input.summary,
        JSON.stringify(input.output),
        input.errorText ?? null,
        createdAt,
      );
    return receiptId;
  }

  getRunDetail(runId: string): {
    run: CortexRunRow;
    actions: CortexActionRow[];
    receipts: CortexReceiptRow[];
  } | null {
    const run = this.getRun(runId);
    if (!run) return null;

    const actions = this.db
      .prepare(
        `SELECT action_run_id, run_id, action_id, provider, risk_tier, status,
                policy_outcome, policy_reason, input_json, output_json, error_text,
                created_at, executed_at
         FROM cortex_actions
         WHERE run_id = ?
         ORDER BY created_at ASC`,
      )
      .all(runId) as Array<{
      action_run_id: string;
      run_id: string;
      action_id: string;
      provider: 'gmail' | 'mail' | 'system' | 'efos' | 'unknown';
      risk_tier: CortexRiskTier;
      status: CortexActionStatus;
      policy_outcome: 'allow' | 'deny' | 'needs_confirmation';
      policy_reason: string;
      input_json: string | null;
      output_json: string | null;
      error_text: string | null;
      created_at: string;
      executed_at: string | null;
    }>;

    const receipts = this.db
      .prepare(
        `SELECT receipt_id, run_id, action_run_id, action_id, ok, summary, output_json, error_text, created_at
         FROM cortex_receipts
         WHERE run_id = ?
         ORDER BY created_at ASC`,
      )
      .all(runId) as Array<{
      receipt_id: string;
      run_id: string;
      action_run_id: string;
      action_id: string;
      ok: number;
      summary: string;
      output_json: string | null;
      error_text: string | null;
      created_at: string;
    }>;

    return {
      run,
      actions: actions.map((row) => ({
        actionRunId: row.action_run_id,
        runId: row.run_id,
        actionId: row.action_id,
        provider: row.provider,
        riskTier: row.risk_tier,
        status: row.status,
        policyOutcome: row.policy_outcome,
        policyReason: row.policy_reason,
        input: safeJsonParse<Record<string, unknown>>(row.input_json, {}),
        output: safeJsonParse<Record<string, unknown>>(row.output_json, {}),
        errorText: row.error_text,
        createdAt: row.created_at,
        executedAt: row.executed_at,
      })),
      receipts: receipts.map((row) => ({
        receiptId: row.receipt_id,
        runId: row.run_id,
        actionRunId: row.action_run_id,
        actionId: row.action_id,
        ok: row.ok === 1,
        summary: row.summary,
        output: safeJsonParse<Record<string, unknown>>(row.output_json, {}),
        errorText: row.error_text,
        createdAt: row.created_at,
      })),
    };
  }

  upsertEmailItems(items: CortexEmailQueueItem[]): void {
    if (items.length === 0) return;

    const statement = this.db.prepare(
      `INSERT INTO cortex_email_items (
        item_id, provider, provider_message_id, provider_thread_id, sender,
        subject, sent_at, snippet, risk_hint, labels_json, last_seen_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(provider, provider_message_id)
      DO UPDATE SET
        provider_thread_id = excluded.provider_thread_id,
        sender = excluded.sender,
        subject = excluded.subject,
        sent_at = excluded.sent_at,
        snippet = excluded.snippet,
        risk_hint = excluded.risk_hint,
        labels_json = excluded.labels_json,
        last_seen_at = excluded.last_seen_at,
        updated_at = excluded.updated_at`,
    );

    const tx = this.db.transaction((emailItems: CortexEmailQueueItem[]) => {
      const ts = nowIso();
      for (const item of emailItems) {
        statement.run(
          `jmail_${randomUUID().slice(0, 12)}`,
          item.provider,
          item.providerMessageId,
          item.providerThreadId,
          item.from,
          item.subject,
          item.dateIso,
          item.snippet,
          item.riskHint,
          JSON.stringify(item.labels ?? []),
          ts,
          ts,
          ts,
        );
      }
    });

    tx(items);
    this.safeLogger.info({ count: items.length }, 'Cortex email queue normalized');
  }

  listEmailQueue(limit = 50, provider?: 'gmail' | 'mail'): Array<Record<string, unknown>> {
    const safeLimit = Math.max(1, Math.min(limit, 500));
    if (provider) {
      return this.db
        .prepare(
          `SELECT provider, provider_message_id, provider_thread_id, sender, subject, sent_at,
                  snippet, risk_hint, labels_json, last_seen_at
           FROM cortex_email_items
           WHERE provider = ?
           ORDER BY sent_at DESC
           LIMIT ?`,
        )
        .all(provider, safeLimit)
        .map((row: any) => ({
          provider: row.provider,
          provider_message_id: row.provider_message_id,
          provider_thread_id: row.provider_thread_id,
          from: row.sender,
          subject: row.subject,
          sent_at: row.sent_at,
          snippet: row.snippet,
          risk_hint: row.risk_hint,
          labels: safeJsonParse<string[]>(row.labels_json, []),
          last_seen_at: row.last_seen_at,
        })) as Array<Record<string, unknown>>;
    }

    return this.db
      .prepare(
        `SELECT provider, provider_message_id, provider_thread_id, sender, subject, sent_at,
                snippet, risk_hint, labels_json, last_seen_at
         FROM cortex_email_items
         ORDER BY sent_at DESC
         LIMIT ?`,
      )
      .all(safeLimit)
      .map((row: any) => ({
        provider: row.provider,
        provider_message_id: row.provider_message_id,
        provider_thread_id: row.provider_thread_id,
        from: row.sender,
        subject: row.subject,
        sent_at: row.sent_at,
        snippet: row.snippet,
        risk_hint: row.risk_hint,
        labels: safeJsonParse<string[]>(row.labels_json, []),
        last_seen_at: row.last_seen_at,
      })) as Array<Record<string, unknown>>;
  }

  createDraft(input: {
    runId: string | null;
    provider: 'gmail' | 'mail';
    providerDraftId: string;
    providerThreadId?: string | null;
    providerMessageId?: string | null;
    subject: string;
    body: string;
    status?: 'draft' | 'queued_send' | 'sent' | 'cancelled';
    toneProfile?: string | null;
    constraints?: Record<string, unknown>;
  }): string {
    const draftId = `jdraft_${randomUUID().slice(0, 12)}`;
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO cortex_drafts (
          draft_id, run_id, provider, provider_draft_id, provider_thread_id, provider_message_id,
          subject, body, status, tone_profile, constraints_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        draftId,
        input.runId,
        input.provider,
        input.providerDraftId,
        input.providerThreadId ?? null,
        input.providerMessageId ?? null,
        input.subject,
        input.body,
        input.status ?? 'draft',
        input.toneProfile ?? null,
        JSON.stringify(input.constraints ?? {}),
        ts,
        ts,
      );
    return draftId;
  }

  listDrafts(limit = 100, provider?: 'gmail' | 'mail'): CortexDraftRow[] {
    const safeLimit = Math.max(1, Math.min(limit, 500));
    const query = provider
      ? `SELECT draft_id, run_id, provider, provider_draft_id, provider_thread_id, provider_message_id,
                subject, body, status, tone_profile, constraints_json, created_at, updated_at
         FROM cortex_drafts
         WHERE provider = ?
         ORDER BY created_at DESC
         LIMIT ?`
      : `SELECT draft_id, run_id, provider, provider_draft_id, provider_thread_id, provider_message_id,
                subject, body, status, tone_profile, constraints_json, created_at, updated_at
         FROM cortex_drafts
         ORDER BY created_at DESC
         LIMIT ?`;

    const rows = provider
      ? this.db.prepare(query).all(provider, safeLimit)
      : this.db.prepare(query).all(safeLimit);

    return (rows as any[]).map((row) => ({
      draftId: row.draft_id,
      runId: row.run_id,
      provider: row.provider,
      providerDraftId: row.provider_draft_id,
      providerThreadId: row.provider_thread_id,
      providerMessageId: row.provider_message_id,
      subject: row.subject,
      body: row.body,
      status: row.status,
      toneProfile: row.tone_profile,
      constraints: safeJsonParse<Record<string, unknown>>(row.constraints_json, {}),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }
}
