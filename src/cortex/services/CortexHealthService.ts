/**
 * Cortex Health Service
 *
 * Aggregates platform-wide Cortex AI engine health from DB tables.
 * Feeds /cortex/health, /cortex/metrics, and the hub atlas Cortex section.
 * All queries are safe — missing tables return zero/empty gracefully.
 */

export interface CortexHealth {
  status: 'healthy' | 'degraded' | 'unhealthy';
  uptime_indicator: string;
  execution: ExecutionHealth;
  goals: GoalHealth;
  agents: AgentHealth;
  memory: MemoryHealth;
  governance: GovernanceHealth;
  learning: LearningHealth;
  timestamp: string;
}

export interface ExecutionHealth {
  active_executions: number;
  completed_24h: number;
  failed_24h: number;
  avg_duration_ms: number;
  total_workflows: number;
  queued_jobs: number;
}

export interface GoalHealth {
  total: number;
  in_progress: number;
  completed: number;
  failed: number;
  overdue: number;
  by_priority: Record<string, number>;
}

export interface AgentHealth {
  total_agents: number;
  active_agents: number;
  idle_agents: number;
  total_dispatches: number;
  coordination_events: number;
}

export interface MemoryHealth {
  operational_entries: number;
  asset_entries: number;
  governance_entries: number;
  market_signals: number;
  short_term: number;
  long_term: number;
}

export interface GovernanceHealth {
  total_decisions: number;
  allow_decisions: number;
  deny_decisions: number;
  active_rules: number;
  audit_entries: number;
}

export interface LearningHealth {
  total_experiences: number;
  recent_experiences_24h: number;
  strategy_variants: number;
  avg_success_rate: number;
}

export class CortexHealthService {
  private db: any;

  constructor(db: any) {
    this.db = db;
  }

  private safeGet(sql: string, params: any[] = [], defaultVal: any = {}): any {
    try {
      return this.db.prepare(sql).get(...params) ?? defaultVal;
    } catch {
      return defaultVal;
    }
  }

  private safeAll(sql: string, params: any[] = []): any[] {
    try {
      return this.db.prepare(sql).all(...params);
    } catch {
      return [];
    }
  }

  getHealth(): CortexHealth {
    const execution = this.getExecutionHealth();
    const goals = this.getGoalHealth();
    const agents = this.getAgentHealth();
    const memory = this.getMemoryHealth();
    const governance = this.getGovernanceHealth();
    const learning = this.getLearningHealth();

    // Determine overall status
    const failRate24h = execution.completed_24h + execution.failed_24h > 0
      ? execution.failed_24h / (execution.completed_24h + execution.failed_24h)
      : 0;
    const status = failRate24h > 0.5 ? 'unhealthy'
      : failRate24h > 0.2 || goals.overdue > 10 ? 'degraded'
      : 'healthy';

    return {
      status,
      uptime_indicator: 'operational',
      execution,
      goals,
      agents,
      memory,
      governance,
      learning,
      timestamp: new Date().toISOString(),
    };
  }

  getExecutionHealth(): ExecutionHealth {
    const since24h = new Date(Date.now() - 86400000).toISOString();

    const recent = this.safeGet(`
      SELECT
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
      FROM cortex_execution_plans WHERE created_at >= ?
    `, [since24h], { completed: 0, failed: 0 });

    const duration = this.safeGet(`
      SELECT AVG(
        CAST((julianday(completed_at) - julianday(created_at)) * 86400000 AS INTEGER)
      ) AS avg_ms
      FROM cortex_execution_plans
      WHERE completed_at IS NOT NULL AND created_at >= ?
    `, [since24h], { avg_ms: 0 });

    const workflows = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM cortex_workflow_executions`,
      [], { cnt: 0 },
    );

    const queued = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM cortex_execution_queue WHERE status = 'pending'`,
      [], { cnt: 0 },
    );

    // Count active from domain_event as fallback
    const activeFromEvents = this.safeGet(`
      SELECT COUNT(*) AS cnt FROM domain_event
      WHERE event_type = 'cortex.execution_started'
        AND aggregate_id NOT IN (
          SELECT aggregate_id FROM domain_event WHERE event_type IN ('cortex.execution_completed', 'cortex.execution_failed')
        )
    `, [], { cnt: 0 });

