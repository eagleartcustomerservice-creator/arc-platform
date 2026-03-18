/**
 * Kernel Metrics Middleware — records per-capability invocation metrics
 * on the ExecutionBus.
 *
 * Tracks:
 *   - Invocation count per capability
 *   - Latency (avg, p95, p99) per capability
 *   - Error rate per capability
 *   - Module-level aggregates
 *
 * Feeds into existing CortexTelemetry or can be queried independently.
 */

import type { Middleware } from './ExecutionBus.js';

// ── Types ──

export interface CapabilityMetric {
  capability: string;
  module: string;
  duration_ms: number;
  success: boolean;
  timestamp: number;
}

export interface CapabilityMetricsSummary {
  capability: string;
  module: string;
  invocations: number;
  errors: number;
  error_rate: number;
  avg_ms: number;
  p95_ms: number;
  p99_ms: number;
  last_invoked_at: number;
}

export interface ModuleMetricsSummary {
  module: string;
  capabilities: number;
  invocations: number;
  errors: number;
  error_rate: number;
  avg_ms: number;
  p95_ms: number;
}

export interface KernelMetricsSnapshot {
  total_invocations: number;
  total_errors: number;
  error_rate: number;
  avg_ms: number;
  p95_ms: number;
  by_capability: CapabilityMetricsSummary[];
  by_module: ModuleMetricsSummary[];
}

// ── Metrics Collector ──

export class KernelMetricsCollector {
  private readonly buffer: CapabilityMetric[] = [];
  private readonly capacity: number;

  constructor(capacity = 10_000) {
    this.capacity = capacity;
  }

  record(metric: CapabilityMetric): void {
    this.buffer.push(metric);
    if (this.buffer.length > this.capacity) {
      this.buffer.shift();
    }
  }

  /**
   * Get full metrics snapshot.
   */
  snapshot(): KernelMetricsSnapshot {
    const all = this.buffer;
    const durations = all.map((m) => m.duration_ms).sort((a, b) => a - b);
    const errors = all.filter((m) => !m.success);

    // By capability
    const capMap = new Map<string, CapabilityMetric[]>();
    for (const m of all) {
      let arr = capMap.get(m.capability);
      if (!arr) {
        arr = [];
        capMap.set(m.capability, arr);
      }
      arr.push(m);
    }

    const byCap: CapabilityMetricsSummary[] = [];
    for (const [capability, metrics] of capMap) {
      const times = metrics.map((m) => m.duration_ms).sort((a, b) => a - b);
      const errs = metrics.filter((m) => !m.success);
      byCap.push({
        capability,
        module: metrics[0].module,
        invocations: metrics.length,
        errors: errs.length,
        error_rate: metrics.length > 0
          ? Math.round((errs.length / metrics.length) * 10000) / 10000
          : 0,
        avg_ms: avg(times),
        p95_ms: percentile(times, 95),
        p99_ms: percentile(times, 99),
        last_invoked_at: Math.max(...metrics.map((m) => m.timestamp)),
      });
    }
    byCap.sort((a, b) => b.invocations - a.invocations);

    // By module
    const modMap = new Map<string, CapabilityMetric[]>();
    for (const m of all) {
      let arr = modMap.get(m.module);
      if (!arr) {
        arr = [];
        modMap.set(m.module, arr);
      }
      arr.push(m);
    }

    const byMod: ModuleMetricsSummary[] = [];
    for (const [mod, metrics] of modMap) {
      const times = metrics.map((m) => m.duration_ms).sort((a, b) => a - b);
      const errs = metrics.filter((m) => !m.success);
      const uniqueCaps = new Set(metrics.map((m) => m.capability));
      byMod.push({
        module: mod,
        capabilities: uniqueCaps.size,
        invocations: metrics.length,
        errors: errs.length,
        error_rate: metrics.length > 0
          ? Math.round((errs.length / metrics.length) * 10000) / 10000
          : 0,
        avg_ms: avg(times),
        p95_ms: percentile(times, 95),
      });
    }
    byMod.sort((a, b) => b.invocations - a.invocations);

    return {
      total_invocations: all.length,
      total_errors: errors.length,
      error_rate: all.length > 0
        ? Math.round((errors.length / all.length) * 10000) / 10000
        : 0,
      avg_ms: avg(durations),
      p95_ms: percentile(durations, 95),
      by_capability: byCap,
      by_module: byMod,
    };
  }

