/**
 * Cortex SecurityAgent — anomaly detection + threat assessment + mitigation.
 *
 * Composes over SystemMonitor, CircuitBreakerRegistry, and MemoryService
 * to detect and assess security anomalies in the Cortex execution pipeline.
 */

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import { BaseAgent } from './baseAgent.js';
import type { EventBus } from './eventBus.js';
import type { SystemMonitor } from '../systemMonitor.js';
import type { CircuitBreakerRegistry } from '../circuitBreaker.js';
import type { MemoryService } from '../memoryService.js';

// ── Types ──

export type ThreatLevel = 'none' | 'low' | 'medium' | 'high' | 'critical';

export interface SecurityAnomaly {
  anomaly_id: string;
  anomaly_type: string;
  severity: 'info' | 'warning' | 'critical';
  description: string;
  actual_value?: number;
  threshold_value?: number;
  detected_at: string;
  acknowledged_by?: string;
  resolved_at?: string;
}

export interface SecurityScanResult {
  anomalies: SecurityAnomaly[];
  scan_duration_ms: number;
  detectors_run: string[];
  scanned_at: string;
}

export interface ThreatAssessment {
  threat_level: ThreatLevel;
  score: number;
  factors: Array<{ factor: string; score: number; weight: number }>;
  active_anomalies: number;
  circuit_breakers_open: number;
  recommendation: string;
  assessed_at: string;
}

// ── SecurityAgent ──

