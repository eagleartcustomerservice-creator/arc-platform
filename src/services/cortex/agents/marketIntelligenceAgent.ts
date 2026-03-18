/**
 * Cortex MarketIntelligenceAgent — market signal extraction + trend analysis.
 *
 * Composes over MemoryService (market intelligence class) to process
 * workflow outputs and extract actionable market signals.
 */

import type { Database } from 'better-sqlite3';
import { BaseAgent } from './baseAgent.js';
import type { EventBus } from './eventBus.js';
import type { MemoryService } from '../memoryService.js';

// ── Types ──

export interface MarketSignalInput {
  signal_type: string;
  metric_name: string;
  metric_value: number;
  category?: string;
  entity_id?: string;
  previous_value?: number;
  detail?: Record<string, unknown>;
}

export interface MarketAnalysis {
  total_signals: number;
  signals_by_type: Record<string, number>;
  trending_categories: Array<{ category: string; metric_name: string; change_pct: number; current_value: number }>;
  recent_signals: Array<{ signal_type: string; category: string | null; metric_name: string; current_value: number; change_pct: number | null; trend: string }>;
  analyzed_at: string;
}

// ── Signal extraction patterns ──

const SIGNAL_PATTERNS: Array<{
  output_key: RegExp;
  signal_type: string;
  extract: (value: unknown) => number;
}> = [
  {
    output_key: /license/i,
    signal_type: 'licensing_activity',
    extract: () => 1,
  },
  {
    output_key: /price|cost|amount/i,
    signal_type: 'pricing_signal',
    extract: (v) => (typeof v === 'number' ? v : 0),
  },
  {
    output_key: /asset|master|artwork/i,
    signal_type: 'asset_activity',
    extract: () => 1,
  },
  {
    output_key: /order|purchase|sale/i,
    signal_type: 'transaction_signal',
    extract: () => 1,
  },
];

// ── MarketIntelligenceAgent ──

export class MarketIntelligenceAgent extends BaseAgent {
  private readonly memory: MemoryService;

  constructor(
    bus: EventBus,
    db: Database,
    memory: MemoryService,
  ) {
    super('agent_market_intelligence', 'market_intelligence', 'Market signal extraction and trend analysis', bus, db);
    this.memory = memory;
  }

  initialize(): void {
    // Process completed workflows for market signals
    this.subscribe('execution.workflow_complete', (event) => {
      const outputs = event.payload.output_keys as string[] | undefined;
      const traceId = event.trace_id;
      if (outputs && traceId) {
        try {
          this.processWorkflowCompletion(
            event.payload as Record<string, unknown>,
            traceId,
          );
        } catch {
          this.recordError();
        }
      }
    });

    this.setStatus('ready');
  }

  /**
   * Record a market signal.
   */
  recordSignal(input: MarketSignalInput): string {
    const recordId = this.memory.recordMarketSignal({
      signal_type: input.signal_type,
      metric_name: input.metric_name,
      metric_value: input.metric_value,
      category: input.category,
      entity_id: input.entity_id,
      previous_value: input.previous_value,
      detail: input.detail,
    });

    this.emit('market.signal', {
      record_id: recordId,
      signal_type: input.signal_type,
      metric_value: input.metric_value,
    });

    return recordId;
  }

  /**
   * Analyze market signals and return aggregated insights.
   */
  analyze(opts?: { windowHours?: number; limit?: number }): MarketAnalysis {
    const windowHours = opts?.windowHours ?? 24;
    const limit = opts?.limit ?? 50;

    const signals = this.memory.getMarketSignals({ limit });
    const trending = this.memory.getTrendingCategories('all', 10);

    // Aggregate by type
    const byType: Record<string, number> = {};
    for (const signal of signals) {
      byType[signal.signal_type] = (byType[signal.signal_type] ?? 0) + 1;
    }

    const analysis: MarketAnalysis = {
      total_signals: signals.length,
      signals_by_type: byType,
      trending_categories: trending,
      recent_signals: signals,
      analyzed_at: new Date().toISOString(),
    };

    // Emit trend if significant activity detected
    if (signals.length > 10) {
      const topType = Object.entries(byType).sort((a, b) => b[1] - a[1])[0];
      if (topType) {
        this.emit('market.trend_detected', {
          trend_type: topType[0],
          signal_count: topType[1],
          window_hours: windowHours,
        });
      }
    }

    return analysis;
  }

  /**
   * Get time series data for a specific metric.
   */
  getTimeSeries(metricName: string, opts?: { category?: string; since?: string; limit?: number }) {
    return this.memory.getMetricTimeSeries(metricName, opts);
  }

  /**
   * Get trending categories for a signal type.
   */
  getTrending(signalType: string, limit?: number) {
    return this.memory.getTrendingCategories(signalType, limit);
  }

  /**
   * Extract market signals from workflow outputs.
   */
  processWorkflowCompletion(
    outputs: Record<string, unknown>,
    traceId: string,
  ): void {
    for (const [key, value] of Object.entries(outputs)) {
      for (const pattern of SIGNAL_PATTERNS) {
        if (pattern.output_key.test(key)) {
          try {
            this.recordSignal({
              signal_type: pattern.signal_type,
              metric_name: key,
              metric_value: pattern.extract(value),
              category: key,
              detail: { trace_id: traceId, output_key: key },
            });
          } catch {
            // Best-effort signal extraction
          }
          break;
        }
      }
    }
  }
}
