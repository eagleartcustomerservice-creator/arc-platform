// monitoringAgent.ts
// Anomaly detection and automated incident response.
// SQL-based detection against cortex_tool_invocations, cortex_policy_decisions,
// cortex_anomalies, and cortex_audit_events tables.

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { ReasoningEngine, SuggestedAction } from './reasoningEngine.js';

// ── Types ──

export interface Anomaly {
  anomaly_id: string;
  anomaly_type: string;
  severity: 'info' | 'warning' | 'critical';
  description: string;
  metrics_json: string;
  threshold_value: number | null;
  actual_value: number | null;
  detection_method: string | null;
  auto_response: string | null;
  acknowledged: number;
  acknowledged_by: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface AnomalyScanResult {
  anomalies_detected: Anomaly[];
  actions_suggested: SuggestedAction[];
  scanned_at: string;
  detectors_run: string[];
}

// ── Thresholds ──

const FAILURE_RATE_THRESHOLD = 0.30;
const LATENCY_MULTIPLIER = 2.0;
const POLICY_DENY_THRESHOLD = 0.25;
const EVIDENCE_GAP_THRESHOLD = 3;
const CASCADE_THRESHOLD = 3;

export class MonitoringAgent {
  private readonly db: Database;
  private readonly reasoning: ReasoningEngine;
  private readonly log: { info: (...a: any[]) => void; warn: (...a: any[]) => void; error: (...a: any[]) => void };

  constructor(
    db: Database,
    reasoningEngine: ReasoningEngine,
    _systemMonitor?: any,
    logger?: any,
  ) {
    this.db = db;
    this.reasoning = reasoningEngine;
    this.log = logger ?? { info() {}, warn() {}, error() {} };
  }

  /**
   * Run all anomaly detectors and return results.
   */
  scan(): AnomalyScanResult {
    const detectors = [
      { name: 'failure_spike', fn: () => this.detectFailureSpike() },
      { name: 'latency_spike', fn: () => this.detectLatencySpike() },
      { name: 'policy_violation_surge', fn: () => this.detectPolicyViolationSurge() },
      { name: 'evidence_gaps', fn: () => this.detectEvidenceGaps() },
      { name: 'chain_breaks', fn: () => this.detectChainBreaks() },
      { name: 'circuit_breaker_cascade', fn: () => this.detectCircuitBreakerCascade() },
    ];

    const anomalies: Anomaly[] = [];
    const actions: SuggestedAction[] = [];
    const detectorsRun: string[] = [];

    for (const detector of detectors) {
      detectorsRun.push(detector.name);
      try {
        const anomaly = detector.fn();
        if (anomaly) {
          anomalies.push(anomaly);
          const action = this.reasoning.suggestAction({
            anomaly_type: anomaly.anomaly_type,
            severity: anomaly.severity,
            actual_value: anomaly.actual_value ?? undefined,
            threshold_value: anomaly.threshold_value ?? undefined,
          });
          actions.push(action);
          anomaly.auto_response = action.action;

          // Update the auto_response in DB
          this.db.prepare(`
            UPDATE cortex_anomalies SET auto_response = ? WHERE anomaly_id = ?
          `).run(action.action, anomaly.anomaly_id);
        }
      } catch (err) {
        this.log.error({ detector: detector.name, error: err }, 'Detector failed');
      }
    }

    this.log.info({
      anomalies_found: anomalies.length,
      detectors_run: detectorsRun.length,
    }, 'Anomaly scan completed');

    return {
      anomalies_detected: anomalies,
      actions_suggested: actions,
      scanned_at: new Date().toISOString(),
      detectors_run: detectorsRun,
    };
  }

  /**
   * Detect failure rate spikes in tool invocations.
   */
  detectFailureSpike(windowMinutes: number = 15): Anomaly | null {
    try {
      const row = this.db.prepare(`
        SELECT
          COUNT(*) AS total,
          COUNT(CASE WHEN status = 'error' THEN 1 END) AS failures
        FROM cortex_tool_invocations
        WHERE created_at > datetime('now', '-' || ? || ' minutes')
      `).get(windowMinutes) as { total: number; failures: number } | undefined;

      if (!row || row.total < 5) return null;

      const rate = row.failures / row.total;
      if (rate < FAILURE_RATE_THRESHOLD) return null;

      const severity: Anomaly['severity'] = rate >= 0.6 ? 'critical' : rate >= 0.4 ? 'warning' : 'info';

      return this.recordAnomaly({
        anomaly_type: 'failure_spike',
        severity,
        description: `Failure rate ${(rate * 100).toFixed(1)}% over ${windowMinutes}min window (${row.failures}/${row.total})`,
        metrics: { total: row.total, failures: row.failures, rate },
        threshold_value: FAILURE_RATE_THRESHOLD,
        actual_value: rate,
        detection_method: 'ratio_threshold',
      });
    } catch {
      return null;
    }
  }