export class SecurityAgent extends BaseAgent {
  private readonly systemMonitor: SystemMonitor;
  private readonly circuitBreaker: CircuitBreakerRegistry;
  private readonly memory: MemoryService;
  private periodicScanTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    bus: EventBus,
    db: Database,
    systemMonitor: SystemMonitor,
    circuitBreaker: CircuitBreakerRegistry,
    memory: MemoryService,
  ) {
    super('agent_security', 'security', 'Anomaly detection, threat assessment, and mitigation', bus, db);
    this.systemMonitor = systemMonitor;
    this.circuitBreaker = circuitBreaker;
    this.memory = memory;
  }

  initialize(): void {
    // Track execution failures for anomaly detection
    this.subscribe('execution.step_failed', (event) => {
      this.trackFailure(event.payload);
    });

    this.subscribe('execution.workflow_failed', (event) => {
      this.trackFailure(event.payload);
    });

    // Track governance violations
    this.subscribe('governance.violation', (event) => {
      this.trackViolation(event.payload);
    });

    this.setStatus('ready');
  }

  /**
   * Run a full security scan across all detectors.
   */
  scan(): SecurityScanResult {
    this.setStatus('busy');
    const startMs = Date.now();
    const anomalies: SecurityAnomaly[] = [];
    const detectorsRun: string[] = [];

    // Detector 1: Failure spike
    detectorsRun.push('failure_spike');
    const failureAnomaly = this.detectFailureSpike();
    if (failureAnomaly) anomalies.push(failureAnomaly);

    // Detector 2: Latency spike
    detectorsRun.push('latency_spike');
    const latencyAnomaly = this.detectLatencySpike();
    if (latencyAnomaly) anomalies.push(latencyAnomaly);

    // Detector 3: Policy violation surge
    detectorsRun.push('policy_violation_surge');
    const violationAnomaly = this.detectPolicyViolationSurge();
    if (violationAnomaly) anomalies.push(violationAnomaly);

    // Detector 4: Evidence gaps
    detectorsRun.push('evidence_gaps');
    const gapAnomaly = this.detectEvidenceGaps();
    if (gapAnomaly) anomalies.push(gapAnomaly);

    // Detector 5: Circuit breaker cascade
    detectorsRun.push('circuit_breaker_cascade');
    const cbAnomaly = this.detectCircuitBreakerCascade();
    if (cbAnomaly) anomalies.push(cbAnomaly);

    // Persist and emit anomalies
    for (const anomaly of anomalies) {
      this.persistAnomaly(anomaly);
      this.emit('security.anomaly_detected', {
        anomaly_id: anomaly.anomaly_id,
        anomaly_type: anomaly.anomaly_type,
        severity: anomaly.severity,
      });
    }

    const result: SecurityScanResult = {
      anomalies,
      scan_duration_ms: Date.now() - startMs,
      detectors_run: detectorsRun,
      scanned_at: new Date().toISOString(),
    };

    this.emit('security.scan_complete', {
      anomaly_count: anomalies.length,
      scan_duration_ms: result.scan_duration_ms,
    });

    this.setStatus('ready');
    return result;
  }

  /**
   * Assess overall threat level based on active anomalies and system state.
   */
  assessThreat(): ThreatAssessment {
    const factors: Array<{ factor: string; score: number; weight: number }> = [];

    // Factor 1: Active anomalies
    const activeAnomalies = this.getActiveAnomalies();
    const anomalyScore = Math.min(activeAnomalies.length * 20, 100);
    factors.push({ factor: 'active_anomalies', score: anomalyScore, weight: 0.30 });

    // Factor 2: Circuit breaker health
    const cbHealth = this.circuitBreaker.getHealthSummary();
    const cbScore = (cbHealth.degraded * 30 + cbHealth.offline * 60);
    factors.push({ factor: 'circuit_breaker_health', score: Math.min(cbScore, 100), weight: 0.25 });

    // Factor 3: Recent error rate from memory
    const anomalyDetections = this.memory.detectOperationalAnomalies();
    const errorScore = Math.min(anomalyDetections.length * 15, 100);
    factors.push({ factor: 'operational_errors', score: errorScore, weight: 0.25 });

    // Factor 4: System health
    const health = this.systemMonitor.healthCheck();
    const healthScore = health.health === 'healthy' ? 0
      : health.health === 'degraded' ? 40
      : 80;
    factors.push({ factor: 'system_health', score: healthScore, weight: 0.20 });

    // Weighted total
    const totalScore = factors.reduce((sum, f) => sum + f.score * f.weight, 0);

    // Map score to threat level
    const threatLevel: ThreatLevel =
      totalScore >= 80 ? 'critical'
      : totalScore >= 60 ? 'high'
      : totalScore >= 40 ? 'medium'
      : totalScore >= 20 ? 'low'
      : 'none';

    const recommendation =
      threatLevel === 'critical' ? 'Immediate investigation required. Consider pausing non-critical operations.'
      : threatLevel === 'high' ? 'Active monitoring required. Review recent failures and anomalies.'
      : threatLevel === 'medium' ? 'Elevated risk detected. Monitor for escalation.'
      : threatLevel === 'low' ? 'Minor issues detected. Continue normal operations.'
      : 'All systems nominal.';

    return {
      threat_level: threatLevel,
      score: Math.round(totalScore),
      factors,
      active_anomalies: activeAnomalies.length,
      circuit_breakers_open: cbHealth.offline,
      recommendation,
      assessed_at: new Date().toISOString(),
    };
  }

  /**
   * Acknowledge an anomaly.
   */
  acknowledgeAnomaly(anomalyId: string, acknowledgedBy: string): void {
    try {
      this.db.prepare(`
        UPDATE cortex_agent_events
        SET payload_json = json_set(payload_json, '$.acknowledged', 1, '$.acknowledged_by', ?)
        WHERE event_id = ?
      `).run(acknowledgedBy, anomalyId);
    } catch {
      // Best-effort
    }
  }

  /**
   * Resolve an anomaly.
   */
  resolveAnomaly(anomalyId: string): void {
    try {
      this.db.prepare(`
        UPDATE cortex_agent_events
        SET payload_json = json_set(payload_json, '$.resolved_at', ?)
        WHERE event_id = ?
      `).run(new Date().toISOString(), anomalyId);

      this.emit('security.threat_mitigated', {
        anomaly_id: anomalyId,
        resolved_at: new Date().toISOString(),
      });
    } catch {
      // Best-effort
    }
  }

  /**
   * Get active (unresolved) anomalies.
   */
  getActiveAnomalies(opts?: { severity?: string }): SecurityAnomaly[] {
    try {
      let sql = `
        SELECT event_id, payload_json, created_at
        FROM cortex_agent_events
        WHERE event_type = 'security.anomaly_detected'
          AND json_extract(payload_json, '$.resolved_at') IS NULL
      `;
      const params: unknown[] = [];

      if (opts?.severity) {
        sql += ` AND json_extract(payload_json, '$.severity') = ?`;
        params.push(opts.severity);
      }

      sql += ` ORDER BY created_at DESC LIMIT 100`;

      const rows = this.db.prepare(sql).all(...params) as Array<{ event_id: string; payload_json: string; created_at: string }>;
      return rows.map((r) => {
        const payload = JSON.parse(r.payload_json);
        return {
          anomaly_id: r.event_id,
          anomaly_type: payload.anomaly_type ?? 'unknown',
          severity: payload.severity ?? 'info',
          description: payload.description ?? '',
          actual_value: payload.actual_value,
          threshold_value: payload.threshold_value,
          detected_at: r.created_at,
          acknowledged_by: payload.acknowledged_by,
          resolved_at: payload.resolved_at,
        };
      });
    } catch {
      return [];
    }
  }

  /**
   * Start periodic security scanning.
   */
  startPeriodicScan(intervalMs: number = 60_000): void {
    this.stopPeriodicScan();
    this.periodicScanTimer = setInterval(() => {
      try {
        this.scan();
      } catch {
        this.recordError();
      }
    }, intervalMs);
  }

  /**
   * Stop periodic scanning.
   */
  stopPeriodicScan(): void {
    if (this.periodicScanTimer) {
      clearInterval(this.periodicScanTimer);
      this.periodicScanTimer = null;
    }
  }

  override shutdown(): void {
    this.stopPeriodicScan();
    super.shutdown();
  }

  // ── Private detectors ──

  private detectFailureSpike(): SecurityAnomaly | null {
    try {
      const row = this.db.prepare(`
        SELECT
          COUNT(*) FILTER (WHERE json_extract(payload_json, '$.status') = 'error') AS failures,
          COUNT(*) AS total
        FROM cortex_agent_events
        WHERE event_type IN ('execution.step_complete', 'execution.step_failed')
          AND created_at > datetime('now', '-15 minutes')
      `).get() as { failures: number; total: number } | undefined;

      if (row && row.total > 5 && (row.failures / row.total) > 0.30) {
        return this.buildAnomaly('failure_spike', 'warning',
          `Failure rate ${Math.round((row.failures / row.total) * 100)}% in last 15 minutes`,
          row.failures / row.total * 100, 30);
      }
    } catch {
      // Table may not exist
    }
    return null;
  }

  private detectLatencySpike(): SecurityAnomaly | null {
    try {
      const row = this.db.prepare(`
        SELECT AVG(CAST(json_extract(payload_json, '$.latency_ms') AS REAL)) AS avg_latency
        FROM cortex_agent_events
        WHERE event_type = 'execution.step_complete'
          AND created_at > datetime('now', '-15 minutes')
          AND json_extract(payload_json, '$.latency_ms') IS NOT NULL
      `).get() as { avg_latency: number | null } | undefined;

      if (row?.avg_latency && row.avg_latency > 5000) {
        return this.buildAnomaly('latency_spike', 'warning',
          `Average latency ${Math.round(row.avg_latency)}ms in last 15 minutes`,
          row.avg_latency, 5000);
      }
    } catch {
      // Best-effort
    }
    return null;
  }

  private detectPolicyViolationSurge(): SecurityAnomaly | null {
    try {
      const row = this.db.prepare(`
        SELECT COUNT(*) AS violations
        FROM cortex_agent_events
        WHERE event_type = 'governance.violation'
          AND created_at > datetime('now', '-15 minutes')
      `).get() as { violations: number } | undefined;

      if (row && row.violations > 5) {
        return this.buildAnomaly('policy_violation_surge', 'critical',
          `${row.violations} policy violations in last 15 minutes`,
          row.violations, 5);
      }
    } catch {
      // Best-effort
    }
    return null;
  }

  private detectEvidenceGaps(): SecurityAnomaly | null {
    try {
      const row = this.db.prepare(`
        SELECT COUNT(*) AS gaps
        FROM cortex_agent_events
        WHERE event_type = 'execution.workflow_complete'
          AND created_at > datetime('now', '-1 hour')
          AND json_extract(payload_json, '$.evidence_complete') = 0
      `).get() as { gaps: number } | undefined;

      if (row && row.gaps > 3) {
        return this.buildAnomaly('evidence_gap', 'warning',
          `${row.gaps} workflows completed with evidence gaps in last hour`,
          row.gaps, 3);
      }
    } catch {
      // Best-effort
    }
    return null;
  }

  private detectCircuitBreakerCascade(): SecurityAnomaly | null {
    const cbHealth = this.circuitBreaker.getHealthSummary();
    if (cbHealth.offline >= 3) {
      return this.buildAnomaly('circuit_breaker_cascade', 'critical',
        `${cbHealth.offline} circuit breakers open simultaneously`,
        cbHealth.offline, 3);
    }
    return null;
  }

  private buildAnomaly(
    type: string, severity: 'info' | 'warning' | 'critical',
    description: string, actualValue?: number, thresholdValue?: number,
  ): SecurityAnomaly {
    return {
      anomaly_id: `anomaly_${randomUUID()}`,
      anomaly_type: type,
      severity,
      description,
      actual_value: actualValue,
      threshold_value: thresholdValue,
      detected_at: new Date().toISOString(),
    };
  }

  private persistAnomaly(anomaly: SecurityAnomaly): void {
    try {
      this.db.prepare(`
        INSERT INTO cortex_agent_events (event_id, event_type, source_agent, payload_json, created_at)
        VALUES (?, 'security.anomaly_detected', ?, ?, ?)
      `).run(
        anomaly.anomaly_id,
        this.agentId,
        JSON.stringify(anomaly),
        anomaly.detected_at,
      );
    } catch {
      // Best-effort
    }
  }

  private trackFailure(payload: Record<string, unknown>): void {
    // Increment internal failure tracking — scan() will detect patterns
    this.lastActivity = new Date().toISOString();
  }

  private trackViolation(payload: Record<string, unknown>): void {
    this.lastActivity = new Date().toISOString();
  }
}
