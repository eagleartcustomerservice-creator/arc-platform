// telemetry.ts
// Cortex-specific pipeline telemetry. Instruments every stage of the
// CortexEngine event processing pipeline: classification, risk assessment,
// agent dispatch, workflow execution, goal management, and knowledge retrieval.
// Stores metrics in-memory with periodic summary computation.

import type { Database } from 'better-sqlite3';

// ── Types ──

export type PipelineStage =
  | 'intent_routing' | 'risk_assessment' | 'agent_dispatch'
  | 'workflow_execution' | 'goal_creation' | 'memory_recording'
  | 'decision_logging' | 'knowledge_retrieval';

export interface StageMetric {
  stage: PipelineStage;
  duration_ms: number;
  success: boolean;
  event_type: string;
  timestamp: number;
}

export interface PipelineMetrics {
  total_events: number;
  events_per_minute: number;
  avg_pipeline_ms: number;
  p95_pipeline_ms: number;
  p99_pipeline_ms: number;
  error_rate: number;
  by_stage: Record<PipelineStage, {
    avg_ms: number;
    p95_ms: number;
    count: number;
    error_count: number;
  }>;
  by_event_type: Record<string, { count: number; avg_ms: number }>;
  by_agent: Record<string, { count: number; avg_ms: number; error_count: number }>;
}

export interface AgentMetric {
  agent: string;
  duration_ms: number;
  success: boolean;
  event_type: string;
  timestamp: number;
}

// ── Circular buffer for metrics ──

class MetricBuffer<T> {
  private readonly buffer: T[] = [];
  private readonly capacity: number;

  constructor(capacity: number) {
    this.capacity = capacity;
  }

  push(item: T): void {
    this.buffer.push(item);
    if (this.buffer.length > this.capacity) {
      this.buffer.shift();
    }
  }

  getAll(): T[] {
    return [...this.buffer];
  }

  get length(): number {
    return this.buffer.length;
  }

  clear(): void {
    this.buffer.length = 0;
  }
}

// ── CortexTelemetry ──

export class CortexTelemetry {
  private readonly stageMetrics = new MetricBuffer<StageMetric>(10_000);
  private readonly agentMetrics = new MetricBuffer<AgentMetric>(5_000);
  private readonly pipelineDurations = new MetricBuffer<{ total_ms: number; success: boolean; event_type: string; timestamp: number }>(10_000);
  private readonly db: Database | null;
  private totalEvents = 0;
  private totalErrors = 0;
  private startedAt = Date.now();

  constructor(db?: Database | null) {
    this.db = db ?? null;
  }

  // ── Recording ──

  /**
   * Start timing a pipeline stage. Returns a finish function.
   */
  startStage(stage: PipelineStage, eventType: string): () => void {
    const start = performance.now();
    return () => {
      const duration = performance.now() - start;
      this.stageMetrics.push({
        stage,
        duration_ms: Math.round(duration * 100) / 100,
        success: true,
        event_type: eventType,
        timestamp: Date.now(),
      });
    };
  }

  /**
   * Record a stage failure.
   */
  recordStageError(stage: PipelineStage, eventType: string, durationMs: number): void {
    this.stageMetrics.push({
      stage,
      duration_ms: durationMs,
      success: false,
      event_type: eventType,
      timestamp: Date.now(),
    });
  }

  /**
   * Record an agent invocation.
   */
  recordAgentCall(agent: string, durationMs: number, success: boolean, eventType: string): void {
    this.agentMetrics.push({
      agent,
      duration_ms: durationMs,
      success,
      event_type: eventType,
      timestamp: Date.now(),
    });
  }

  /**
   * Record a complete pipeline execution.
   */
  recordPipeline(totalMs: number, success: boolean, eventType: string): void {
    this.totalEvents++;
    if (!success) this.totalErrors++;
    this.pipelineDurations.push({
      total_ms: totalMs,
      success,
      event_type: eventType,
      timestamp: Date.now(),
    });
  }

  // ── Queries ──

