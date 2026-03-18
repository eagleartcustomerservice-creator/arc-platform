/**
 * Cortex System Monitor — operational intelligence for the ARC platform.
 *
 * Monitors:
 *   - Service health (tool circuit breaker states)
 *   - Queue depth and throughput
 *   - Workflow execution performance
 *   - Audit chain integrity
 *   - Storage / table sizes
 *   - Anomaly detection (failure spikes, latency degradation)
 *
 * Process chain:
 *   Collect Metrics → Analyze → Classify Health → Generate Alerts → Report
 *
 * Reports are human-readable (Cortex speaks English, not error codes).
 */

import type { Database } from 'better-sqlite3';
import type { CircuitBreakerRegistry, BreakerSnapshot } from './circuitBreaker.js';
import type { ConcurrencyLimiter } from './concurrencyLimiter.js';
import type { ExecutionQueue } from './executionQueue.js';
import type { WorkerEngine } from './workerEngine.js';
import type { CortexChainAnchorer } from './chainAnchorer.js';

// ── Types ──

export type SystemHealth = 'healthy' | 'degraded' | 'critical';

export type AlertSeverity = 'info' | 'warning' | 'critical';

export interface SystemAlert {
  alert_id: string;
  severity: AlertSeverity;
  category: string;
  /** Human-readable message (Cortex voice) */
  message: string;
  /** Machine-readable details */
  details: Record<string, unknown>;
  created_at: string;
}

export interface ServiceHealthReport {
  service: string;
  health: SystemHealth;
  details: string;
  metrics: Record<string, unknown>;
}

export interface SystemDiagnostic {
  timestamp: string;
  overall_health: SystemHealth;
  services: ServiceHealthReport[];
  alerts: SystemAlert[];
  metrics: {
    queue: QueueMetrics;
    worker: WorkerMetrics;
    breakers: BreakerMetrics;
    concurrency: ConcurrencyMetrics;
    audit: AuditMetrics;
    database: DatabaseMetrics;
  };
}

interface QueueMetrics {
  pending: number;
  running: number;
  failed: number;
  dead_letter: number;
  timed_out: number;
  total: number;
  by_tier: { high: number; medium: number; low: number };
}

interface WorkerMetrics {
  status: string;
  jobs_processed: number;
  jobs_succeeded: number;
  jobs_failed: number;
  success_rate: number;
  uptime_ms: number;
}

interface BreakerMetrics {
  total_tools: number;
  healthy: number;
  degraded: number;
  offline: number;
  tools: BreakerSnapshot[];
}

interface ConcurrencyMetrics {
  global_active: number;
  global_limit: number;
  utilization_pct: number;
}

interface AuditMetrics {
  total_traces: number;
  open_traces: number;
  chain_length: number;
  chain_valid: boolean;
}

interface DatabaseMetrics {
  tables: { name: string; row_count: number }[];
  total_rows: number;
}

// ── Alert thresholds ──

interface AlertThresholds {
  /** Queue depth above this triggers warning. Default: 100 */
  queueDepthWarning: number;
  /** Queue depth above this triggers critical. Default: 500 */
  queueDepthCritical: number;
  /** Dead letter count above this triggers warning. Default: 10 */
  deadLetterWarning: number;
  /** Worker failure rate above this triggers warning. Default: 0.2 (20%) */
  failureRateWarning: number;
  /** Worker failure rate above this triggers critical. Default: 0.5 (50%) */
  failureRateCritical: number;
  /** Offline tool count above this triggers critical. Default: 2 */
  offlineToolsCritical: number;
  /** Concurrency utilization above this triggers warning. Default: 0.8 (80%) */
  concurrencyUtilizationWarning: number;
}

const DEFAULT_THRESHOLDS: AlertThresholds = {
  queueDepthWarning: 100,
  queueDepthCritical: 500,
  deadLetterWarning: 10,
  failureRateWarning: 0.2,
  failureRateCritical: 0.5,
  offlineToolsCritical: 2,
  concurrencyUtilizationWarning: 0.8,
};

