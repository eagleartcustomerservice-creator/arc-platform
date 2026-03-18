/**
 * LicensingAdvisor — intelligent deal scoring, pricing, pipeline analytics,
 * and renewal prediction from real licensing DB data.
 */

import type { Database } from 'better-sqlite3';

// ── Types ──

export interface DealScore {
  deal_id: string;
  score: number;
  factors: Record<string, number>;
  recommended_action: string;
}

export interface PricingRecommendation {
  base_price_cents: number;
  recommended_price_cents: number;
  multiplier: number;
  reasoning: string;
  comparables_count: number;
}

export interface StalledDeal {
  deal_id: string;
  stage: string;
  days_stalled: number;
  org_name: string;
  recommended_action: string;
}

export interface RenewalPrediction {
  license_id: string;
  renewal_probability: number;
  factors: Record<string, number>;
  expires_at: string;
}

export interface ClientAssetMatch {
  org_id: string;
  org_name: string;
  relevance_score: number;
  active_licenses: number;
}

export interface PipelineHealth {
  total_deals: number;
  by_stage: Record<string, number>;
  avg_deal_value_cents: number;
  conversion_rate: number;
  total_pipeline_value_cents: number;
}

// ── Safe query ──

function safeQuery<T>(db: Database, fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

// ── Stage weights ──

const STAGE_PROGRESS: Record<string, number> = {
  inquiry: 10, qualified: 25, proposal: 40, negotiation: 55,
  legal_review: 70, pending_approval: 80, approved: 90, active: 95,
  closed_won: 100, closed_lost: 0,
};

const STALLED_ACTIONS: Record<string, string> = {
  inquiry: 'Schedule follow-up call',
  qualified: 'Schedule follow-up call',
  proposal: 'Send revised proposal',
  negotiation: 'Escalate to senior rep',
  legal_review: 'Follow up with legal team',
  pending_approval: 'Request approval status update',
};

// ── Advisor ──

export class LicensingAdvisor {
  private db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  /**
   * Multi-factor deal scoring (0-100).
   */
  scoreDeal(dealId: string): DealScore | null {
    return safeQuery(this.db, () => {
      const deal = this.db.prepare(`
        SELECT d.deal_id, d.stage, d.total_value_cents, d.org_id, d.updated_at
        FROM licensing_deals d
        WHERE d.deal_id = ?
      `).get(dealId) as any;

      if (!deal) return null;

      // Stage progress (0.35 weight)
      const stageScore = (STAGE_PROGRESS[deal.stage] ?? 0) / 100;

      // Deal value (0.20 weight) — cap at $5000 (500000 cents)
      const valueScore = Math.min(1, (deal.total_value_cents || 0) / 500000);

      // Client history (0.20 weight)
      const historyRow = this.db.prepare(`
        SELECT COUNT(*) AS cnt FROM licensing_deals
        WHERE org_id = ? AND stage = 'closed_won'
      `).get(deal.org_id) as any;
      const historyScore = Math.min(1, (historyRow?.cnt ?? 0) / 5);

      // Aging penalty (-0.15 weight)
      const daysSinceUpdate = (Date.now() - new Date(deal.updated_at).getTime()) / 86400000;
      const agingPenalty = Math.min(1, daysSinceUpdate / 90);

      // Compliance bonus (0.10 weight)
      const breachRow = this.db.prepare(`
        SELECT COUNT(*) AS cnt FROM licensing_compliance_events
        WHERE org_id = ? AND event_type IN ('breach', 'late_report')
      `).get(deal.org_id) as any;
      const complianceScore = (breachRow?.cnt ?? 0) === 0 ? 1 : 0;

      const factors = {
        stage_progress: stageScore,
        deal_value: valueScore,
        client_history: historyScore,
        aging_penalty: agingPenalty,
        compliance_bonus: complianceScore,
      };

      const score = Math.round(
        (stageScore * 0.35 + valueScore * 0.20 + historyScore * 0.20 - agingPenalty * 0.15 + complianceScore * 0.10) * 100,
      );

      const clampedScore = Math.max(0, Math.min(100, score));

      let recommended_action = 'Monitor';
      if (clampedScore < 30) recommended_action = 'Review deal viability';
      else if (clampedScore < 60) recommended_action = 'Accelerate pipeline stage';
      else if (clampedScore >= 80) recommended_action = 'Prioritize for closing';

      return { deal_id: dealId, score: clampedScore, factors, recommended_action };
    }, null);
  }

  /**
   * Price recommendation with comparable analysis.
   */
  recommendPricing(params: { license_type?: string; territory?: string; base_price_cents?: number }): PricingRecommendation {
    return safeQuery(this.db, () => {
      const baseCents = params.base_price_cents ?? 100000;

      const comparables = this.db.prepare(`
        SELECT AVG(d.total_value_cents) AS avg_val, COUNT(*) AS cnt
        FROM licensing_deals d
        WHERE d.stage IN ('closed_won', 'active')
        ${params.license_type ? "AND d.license_type = ?" : ""}
        ${params.territory ? "AND d.territory = ?" : ""}
      `).get(
        ...[params.license_type, params.territory].filter(Boolean) as string[],
      ) as any;

      const avgVal = comparables?.avg_val ?? 0;
      const cnt = comparables?.cnt ?? 0;

      let multiplier = 1.0;
      let reasoning = 'Base pricing — no comparables found';

      if (cnt > 0 && avgVal > 0) {
        multiplier = avgVal / baseCents;
        multiplier = Math.max(0.5, Math.min(2.0, multiplier));
        reasoning = `Based on ${cnt} comparable deal(s), average value ${Math.round(avgVal)} cents`;
      }

      return {
        base_price_cents: baseCents,
        recommended_price_cents: Math.round(baseCents * multiplier),
        multiplier: Math.round(multiplier * 100) / 100,
        reasoning,
        comparables_count: cnt,
      };
    }, {
      base_price_cents: params.base_price_cents ?? 100000,
      recommended_price_cents: params.base_price_cents ?? 100000,
      multiplier: 1.0,
      reasoning: 'Fallback — could not query comparables',
      comparables_count: 0,
    });
  }

  /**
   * Identify stalled pipeline deals (no update in thresholdDays).
   */
  findStalledDeals(thresholdDays?: number): StalledDeal[] {
    const days = thresholdDays ?? 14;
    return safeQuery(this.db, () => {
      const cutoff = new Date(Date.now() - days * 86400000).toISOString();
      const rows = this.db.prepare(`
        SELECT d.deal_id, d.stage, d.updated_at, o.name AS org_name
        FROM licensing_deals d
        LEFT JOIN licensing_organizations o ON d.org_id = o.org_id
        WHERE d.stage NOT IN ('closed_won', 'closed_lost')
          AND d.updated_at < ?
        ORDER BY d.updated_at ASC
      `).all(cutoff) as any[];

      return rows.map((r) => {
        const daysSt = Math.floor((Date.now() - new Date(r.updated_at).getTime()) / 86400000);
        return {
          deal_id: r.deal_id,
          stage: r.stage,
          days_stalled: daysSt,
          org_name: r.org_name ?? 'Unknown',
          recommended_action: STALLED_ACTIONS[r.stage] ?? 'Review deal status',
        };
      });
    }, []);
  }

  /**
   * Predict renewal probability for licenses expiring within N days.
   */
  predictRenewals(withinDays?: number): RenewalPrediction[] {
    const days = withinDays ?? 90;
    return safeQuery(this.db, () => {
      const cutoff = new Date(Date.now() + days * 86400000).toISOString();
      const now = new Date().toISOString();
      const rows = this.db.prepare(`
        SELECT l.license_id, l.org_id, l.end_date AS expires_at, l.created_at
        FROM licensing_licenses l
        WHERE l.status = 'active' AND l.end_date IS NOT NULL
          AND l.end_date <= ? AND l.end_date > ?
      `).all(cutoff, now) as any[];

      return rows.map((r) => {
        // Usage frequency
        const usageRow = this.db.prepare(
          'SELECT COUNT(*) AS cnt FROM licensing_usage_reports WHERE license_id = ?',
        ).get(r.license_id) as any;
        const monthsActive = Math.max(1, (Date.now() - new Date(r.created_at).getTime()) / (30 * 86400000));
        const usageFreq = Math.min(1, (usageRow?.cnt ?? 0) / (monthsActive * 2));

        // Compliance
        const breachRow = this.db.prepare(
          "SELECT COUNT(*) AS cnt FROM licensing_compliance_events WHERE org_id = ? AND event_type IN ('breach', 'late_report')",
        ).get(r.org_id) as any;
        const complianceScore = Math.max(0, 1 - (breachRow?.cnt ?? 0) * 0.2);

        // Payment history
        const payRow = this.db.prepare(
          'SELECT COUNT(*) AS total, SUM(CASE WHEN status = \'paid\' THEN 1 ELSE 0 END) AS paid FROM licensing_invoices WHERE license_id = ?',
        ).get(r.license_id) as any;
        const paymentScore = payRow?.total > 0 ? (payRow.paid ?? 0) / payRow.total : 0.5;

        // Relationship length
        const orgRow = this.db.prepare(
          'SELECT created_at FROM licensing_organizations WHERE org_id = ?',
        ).get(r.org_id) as any;
        const relDays = orgRow ? (Date.now() - new Date(orgRow.created_at).getTime()) / 86400000 : 0;
        const relScore = Math.min(1, relDays / 365);

        const probability = Math.round(
          (usageFreq * 0.30 + complianceScore * 0.25 + paymentScore * 0.25 + relScore * 0.20) * 100,
        ) / 100;

        return {
          license_id: r.license_id,
          renewal_probability: Math.max(0, Math.min(1, probability)),
          factors: { usage_frequency: usageFreq, compliance: complianceScore, payment_history: paymentScore, relationship_length: relScore },
          expires_at: r.expires_at,
        };
      });
    }, []);
  }

  /**
   * Find best-fit clients for a given asset.
   */
  matchClientsToAsset(assetId: string): ClientAssetMatch[] {
    return safeQuery(this.db, () => {
      const rows = this.db.prepare(`
        SELECT o.org_id, o.name AS org_name,
               COUNT(l.license_id) AS active_licenses
        FROM licensing_organizations o
        LEFT JOIN licensing_licenses l ON o.org_id = l.org_id AND l.status = 'active'
        GROUP BY o.org_id
        ORDER BY active_licenses DESC
        LIMIT 20
      `).all() as any[];

      return rows.map((r) => ({
        org_id: r.org_id,
        org_name: r.org_name,
        relevance_score: Math.min(1, (r.active_licenses ?? 0) / 10),
        active_licenses: r.active_licenses ?? 0,
      }));
    }, []);
  }

  /**
   * Aggregate pipeline health analytics.
   */
  getPipelineHealth(): PipelineHealth {
    return safeQuery(this.db, () => {
      const rows = this.db.prepare(`
        SELECT stage, COUNT(*) AS cnt, SUM(total_value_cents) AS stage_value
        FROM licensing_deals
        GROUP BY stage
      `).all() as any[];

      const byStage: Record<string, number> = {};
      let total = 0;
      let totalValue = 0;
      let wonCount = 0;
      let closedCount = 0;

      for (const r of rows) {
        byStage[r.stage] = r.cnt;
        total += r.cnt;
        totalValue += r.stage_value ?? 0;
        if (r.stage === 'closed_won') { wonCount += r.cnt; closedCount += r.cnt; }
        if (r.stage === 'closed_lost') closedCount += r.cnt;
      }

      return {
        total_deals: total,
        by_stage: byStage,
        avg_deal_value_cents: total > 0 ? Math.round(totalValue / total) : 0,
        conversion_rate: closedCount > 0 ? Math.round((wonCount / closedCount) * 100) / 100 : 0,
        total_pipeline_value_cents: totalValue,
      };
    }, { total_deals: 0, by_stage: {}, avg_deal_value_cents: 0, conversion_rate: 0, total_pipeline_value_cents: 0 });
  }
}