  /**
   * Compute aggregate pipeline metrics.
   */
  getMetrics(): PipelineMetrics {
    const stages = this.stageMetrics.getAll();
    const pipelines = this.pipelineDurations.getAll();
    const agents = this.agentMetrics.getAll();
    const uptimeMinutes = Math.max(1, (Date.now() - this.startedAt) / 60_000);

    // Pipeline totals
    const durations = pipelines.map(p => p.total_ms).sort((a, b) => a - b);
    const errorCount = pipelines.filter(p => !p.success).length;

    // By stage
    const byStage: PipelineMetrics['by_stage'] = {} as any;
    const stageNames: PipelineStage[] = [
      'intent_routing', 'risk_assessment', 'agent_dispatch',
      'workflow_execution', 'goal_creation', 'memory_recording',
      'decision_logging', 'knowledge_retrieval',
    ];
    for (const name of stageNames) {
      const items = stages.filter(s => s.stage === name);
      const times = items.map(i => i.duration_ms).sort((a, b) => a - b);
      byStage[name] = {
        avg_ms: times.length > 0 ? Math.round(avg(times) * 100) / 100 : 0,
        p95_ms: percentile(times, 95),
        count: items.length,
        error_count: items.filter(i => !i.success).length,
      };
    }

    // By event type
    const byEventType: PipelineMetrics['by_event_type'] = {};
    const eventTypes = new Set(pipelines.map(p => p.event_type));
    for (const et of eventTypes) {
      const items = pipelines.filter(p => p.event_type === et);
      byEventType[et] = {
        count: items.length,
        avg_ms: Math.round(avg(items.map(i => i.total_ms)) * 100) / 100,
      };
    }

    // By agent
    const byAgent: PipelineMetrics['by_agent'] = {};
    const agentNames = new Set(agents.map(a => a.agent));
    for (const name of agentNames) {
      const items = agents.filter(a => a.agent === name);
      byAgent[name] = {
        count: items.length,
        avg_ms: Math.round(avg(items.map(i => i.duration_ms)) * 100) / 100,
        error_count: items.filter(i => !i.success).length,
      };
    }

    return {
      total_events: this.totalEvents,
      events_per_minute: Math.round((this.totalEvents / uptimeMinutes) * 100) / 100,
      avg_pipeline_ms: durations.length > 0 ? Math.round(avg(durations) * 100) / 100 : 0,
      p95_pipeline_ms: percentile(durations, 95),
      p99_pipeline_ms: percentile(durations, 99),
      error_rate: this.totalEvents > 0 ? Math.round((this.totalErrors / this.totalEvents) * 10000) / 10000 : 0,
      by_stage: byStage,
      by_event_type: byEventType,
      by_agent: byAgent,
    };
  }

  /**
   * Get a snapshot suitable for Prometheus text format or JSON export.
   */
  getPrometheusMetrics(): string {
    const m = this.getMetrics();
    const lines: string[] = [
      '# HELP cortex_events_total Total events processed by CortexEngine',
      '# TYPE cortex_events_total counter',
      `cortex_events_total ${m.total_events}`,
      '',
      '# HELP cortex_events_per_minute Events processed per minute',
      '# TYPE cortex_events_per_minute gauge',
      `cortex_events_per_minute ${m.events_per_minute}`,
      '',
      '# HELP cortex_pipeline_duration_ms Pipeline execution duration',
      '# TYPE cortex_pipeline_duration_ms summary',
      `cortex_pipeline_duration_ms{quantile="0.5"} ${m.avg_pipeline_ms}`,
      `cortex_pipeline_duration_ms{quantile="0.95"} ${m.p95_pipeline_ms}`,
      `cortex_pipeline_duration_ms{quantile="0.99"} ${m.p99_pipeline_ms}`,
      '',
      '# HELP cortex_error_rate Fraction of events that failed',
      '# TYPE cortex_error_rate gauge',
      `cortex_error_rate ${m.error_rate}`,
      '',
      '# HELP cortex_stage_duration_ms Stage execution duration',
      '# TYPE cortex_stage_duration_ms gauge',
    ];

    for (const [stage, data] of Object.entries(m.by_stage)) {
      lines.push(`cortex_stage_duration_ms{stage="${stage}",quantile="avg"} ${data.avg_ms}`);
      lines.push(`cortex_stage_duration_ms{stage="${stage}",quantile="0.95"} ${data.p95_ms}`);
    }

    lines.push('');
    lines.push('# HELP cortex_agent_calls_total Agent invocation count');
    lines.push('# TYPE cortex_agent_calls_total counter');
    for (const [agent, data] of Object.entries(m.by_agent)) {
      lines.push(`cortex_agent_calls_total{agent="${agent}"} ${data.count}`);
      lines.push(`cortex_agent_errors_total{agent="${agent}"} ${data.error_count}`);
    }

    return lines.join('\n');
  }

  /**
   * Cortex health check: returns degraded if error rate > 10% or p95 > 5s.
   */
  healthCheck(): { status: 'healthy' | 'degraded' | 'unhealthy'; details: Record<string, unknown> } {
    const m = this.getMetrics();
    let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';

    if (m.error_rate > 0.25) status = 'unhealthy';
    else if (m.error_rate > 0.10 || m.p95_pipeline_ms > 5000) status = 'degraded';

    return {
      status,
      details: {
        total_events: m.total_events,
        events_per_minute: m.events_per_minute,
        error_rate: m.error_rate,
        p95_ms: m.p95_pipeline_ms,
        uptime_minutes: Math.round((Date.now() - this.startedAt) / 60_000),
      },
    };
  }

  reset(): void {
    this.stageMetrics.clear();
    this.agentMetrics.clear();
    this.pipelineDurations.clear();
    this.totalEvents = 0;
    this.totalErrors = 0;
    this.startedAt = Date.now();
  }
}

// ── Helpers ──

function avg(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((s, v) => s + v, 0) / arr.length;
}

function percentile(sorted: number[], pct: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil((pct / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}
