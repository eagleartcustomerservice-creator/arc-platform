// GoalScheduler.ts
// Priority-aware goal dispatcher. Picks the next executable goal from the queue,
// respects dependencies, deadlines, and priority ordering.
// Designed to be called by CortexEngine on a tick or after each event cycle.

import type { GoalManager, Goal, GoalPriority } from './GoalManager.js';

export interface ScheduledGoal {
  goal: Goal;
  score: number;
  reason: string;
}

const PRIORITY_SCORE: Record<GoalPriority, number> = {
  critical: 1000,
  high: 100,
  medium: 50,
  low: 10,
};

export class GoalScheduler {
  private readonly goalManager: GoalManager;

  constructor(goalManager: GoalManager) {
    this.goalManager = goalManager;
  }

  /**
   * Score and rank all executable goals. Returns them in priority order.
   */
  rank(limit = 10): ScheduledGoal[] {
    const executable = this.goalManager.getExecutable(limit * 2);
    const now = Date.now();

    const scored = executable.map((goal) => {
      let score = PRIORITY_SCORE[goal.priority as GoalPriority] ?? 50;
      let reason = `priority:${goal.priority}`;

      // Deadline urgency boost — closer deadlines score higher
      if (goal.deadline_at) {
        const deadlineMs = new Date(goal.deadline_at).getTime();
        const hoursUntil = (deadlineMs - now) / (1000 * 60 * 60);
        if (hoursUntil < 0) {
          score += 500; // Overdue — highest urgency
          reason += ' +overdue';
        } else if (hoursUntil < 1) {
          score += 200;
          reason += ' +deadline<1h';
        } else if (hoursUntil < 24) {
          score += 100;
          reason += ' +deadline<24h';
        }
      }

      // Age boost — older pending goals get a slight priority bump
      const ageHours = (now - new Date(goal.created_at).getTime()) / (1000 * 60 * 60);
      if (ageHours > 24) {
        score += Math.min(50, Math.floor(ageHours / 24) * 5);
        reason += ` +age:${Math.floor(ageHours)}h`;
      }

      return { goal, score, reason };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit);
  }

  /**
   * Get the single highest-priority executable goal.
   */
  next(): ScheduledGoal | null {
    const ranked = this.rank(1);
    return ranked[0] ?? null;
  }

  /**
   * Tick: check for overdue goals and mark them as blocked.
   * Returns the number of goals newly marked overdue.
   */
  checkDeadlines(): number {
    const overdue = this.goalManager.getOverdue();
    let count = 0;
    for (const goal of overdue) {
      if (goal.status === 'pending' || goal.status === 'scheduled') {
        this.goalManager.block(goal.goal_id, 'Deadline exceeded');
        count++;
      }
    }
    return count;
  }
}
