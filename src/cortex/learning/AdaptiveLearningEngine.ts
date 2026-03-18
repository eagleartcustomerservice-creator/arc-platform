// AdaptiveLearningEngine.ts
// Closes the cognitive loop: records execution outcomes, scores them,
// and feeds performance data back into the strategic planner.
//
// Pipeline:
//   1. AutonomousTaskEngine completes → recordExperience()
//   2. FeedbackAnalyzer scores the outcome (0-100)
//   3. Rolling aggregates updated per strategy variant + intent category
//   4. StrategicPlanner queries getVariantScore() / getCategoryScore()
//      during strategy evaluation
//
// DB tables: cortex_execution_experiences, cortex_strategy_performance

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { CortexMetrics } from '../runtime/cortexMetrics.js';

// ── Types ──

export interface Experience {
  experience_id: string;
  execution_id: string;
  strategy_variant: string | null;
  strategy_score: number | null;
  intent_category: string;
  intent_sub: string | null;
  task_count: number;
  completed_count: number;
  failed_count: number;
  skipped_count: number;
  success: boolean;
  feedback_score: number;
  duration_ms: number | null;
  error_summary: string | null;
  created_at: string;
}

export interface ExecutionOutcome {
  execution_id: string;
  strategy_variant: string | null;
  strategy_score: number | null;
  intent_category: string;
  intent_sub?: string;
  task_count: number;
  completed_count: number;
  failed_count: number;
  skipped_count: number;
  success: boolean;
  duration_ms?: number;
  error_summary?: string;
  subtask_summaries?: string[];
}

export interface PerformanceSnapshot {
  key: string;
  total_executions: number;
  success_count: number;
  success_rate: number;
  avg_score: number;
  avg_duration_ms: number | null;
}

export interface LearningStats {
  total_experiences: number;
  by_variant: Record<string, PerformanceSnapshot>;
  by_category: Record<string, PerformanceSnapshot>;
  recent_trend: 'improving' | 'stable' | 'declining';
  recent_avg_score: number;
}

// ── Feedback Analyzer ──

export class FeedbackAnalyzer {
  /**
   * Score an execution outcome on a 0-100 scale.
   *
   * Factors:
   *   - Completion ratio (0-50 points)
   *   - Success flag (0 or 25 points)
   *   - Error severity penalty (-10 per failure)
   *   - Speed bonus (up to 15 points for fast executions)
   *   - Skip efficiency (+10 if skipped tasks didn't block success)
   */
  evaluate(outcome: ExecutionOutcome): number {
    let score = 0;

    // Completion ratio: 0-50 points
    if (outcome.task_count > 0) {
      score += (outcome.completed_count / outcome.task_count) * 50;
    }

    // Success bonus: 25 points
    if (outcome.success) {
      score += 25;
    }

    // Failure penalty: -10 per failed task (capped at -30)
    score -= Math.min(outcome.failed_count * 10, 30);

    // Skip efficiency: if skipped tasks exist but overall success, +10
    if (outcome.skipped_count > 0 && outcome.success) {
      score += 10;
    }

    // Speed bonus: up to 15 points
    if (outcome.duration_ms != null && outcome.duration_ms > 0) {
      // Under 1s = full bonus, linear decay to 0 at 10s
      const speedFactor = Math.max(0, 1 - (outcome.duration_ms / 10_000));
      score += speedFactor * 15;
    }

    return Math.max(0, Math.min(100, Math.round(score * 100) / 100));
  }
}

// ── Adaptive Learning Engine ──

interface LearningEngineLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
}

export class AdaptiveLearningEngine {
  private readonly db: Database;
  private readonly feedback: FeedbackAnalyzer;
  private readonly logger: LearningEngineLogger;
  private readonly metrics: CortexMetrics | null;

  constructor(db: Database, logger?: LearningEngineLogger, metrics?: CortexMetrics | null) {
    this.db = db;
    this.feedback = new FeedbackAnalyzer();
    this.logger = logger ?? { info() {}, warn() {} };
    this.metrics = metrics ?? null;
  }

