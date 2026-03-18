// ProactiveInsightEngine.ts
// Periodic background intelligence that detects actionable insights
// and emits events for the dashboard notification system.

import type { Database } from 'better-sqlite3';
import type { CortexEventBus } from '../runtime/CortexEventBus.js';
import type { LicensingAdvisor } from './LicensingAdvisor.js';
import type { RevenueAnalytics } from './RevenueAnalytics.js';
import type { CmsAutomationBridge } from './CmsAutomationBridge.js';

interface ProactiveInsightDeps {
  db: Database;
  eventBus: CortexEventBus;
  licensingAdvisor: LicensingAdvisor;
  revenueAnalytics: RevenueAnalytics;
  cmsAutomation: CmsAutomationBridge;
  logger: {
    info: (obj: Record<string, unknown>, msg: string) => void;
    warn: (obj: Record<string, unknown>, msg: string) => void;
  };
  intervalMs?: number;
}

export interface ProactiveInsight {
  insight_type: 'stalled_deals' | 'demand_signal' | 'quality_alert' | 'revenue_trend';
  title: string;
  detail: string;
  severity: 'info' | 'warning' | 'critical';
  actionable: boolean;
  data?: Record<string, unknown>;
}

export class ProactiveInsightEngine {
  private readonly deps: ProactiveInsightDeps;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(deps: ProactiveInsightDeps) {
    this.deps = deps;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const interval = this.deps.intervalMs ?? 30 * 60_000; // 30 minutes default
    this.timer = setInterval(() => this.tick(), interval);
    this.deps.logger.info({ intervalMs: interval }, 'ProactiveInsightEngine started');
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.running = false;
  }

  get isRunning(): boolean {
    return this.running;
  }

  async tick(): Promise<ProactiveInsight[]> {
    const insights: ProactiveInsight[] = [];

    // 1. Check for stalled licensing deals
    try {
      const stalled = this.deps.licensingAdvisor.findStalledDeals();
      if (stalled.length > 0) {
        const insight: ProactiveInsight = {
          insight_type: 'stalled_deals',
          title: `${stalled.length} stalled licensing deal(s)`,
          detail: stalled.slice(0, 3).map((d: any) => `${d.agreement_id ?? d.deal_id}: ${d.days_stalled ?? 0}d idle`).join(', '),
          severity: stalled.length >= 5 ? 'critical' : 'warning',
          actionable: true,
          data: { count: stalled.length, deals: stalled.slice(0, 5) },
        };
        insights.push(insight);
        this.deps.eventBus.publish('insight:generated', insight as unknown as Record<string, unknown>);
      }
    } catch { /* non-critical */ }

    // 2. Detect demand signals
    try {
      const signals = this.deps.revenueAnalytics.detectDemandSignals();
      if (signals.length > 0) {
        const insight: ProactiveInsight = {
          insight_type: 'demand_signal',
          title: `${signals.length} demand signal(s) detected`,
          detail: signals.slice(0, 3).map((s: any) => `${s.master_id ?? s.entity_id}: ${s.signal_type}`).join(', '),
          severity: 'info',
          actionable: true,
          data: { count: signals.length, signals: signals.slice(0, 5) },
        };
        insights.push(insight);
        this.deps.eventBus.publish('notification:proactive', insight as unknown as Record<string, unknown>);
      }
    } catch { /* non-critical */ }

    // 3. CMS quality failures check
    try {
      const batch = this.deps.cmsAutomation.batchAnalyze({ limit: 50 });
      const failureCount = batch.failing_sessions ?? 0;
      if (failureCount >= 3) {
        const insight: ProactiveInsight = {
          insight_type: 'quality_alert',
          title: `${failureCount} CMS sessions failing quality checks`,
          detail: `${failureCount} out of ${batch.total_sessions} sessions have CIEDE2000 failures`,
          severity: failureCount >= 10 ? 'critical' : 'warning',
          actionable: true,
          data: { failing: failureCount, total: batch.total_sessions },
        };
        insights.push(insight);
        this.deps.eventBus.publish('alert:intelligence', insight as unknown as Record<string, unknown>);
      }
    } catch { /* non-critical */ }

    if (insights.length > 0) {
      this.deps.logger.info(
        { insight_count: insights.length, types: insights.map((i) => i.insight_type) },
        'ProactiveInsightEngine generated insights',
      );
    }

    return insights;
  }
}