  /**
   * Detect latency spikes in tool invocations.
   */
  detectLatencySpike(windowMinutes: number = 15): Anomaly | null {
    try {
      // Get baseline (1 hour before window) and current window
      const baseline = this.db.prepare(`
        SELECT AVG(duration_ms) AS avg_latency
        FROM cortex_tool_invocations
        WHERE created_at BETWEEN datetime('now', '-75 minutes') AND datetime('now', '-' || ? || ' minutes')
      `).get(windowMinutes) as { avg_latency: number | null } | undefined;

      const current = this.db.prepare(`
        SELECT AVG(duration_ms) AS avg_latency, COUNT(*) AS cnt
        FROM cortex_tool_invocations
        WHERE created_at > datetime('now', '-' || ? || ' minutes')
      `).get(windowMinutes) as { avg_latency: number | null; cnt: number } | undefined;

      if (!baseline?.avg_latency || !current?.avg_latency || current.cnt < 5) return null;

      const ratio = current.avg_latency / baseline.avg_latency;
      if (ratio < LATENCY_MULTIPLIER) return null;

      const severity: Anomaly['severity'] = ratio >= 5 ? 'critical' : ratio >= 3 ? 'warning' : 'info';

      return this.recordAnomaly({
        anomaly_type: 'latency_spike',
        severity,
        description: `Latency ${ratio.toFixed(1)}x baseline (${current.avg_latency.toFixed(0)}ms vs ${baseline.avg_latency.toFixed(0)}ms)`,
        metrics: { baseline_ms: baseline.avg_latency, current_ms: current.avg_latency, ratio },
        threshold_value: LATENCY_MULTIPLIER,
        actual_value: ratio,
        detection_method: 'baseline_comparison',
      });
    } catch {
      return null;
    }
  }

  /**
   * Detect unusual surge in policy denials.
   */
  detectPolicyViolationSurge(windowMinutes: number = 15): Anomaly | null {
    try {
      const row = this.db.prepare(`
        SELECT
          COUNT(*) AS total,
          COUNT(CASE WHEN outcome = 'deny' THEN 1 END) AS denials
        FROM cortex_policy_decisions
        WHERE created_at > datetime('now', '-' || ? || ' minutes')
      `).get(windowMinutes) as { total: number; denials: number } | undefined;

      if (!row || row.total < 5) return null;

      const rate = row.denials / row.total;
      if (rate < POLICY_DENY_THRESHOLD) return null;

      const severity: Anomaly['severity'] = rate >= 0.6 ? 'critical' : 'warning';

      return this.recordAnomaly({
        anomaly_type: 'policy_violation_surge',
        severity,
        description: `Policy denial rate ${(rate * 100).toFixed(1)}% over ${windowMinutes}min (${row.denials}/${row.total})`,
        metrics: { total: row.total, denials: row.denials, rate },
        threshold_value: POLICY_DENY_THRESHOLD,
        actual_value: rate,
        detection_method: 'ratio_threshold',
      });
    } catch {
      return null;
    }
  }

  /**
   * Detect traces missing required evidence checkpoints.
   */
  detectEvidenceGaps(): Anomaly | null {
    try {
      // Find traces in the last hour that have audit events but no evidence checkpoints
      const row = this.db.prepare(`
        SELECT COUNT(DISTINCT ae.subject_id) AS gap_count
        FROM cortex_audit_events ae
        LEFT JOIN cortex_evidence_checkpoints ec ON ec.trace_id = ae.event_id
        WHERE ae.timestamp > datetime('now', '-1 hour')
          AND ae.kind IN ('tool_execution', 'workflow_step')
          AND ec.checkpoint_id IS NULL
      `).get() as { gap_count: number } | undefined;

      if (!row || row.gap_count < EVIDENCE_GAP_THRESHOLD) return null;

      return this.recordAnomaly({
        anomaly_type: 'evidence_gap',
        severity: row.gap_count >= 10 ? 'critical' : 'warning',
        description: `${row.gap_count} traces missing evidence checkpoints in last hour`,
        metrics: { gap_count: row.gap_count },
        threshold_value: EVIDENCE_GAP_THRESHOLD,
        actual_value: row.gap_count,
        detection_method: 'join_check',
      });
    } catch {
      return null;
    }
  }

