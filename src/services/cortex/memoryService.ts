/**
 * Cortex Memory Service — domain-specific intelligence storage.
 *
 * Four memory classes organized by strategic purpose:
 *   1. Operational Memory  — workflow/tool execution metrics
 *   2. Asset Memory        — asset lifecycle intelligence
 *   3. Governance Memory   — policy/compliance decisions
 *   4. Market Intelligence — trends, demand, pricing signals
 *
 * Composes over:
 *   - CortexAuditWriter (for reading existing audit data)
 *   - CortexMemoryEngine (for short-term/long-term/pattern storage)
 *   - SQLite tables: cortex_operational_memory, cortex_asset_memory,
 *     cortex_governance_memory, cortex_market_intelligence
 *
 * Process chain:
 *   System Event → record() → SQLite storage → query()/analyze() → Planner context
 */

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';

// ── Types ──

export interface OperationalMemoryRecord {
  record_id: string;
  workflow_id: string | null;
  step_id: string | null;
  tool_id: string | null;
  execution_status: 'success' | 'error' | 'timeout' | 'skipped' | 'aborted';
  execution_time_ms: number | null;
  error_code: string | null;
  error_message: string | null;
  context_json: string;
  trace_id: string | null;
  created_at: string;
}

export interface AssetMemoryRecord {
  record_id: string;
  asset_id: string;
  event_type: string;
  creator_id: string | null;
  fingerprint_hash: string | null;
  detail_json: string;
  evidence_refs: string;
  created_at: string;
}

export interface GovernanceMemoryRecord {
  record_id: string;
  decision_id: string | null;
  policy_version: string;
  subject_id: string;
  subject_kind: string;
  action: string;
  object_id: string | null;
  decision_result: 'allow' | 'deny' | 'allow_with_obligations';
  reason_codes: string;
  obligations_json: string;
  evidence_hash: string | null;
  trace_id: string | null;
  created_at: string;
}

export interface MarketIntelligenceRecord {
  record_id: string;
  signal_type: string;
  category: string | null;
  entity_id: string | null;
  metric_name: string;
  metric_value: number;
  previous_value: number | null;
  change_pct: number | null;
  period: string;
  detail_json: string;
  created_at: string;
}

export interface OperationalInsight {
  tool_id: string;
  total_executions: number;
  success_count: number;
  error_count: number;
  success_rate: number;
  avg_execution_ms: number;
  p95_execution_ms: number;
}

export interface AssetLineage {
  asset_id: string;
  events: AssetMemoryRecord[];
  event_count: number;
  first_seen: string;
  last_activity: string;
}

export interface GovernanceSummary {
  total_decisions: number;
  allow_count: number;
  deny_count: number;
  obligation_count: number;
  deny_rate: number;
  top_denied_actions: Array<{ action: string; count: number }>;
}

export interface MarketSignal {
  signal_type: string;
  category: string | null;
  metric_name: string;
  current_value: number;
  change_pct: number | null;
  trend: 'rising' | 'falling' | 'stable';
}

export interface MemoryContext {
  operational: OperationalInsight[];
  recent_governance: GovernanceMemoryRecord[];
  market_signals: MarketSignal[];
}

// ── Memory Service ──

export class MemoryService {
  constructor(private readonly db: Database) {}

  // ════════════════════════════════════════════
  // 1. OPERATIONAL MEMORY
  // ════════════════════════════════════════════

