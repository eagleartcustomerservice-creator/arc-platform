// GoalManager.ts
// DB-backed goal lifecycle manager. Creates, decomposes, tracks, and completes
// persistent goals. Bridges TaskPlanner's in-memory plans to durable storage,
// supports hierarchical sub-goals, dependency ordering, and progress tracking.

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { RoutedIntent } from '../brain/intentRouter.js';
import type { TaskPlanner, TaskPlan } from '../brain/taskPlanner.js';
import type { ExecutionController } from '../brain/executionController.js';
import type { CortexHubEventEmitter } from '../infrastructure/hubEventEmitter.js';

// ── Types ──

export type GoalPriority = 'critical' | 'high' | 'medium' | 'low';
export type GoalStatus =
  | 'pending' | 'scheduled' | 'in_progress' | 'blocked'
  | 'paused' | 'completed' | 'failed' | 'cancelled' | 'archived';

export interface Goal {
  goal_id: string;
  parent_goal_id: string | null;
  title: string;
  description: string | null;
  category: string;
  priority: GoalPriority;
  status: GoalStatus;
  origin_event: string | null;
  origin_intent: string | null;
  assigned_agent: string | null;
  plan_id: string | null;
  supervision_id: string | null;
  progress_pct: number;
  deadline_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  context_json: string;
  result_json: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateGoalInput {
  title: string;
  description?: string;
  category: string;
  priority?: GoalPriority;
  parent_goal_id?: string;
  origin_event?: string;
  origin_intent?: string;
  deadline_at?: string;
  context?: Record<string, unknown>;
}

export interface GoalSummary {
  total: number;
  by_status: Record<GoalStatus, number>;
  by_priority: Record<GoalPriority, number>;
  overdue: number;
}

// ── Priority weights for scheduling ──

const PRIORITY_WEIGHT: Record<GoalPriority, number> = {
  critical: 100,
  high: 75,
  medium: 50,
  low: 25,
};

interface GoalManagerLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
  error: (obj: Record<string, unknown>, msg: string) => void;
}

export class GoalManager {
  private readonly db: Database;
  private readonly taskPlanner: TaskPlanner | null;
  private readonly executionController: ExecutionController | null;
  private readonly log: GoalManagerLogger;
  private hubEventEmitter: CortexHubEventEmitter | null = null;

  constructor(
    db: Database,
    taskPlanner?: TaskPlanner | null,
    executionController?: ExecutionController | null,
    logger?: GoalManagerLogger,
  ) {
    this.db = db;
    this.taskPlanner = taskPlanner ?? null;
    this.executionController = executionController ?? null;
    this.log = logger ?? { info() {}, warn() {}, error() {} };
  }

  /** Set hub event emitter for domain_event spine integration */
  setHubEventEmitter(emitter: CortexHubEventEmitter): void {
    this.hubEventEmitter = emitter;
  }

  // ── CRUD ──