  /**
   * Record an execution outcome and update rolling aggregates.
   */
  recordExperience(outcome: ExecutionOutcome): Experience {
    const experienceId = randomUUID();
    const feedbackScore = this.feedback.evaluate(outcome);
    const now = new Date().toISOString();

    // Record feedback score metric
    if (this.metrics) {
      try { this.metrics.observeFeedbackScore(feedbackScore); } catch { /* non-critical */ }
    }

    // Insert experience record
    try {
      this.db.prepare(`
        INSERT INTO cortex_execution_experiences
          (experience_id, execution_id, strategy_variant, strategy_score,
           intent_category, intent_sub, task_count, completed_count,
           failed_count, skipped_count, success, feedback_score,
           duration_ms, error_summary, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        experienceId,
        outcome.execution_id,
        outcome.strategy_variant,
        outcome.strategy_score,
        outcome.intent_category,
        outcome.intent_sub ?? null,
        outcome.task_count,
        outcome.completed_count,
        outcome.failed_count,
        outcome.skipped_count,
        outcome.success ? 1 : 0,
        feedbackScore,
        outcome.duration_ms ?? null,
        outcome.error_summary ?? null,
        now,
      );
    } catch {
      // Experience recording is non-critical
    }

    // Update rolling aggregates
    if (outcome.strategy_variant) {
      this.updateAggregate(`variant:${outcome.strategy_variant}`, feedbackScore, outcome.success, outcome.duration_ms);
    }
    this.updateAggregate(`category:${outcome.intent_category}`, feedbackScore, outcome.success, outcome.duration_ms);

    this.logger.info(
      {
        experience_id: experienceId,
        variant: outcome.strategy_variant,
        category: outcome.intent_category,
        feedback_score: feedbackScore,
        success: outcome.success,
      },
      'Learning experience recorded',
    );

    return {
      experience_id: experienceId,
      execution_id: outcome.execution_id,
      strategy_variant: outcome.strategy_variant,
      strategy_score: outcome.strategy_score,
      intent_category: outcome.intent_category,
      intent_sub: outcome.intent_sub ?? null,
      task_count: outcome.task_count,
      completed_count: outcome.completed_count,
      failed_count: outcome.failed_count,
      skipped_count: outcome.skipped_count,
      success: outcome.success,
      feedback_score: feedbackScore,
      duration_ms: outcome.duration_ms ?? null,
      error_summary: outcome.error_summary ?? null,
      created_at: now,
    };
  }

  /**
   * Get average performance score for a strategy variant.
   * Returns 0 if no history exists.
   */
  getVariantScore(variant: string): number {
    return this.getAggregateScore(`variant:${variant}`);
  }

  /**
   * Get average performance score for an intent category.
   * Returns 0 if no history exists.
   */
  getCategoryScore(category: string): number {
    return this.getAggregateScore(`category:${category}`);
  }

  /**
   * Get full performance snapshot for a key.
   */
  getPerformance(key: string): PerformanceSnapshot | null {
    try {
      const row = this.db.prepare(
        'SELECT * FROM cortex_strategy_performance WHERE key = ?',
      ).get(key) as { key: string; total_executions: number; success_count: number; avg_score: number; avg_duration_ms: number | null } | undefined;

      if (!row) return null;
      return {
        key: row.key,
        total_executions: row.total_executions,
        success_count: row.success_count,
        success_rate: row.total_executions > 0 ? row.success_count / row.total_executions : 0,
        avg_score: row.avg_score,
        avg_duration_ms: row.avg_duration_ms,
      };
    } catch {
      return null;
    }
  }

  /**
   * Get comprehensive learning statistics.
   */
  getStats(): LearningStats {
    const byVariant: Record<string, PerformanceSnapshot> = {};
    const byCategory: Record<string, PerformanceSnapshot> = {};

    try {
      const rows = this.db.prepare(
        'SELECT * FROM cortex_strategy_performance',
      ).all() as Array<{ key: string; total_executions: number; success_count: number; avg_score: number; avg_duration_ms: number | null }>;

      for (const row of rows) {
        const snap: PerformanceSnapshot = {
          key: row.key,
          total_executions: row.total_executions,
          success_count: row.success_count,
          success_rate: row.total_executions > 0 ? row.success_count / row.total_executions : 0,
          avg_score: row.avg_score,
          avg_duration_ms: row.avg_duration_ms,
        };
        if (row.key.startsWith('variant:')) {
          byVariant[row.key.slice(8)] = snap;
        } else if (row.key.startsWith('category:')) {
          byCategory[row.key.slice(9)] = snap;
        }
      }
    } catch { /* */ }

    // Recent trend: compare last 10 vs previous 10 experiences
    let totalExperiences = 0;
    let recentAvg = 0;
    let trend: 'improving' | 'stable' | 'declining' = 'stable';

    try {
      const countRow = this.db.prepare(
        'SELECT COUNT(*) as cnt FROM cortex_execution_experiences',
      ).get() as { cnt: number } | undefined;
      totalExperiences = countRow?.cnt ?? 0;

      if (totalExperiences >= 5) {
        const recent = this.db.prepare(
          'SELECT AVG(feedback_score) as avg FROM cortex_execution_experiences ORDER BY created_at DESC LIMIT 10',
        ).get() as { avg: number | null } | undefined;
        recentAvg = recent?.avg ?? 0;

        if (totalExperiences >= 20) {
          const older = this.db.prepare(`
            SELECT AVG(feedback_score) as avg FROM (
              SELECT feedback_score FROM cortex_execution_experiences
              ORDER BY created_at DESC LIMIT 20 OFFSET 10
            )
          `).get() as { avg: number | null } | undefined;
          const olderAvg = older?.avg ?? recentAvg;

          if (recentAvg > olderAvg + 5) trend = 'improving';
          else if (recentAvg < olderAvg - 5) trend = 'declining';
        }
      }
    } catch { /* */ }

    return {
      total_experiences: totalExperiences,
      by_variant: byVariant,
      by_category: byCategory,
      recent_trend: trend,
      recent_avg_score: Math.round(recentAvg * 100) / 100,
    };
  }

  /**
   * Get recent experiences for inspection.
   */
  getRecent(limit = 20): Experience[] {
    try {
      return this.db.prepare(
        'SELECT * FROM cortex_execution_experiences ORDER BY created_at DESC LIMIT ?',
      ).all(limit) as Experience[];
    } catch {
      return [];
    }
  }

  /**
   * Prune old experiences beyond retention window.
   */
  prune(retainDays = 30): number {
    try {
      const result = this.db.prepare(
        `DELETE FROM cortex_execution_experiences
         WHERE created_at < datetime('now', '-' || ? || ' days')`,
      ).run(retainDays);
      return result.changes;
    } catch {
      return 0;
    }
  }

  // ── Internal ──

  private getAggregateScore(key: string): number {
    try {
      const row = this.db.prepare(
        'SELECT avg_score FROM cortex_strategy_performance WHERE key = ?',
      ).get(key) as { avg_score: number } | undefined;
      return row?.avg_score ?? 0;
    } catch {
      return 0;
    }
  }

  private updateAggregate(key: string, score: number, success: boolean, durationMs?: number): void {
    try {
      const existing = this.db.prepare(
        'SELECT * FROM cortex_strategy_performance WHERE key = ?',
      ).get(key) as { total_executions: number; success_count: number; avg_score: number; avg_duration_ms: number | null } | undefined;

      const now = new Date().toISOString();

      if (existing) {
        const newTotal = existing.total_executions + 1;
        const newSuccessCount = existing.success_count + (success ? 1 : 0);
        // Exponential moving average: α=0.2 gives recent experiences more weight
        const alpha = 0.2;
        const newAvgScore = existing.avg_score * (1 - alpha) + score * alpha;
        const newAvgDuration = durationMs != null
          ? (existing.avg_duration_ms != null
              ? existing.avg_duration_ms * (1 - alpha) + durationMs * alpha
              : durationMs)
          : existing.avg_duration_ms;

        this.db.prepare(`
          UPDATE cortex_strategy_performance
          SET total_executions = ?, success_count = ?, avg_score = ?,
              avg_duration_ms = ?, last_updated = ?
          WHERE key = ?
        `).run(newTotal, newSuccessCount, Math.round(newAvgScore * 100) / 100, newAvgDuration, now, key);
      } else {
        this.db.prepare(`
          INSERT INTO cortex_strategy_performance
            (key, total_executions, success_count, avg_score, avg_duration_ms, last_updated)
          VALUES (?, 1, ?, ?, ?, ?)
        `).run(key, success ? 1 : 0, score, durationMs ?? null, now);
      }
    } catch {
      // Aggregate updates are non-critical
    }
  }
}