  /**
   * Detect audit chain integrity violations.
   */
  detectChainBreaks(): Anomaly | null {
    try {
      // Verify last N audit events for hash chain consistency
      const events = this.db.prepare(`
        SELECT event_id, evidence_sha256, prev_event_hash
        FROM cortex_audit_events
        ORDER BY timestamp DESC
        LIMIT 50
      `).all() as { event_id: string; evidence_sha256: string; prev_event_hash: string }[];

      if (events.length < 2) return null;

      // Reverse to chronological order
      events.reverse();

      let breaks = 0;
      for (let i = 1; i < events.length; i++) {
        if (events[i].prev_event_hash !== events[i - 1].evidence_sha256) {
          breaks++;
        }
      }

      if (breaks === 0) return null;

      return this.recordAnomaly({
        anomaly_type: 'chain_break',
        severity: 'critical',
        description: `${breaks} audit chain break(s) detected in last 50 events`,
        metrics: { breaks, events_checked: events.length },
        threshold_value: 0,
        actual_value: breaks,
        detection_method: 'chain_walk',
      });
    } catch {
      return null;
    }
  }

  /**
   * Detect multiple tools/circuits failing simultaneously.
   */
  detectCircuitBreakerCascade(): Anomaly | null {
    try {
      // Check for multiple distinct tools failing in quick succession
      const row = this.db.prepare(`
        SELECT COUNT(DISTINCT tool_id) AS failing_tools
        FROM cortex_tool_invocations
        WHERE status = 'error'
          AND created_at > datetime('now', '-5 minutes')
      `).get() as { failing_tools: number } | undefined;

      if (!row || row.failing_tools < CASCADE_THRESHOLD) return null;

      return this.recordAnomaly({
        anomaly_type: 'circuit_breaker_cascade',
        severity: 'critical',
        description: `${row.failing_tools} distinct tools failing in last 5 minutes`,
        metrics: { failing_tools: row.failing_tools },
        threshold_value: CASCADE_THRESHOLD,
        actual_value: row.failing_tools,
        detection_method: 'distinct_count',
      });
    } catch {
      return null;
    }
  }

  /**
   * Acknowledge an anomaly.
   */
  acknowledge(anomalyId: string, acknowledgedBy: string): void {
    this.db.prepare(`
      UPDATE cortex_anomalies
      SET acknowledged = 1, acknowledged_by = ?
      WHERE anomaly_id = ?
    `).run(acknowledgedBy, anomalyId);
  }

  /**
   * Mark an anomaly as resolved.
   */
  resolve(anomalyId: string): void {
    this.db.prepare(`
      UPDATE cortex_anomalies SET resolved_at = datetime('now') WHERE anomaly_id = ?
    `).run(anomalyId);
  }

  /**
   * Get active (unresolved) anomalies with optional filtering.
   */
  getActive(opts?: { severity?: string; type?: string }): Anomaly[] {
    let sql = 'SELECT * FROM cortex_anomalies WHERE resolved_at IS NULL';
    const params: unknown[] = [];

    if (opts?.severity) {
      sql += ' AND severity = ?';
      params.push(opts.severity);
    }
    if (opts?.type) {
      sql += ' AND anomaly_type = ?';
      params.push(opts.type);
    }
    sql += ' ORDER BY created_at DESC';

    return this.db.prepare(sql).all(...params) as Anomaly[];
  }

  /**
   * Get historical anomalies.
   */
  getHistory(opts?: { limit?: number; since?: string }): Anomaly[] {
    let sql = 'SELECT * FROM cortex_anomalies WHERE 1=1';
    const params: unknown[] = [];

    if (opts?.since) {
      sql += ' AND created_at >= ?';
      params.push(opts.since);
    }
    sql += ' ORDER BY created_at DESC';
    if (opts?.limit) {
      sql += ' LIMIT ?';
      params.push(opts.limit);
    }

    return this.db.prepare(sql).all(...params) as Anomaly[];
  }

  // ── Internal ──

  private recordAnomaly(input: {
    anomaly_type: string;
    severity: Anomaly['severity'];
    description: string;
    metrics: Record<string, any>;
    threshold_value: number;
    actual_value: number;
    detection_method: string;
  }): Anomaly {
    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO cortex_anomalies
        (anomaly_id, anomaly_type, severity, description, metrics_json,
         threshold_value, actual_value, detection_method, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      input.anomaly_type,
      input.severity,
      input.description,
      JSON.stringify(input.metrics),
      input.threshold_value,
      input.actual_value,
      input.detection_method,
      now,
    );

    this.log.warn({ anomaly_id: id, type: input.anomaly_type, severity: input.severity }, input.description);

    return {
      anomaly_id: id,
      anomaly_type: input.anomaly_type,
      severity: input.severity,
      description: input.description,
      metrics_json: JSON.stringify(input.metrics),
      threshold_value: input.threshold_value,
      actual_value: input.actual_value,
      detection_method: input.detection_method,
      auto_response: null,
      acknowledged: 0,
      acknowledged_by: null,
      created_at: now,
      resolved_at: null,
    };
  }
}
