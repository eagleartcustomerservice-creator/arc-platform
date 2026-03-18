// commandAgent.ts
// Handles system operation commands through a formal CommandRegistry.
// Translates user intent into safe, registered operations.
// Never executes arbitrary commands — only registered handlers run.

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { RoutedIntent } from '../brain/intentRouter.js';
import type { AgentResult } from './index.js';
import type { CommandRegistry, CommandContext } from '../commands/CommandRegistry.js';

interface AgentLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
}

export class CommandAgent {
  private readonly db: Database;
  private readonly logger: AgentLogger;
  private readonly registry: CommandRegistry | null;

  constructor(db: Database, logger: AgentLogger, registry?: CommandRegistry | null) {
    this.db = db;
    this.logger = logger;
    this.registry = registry ?? null;
  }

  async handle(intent: RoutedIntent): Promise<AgentResult> {
    const actions: string[] = [];

    try {
      // Build input text from available fields
      const inputText =
        (intent.parameters?.text as string) ??
        (intent.parameters?.message as string) ??
        (intent.parameters?.command as string) ??
        `${intent.category}:${intent.sub_category}`;

      // Try registry-based command matching first
      if (this.registry) {
        const match = this.registry.match(inputText);

        if (match) {
          actions.push(`matched:${match.command.name}`);
          actions.push(`confidence:${match.confidence.toFixed(2)}`);

          const ctx: CommandContext = {
            db: this.db,
            input: inputText,
            entities: intent.entities,
            parameters: intent.parameters,
          };

          const result = await Promise.resolve(match.command.handler(ctx));
          actions.push(...result.actions);

          // Audit trail
          this.logAudit(intent, match.command.name, result.success, result.actions);
          actions.push('logged_audit');

          this.logger.info(
            { agent: 'command', command: match.command.name, confidence: match.confidence, success: result.success },
            'CommandAgent executed registered command',
          );

          return {
            agent: 'command',
            success: result.success,
            actions,
            summary: result.summary,
            data: result.data,
          };
        }
      }

      // Fallback: sub_category-based routing for backward compatibility
      const fallbackResult = this.handleFallback(intent);
      actions.push(...fallbackResult.actions);

      this.logAudit(intent, `fallback:${intent.sub_category}`, true, fallbackResult.actions);
      actions.push('logged_audit');

      this.logger.info(
        { agent: 'command', sub_category: intent.sub_category, method: 'fallback' },
        'CommandAgent used fallback handler',
      );

      return {
        agent: 'command',
        success: true,
        actions,
        summary: fallbackResult.summary,
        data: fallbackResult.output,
      };
    } catch (err: unknown) {
      this.logger.warn(
        { agent: 'command', error: (err as Error).message },
        'CommandAgent failed',
      );
      return {
        agent: 'command',
        success: false,
        actions,
        summary: `Command execution failed: ${(err as Error).message}`,
      };
    }
  }

  /**
   * List all available commands from the registry.
   */
  listCommands(): Array<{ name: string; description: string; permission: string }> {
    if (!this.registry) return [];
    return this.registry.list().map((cmd) => ({
      name: cmd.name,
      description: cmd.description,
      permission: cmd.permission,
    }));
  }

  // ── Fallback Handlers (backward compat) ──

  private handleFallback(intent: RoutedIntent): { output: Record<string, unknown>; actions: string[]; summary: string } {
    switch (intent.sub_category) {
      case 'health':
        return this.fbHealth();
      case 'maintenance':
        return this.fbMaintenance();
      case 'goal_ready':
      case 'goal_stalled':
      case 'goal_completed':
        return this.fbGoalStatus();
      default:
        return {
          output: { category: intent.category, sub_category: intent.sub_category, entities: intent.entities },
          actions: ['generic_command_processed'],
          summary: `System operation ${intent.sub_category} processed`,
        };
    }
  }

  private fbHealth(): { output: Record<string, unknown>; actions: string[]; summary: string } {
    const output: Record<string, unknown> = {};
    const actions: string[] = [];
    try {
      const shortTerm = (this.db.prepare(
        "SELECT COUNT(*) as cnt FROM cortex_memory_short WHERE expires_at > datetime('now')",
      ).get() as { cnt: number })?.cnt ?? 0;
      const longTerm = (this.db.prepare(
        'SELECT COUNT(*) as cnt FROM cortex_memory_long',
      ).get() as { cnt: number })?.cnt ?? 0;
      output.short_term_memories = shortTerm;
      output.long_term_memories = longTerm;
      actions.push('checked_memory');
    } catch { /* */ }
    return { output, actions, summary: `Health check: ${output.long_term_memories ?? 0} long-term memories` };
  }

  private fbMaintenance(): { output: Record<string, unknown>; actions: string[]; summary: string } {
    const actions: string[] = [];
    const output: Record<string, unknown> = {};
    try {
      const result = this.db.prepare(
        "DELETE FROM cortex_memory_short WHERE expires_at <= datetime('now')",
      ).run();
      output.expired_memories_cleaned = result.changes;
      actions.push('cleaned_expired_memories');
    } catch { /* */ }
    return { output, actions, summary: `Maintenance: cleaned ${output.expired_memories_cleaned ?? 0} expired memories` };
  }

  private fbGoalStatus(): { output: Record<string, unknown>; actions: string[]; summary: string } {
    const output: Record<string, unknown> = {};
    const actions: string[] = [];
    try {
      const goals = this.db.prepare(`
        SELECT goal_id, title, status, priority, progress
        FROM cortex_goals
        WHERE status IN ('pending', 'in_progress', 'scheduled')
        ORDER BY priority DESC LIMIT 10
      `).all() as Record<string, unknown>[];
      output.active_goals = goals;
      output.count = goals.length;
      actions.push('queried_goals');
    } catch { /* */ }
    return { output, actions, summary: `${(output.count as number) ?? 0} active goals` };
  }

  // ── Audit ──

  private logAudit(intent: RoutedIntent, commandName: string, success: boolean, actions: string[]): void {
    try {
      this.db.prepare(
        `INSERT INTO cortex_audit_events (event_id, kind, timestamp, subject_id, object_id, action, outcome, detail_json, evidence_sha256, prev_event_hash)
         VALUES (?, 'tool_execution', ?, 'cortex:command_agent', ?, ?, ?, ?, '', '')`,
      ).run(
        randomUUID(),
        new Date().toISOString(),
        intent.entities.entity_id ?? 'system',
        `command:${commandName}`,
        success ? 'completed' : 'failed',
        JSON.stringify({ actions, sub_category: intent.sub_category }),
      );
    } catch {
      // Audit failure is non-critical
    }
  }
}
