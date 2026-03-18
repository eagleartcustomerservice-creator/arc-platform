/**
 * Kernel Tracing — distributed trace_id propagation across the Cortex pipeline.
 *
 * A trace_id is generated at event ingestion and flows through:
 *   Event → CortexEngine → kernel.request() / kernel.invoke() →
 *   GovernanceService → AuditSpine → DecisionLogger
 *
 * One ID ties the entire pipeline together for debugging and observability.
 */

import { randomUUID } from 'node:crypto';

/**
 * Trace context carried through every pipeline stage.
 */
export interface TraceContext {
  /** Unique trace ID for this event pipeline execution */
  trace_id: string;
  /** Parent span (e.g. 'engine', 'kernel', 'agent') */
  parent_span: string;
  /** When the trace started */
  started_at: number;
  /** Accumulated span records */
  spans: TraceSpan[];
}

export interface TraceSpan {
  span_id: string;
  parent_span: string;
  name: string;
  started_at: number;
  ended_at: number;
  duration_ms: number;
  status: 'ok' | 'error';
  attributes: Record<string, unknown>;
}

/**
 * Create a new trace context for a pipeline execution.
 */
export function createTrace(parentSpan = 'engine'): TraceContext {
  return {
    trace_id: randomUUID(),
    parent_span: parentSpan,
    started_at: performance.now(),
    spans: [],
  };
}

/**
 * Start a span within a trace. Returns a finish function.
 */
export function startSpan(
  trace: TraceContext,
  name: string,
  attributes: Record<string, unknown> = {},
): (status?: 'ok' | 'error', extraAttrs?: Record<string, unknown>) => void {
  const spanId = randomUUID();
  const startedAt = performance.now();

  return (status: 'ok' | 'error' = 'ok', extraAttrs?: Record<string, unknown>) => {
    const endedAt = performance.now();
    trace.spans.push({
      span_id: spanId,
      parent_span: trace.parent_span,
      name,
      started_at: startedAt,
      ended_at: endedAt,
      duration_ms: Math.round((endedAt - startedAt) * 100) / 100,
      status,
      attributes: { ...attributes, ...extraAttrs },
    });
  };
}

/**
 * Finalize a trace and compute summary.
 */
export function finalizeTrace(trace: TraceContext): TraceSummary {
  const totalMs = Math.round((performance.now() - trace.started_at) * 100) / 100;
  const errorSpans = trace.spans.filter((s) => s.status === 'error');

  return {
    trace_id: trace.trace_id,
    total_ms: totalMs,
    span_count: trace.spans.length,
    error_count: errorSpans.length,
    spans: trace.spans,
  };
}

export interface TraceSummary {
  trace_id: string;
  total_ms: number;
  span_count: number;
  error_count: number;
  spans: TraceSpan[];
}