// ── Cortex tables to monitor ──

const CORTEX_TABLES = [
  'cortex_traces',
  'cortex_policy_decisions',
  'cortex_tool_invocations',
  'cortex_evidence_store',
  'cortex_evidence_links',
  'cortex_audit_chain',
  'cortex_execution_jobs',
  'cortex_workflow_checkpoints',
  'cortex_command_history',
];

// ── System Monitor ──

export interface SystemMonitorDeps {
  db: Database;
  circuitBreaker: CircuitBreakerRegistry;
  concurrency: ConcurrencyLimiter;
  executionQueue: ExecutionQueue;
  worker: WorkerEngine;
  chainAnchorer: CortexChainAnchorer;
}

export class SystemMonitor {
  private readonly thresholds: AlertThresholds;
  private alertCounter = 0;

  constructor(
    private readonly deps: SystemMonitorDeps,
    thresholds?: Partial<AlertThresholds>,
  ) {
    this.thresholds = { ...DEFAULT_THRESHOLDS, ...thresholds };
  }

  /**
   * Run a full system diagnostic.
   * Returns a comprehensive health report with human-readable alerts.
   */
  diagnose(): SystemDiagnostic {
    const timestamp = new Date().toISOString();
    const alerts: SystemAlert[] = [];

    // Collect all metrics
    const queueMetrics = this.collectQueueMetrics();
    const workerMetrics = this.collectWorkerMetrics();
    const breakerMetrics = this.collectBreakerMetrics();
    const concurrencyMetrics = this.collectConcurrencyMetrics();
    const auditMetrics = this.collectAuditMetrics();
    const databaseMetrics = this.collectDatabaseMetrics();

    // Analyze and generate alerts
    this.analyzeQueue(queueMetrics, alerts);
    this.analyzeWorker(workerMetrics, alerts);
    this.analyzeBreakers(breakerMetrics, alerts);
    this.analyzeConcurrency(concurrencyMetrics, alerts);
    this.analyzeAudit(auditMetrics, alerts);

    // Build service health reports
    const services = this.buildServiceReports(
      queueMetrics, workerMetrics, breakerMetrics, concurrencyMetrics, auditMetrics,
    );

    // Determine overall health
    const overallHealth = this.determineOverallHealth(alerts);

    return {
      timestamp,
      overall_health: overallHealth,
      services,
      alerts,
      metrics: {
        queue: queueMetrics,
        worker: workerMetrics,
        breakers: breakerMetrics,
        concurrency: concurrencyMetrics,
        audit: auditMetrics,
        database: databaseMetrics,
      },
    };
  }

  /**
   * Quick health check — returns overall status without full diagnostic.
   */
  healthCheck(): { health: SystemHealth; summary: string } {
    const breakerHealth = this.deps.circuitBreaker.getHealthSummary();
    const queueStats = this.deps.executionQueue.stats();
    const workerStats = this.deps.worker.getStats();

    if (breakerHealth.offline > 0 || queueStats.dead_letter > this.thresholds.deadLetterWarning) {
      return {
        health: 'critical',
        summary: `${breakerHealth.offline} service(s) offline, ${queueStats.dead_letter} jobs in dead letter queue.`,
      };
    }

    if (breakerHealth.degraded > 0 || queueStats.pending > this.thresholds.queueDepthWarning) {
      return {
        health: 'degraded',
        summary: `${breakerHealth.degraded} service(s) degraded, ${queueStats.pending} jobs pending.`,
      };
    }

    return {
      health: 'healthy',
      summary: `All systems operational. Worker has processed ${workerStats.jobs_processed} jobs.`,
    };
  }

  // ── Metric collectors ──