  create(input: CreateGoalInput): Goal {
    const goalId = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO cortex_goals
        (goal_id, parent_goal_id, title, description, category, priority,
         status, origin_event, origin_intent, deadline_at, context_json,
         created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)
    `).run(
      goalId,
      input.parent_goal_id ?? null,
      input.title,
      input.description ?? null,
      input.category,
      input.priority ?? 'medium',
      input.origin_event ?? null,
      input.origin_intent ?? null,
      input.deadline_at ?? null,
      JSON.stringify(input.context ?? {}),
      now,
      now,
    );

    this.log.info({ goal_id: goalId, title: input.title, category: input.category }, 'Goal created');
    if (this.hubEventEmitter) {
      this.hubEventEmitter.emitGoalCreated({
        goalId, title: input.title, category: input.category, priority: input.priority ?? 'medium', parentGoalId: input.parent_goal_id,
      }).catch(() => {});
    }
    return this.get(goalId)!;
  }

  /**
   * Create a goal directly from a routed intent + event type.
   * Automatically generates a TaskPlan and links it to the goal.
   */
  createFromIntent(intent: RoutedIntent, eventType: string): Goal {
    const goal = this.create({
      title: `${intent.category}/${intent.sub_category}`,
      description: `Auto-generated from event: ${eventType}`,
      category: this.mapIntentCategory(intent.category),
      priority: this.inferPriority(intent),
      origin_event: eventType,
      origin_intent: `${intent.category}/${intent.sub_category}`,
      context: { entities: intent.entities, parameters: intent.parameters },
    });

    // Generate and link a TaskPlan
    if (this.taskPlanner) {
      try {
        const plan = this.taskPlanner.plan(intent);
        this.updatePlan(goal.goal_id, plan.plan_id);

        // Create sub-goals for each task in the plan
        for (const task of plan.tasks) {
          this.create({
            title: task.description,
            category: goal.category,
            priority: task.priority as GoalPriority,
            parent_goal_id: goal.goal_id,
            context: { task_id: task.id, tool_id: task.tool_id, verb: task.verb },
          });
        }

        this.log.info(
          { goal_id: goal.goal_id, plan_id: plan.plan_id, sub_goals: plan.tasks.length },
          'Goal decomposed into sub-goals from TaskPlan',
        );
      } catch {
        // Plan generation failure is non-critical
      }
    }

    return goal;
  }

  get(goalId: string): Goal | null {
    return (this.db.prepare(
      'SELECT * FROM cortex_goals WHERE goal_id = ?',
    ).get(goalId) as Goal | undefined) ?? null;
  }

  // ── Status transitions ──

  schedule(goalId: string): void {
    this.transition(goalId, 'scheduled');
  }

  start(goalId: string, agent?: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_goals
      SET status = 'in_progress', assigned_agent = COALESCE(?, assigned_agent),
          started_at = COALESCE(started_at, ?), updated_at = ?
      WHERE goal_id = ?
    `).run(agent ?? null, now, now, goalId);

    // Start supervision if ExecutionController is available
    if (this.executionController) {
      const goal = this.get(goalId);
      if (goal) {
        try {
          const supervised = this.executionController.supervise(
            goalId,
            goal.plan_id ?? 'direct',
            `goal:${goalId}`,
          );
          this.db.prepare(`
            UPDATE cortex_goals SET supervision_id = ?, updated_at = ? WHERE goal_id = ?
          `).run(supervised.supervision_id, new Date().toISOString(), goalId);
        } catch {
          // Supervision failure is non-critical
        }
      }
    }