  /**
   * Record a workflow step execution.
   */
  recordOperation(input: {
    workflow_id?: string;
    step_id?: string;
    tool_id?: string;
    execution_status: OperationalMemoryRecord['execution_status'];
    execution_time_ms?: number;
    error_code?: string;
    error_message?: string;
    context?: Record<string, unknown>;
    trace_id?: string;
  }): string {
    const id = randomUUID();
    try {
      this.db.prepare(`
        INSERT INTO cortex_operational_memory
          (record_id, workflow_id, step_id, tool_id, execution_status,
           execution_time_ms, error_code, error_message, context_json, trace_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        input.workflow_id ?? null,
        input.step_id ?? null,
        input.tool_id ?? null,
        input.execution_status,
        input.execution_time_ms ?? null,
        input.error_code ?? null,
        input.error_message ?? null,
        JSON.stringify(input.context ?? {}),
        input.trace_id ?? null,
        new Date().toISOString(),
      );
    } catch { /* table may not exist */ }
    return id;
  }

  /**
   * Query operational memory with filters.
   */
  queryOperations(opts?: {
    workflow_id?: string;
    tool_id?: string;
    status?: string;
    since?: string;
    limit?: number;
  }): OperationalMemoryRecord[] {
    try {
      let sql = 'SELECT * FROM cortex_operational_memory WHERE 1=1';
      const params: unknown[] = [];

      if (opts?.workflow_id) { sql += ' AND workflow_id = ?'; params.push(opts.workflow_id); }
      if (opts?.tool_id) { sql += ' AND tool_id = ?'; params.push(opts.tool_id); }
      if (opts?.status) { sql += ' AND execution_status = ?'; params.push(opts.status); }
      if (opts?.since) { sql += ' AND created_at >= ?'; params.push(opts.since); }
      sql += ' ORDER BY created_at DESC';
      if (opts?.limit) { sql += ' LIMIT ?'; params.push(opts.limit); }

      return this.db.prepare(sql).all(...params) as OperationalMemoryRecord[];
    } catch { return []; }
  }

  /**
   * Compute tool reliability insights.
   */
  getToolInsights(windowHours: number = 24): OperationalInsight[] {
    try {
      const rows = this.db.prepare(`
        SELECT
          tool_id,
          COUNT(*) AS total_executions,
          COUNT(CASE WHEN execution_status = 'success' THEN 1 END) AS success_count,
          COUNT(CASE WHEN execution_status = 'error' THEN 1 END) AS error_count,
          AVG(execution_time_ms) AS avg_execution_ms
        FROM cortex_operational_memory
        WHERE tool_id IS NOT NULL
          AND created_at > datetime('now', '-' || ? || ' hours')
        GROUP BY tool_id
        ORDER BY total_executions DESC
      `).all(windowHours) as Array<{
        tool_id: string;
        total_executions: number;
        success_count: number;
        error_count: number;
        avg_execution_ms: number | null;
      }>;

      return rows.map((r) => ({
        tool_id: r.tool_id,
        total_executions: r.total_executions,
        success_count: r.success_count,
        error_count: r.error_count,
        success_rate: r.total_executions > 0 ? r.success_count / r.total_executions : 0,
        avg_execution_ms: r.avg_execution_ms ?? 0,
        p95_execution_ms: this.computeP95(r.tool_id, windowHours),
      }));
    } catch { return []; }
  }

  /**
   * Detect operational anomalies (tools with high failure rates).
   */
  detectOperationalAnomalies(threshold: number = 0.1): Array<{
    tool_id: string;
    failure_rate: number;
    sample_errors: string[];
  }> {
    const insights = this.getToolInsights(1); // Last hour
    const anomalies: Array<{ tool_id: string; failure_rate: number; sample_errors: string[] }> = [];

    for (const insight of insights) {
      if (insight.total_executions < 5) continue;
      const failureRate = insight.error_count / insight.total_executions;
      if (failureRate > threshold) {
        const errors = this.getRecentErrors(insight.tool_id, 3);
        anomalies.push({
          tool_id: insight.tool_id,
          failure_rate: failureRate,
          sample_errors: errors,
        });
      }
    }

    return anomalies;
  }

  // ════════════════════════════════════════════
  // 2. ASSET MEMORY
  // ════════════════════════════════════════════

  /**
   * Record an asset lifecycle event.
   */
  recordAssetEvent(input: {
    asset_id: string;
    event_type: AssetMemoryRecord['event_type'];
    creator_id?: string;
    fingerprint_hash?: string;
    detail?: Record<string, unknown>;
    evidence_refs?: string[];
  }): string {
    const id = randomUUID();
    try {
      this.db.prepare(`
        INSERT INTO cortex_asset_memory
          (record_id, asset_id, event_type, creator_id, fingerprint_hash,
           detail_json, evidence_refs, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        input.asset_id,
        input.event_type,
        input.creator_id ?? null,
        input.fingerprint_hash ?? null,
        JSON.stringify(input.detail ?? {}),
        JSON.stringify(input.evidence_refs ?? []),
        new Date().toISOString(),
      );
    } catch { /* table may not exist */ }
    return id;
  }

  /**
   * Get complete lineage for an asset.
   */
  getAssetLineage(assetId: string): AssetLineage {
    try {
      const events = this.db.prepare(`
        SELECT * FROM cortex_asset_memory
        WHERE asset_id = ?
        ORDER BY created_at ASC
      `).all(assetId) as AssetMemoryRecord[];

      return {
        asset_id: assetId,
        events,
        event_count: events.length,
        first_seen: events[0]?.created_at ?? '',
        last_activity: events[events.length - 1]?.created_at ?? '',
      };
    } catch {
      return { asset_id: assetId, events: [], event_count: 0, first_seen: '', last_activity: '' };
    }
  }

  /**
   * Query asset events by type.
   */
  queryAssetEvents(opts?: {
    asset_id?: string;
    event_type?: string;
    creator_id?: string;
    since?: string;
    limit?: number;
  }): AssetMemoryRecord[] {
    try {
      let sql = 'SELECT * FROM cortex_asset_memory WHERE 1=1';
      const params: unknown[] = [];

      if (opts?.asset_id) { sql += ' AND asset_id = ?'; params.push(opts.asset_id); }
      if (opts?.event_type) { sql += ' AND event_type = ?'; params.push(opts.event_type); }
      if (opts?.creator_id) { sql += ' AND creator_id = ?'; params.push(opts.creator_id); }
      if (opts?.since) { sql += ' AND created_at >= ?'; params.push(opts.since); }
      sql += ' ORDER BY created_at DESC';
      if (opts?.limit) { sql += ' LIMIT ?'; params.push(opts.limit); }

      return this.db.prepare(sql).all(...params) as AssetMemoryRecord[];
    } catch { return []; }
  }

  /**
   * Get assets by creator with event counts.
   */
  getCreatorAssetSummary(creatorId: string): Array<{
    asset_id: string;
    event_count: number;
    last_activity: string;
    event_types: string[];
  }> {
    try {
      const rows = this.db.prepare(`
        SELECT
          asset_id,
          COUNT(*) AS event_count,
          MAX(created_at) AS last_activity,
          GROUP_CONCAT(DISTINCT event_type) AS event_types_csv
        FROM cortex_asset_memory
        WHERE creator_id = ?
        GROUP BY asset_id
        ORDER BY last_activity DESC
      `).all(creatorId) as Array<{
        asset_id: string;
        event_count: number;
        last_activity: string;
        event_types_csv: string;
      }>;

      return rows.map((r) => ({
        asset_id: r.asset_id,
        event_count: r.event_count,
        last_activity: r.last_activity,
        event_types: r.event_types_csv?.split(',') ?? [],
      }));
    } catch { return []; }
  }

  // ════════════════════════════════════════════
  // 3. GOVERNANCE MEMORY
  // ════════════════════════════════════════════

  /**
   * Record a governance/policy decision.
   */
  recordGovernanceDecision(input: {
    decision_id?: string;
    policy_version: string;
    subject_id: string;
    subject_kind: string;
    action: string;
    object_id?: string;
    decision_result: GovernanceMemoryRecord['decision_result'];
    reason_codes?: string[];
    obligations?: unknown[];
    evidence_hash?: string;
    trace_id?: string;
  }): string {
    const id = randomUUID();
    try {
      this.db.prepare(`
        INSERT INTO cortex_governance_memory
          (record_id, decision_id, policy_version, subject_id, subject_kind,
           action, object_id, decision_result, reason_codes, obligations_json,
           evidence_hash, trace_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        input.decision_id ?? null,
        input.policy_version,
        input.subject_id,
        input.subject_kind,
        input.action,
        input.object_id ?? null,
        input.decision_result,
        JSON.stringify(input.reason_codes ?? []),
        JSON.stringify(input.obligations ?? []),
        input.evidence_hash ?? null,
        input.trace_id ?? null,
        new Date().toISOString(),
      );
    } catch { /* table may not exist */ }
    return id;
  }

  /**
   * Get governance summary statistics.
   */
  getGovernanceSummary(windowHours: number = 24): GovernanceSummary {
    try {
      const row = this.db.prepare(`
        SELECT
          COUNT(*) AS total_decisions,
          COUNT(CASE WHEN decision_result = 'allow' THEN 1 END) AS allow_count,
          COUNT(CASE WHEN decision_result = 'deny' THEN 1 END) AS deny_count,
          COUNT(CASE WHEN decision_result = 'allow_with_obligations' THEN 1 END) AS obligation_count
        FROM cortex_governance_memory
        WHERE created_at > datetime('now', '-' || ? || ' hours')
      `).get(windowHours) as {
        total_decisions: number;
        allow_count: number;
        deny_count: number;
        obligation_count: number;
      };

      const topDenied = this.db.prepare(`
        SELECT action, COUNT(*) AS cnt
        FROM cortex_governance_memory
        WHERE decision_result = 'deny'
          AND created_at > datetime('now', '-' || ? || ' hours')
        GROUP BY action
        ORDER BY cnt DESC
        LIMIT 5
      `).all(windowHours) as Array<{ action: string; cnt: number }>;

      return {
        total_decisions: row.total_decisions,
        allow_count: row.allow_count,
        deny_count: row.deny_count,
        obligation_count: row.obligation_count,
        deny_rate: row.total_decisions > 0 ? row.deny_count / row.total_decisions : 0,
        top_denied_actions: topDenied.map((r) => ({ action: r.action, count: r.cnt })),
      };
    } catch {
      return {
        total_decisions: 0, allow_count: 0, deny_count: 0,
        obligation_count: 0, deny_rate: 0, top_denied_actions: [],
      };
    }
  }

  /**
   * Query governance decisions by subject.
   */
  queryGovernanceBySubject(subjectId: string, opts?: {
    action?: string;
    result?: string;
    limit?: number;
  }): GovernanceMemoryRecord[] {
    try {
      let sql = 'SELECT * FROM cortex_governance_memory WHERE subject_id = ?';
      const params: unknown[] = [subjectId];

      if (opts?.action) { sql += ' AND action = ?'; params.push(opts.action); }
      if (opts?.result) { sql += ' AND decision_result = ?'; params.push(opts.result); }
      sql += ' ORDER BY created_at DESC';
      if (opts?.limit) { sql += ' LIMIT ?'; params.push(opts.limit); }

      return this.db.prepare(sql).all(...params) as GovernanceMemoryRecord[];
    } catch { return []; }
  }

  // ════════════════════════════════════════════
  // 4. MARKET INTELLIGENCE MEMORY
  // ════════════════════════════════════════════

  /**
   * Record a market intelligence signal.
   */
  recordMarketSignal(input: {
    signal_type: string;
    category?: string;
    entity_id?: string;
    metric_name: string;
    metric_value: number;
    previous_value?: number;
    period?: string;
    detail?: Record<string, unknown>;
  }): string {
    const id = randomUUID();
    const changePct = input.previous_value != null && input.previous_value !== 0
      ? ((input.metric_value - input.previous_value) / Math.abs(input.previous_value)) * 100
      : null;

    try {
      this.db.prepare(`
        INSERT INTO cortex_market_intelligence
          (record_id, signal_type, category, entity_id, metric_name,
           metric_value, previous_value, change_pct, period, detail_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        input.signal_type,
        input.category ?? null,
        input.entity_id ?? null,
        input.metric_name,
        input.metric_value,
        input.previous_value ?? null,
        changePct,
        input.period ?? 'daily',
        JSON.stringify(input.detail ?? {}),
        new Date().toISOString(),
      );
    } catch { /* table may not exist */ }
    return id;
  }

  /**
   * Get latest market signals with trend direction.
   */
  getMarketSignals(opts?: {
    signal_type?: string;
    category?: string;
    limit?: number;
  }): MarketSignal[] {
    try {
      let sql = `
        SELECT signal_type, category, metric_name, metric_value, change_pct
        FROM cortex_market_intelligence WHERE 1=1
      `;
      const params: unknown[] = [];

      if (opts?.signal_type) { sql += ' AND signal_type = ?'; params.push(opts.signal_type); }
      if (opts?.category) { sql += ' AND category = ?'; params.push(opts.category); }
      sql += ' ORDER BY created_at DESC';
      sql += ` LIMIT ?`;
      params.push(opts?.limit ?? 20);

      const rows = this.db.prepare(sql).all(...params) as Array<{
        signal_type: string;
        category: string | null;
        metric_name: string;
        metric_value: number;
        change_pct: number | null;
      }>;

      return rows.map((r) => ({
        signal_type: r.signal_type,
        category: r.category,
        metric_name: r.metric_name,
        current_value: r.metric_value,
        change_pct: r.change_pct,
        trend: r.change_pct == null ? 'stable' as const
          : r.change_pct > 5 ? 'rising' as const
          : r.change_pct < -5 ? 'falling' as const
          : 'stable' as const,
      }));
    } catch { return []; }
  }

  /**
   * Get trending categories (top movers by change percentage).
   */
  getTrendingCategories(signalType: string, limit: number = 10): Array<{
    category: string;
    metric_name: string;
    change_pct: number;
    current_value: number;
  }> {
    try {
      return this.db.prepare(`
        SELECT category, metric_name, change_pct, metric_value AS current_value
        FROM cortex_market_intelligence
        WHERE signal_type = ?
          AND change_pct IS NOT NULL
          AND category IS NOT NULL
        ORDER BY ABS(change_pct) DESC
        LIMIT ?
      `).all(signalType, limit) as Array<{
        category: string;
        metric_name: string;
        change_pct: number;
        current_value: number;
      }>;
    } catch { return []; }
  }

  /**
   * Compute time-series for a metric.
   */
  getMetricTimeSeries(metricName: string, opts?: {
    category?: string;
    since?: string;
    limit?: number;
  }): Array<{ value: number; created_at: string }> {
    try {
      let sql = 'SELECT metric_value AS value, created_at FROM cortex_market_intelligence WHERE metric_name = ?';
      const params: unknown[] = [metricName];

      if (opts?.category) { sql += ' AND category = ?'; params.push(opts.category); }
      if (opts?.since) { sql += ' AND created_at >= ?'; params.push(opts.since); }
      sql += ' ORDER BY created_at ASC';
      if (opts?.limit) { sql += ' LIMIT ?'; params.push(opts.limit); }

      return this.db.prepare(sql).all(...params) as Array<{ value: number; created_at: string }>;
    } catch { return []; }
  }

  // ════════════════════════════════════════════
  // CONTEXT AGGREGATION (for Planner injection)
  // ════════════════════════════════════════════

  /**
   * Build a memory context snapshot for planner decision-making.
   * Combines operational insights, recent governance, and market signals.
   */
  buildPlannerContext(): MemoryContext {
    return {
      operational: this.getToolInsights(24),
      recent_governance: this.queryGovernanceBySubject('%', { limit: 10 }),
      market_signals: this.getMarketSignals({ limit: 10 }),
    };
  }

  /**
   * Generic event recording (simplified interface).
   */
  record(event: { type: string; data: Record<string, any> }): string {
    switch (event.type) {
      case 'workflow_step_complete':
      case 'workflow_step_error':
      case 'tool_invocation':
        return this.recordOperation({
          workflow_id: event.data.workflow_id,
          step_id: event.data.step_id ?? event.data.step,
          tool_id: event.data.tool_id,
          execution_status: event.data.status ?? (event.type.includes('error') ? 'error' : 'success'),
          execution_time_ms: event.data.execution_time_ms ?? event.data.latency_ms,
          error_code: event.data.error_code,
          error_message: event.data.error_message,
          trace_id: event.data.trace_id,
          context: event.data,
        });

      case 'asset_ingest':
      case 'asset_certify':
      case 'asset_license':
      case 'asset_mint':
      case 'asset_derivative':
        return this.recordAssetEvent({
          asset_id: event.data.asset_id,
          event_type: this.mapAssetEventType(event.type),
          creator_id: event.data.creator_id,
          fingerprint_hash: event.data.fingerprint_hash,
          detail: event.data,
          evidence_refs: event.data.evidence_refs,
        });

      case 'policy_decision':
      case 'governance_decision':
        return this.recordGovernanceDecision({
          decision_id: event.data.decision_id,
          policy_version: event.data.policy_version ?? 'v1',
          subject_id: event.data.subject_id,
          subject_kind: event.data.subject_kind ?? 'user',
          action: event.data.action,
          object_id: event.data.object_id,
          decision_result: event.data.result ?? event.data.decision_result,
          reason_codes: event.data.reason_codes,
          obligations: event.data.obligations,
          evidence_hash: event.data.evidence_hash,
          trace_id: event.data.trace_id,
        });

      case 'market_signal':
        return this.recordMarketSignal({
          signal_type: event.data.signal_type,
          category: event.data.category,
          entity_id: event.data.entity_id,
          metric_name: event.data.metric_name,
          metric_value: event.data.metric_value,
          previous_value: event.data.previous_value,
          detail: event.data,
        });

      default:
        // Fall through — record as operational with unknown type
        return this.recordOperation({
          execution_status: 'success',
          context: { event_type: event.type, ...event.data },
        });
    }
  }

  /**
   * Query across all memory classes by type string.
   */
  query(type: string, opts?: { limit?: number; since?: string }): unknown[] {
    switch (type) {
      case 'operational':
        return this.queryOperations({ since: opts?.since, limit: opts?.limit });
      case 'asset':
        return this.queryAssetEvents({ since: opts?.since, limit: opts?.limit });
      case 'governance':
        return this.queryGovernanceBySubject('%', { limit: opts?.limit });
      case 'market':
        return this.getMarketSignals({ limit: opts?.limit });
      default:
        return this.queryOperations({ since: opts?.since, limit: opts?.limit });
    }
  }

  // ── Internal helpers ──

  private computeP95(toolId: string, windowHours: number): number {
    try {
      const rows = this.db.prepare(`
        SELECT execution_time_ms FROM cortex_operational_memory
        WHERE tool_id = ?
          AND execution_time_ms IS NOT NULL
          AND created_at > datetime('now', '-' || ? || ' hours')
        ORDER BY execution_time_ms ASC
      `).all(toolId, windowHours) as Array<{ execution_time_ms: number }>;

      if (rows.length === 0) return 0;
      const idx = Math.floor(rows.length * 0.95);
      return rows[Math.min(idx, rows.length - 1)].execution_time_ms;
    } catch { return 0; }
  }

  private getRecentErrors(toolId: string, limit: number): string[] {
    try {
      const rows = this.db.prepare(`
        SELECT error_message FROM cortex_operational_memory
        WHERE tool_id = ? AND execution_status = 'error' AND error_message IS NOT NULL
        ORDER BY created_at DESC LIMIT ?
      `).all(toolId, limit) as Array<{ error_message: string }>;
      return rows.map((r) => r.error_message);
    } catch { return []; }
  }

  private mapAssetEventType(eventType: string): AssetMemoryRecord['event_type'] {
    const map: Record<string, string> = {
      'asset_ingest': 'ingest',
      'asset_certify': 'certification',
      'asset_license': 'license_issued',
      'asset_mint': 'mint',
      'asset_derivative': 'derivative_created',
    };
    return (map[eventType] ?? 'ingest') as AssetMemoryRecord['event_type'];
  }
}