  private collectQueueMetrics(): QueueMetrics {
    const stats = this.deps.executionQueue.stats();
    return {
      pending: stats.pending,
      running: stats.running,
      failed: stats.failed,
      dead_letter: stats.dead_letter,
      timed_out: stats.timed_out,
      total: stats.total,
      by_tier: stats.by_tier,
    };
  }

  private collectWorkerMetrics(): WorkerMetrics {
    const stats = this.deps.worker.getStats();
    const successRate = stats.jobs_processed > 0
      ? stats.jobs_succeeded / stats.jobs_processed
      : 1;

    return {
      status: stats.status,
      jobs_processed: stats.jobs_processed,
      jobs_succeeded: stats.jobs_succeeded,
      jobs_failed: stats.jobs_failed,
      success_rate: Math.round(successRate * 1000) / 1000,
      uptime_ms: stats.uptime_ms,
    };
  }

  private collectBreakerMetrics(): BreakerMetrics {
    const tools = this.deps.circuitBreaker.getAll();
    const summary = this.deps.circuitBreaker.getHealthSummary();

    return {
      total_tools: tools.length,
      healthy: summary.healthy,
      degraded: summary.degraded,
      offline: summary.offline,
      tools,
    };
  }

  private collectConcurrencyMetrics(): ConcurrencyMetrics {
    const global = this.deps.concurrency.getGlobalStats();
    return {
      global_active: global.active,
      global_limit: global.limit,
      utilization_pct: global.limit > 0
        ? Math.round((global.active / global.limit) * 1000) / 1000
        : 0,
    };
  }

  private collectAuditMetrics(): AuditMetrics {
    let totalTraces = 0;
    let openTraces = 0;
    let chainLength = 0;

    try {
      const traceRow = this.deps.db.prepare(
        'SELECT COUNT(*) as c FROM cortex_traces',
      ).get() as { c: number } | undefined;
      totalTraces = traceRow?.c ?? 0;

      const openRow = this.deps.db.prepare(
        "SELECT COUNT(*) as c FROM cortex_traces WHERE status = 'open'",
      ).get() as { c: number } | undefined;
      openTraces = openRow?.c ?? 0;

      const chainRow = this.deps.db.prepare(
        'SELECT COUNT(*) as c FROM cortex_audit_chain',
      ).get() as { c: number } | undefined;
      chainLength = chainRow?.c ?? 0;
    } catch {
      // Tables may not exist yet
    }

    // Chain integrity — sample check (last 10 entries)
    let chainValid = true;
    try {
      const result = this.deps.chainAnchorer.verifyChainIntegrity(10);
      chainValid = result.valid;
    } catch {
      // Chain may be empty
    }

    return { total_traces: totalTraces, open_traces: openTraces, chain_length: chainLength, chain_valid: chainValid };
  }

  private collectDatabaseMetrics(): DatabaseMetrics {
    const tables: { name: string; row_count: number }[] = [];
    let totalRows = 0;

    for (const tableName of CORTEX_TABLES) {
      try {
        const row = this.deps.db.prepare(
          `SELECT COUNT(*) as c FROM ${tableName}`,
        ).get() as { c: number } | undefined;
        const count = row?.c ?? 0;
        tables.push({ name: tableName, row_count: count });
        totalRows += count;
      } catch {
        // Table may not exist
      }
    }

    return { tables, total_rows: totalRows };
  }

  // ── Analyzers ──

