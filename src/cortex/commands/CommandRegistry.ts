// CommandRegistry.ts
// Safe operation catalog for the Cortex Command Agent.
// Every executable command must be registered here with:
//   - a unique name
//   - natural language patterns for matching
//   - a permission level (read vs write)
//   - a handler function
//
// The system NEVER executes arbitrary commands from user input.
// Only registered, guarded operations can run.

import type { Database } from 'better-sqlite3';

// ── Types ──

export type CommandPermission = 'read' | 'write' | 'admin';

export interface CommandDefinition {
  name: string;
  description: string;
  patterns: RegExp[];
  permission: CommandPermission;
  handler: (ctx: CommandContext) => CommandOutput | Promise<CommandOutput>;
}

export interface CommandContext {
  db: Database;
  input: string;
  entities: Record<string, string>;
  parameters: Record<string, unknown>;
}

export interface CommandOutput {
  success: boolean;
  summary: string;
  data: Record<string, unknown>;
  actions: string[];
}

export interface CommandMatch {
  command: CommandDefinition;
  confidence: number;
}

// ── Registry ──

export class CommandRegistry {
  private readonly commands = new Map<string, CommandDefinition>();

  register(command: CommandDefinition): void {
    this.commands.set(command.name, command);
  }

  /**
   * Find the best matching command for a text input.
   * Returns null if no patterns match.
   */
  match(text: string): CommandMatch | null {
    const lower = text.toLowerCase();
    let bestMatch: CommandMatch | null = null;

    for (const cmd of this.commands.values()) {
      let matchCount = 0;
      for (const pattern of cmd.patterns) {
        if (pattern.test(lower)) matchCount++;
      }
      if (matchCount === 0) continue;

      const confidence = matchCount / cmd.patterns.length;
      if (!bestMatch || confidence > bestMatch.confidence) {
        bestMatch = { command: cmd, confidence };
      }
    }

    return bestMatch;
  }

  /**
   * Get a command by exact name.
   */
  get(name: string): CommandDefinition | undefined {
    return this.commands.get(name);
  }

  /**
   * List all registered commands.
   */
  list(): CommandDefinition[] {
    return Array.from(this.commands.values());
  }

  get size(): number {
    return this.commands.size;
  }
}

// ── Built-in Commands ──