    return {
      active_executions: activeFromEvents.cnt ?? 0,
      completed_24h: recent.completed ?? 0,
      failed_24h: recent.failed ?? 0,
      avg_duration_ms: Math.round(Number(duration.avg_ms) || 0),
      total_workflows: workflows.cnt ?? 0,
      queued_jobs: queued.cnt ?? 0,
    };
  }

  getGoalHealth(): GoalHealth {
    const totals = this.safeGet(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
        SUM(CASE WHEN status = 'in_progress' AND deadline_at IS NOT NULL AND deadline_at < datetime('now') THEN 1 ELSE 0 END) AS overdue
      FROM cortex_goals
    `, [], { total: 0, in_progress: 0, completed: 0, failed: 0, overdue: 0 });

    const priorityRows = this.safeAll(
      `SELECT priority, COUNT(*) AS cnt FROM cortex_goals GROUP BY priority`,
    );
    const by_priority: Record<string, number> = {};
    for (const r of priorityRows) {
      by_priority[r.priority] = r.cnt;
    }

    return {
      total: totals.total ?? 0,
      in_progress: totals.in_progress ?? 0,
      completed: totals.completed ?? 0,
      failed: totals.failed ?? 0,
      overdue: totals.overdue ?? 0,
      by_priority,
    };
  }

  getAgentHealth(): AgentHealth {
    const states = this.safeGet(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
        SUM(CASE WHEN status = 'idle' THEN 1 ELSE 0 END) AS idle
      FROM cortex_agent_state
    `, [], { total: 0, active: 0, idle: 0 });

    const dispatches = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM cortex_agent_events WHERE event_type = 'dispatched'`,
      [], { cnt: 0 },
    );

    const coordination = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM cortex_agent_coordination`,
      [], { cnt: 0 },
    );

    return {
      total_agents: states.total ?? 0,
      active_agents: states.active ?? 0,
      idle_agents: states.idle ?? 0,
      total_dispatches: dispatches.cnt ?? 0,
      coordination_events: coordination.cnt ?? 0,
    };
  }

  getMemoryHealth(): MemoryHealth {
    const op = this.safeGet(`SELECT COUNT(*) AS cnt FROM cortex_operational_memory`, [], { cnt: 0 });
    const asset = this.safeGet(`SELECT COUNT(*) AS cnt FROM cortex_asset_memory`, [], { cnt: 0 });
    const gov = this.safeGet(`SELECT COUNT(*) AS cnt FROM cortex_governance_memory`, [], { cnt: 0 });
    const market = this.safeGet(`SELECT COUNT(*) AS cnt FROM cortex_market_intelligence`, [], { cnt: 0 });
    const short = this.safeGet(`SELECT COUNT(*) AS cnt FROM cortex_memory_short`, [], { cnt: 0 });
    const long = this.safeGet(`SELECT COUNT(*) AS cnt FROM cortex_memory_long`, [], { cnt: 0 });

    return {
      operational_entries: op.cnt ?? 0,
      asset_entries: asset.cnt ?? 0,
      governance_entries: gov.cnt ?? 0,
      market_signals: market.cnt ?? 0,
      short_term: short.cnt ?? 0,
      long_term: long.cnt ?? 0,
    };
  }

  getGovernanceHealth(): GovernanceHealth {
    const decisions = this.safeGet(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN effect = 'allow' THEN 1 ELSE 0 END) AS allow,
        SUM(CASE WHEN effect = 'deny' THEN 1 ELSE 0 END) AS deny
      FROM cortex_policy_decisions
    `, [], { total: 0, allow: 0, deny: 0 });

    const rules = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM cortex_policy_rules WHERE enabled = 1`,
      [], { cnt: 0 },
    );

    const audit = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM cortex_audit_log`,
      [], { cnt: 0 },
    );

    return {
      total_decisions: decisions.total ?? 0,
      allow_decisions: decisions.allow ?? 0,
      deny_decisions: decisions.deny ?? 0,
      active_rules: rules.cnt ?? 0,
      audit_entries: audit.cnt ?? 0,
    };
  }

  getLearningHealth(): LearningHealth {
    const since24h = new Date(Date.now() - 86400000).toISOString();

    const total = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM cortex_execution_experiences`,
      [], { cnt: 0 },
    );

    const recent = this.safeGet(
      `SELECT COUNT(*) AS cnt FROM cortex_execution_experiences WHERE recorded_at >= ?`,
      [since24h], { cnt: 0 },
    );

    const variants = this.safeGet(
      `SELECT COUNT(DISTINCT variant_id) AS cnt FROM cortex_strategy_performance`,
      [], { cnt: 0 },
    );

    const successRate = this.safeGet(`
      SELECT AVG(CASE WHEN success = 1 THEN 100.0 ELSE 0.0 END) AS rate
      FROM cortex_execution_experiences
    `, [], { rate: 0 });

    return {
      total_experiences: total.cnt ?? 0,
      recent_experiences_24h: recent.cnt ?? 0,
      strategy_variants: variants.cnt ?? 0,
      avg_success_rate: Math.round(Number(successRate.rate) || 0),
    };
  }
}