  private analyzeQueue(metrics: QueueMetrics, alerts: SystemAlert[]): void {
    if (metrics.pending >= this.thresholds.queueDepthCritical) {
      alerts.push(this.alert('critical', 'queue',
        `Queue depth is critically high at ${metrics.pending} pending jobs. ` +
        `This may indicate a downstream service outage or worker stall.`,
        { pending: metrics.pending, threshold: this.thresholds.queueDepthCritical },
      ));
    } else if (metrics.pending >= this.thresholds.queueDepthWarning) {
      alerts.push(this.alert('warning', 'queue',
        `Queue depth is elevated at ${metrics.pending} pending jobs. ` +
        `Processing may be slower than normal.`,
        { pending: metrics.pending, threshold: this.thresholds.queueDepthWarning },
      ));
    }

    if (metrics.dead_letter >= this.thresholds.deadLetterWarning) {
      alerts.push(this.alert('warning', 'dead_letter',
        `${metrics.dead_letter} jobs have exhausted all retry attempts and are in the dead letter queue. ` +
        `Manual investigation recommended.`,
        { dead_letter: metrics.dead_letter },
      ));
    }

    if (metrics.timed_out > 0) {
      alerts.push(this.alert('info', 'timeout',
        `${metrics.timed_out} workflow(s) timed out. Consider adjusting timeout policies ` +
        `or investigating slow downstream services.`,
        { timed_out: metrics.timed_out },
      ));
    }
  }

  private analyzeWorker(metrics: WorkerMetrics, alerts: SystemAlert[]): void {
    if (metrics.status === 'stopped' || metrics.status === 'idle') {
      alerts.push(this.alert('warning', 'worker',
        `Worker engine is ${metrics.status}. No jobs are being processed. ` +
        `Start the worker via POST /cortex/tool/runtime/worker/start.`,
        { status: metrics.status },
      ));
    }

    if (metrics.jobs_processed > 10 && metrics.success_rate < this.thresholds.failureRateCritical) {
      alerts.push(this.alert('critical', 'failure_rate',
        `Worker failure rate is ${(100 - metrics.success_rate * 100).toFixed(1)}%. ` +
        `More than half of recent jobs are failing. Immediate investigation required.`,
        { success_rate: metrics.success_rate, threshold: this.thresholds.failureRateCritical },
      ));
    } else if (metrics.jobs_processed > 10 && metrics.success_rate < (1 - this.thresholds.failureRateWarning)) {
      alerts.push(this.alert('warning', 'failure_rate',
        `Worker failure rate is ${(100 - metrics.success_rate * 100).toFixed(1)}%. ` +
        `Some workflows are experiencing issues.`,
        { success_rate: metrics.success_rate },
      ));
    }
  }

  private analyzeBreakers(metrics: BreakerMetrics, alerts: SystemAlert[]): void {
    if (metrics.offline >= this.thresholds.offlineToolsCritical) {
      const offlineTools = metrics.tools
        .filter((t) => t.health === 'offline')
        .map((t) => t.tool_id);
      alerts.push(this.alert('critical', 'circuit_breaker',
        `${metrics.offline} service(s) are offline: ${offlineTools.join(', ')}. ` +
        `Circuit breakers have tripped due to repeated failures.`,
        { offline_tools: offlineTools },
      ));
    } else if (metrics.offline > 0) {
      const offlineTools = metrics.tools
        .filter((t) => t.health === 'offline')
        .map((t) => t.tool_id);
      alerts.push(this.alert('warning', 'circuit_breaker',
        `${metrics.offline} service(s) offline: ${offlineTools.join(', ')}. ` +
        `These will auto-recover when the downstream service stabilizes.`,
        { offline_tools: offlineTools },
      ));
    }

    if (metrics.degraded > 0) {
      const degradedTools = metrics.tools
        .filter((t) => t.health === 'degraded')
        .map((t) => t.tool_id);
      alerts.push(this.alert('info', 'circuit_breaker',
        `${metrics.degraded} service(s) are degraded: ${degradedTools.join(', ')}. ` +
        `These services are experiencing intermittent failures.`,
        { degraded_tools: degradedTools },
      ));
    }
  }