    this.log.info({ goal_id: goalId, agent }, 'Goal started');
    if (this.hubEventEmitter) {
      this.hubEventEmitter.emitGoalStarted({ goalId, agent: agent ?? 'unknown' }).catch(() => {});
    }
  }

  block(goalId: string, reason: string): void {
    this.transition(goalId, 'blocked');
    this.appendContext(goalId, { blocked_reason: reason, blocked_at: new Date().toISOString() });
  }

  pause(goalId: string): void {
    this.transition(goalId, 'paused');
  }

  complete(goalId: string, result?: Record<string, unknown>): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_goals
      SET status = 'completed', progress_pct = 100,
          completed_at = ?, result_json = ?, updated_at = ?
      WHERE goal_id = ?
    `).run(now, result ? JSON.stringify(result) : null, now, goalId);

    // Complete supervision
    const goal = this.get(goalId);
    if (goal?.supervision_id && this.executionController) {
      try { this.executionController.complete(goal.supervision_id); } catch { /* */ }
    }

    // Auto-update parent progress
    if (goal?.parent_goal_id) {
      this.recalculateParentProgress(goal.parent_goal_id);
    }

    this.log.info({ goal_id: goalId }, 'Goal completed');
    if (this.hubEventEmitter) {
      this.hubEventEmitter.emitGoalCompleted({ goalId, title: goal?.title ?? '' }).catch(() => {});
    }
  }

  fail(goalId: string, error: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_goals
      SET status = 'failed', result_json = ?, updated_at = ?
      WHERE goal_id = ?
    `).run(JSON.stringify({ error }), now, goalId);

    this.log.warn({ goal_id: goalId, error }, 'Goal failed');
    if (this.hubEventEmitter) {
      this.hubEventEmitter.emitGoalFailed({ goalId, error }).catch(() => {});
    }
  }

  cancel(goalId: string): void {
    this.transition(goalId, 'cancelled');
    // Also cancel all pending/in_progress sub-goals
    this.db.prepare(`
      UPDATE cortex_goals
      SET status = 'cancelled', updated_at = ?
      WHERE parent_goal_id = ? AND status IN ('pending','scheduled','in_progress','blocked')
    `).run(new Date().toISOString(), goalId);
  }

  // ── Progress ──

  updateProgress(goalId: string, pct: number): void {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cortex_goals SET progress_pct = ?, updated_at = ? WHERE goal_id = ?
    `).run(clamped, now, goalId);

    const goal = this.get(goalId);
    if (goal?.parent_goal_id) {
      this.recalculateParentProgress(goal.parent_goal_id);
    }
  }

  updatePlan(goalId: string, planId: string): void {
    this.db.prepare(`
      UPDATE cortex_goals SET plan_id = ?, updated_at = ? WHERE goal_id = ?
    `).run(planId, new Date().toISOString(), goalId);
  }

  // ── Dependencies ──

  addDependency(goalId: string, dependsOnId: string): void {
    this.db.prepare(`
      INSERT OR IGNORE INTO cortex_goal_dependencies (goal_id, depends_on_id, created_at)
      VALUES (?, ?, ?)
    `).run(goalId, dependsOnId, new Date().toISOString());
  }

  getDependencies(goalId: string): string[] {
    const rows = this.db.prepare(`
      SELECT depends_on_id FROM cortex_goal_dependencies WHERE goal_id = ?
    `).all(goalId) as { depends_on_id: string }[];
    return rows.map(r => r.depends_on_id);
  }

  /**
   * Check if all dependencies of a goal are completed.
   */
  areDependenciesMet(goalId: string): boolean {
    const row = this.db.prepare(`
      SELECT COUNT(*) as unmet FROM cortex_goal_dependencies d
      JOIN cortex_goals g ON g.goal_id = d.depends_on_id
      WHERE d.goal_id = ? AND g.status != 'completed'
    `).get(goalId) as { unmet: number };
    return row.unmet === 0;
  }

  // ── Queries ──

  getSubGoals(parentId: string): Goal[] {
    return this.db.prepare(`
      SELECT * FROM cortex_goals WHERE parent_goal_id = ? ORDER BY created_at ASC
    `).all(parentId) as Goal[];
  }

  getByStatus(...statuses: GoalStatus[]): Goal[] {
    const placeholders = statuses.map(() => '?').join(',');
    return this.db.prepare(`
      SELECT * FROM cortex_goals WHERE status IN (${placeholders})
      ORDER BY
        CASE priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1
                      WHEN 'medium' THEN 2 WHEN 'low' THEN 3 END,
        created_at ASC
    `).all(...statuses) as Goal[];
  }

  getOverdue(): Goal[] {
    const now = new Date().toISOString();
    return this.db.prepare(`
      SELECT * FROM cortex_goals
      WHERE deadline_at IS NOT NULL AND deadline_at < ?
        AND status NOT IN ('completed','failed','cancelled','archived')
      ORDER BY deadline_at ASC
    `).all(now) as Goal[];
  }

  getActive(): Goal[] {
    return this.getByStatus('in_progress', 'scheduled', 'blocked');
  }

  /**
   * Get the next executable goals: pending, all dependencies met, priority-ordered.
   */
  getExecutable(limit = 10): Goal[] {
    return this.db.prepare(`
      SELECT g.* FROM cortex_goals g
      WHERE g.status = 'pending'
        AND NOT EXISTS (
          SELECT 1 FROM cortex_goal_dependencies d
          JOIN cortex_goals dep ON dep.goal_id = d.depends_on_id
          WHERE d.goal_id = g.goal_id AND dep.status != 'completed'
        )
      ORDER BY
        CASE g.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1
                        WHEN 'medium' THEN 2 WHEN 'low' THEN 3 END,
        g.deadline_at ASC NULLS LAST,
        g.created_at ASC
      LIMIT ?
    `).all(limit) as Goal[];
  }

  getSummary(): GoalSummary {
    const rows = this.db.prepare(`
      SELECT status, priority, COUNT(*) as cnt,
             SUM(CASE WHEN deadline_at IS NOT NULL AND deadline_at < datetime('now')
                       AND status NOT IN ('completed','failed','cancelled','archived')
                  THEN 1 ELSE 0 END) as overdue_cnt
      FROM cortex_goals GROUP BY status, priority
    `).all() as { status: GoalStatus; priority: GoalPriority; cnt: number; overdue_cnt: number }[];

    const summary: GoalSummary = {
      total: 0,
      by_status: { pending: 0, scheduled: 0, in_progress: 0, blocked: 0, paused: 0, completed: 0, failed: 0, cancelled: 0, archived: 0 },
      by_priority: { critical: 0, high: 0, medium: 0, low: 0 },
      overdue: 0,
    };

    for (const r of rows) {
      summary.total += r.cnt;
      summary.by_status[r.status] = (summary.by_status[r.status] ?? 0) + r.cnt;
      summary.by_priority[r.priority] = (summary.by_priority[r.priority] ?? 0) + r.cnt;
      summary.overdue += r.overdue_cnt;
    }

    return summary;
  }

  // ── Internal ──

  private transition(goalId: string, status: GoalStatus): void {
    this.db.prepare(`
      UPDATE cortex_goals SET status = ?, updated_at = ? WHERE goal_id = ?
    `).run(status, new Date().toISOString(), goalId);
  }

  private appendContext(goalId: string, extra: Record<string, unknown>): void {
    const goal = this.get(goalId);
    if (!goal) return;
    const existing = JSON.parse(goal.context_json || '{}');
    Object.assign(existing, extra);
    this.db.prepare(`
      UPDATE cortex_goals SET context_json = ?, updated_at = ? WHERE goal_id = ?
    `).run(JSON.stringify(existing), new Date().toISOString(), goalId);
  }

  private recalculateParentProgress(parentId: string): void {
    const row = this.db.prepare(`
      SELECT COUNT(*) as total,
             SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as done
      FROM cortex_goals WHERE parent_goal_id = ?
    `).get(parentId) as { total: number; done: number };

    if (row.total > 0) {
      const pct = Math.round((row.done / row.total) * 100);
      this.db.prepare(`
        UPDATE cortex_goals SET progress_pct = ?, updated_at = ? WHERE goal_id = ?
      `).run(pct, new Date().toISOString(), parentId);

      // If all sub-goals done, auto-complete the parent
      if (row.done === row.total) {
        this.complete(parentId);
      }
    }
  }

  private mapIntentCategory(category: string): string {
    const valid = [
      'asset_verification', 'licensing_operation', 'security_event',
      'market_analysis', 'system_operation', 'user_request',
      'dataset_packaging', 'workflow_automation',
    ];
    return valid.includes(category) ? category : 'user_request';
  }

  private inferPriority(intent: RoutedIntent): GoalPriority {
    if (intent.category === 'security_event') return 'critical';
    if (intent.confidence > 0.9) return 'high';
    if (intent.confidence > 0.6) return 'medium';
    return 'low';
  }
}
