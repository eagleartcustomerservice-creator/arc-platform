/**
 * AI Cost Control Service
 *
 * Budget enforcement and usage tracking for AI services (vision analysis,
 * embeddings, OCR, metadata generation). Prevents uncontrolled API spend
 * with per-user monthly budgets and confidence threshold gating.
 */

import { randomUUID } from 'crypto';

/** Configurable defaults (env-overridable) */
export const AI_MONTHLY_BUDGET_DEFAULT = parseFloat(process.env.AI_MONTHLY_BUDGET || '5.00');
export const CONFIDENCE_THRESHOLD = parseFloat(process.env.AI_CONFIDENCE_THRESHOLD || '0.6');

export interface BudgetCheckResult {
  allowed: boolean;
  remaining_usd: number;
  current_spend_usd: number;
  monthly_budget_usd: number;
  reason?: string;
}

export interface UsageOpts {
  personId: string;
  service: 'vision' | 'embedding' | 'ocr' | 'metadata' | 'chat';
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd: number;
  masterId?: string;
}

export interface ConfidenceResult {
  passed: boolean;
  failures: string[];
  threshold: number;
}

/**
 * Check if a user is within their monthly AI budget.
 */
export function checkBudget(db: any, personId: string): BudgetCheckResult {
  const currentMonth = new Date().toISOString().slice(0, 7); // YYYY-MM

  const row: any = db
    .prepare('SELECT monthly_budget_usd, current_month_spend_usd, budget_reset_at FROM ai_budgets WHERE person_id = ?')
    .get(personId);

  if (!row) {
    // First use — create budget row with defaults
    db.prepare(
      'INSERT INTO ai_budgets (person_id, monthly_budget_usd, current_month_spend_usd, budget_reset_at) VALUES (?, ?, 0, ?)',
    ).run(personId, AI_MONTHLY_BUDGET_DEFAULT, currentMonth);
    return {
      allowed: true,
      remaining_usd: AI_MONTHLY_BUDGET_DEFAULT,
      current_spend_usd: 0,
      monthly_budget_usd: AI_MONTHLY_BUDGET_DEFAULT,
    };
  }

  // Reset if new month
  if (!row.budget_reset_at || row.budget_reset_at < currentMonth) {
    db.prepare('UPDATE ai_budgets SET current_month_spend_usd = 0, budget_reset_at = ? WHERE person_id = ?').run(
      currentMonth,
      personId,
    );
    row.current_month_spend_usd = 0;
  }

  const remaining = row.monthly_budget_usd - row.current_month_spend_usd;
  const allowed = remaining > 0;

  return {
    allowed,
    remaining_usd: parseFloat(Math.max(0, remaining).toFixed(4)),
    current_spend_usd: parseFloat(row.current_month_spend_usd.toFixed(4)),
    monthly_budget_usd: row.monthly_budget_usd,
    reason: allowed ? undefined : `Monthly AI budget ($${row.monthly_budget_usd}) exhausted`,
  };
}

/**
 * Record AI usage and update budget spend.
 */
export function recordUsage(db: any, opts: UsageOpts): string {
  const usageId = `ai_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const now = new Date().toISOString();
  const currentMonth = now.slice(0, 7);

  db.prepare(
    `
    INSERT INTO ai_usage_log (usage_id, person_id, service, model, input_tokens, output_tokens, cost_usd, master_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
  ).run(
    usageId,
    opts.personId,
    opts.service,
    opts.model || null,
    opts.inputTokens || null,
    opts.outputTokens || null,
    opts.costUsd,
    opts.masterId || null,
    now,
  );

  // Update budget spend
  db.prepare(
    `
    INSERT INTO ai_budgets (person_id, monthly_budget_usd, current_month_spend_usd, budget_reset_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(person_id) DO UPDATE SET
      current_month_spend_usd = CASE
        WHEN budget_reset_at < ? THEN ?
        ELSE current_month_spend_usd + ?
      END,
      budget_reset_at = ?
  `,
  ).run(
    opts.personId,
    AI_MONTHLY_BUDGET_DEFAULT,
    opts.costUsd,
    currentMonth,
    currentMonth,
    opts.costUsd,
    opts.costUsd,
    currentMonth,
  );

  return usageId;
}

/**
 * Enforce confidence thresholds on AI-generated scores.
 * Returns list of fields that fall below the threshold.
 */
export function enforceConfidence(scores: Record<string, number>): ConfidenceResult {
  const failures: string[] = [];

  for (const [field, score] of Object.entries(scores)) {
    if (typeof score === 'number' && score < CONFIDENCE_THRESHOLD) {
      failures.push(field);
    }
  }

  return {
    passed: failures.length === 0,
    failures,
    threshold: CONFIDENCE_THRESHOLD,
  };
}

/**
 * Get usage stats for monitoring/dashboards.
 */
export function getUsageStats(db: any, personId?: string, days: number = 30): any {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const params: any[] = [since];
  let whereClause = 'WHERE created_at >= ?';
  if (personId) {
    whereClause += ' AND person_id = ?';
    params.push(personId);
  }

  const total: any = db
    .prepare(
      `
    SELECT
      COALESCE(SUM(cost_usd), 0) as total_cost,
      COUNT(*) as total_calls
    FROM ai_usage_log
    ${whereClause}
  `,
    )
    .get(...params);

  const byService: any[] = db
    .prepare(
      `
    SELECT
      service,
      COUNT(*) as call_count,
      COALESCE(SUM(cost_usd), 0) as total_cost
    FROM ai_usage_log
    ${whereClause}
    GROUP BY service
    ORDER BY total_cost DESC
  `,
    )
    .all(...params);

  const byModel: any[] = db
    .prepare(
      `
    SELECT
      COALESCE(model, 'unknown') as model,
      COUNT(*) as call_count,
      COALESCE(SUM(cost_usd), 0) as total_cost
    FROM ai_usage_log
    ${whereClause}
    GROUP BY model
    ORDER BY total_cost DESC
  `,
    )
    .all(...params);

  return {
    period_days: days,
    total_cost: parseFloat((total.total_cost || 0).toFixed(4)),
    total_calls: total.total_calls || 0,
    by_service: byService,
    by_model: byModel,
  };
}