  private analyzeConcurrency(metrics: ConcurrencyMetrics, alerts: SystemAlert[]): void {
    if (metrics.utilization_pct >= this.thresholds.concurrencyUtilizationWarning) {
      alerts.push(this.alert('warning', 'concurrency',
        `Concurrency utilization at ${(metrics.utilization_pct * 100).toFixed(1)}%. ` +
        `The system is approaching its concurrency limit of ${metrics.global_limit} simultaneous operations.`,
        { utilization: metrics.utilization_pct, limit: metrics.global_limit },
      ));
    }
  }

  private analyzeAudit(metrics: AuditMetrics, alerts: SystemAlert[]): void {
    if (!metrics.chain_valid) {
      alerts.push(this.alert('critical', 'audit_chain',
        `Audit chain integrity check FAILED. The hash chain has been broken. ` +
        `This is a governance violation that requires immediate investigation.`,
        { chain_length: metrics.chain_length },
      ));
    }

    if (metrics.open_traces > 50) {
      alerts.push(this.alert('warning', 'audit',
        `${metrics.open_traces} audit traces are still open. ` +
        `This may indicate abandoned workflow executions.`,
        { open_traces: metrics.open_traces },
      ));
    }
  }

  // ── Service health reports ──

  private buildServiceReports(
    queue: QueueMetrics,
    worker: WorkerMetrics,
    breakers: BreakerMetrics,
    concurrency: ConcurrencyMetrics,
    audit: AuditMetrics,
  ): ServiceHealthReport[] {
    return [
      {
        service: 'Execution Queue',
        health: queue.pending >= this.thresholds.queueDepthCritical ? 'critical'
          : queue.pending >= this.thresholds.queueDepthWarning ? 'degraded' : 'healthy',
        details: `${queue.pending} pending, ${queue.running} running, ${queue.dead_letter} dead letter`,
        metrics: { ...queue },
      },
      {
        service: 'Worker Engine',
        health: worker.status === 'stopped' ? 'degraded'
          : worker.success_rate < this.thresholds.failureRateCritical ? 'critical'
          : worker.success_rate < (1 - this.thresholds.failureRateWarning) ? 'degraded' : 'healthy',
        details: `${worker.status}, ${worker.jobs_processed} processed, ${(worker.success_rate * 100).toFixed(1)}% success rate`,
        metrics: { ...worker },
      },
      {
        service: 'Circuit Breakers',
        health: breakers.offline >= this.thresholds.offlineToolsCritical ? 'critical'
          : breakers.offline > 0 ? 'degraded' : 'healthy',
        details: `${breakers.healthy} healthy, ${breakers.degraded} degraded, ${breakers.offline} offline`,
        metrics: { healthy: breakers.healthy, degraded: breakers.degraded, offline: breakers.offline },
      },
      {
        service: 'Concurrency',
        health: concurrency.utilization_pct >= 0.95 ? 'critical'
          : concurrency.utilization_pct >= this.thresholds.concurrencyUtilizationWarning ? 'degraded' : 'healthy',
        details: `${concurrency.global_active}/${concurrency.global_limit} slots (${(concurrency.utilization_pct * 100).toFixed(1)}%)`,
        metrics: { ...concurrency },
      },
      {
        service: 'Audit Chain',
        health: !audit.chain_valid ? 'critical' : 'healthy',
        details: `${audit.chain_length} entries, ${audit.total_traces} traces, chain ${audit.chain_valid ? 'valid' : 'BROKEN'}`,
        metrics: { ...audit },
      },
    ];
  }

  // ── Helpers ──

  private determineOverallHealth(alerts: SystemAlert[]): SystemHealth {
    if (alerts.some((a) => a.severity === 'critical')) return 'critical';
    if (alerts.some((a) => a.severity === 'warning')) return 'degraded';
    return 'healthy';
  }

  private alert(
    severity: AlertSeverity,
    category: string,
    message: string,
    details: Record<string, unknown>,
  ): SystemAlert {
    return {
      alert_id: `alert_${++this.alertCounter}`,
      severity,
      category,
      message,
      details,
      created_at: new Date().toISOString(),
    };
  }
}