export function registerBuiltinCommands(registry: CommandRegistry): void {
  // ── System Health ──
  registry.register({
    name: 'system.health',
    description: 'Check system health: database, pipeline stats, anomalies, memory counts',
    patterns: [/health/i, /status/i, /system.*check/i, /diagnostics/i],
    permission: 'read',
    handler: (ctx) => {
      const output: Record<string, unknown> = {};
      const actions: string[] = [];

      try {
        const walCheck = ctx.db.pragma('wal_checkpoint(PASSIVE)') as any[];
        output.wal_pages = walCheck?.[0]?.busy ?? 0;
        actions.push('checked_wal');
      } catch { /* */ }

      try {
        const stats = ctx.db.prepare(`
          SELECT COUNT(*) as total,
                 COUNT(CASE WHEN success = 1 THEN 1 END) as successes,
                 ROUND(AVG(duration_ms), 1) as avg_ms
          FROM cortex_pipeline_runs
          WHERE started_at > datetime('now', '-1 hour')
        `).get() as { total: number; successes: number; avg_ms: number | null } | undefined;
        if (stats) {
          output.pipeline_total = stats.total;
          output.pipeline_success_rate = stats.total > 0
            ? Math.round((stats.successes / stats.total) * 100)
            : 100;
          output.pipeline_avg_ms = stats.avg_ms ?? 0;
          actions.push('queried_pipeline_stats');
        }
      } catch { /* */ }

      try {
        const anomalies = ctx.db.prepare(`
          SELECT COUNT(*) as cnt FROM cortex_anomalies
          WHERE resolved_at IS NULL AND severity IN ('warning', 'critical')
        `).get() as { cnt: number } | undefined;
        output.active_anomalies = anomalies?.cnt ?? 0;
        actions.push('checked_anomalies');
      } catch { /* */ }

      try {
        const shortTerm = (ctx.db.prepare(
          "SELECT COUNT(*) as cnt FROM cortex_memory_short WHERE expires_at > datetime('now')",
        ).get() as { cnt: number })?.cnt ?? 0;
        const longTerm = (ctx.db.prepare(
          'SELECT COUNT(*) as cnt FROM cortex_memory_long',
        ).get() as { cnt: number })?.cnt ?? 0;
        output.short_term_memories = shortTerm;
        output.long_term_memories = longTerm;
        actions.push('checked_memory');
      } catch { /* */ }

      return {
        success: true,
        summary: `System health: ${output.pipeline_success_rate ?? '?'}% pipeline success, ${output.active_anomalies ?? 0} anomalies, ${output.long_term_memories ?? 0} long-term memories`,
        data: output,
        actions,
      };
    },
  });

  // ── Maintenance ──
  registry.register({
    name: 'system.maintenance',
    description: 'Run maintenance: ANALYZE, clean expired memories, purge old anomalies',
    patterns: [/maintenance/i, /cleanup/i, /clean/i, /optimize/i],
    permission: 'write',
    handler: (ctx) => {
      const output: Record<string, unknown> = {};
      const actions: string[] = [];

      try {
        ctx.db.exec('ANALYZE');
        actions.push('ran_analyze');
        output.analyze = 'ok';
      } catch { /* */ }

      try {
        const result = ctx.db.prepare(
          "DELETE FROM cortex_memory_short WHERE expires_at <= datetime('now')",
        ).run();
        output.expired_memories_cleaned = result.changes;
        actions.push('cleaned_expired_memories');
      } catch { /* */ }

      try {
        const result = ctx.db.prepare(
          "DELETE FROM cortex_anomalies WHERE resolved_at IS NOT NULL AND resolved_at < datetime('now', '-7 days')",
        ).run();
        output.old_anomalies_cleaned = result.changes;
        actions.push('cleaned_old_anomalies');
      } catch { /* */ }

      return {
        success: true,
        summary: `Maintenance complete: ${actions.length} operations, cleaned ${output.expired_memories_cleaned ?? 0} expired memories`,
        data: output,
        actions,
      };
    },
  });

  // ── Goal Status ──
  registry.register({
    name: 'goals.status',
    description: 'List active goals and their progress',
    patterns: [/goal/i, /objectives/i, /targets/i],
    permission: 'read',
    handler: (ctx) => {
      const output: Record<string, unknown> = {};
      const actions: string[] = [];

      try {
        const goals = ctx.db.prepare(`
          SELECT goal_id, title, status, priority, progress, created_at
          FROM cortex_goals
          WHERE status IN ('pending', 'in_progress', 'scheduled')
          ORDER BY priority DESC, created_at DESC
          LIMIT 10
        `).all() as Record<string, unknown>[];
        output.active_goals = goals;
        output.count = goals.length;
        actions.push('queried_goals');
      } catch { /* */ }

      return {
        success: true,
        summary: `${(output.count as number) ?? 0} active goals`,
        data: output,
        actions,
      };
    },
  });

  // ── Knowledge Stats ──
  registry.register({
    name: 'knowledge.stats',
    description: 'Show knowledge graph and memory statistics',
    patterns: [/knowledge/i, /graph.*stat/i, /memory.*stat/i, /what.*know/i],
    permission: 'read',
    handler: (ctx) => {
      const output: Record<string, unknown> = {};
      const actions: string[] = [];

      try {
        const edges = (ctx.db.prepare(
          'SELECT COUNT(*) as cnt FROM cortex_identity_graph WHERE expired_at IS NULL',
        ).get() as { cnt: number })?.cnt ?? 0;
        const longTerm = (ctx.db.prepare(
          'SELECT COUNT(*) as cnt FROM cortex_memory_long',
        ).get() as { cnt: number })?.cnt ?? 0;
        const patterns = (ctx.db.prepare(
          'SELECT COUNT(*) as cnt FROM cortex_memory_patterns WHERE active = 1',
        ).get() as { cnt: number })?.cnt ?? 0;
        const vectors = (ctx.db.prepare(
          'SELECT COUNT(*) as cnt FROM cortex_memory_vectors',
        ).get() as { cnt: number })?.cnt ?? 0;

        output.graph_edges = edges;
        output.long_term_memories = longTerm;
        output.active_patterns = patterns;
        output.semantic_vectors = vectors;
        actions.push('queried_knowledge_stats');
      } catch { /* */ }

      return {
        success: true,
        summary: `Knowledge: ${output.graph_edges ?? 0} graph edges, ${output.long_term_memories ?? 0} memories, ${output.semantic_vectors ?? 0} vectors`,
        data: output,
        actions,
      };
    },
  });

  // ── Workflow Trigger ──
  registry.register({
    name: 'workflow.trigger',
    description: 'Trigger a named workflow (asset_processing, dataset_packaging, etc.)',
    patterns: [/run\s+workflow/i, /trigger\s+workflow/i, /execute\s+workflow/i, /start\s+workflow/i],
    permission: 'write',
    handler: (ctx) => {
      const workflowName = ctx.parameters.workflow as string ?? ctx.parameters.workflow_name as string;
      if (!workflowName) {
        return {
          success: false,
          summary: 'No workflow name specified. Available: asset_processing, dataset_packaging, asset_verification, incident_response',
          data: { available_workflows: ['asset_processing', 'dataset_packaging', 'asset_verification', 'incident_response'] },
          actions: ['listed_workflows'],
        };
      }
      // Workflow execution is delegated to CortexEngine's triggerWorkflow via the processTask spine.
      // The command agent returns a signal for the engine to pick up.
      return {
        success: true,
        summary: `Workflow "${workflowName}" queued for execution`,
        data: { workflow: workflowName, status: 'queued' },
        actions: ['queued_workflow'],
      };
    },
  });

  // ── Entity Investigation ──
  registry.register({
    name: 'entity.investigate',
    description: 'Deep investigation of an entity: graph relations, memories, risk factors',
    patterns: [/investigate/i, /inspect/i, /deep.*look/i, /profile/i],
    permission: 'read',
    handler: (ctx) => {
      const entityId = ctx.entities.master_id ?? ctx.entities.person_id ?? ctx.entities.entity_id;
      if (!entityId) {
        return {
          success: false,
          summary: 'No entity ID provided for investigation',
          data: {},
          actions: [],
        };
      }

      const output: Record<string, unknown> = { entity_id: entityId };
      const actions: string[] = [];

      // Check master_assets
      try {
        const asset = ctx.db.prepare(
          'SELECT master_id, title, state, lifecycle_phase, created_at FROM master_assets WHERE master_id = ?',
        ).get(entityId) as Record<string, unknown> | undefined;
        if (asset) {
          output.asset = asset;
          actions.push('found_asset');
        }
      } catch { /* */ }

      // Check people
      try {
        const person = ctx.db.prepare(
          'SELECT person_id, full_name, identity_type, created_at FROM people WHERE person_id = ?',
        ).get(entityId) as Record<string, unknown> | undefined;
        if (person) {
          output.person = person;
          actions.push('found_person');
        }
      } catch { /* */ }

      // Count memories
      try {
        const memCount = (ctx.db.prepare(
          'SELECT COUNT(*) as cnt FROM cortex_memory_long WHERE entity_id = ?',
        ).get(entityId) as { cnt: number })?.cnt ?? 0;
        output.memory_count = memCount;
        actions.push('counted_memories');
      } catch { /* */ }

      // Count graph edges
      try {
        const edgeCount = (ctx.db.prepare(
          'SELECT COUNT(*) as cnt FROM cortex_identity_graph WHERE (subject_id = ? OR object_id = ?) AND expired_at IS NULL',
        ).get(entityId, entityId) as { cnt: number })?.cnt ?? 0;
        output.graph_edges = edgeCount;
        actions.push('counted_edges');
      } catch { /* */ }

      return {
        success: true,
        summary: `Entity ${entityId}: ${output.memory_count ?? 0} memories, ${output.graph_edges ?? 0} graph edges`,
        data: output,
        actions,
      };
    },
  });

  // ── Scan Trigger ──
  registry.register({
    name: 'scan.fraud',
    description: 'Trigger a fraud scan for an entity',
    patterns: [/scan/i, /fraud.*check/i, /security.*scan/i],
    permission: 'write',
    handler: (ctx) => {
      const entityId = ctx.entities.master_id ?? ctx.entities.entity_id;
      return {
        success: true,
        summary: entityId
          ? `Fraud scan queued for entity ${entityId}`
          : 'Fraud scan queued for system-wide check',
        data: { entity_id: entityId ?? null, scan_type: 'fraud', status: 'queued' },
        actions: ['queued_fraud_scan'],
      };
    },
  });
}