  /**
   * Get metrics for a single capability.
   */
  forCapability(capability: string): CapabilityMetricsSummary | null {
    const metrics = this.buffer.filter((m) => m.capability === capability);
    if (metrics.length === 0) return null;

    const times = metrics.map((m) => m.duration_ms).sort((a, b) => a - b);
    const errs = metrics.filter((m) => !m.success);

    return {
      capability,
      module: metrics[0].module,
      invocations: metrics.length,
      errors: errs.length,
      error_rate: Math.round((errs.length / metrics.length) * 10000) / 10000,
      avg_ms: avg(times),
      p95_ms: percentile(times, 95),
      p99_ms: percentile(times, 99),
      last_invoked_at: Math.max(...metrics.map((m) => m.timestamp)),
    };
  }

  /**
   * Prometheus-compatible text output for kernel capability metrics.
   */
  toPrometheus(): string {
    const snap = this.snapshot();
    const lines: string[] = [
      '# HELP cortex_kernel_invocations_total Total kernel capability invocations',
      '# TYPE cortex_kernel_invocations_total counter',
      `cortex_kernel_invocations_total ${snap.total_invocations}`,
      '',
      '# HELP cortex_kernel_errors_total Total kernel capability errors',
      '# TYPE cortex_kernel_errors_total counter',
      `cortex_kernel_errors_total ${snap.total_errors}`,
      '',
      '# HELP cortex_kernel_error_rate Kernel capability error rate',
      '# TYPE cortex_kernel_error_rate gauge',
      `cortex_kernel_error_rate ${snap.error_rate}`,
      '',
      '# HELP cortex_kernel_latency_ms Kernel capability latency',
      '# TYPE cortex_kernel_latency_ms summary',
      `cortex_kernel_latency_ms{quantile="avg"} ${snap.avg_ms}`,
      `cortex_kernel_latency_ms{quantile="0.95"} ${snap.p95_ms}`,
      '',
      '# HELP cortex_kernel_capability_invocations Invocations per capability',
      '# TYPE cortex_kernel_capability_invocations counter',
    ];

    for (const cap of snap.by_capability) {
      lines.push(`cortex_kernel_capability_invocations{capability="${cap.capability}",module="${cap.module}"} ${cap.invocations}`);
      lines.push(`cortex_kernel_capability_errors{capability="${cap.capability}",module="${cap.module}"} ${cap.errors}`);
      lines.push(`cortex_kernel_capability_latency_ms{capability="${cap.capability}",module="${cap.module}",quantile="avg"} ${cap.avg_ms}`);
      lines.push(`cortex_kernel_capability_latency_ms{capability="${cap.capability}",module="${cap.module}",quantile="0.95"} ${cap.p95_ms}`);
    }

    return lines.join('\n');
  }

  reset(): void {
    this.buffer.length = 0;
  }
}

// ── Middleware Factory ──

/**
 * Create a metrics-recording middleware for the ExecutionBus.
 */
export function createMetricsMiddleware(collector: KernelMetricsCollector): Middleware {
  return async (req, cap, _context, next) => {
    const start = performance.now();
    let success = true;

    try {
      const output = await next();
      return output;
    } catch (err) {
      success = false;
      throw err;
    } finally {
      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      collector.record({
        capability: req.capability,
        module: cap.module,
        duration_ms: durationMs,
        success,
        timestamp: Date.now(),
      });
    }
  };
}

// ── Helpers ──

function avg(arr: number[]): number {
  if (arr.length === 0) return 0;
  return Math.round((arr.reduce((s, v) => s + v, 0) / arr.length) * 100) / 100;
}

function percentile(sorted: number[], pct: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil((pct / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}
