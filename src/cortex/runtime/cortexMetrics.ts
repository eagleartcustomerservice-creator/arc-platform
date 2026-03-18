// cortexMetrics.ts
// Cortex-specific Prometheus metrics — 5 metric instances, hand-crafted
// text format output (consistent with existing CortexTelemetry pattern).
// Auto-exposed via the existing /metrics endpoint.

// ── Types ──

interface HistogramBucket {
  le: number;
  count: number;
}

interface HistogramData {
  buckets: HistogramBucket[];
  sum: number;
  count: number;
}

// ── Metrics Store ──

export class CortexMetrics {
  // Gauge: active goals by status
  private _goalsActive: Record<string, number> = {};

  // Counter: tasks dispatched by category
  private _tasksDispatched: Record<string, number> = {};

  // Gauge: agent utilization by name
  private _agentUtilization: Record<string, number> = {};

  // Histogram: feedback scores
  private _feedbackScores: HistogramData = {
    buckets: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((le) => ({ le, count: 0 })),
    sum: 0,
    count: 0,
  };

  // Histogram: planning duration
  private _planningDuration: HistogramData = {
    buckets: [1, 5, 10, 25, 50, 100, 250, 500].map((le) => ({ le, count: 0 })),
    sum: 0,
    count: 0,
  };

  // ── Goal Metrics ──

  /**
   * Set active goal count for a given status.
   */
  setGoalsActive(status: string, count: number): void {
    this._goalsActive[status] = count;
  }

  /**
   * Update all goal status counts at once.
   */
  updateGoalCounts(counts: Record<string, number>): void {
    this._goalsActive = { ...counts };
  }

  get goalsActive(): Record<string, number> {
    return { ...this._goalsActive };
  }

  // ── Task Metrics ──

  /**
   * Increment dispatched task counter for a category.
   */
  incTasksDispatched(category: string): void {
    this._tasksDispatched[category] = (this._tasksDispatched[category] ?? 0) + 1;
  }

  get tasksDispatched(): Record<string, number> {
    return { ...this._tasksDispatched };
  }

  get totalTasksDispatched(): number {
    return Object.values(this._tasksDispatched).reduce((s, v) => s + v, 0);
  }

  // ── Agent Utilization ──

  /**
   * Set current utilization for an agent (0.0 - 1.0).
   */
  setAgentUtilization(agent: string, utilization: number): void {
    this._agentUtilization[agent] = utilization;
  }

  get agentUtilization(): Record<string, number> {
    return { ...this._agentUtilization };
  }

  // ── Feedback Score Histogram ──

  /**
   * Observe a feedback score (0-100).
   */
  observeFeedbackScore(score: number): void {
    this._feedbackScores.sum += score;
    this._feedbackScores.count++;
    for (const bucket of this._feedbackScores.buckets) {
      if (score <= bucket.le) {
        bucket.count++;
      }
    }
  }

  get feedbackScoreStats(): { count: number; sum: number; avg: number } {
    return {
      count: this._feedbackScores.count,
      sum: this._feedbackScores.sum,
      avg: this._feedbackScores.count > 0
        ? Math.round((this._feedbackScores.sum / this._feedbackScores.count) * 100) / 100
        : 0,
    };
  }

  // ── Planning Duration Histogram ──

  /**
   * Observe a planning duration in milliseconds.
   */
  observePlanningDuration(ms: number): void {
    this._planningDuration.sum += ms;
    this._planningDuration.count++;
    for (const bucket of this._planningDuration.buckets) {
      if (ms <= bucket.le) {
        bucket.count++;
      }
    }
  }

  get planningDurationStats(): { count: number; sum: number; avg: number } {
    return {
      count: this._planningDuration.count,
      sum: Math.round(this._planningDuration.sum * 100) / 100,
      avg: this._planningDuration.count > 0
        ? Math.round((this._planningDuration.sum / this._planningDuration.count) * 100) / 100
        : 0,
    };
  }

  // ── Prometheus Text Format ──

  /**
   * Render all metrics in Prometheus text exposition format.
   */
  getPrometheusMetrics(): string {
    const lines: string[] = [];

    // cortex_goals_active
    lines.push('# HELP cortex_goals_active Number of active goals by status');
    lines.push('# TYPE cortex_goals_active gauge');
    for (const [status, count] of Object.entries(this._goalsActive)) {
      lines.push(`cortex_goals_active{status="${status}"} ${count}`);
    }
    lines.push('');

    // cortex_tasks_dispatched_total
    lines.push('# HELP cortex_tasks_dispatched_total Total tasks dispatched by category');
    lines.push('# TYPE cortex_tasks_dispatched_total counter');
    for (const [category, count] of Object.entries(this._tasksDispatched)) {
      lines.push(`cortex_tasks_dispatched_total{category="${category}"} ${count}`);
    }
    lines.push('');

    // cortex_agent_utilization
    lines.push('# HELP cortex_agent_utilization Current agent utilization ratio');
    lines.push('# TYPE cortex_agent_utilization gauge');
    for (const [agent, util] of Object.entries(this._agentUtilization)) {
      lines.push(`cortex_agent_utilization{agent="${agent}"} ${util}`);
    }
    lines.push('');

    // cortex_learning_feedback_score
    lines.push('# HELP cortex_learning_feedback_score Distribution of feedback scores');
    lines.push('# TYPE cortex_learning_feedback_score histogram');
    for (const bucket of this._feedbackScores.buckets) {
      lines.push(`cortex_learning_feedback_score_bucket{le="${bucket.le}"} ${bucket.count}`);
    }
    lines.push(`cortex_learning_feedback_score_bucket{le="+Inf"} ${this._feedbackScores.count}`);
    lines.push(`cortex_learning_feedback_score_sum ${this._feedbackScores.sum}`);
    lines.push(`cortex_learning_feedback_score_count ${this._feedbackScores.count}`);
    lines.push('');

    // cortex_planning_duration_ms
    lines.push('# HELP cortex_planning_duration_ms Distribution of planning durations');
    lines.push('# TYPE cortex_planning_duration_ms histogram');
    for (const bucket of this._planningDuration.buckets) {
      lines.push(`cortex_planning_duration_ms_bucket{le="${bucket.le}"} ${bucket.count}`);
    }
    lines.push(`cortex_planning_duration_ms_bucket{le="+Inf"} ${this._planningDuration.count}`);
    lines.push(`cortex_planning_duration_ms_sum ${Math.round(this._planningDuration.sum * 100) / 100}`);
    lines.push(`cortex_planning_duration_ms_count ${this._planningDuration.count}`);

    return lines.join('\n');
  }

  /**
   * Reset all metrics.
   */
  reset(): void {
    this._goalsActive = {};
    this._tasksDispatched = {};
    this._agentUtilization = {};
    this._feedbackScores = {
      buckets: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((le) => ({ le, count: 0 })),
      sum: 0,
      count: 0,
    };
    this._planningDuration = {
      buckets: [1, 5, 10, 25, 50, 100, 250, 500].map((le) => ({ le, count: 0 })),
      sum: 0,
      count: 0,
    };
  }
}
