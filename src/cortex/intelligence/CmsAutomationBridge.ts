/**
 * CmsAutomationBridge — bridges Cortex reasoning to the CMS recipe system.
 *
 * Provides natural-language parsing, correction suggestions from CIEDE2000
 * scorecards, batch session analysis, and preset pattern discovery.
 */

import type { Database } from 'better-sqlite3';

// ── Types ──

export interface NLEditCommand {
  raw: string;
}

export interface ParsedEditOps {
  ops: Record<string, any>;
  confidence: number;
  reasoning: string;
}

export interface CorrectionSuggestion {
  session_id: string;
  issues: CorrectionIssue[];
  suggested_ops: Record<string, any>;
}

interface CorrectionIssue {
  metric: string;
  value: number;
  threshold: number;
  suggestion: string;
}

export interface BatchAnalysisResult {
  total_sessions: number;
  failing_sessions: number;
  failures: Array<{ session_id: string; de00_mean: number; passed: number }>;
}

export interface PresetPattern {
  graph_json: string;
  session_count: number;
  avg_de00_mean: number;
}

// ── NL rule table ──

interface NLRule {
  patterns: RegExp[];
  ops: Record<string, any>;
  reasoning: string;
}

const NL_RULES: NLRule[] = [
  { patterns: [/\bwarmer\b/i], ops: { wb: { mode: 'temp_tint', temp_k: 6500 } }, reasoning: 'Increase color temperature for warmer tones' },
  { patterns: [/\bcooler\b/i], ops: { wb: { mode: 'temp_tint', temp_k: 4500 } }, reasoning: 'Decrease color temperature for cooler tones' },
  { patterns: [/\bboost\s+shadows?\b/i], ops: { tone: { shadows: 30 } }, reasoning: 'Lift shadow detail' },
  { patterns: [/\bbrighten\b/i], ops: { tone: { exposure_ev: 0.5 } }, reasoning: 'Increase overall exposure' },
  { patterns: [/\bdarken\b/i], ops: { tone: { exposure_ev: -0.5 } }, reasoning: 'Decrease overall exposure' },
  { patterns: [/\bmore\s+contrast\b/i, /\bincrease\s+contrast\b/i], ops: { tone: { contrast: 25 } }, reasoning: 'Increase midtone contrast' },
  { patterns: [/\bsharpen\b/i], ops: { sharpen: { amount: 50, radius: 1 } }, reasoning: 'Apply capture sharpening' },
  { patterns: [/\bmore\s+saturat/i, /\bincrease\s+saturat/i], ops: { saturation: { amount: 20 } }, reasoning: 'Boost color saturation' },
  { patterns: [/\bdesaturat/i], ops: { saturation: { amount: -30 } }, reasoning: 'Reduce color saturation' },
  { patterns: [/\badd\s+clarity\b/i, /\bmore\s+clarity\b/i], ops: { clarity: { amount: 25 } }, reasoning: 'Increase local contrast (clarity)' },
  { patterns: [/\bcrush\s+blacks?\b/i], ops: { levels: { black_point: 20 } }, reasoning: 'Clip shadow detail for punchy blacks' },
  { patterns: [/\blift\s+blacks?\b/i], ops: { levels: { black_out: 0.1 } }, reasoning: 'Raise black output level for faded look' },
];

// ── Safe query wrapper ──

function safeQuery<T>(db: Database, fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

// ── Bridge ──

export class CmsAutomationBridge {
  private db: Database;
  private qualityLog: Array<{ recipe_id: string; session_id: string; quality_score: number; timestamp: string }> = [];

  constructor(db: Database) {
    this.db = db;
  }

  /**
   * Parse a natural-language edit command into recipe operations.
   * Deterministic, zero-latency — no LLM call.
   */
  parseNaturalLanguage(cmd: NLEditCommand): ParsedEditOps {
    const text = cmd.raw.trim().toLowerCase();
    const mergedOps: Record<string, any> = {};
    const reasons: string[] = [];
    let matchCount = 0;

    for (const rule of NL_RULES) {
      for (const pattern of rule.patterns) {
        if (pattern.test(text)) {
          for (const [key, val] of Object.entries(rule.ops)) {
            mergedOps[key] = { ...(mergedOps[key] || {}), ...val };
          }
          reasons.push(rule.reasoning);
          matchCount++;
          break; // one match per rule
        }
      }
    }

    if (matchCount === 0) {
      return { ops: {}, confidence: 0, reasoning: 'No recognized edit command' };
    }

    return {
      ops: mergedOps,
      confidence: Math.min(1, 0.7 + matchCount * 0.1),
      reasoning: reasons.join('; '),
    };
  }

  /**
   * Suggest corrections for a session based on CIEDE2000 scorecards.
   * Returns null if no scorecard data exists.
   */
  suggestCorrection(sessionId: string): CorrectionSuggestion | null {
    return safeQuery(this.db, () => {
      const row = this.db.prepare(`
        SELECT s.de00_mean, s.de00_max, s.neutral_mean, s.trc_rmse,
               p.de00_mean_max, p.de00_max_max, p.neutral_mean_max, p.trc_rmse_max
        FROM cms_scorecards s
        JOIN cms_metrics_packs p ON s.metrics_pack_id = p.id
        WHERE s.session_id = ? AND s.passed = 0
        ORDER BY s.created_at DESC LIMIT 1
      `).get(sessionId) as any;

      if (!row) return null;

      const issues: CorrectionIssue[] = [];
      const suggestedOps: Record<string, any> = {};

      if (row.de00_mean > row.de00_mean_max) {
        issues.push({ metric: 'de00_mean', value: row.de00_mean, threshold: row.de00_mean_max, suggestion: 'Adjust white balance temperature' });
        suggestedOps.wb = { mode: 'temp_tint', temp_k: row.de00_mean > 3 ? 5200 : 5600 };
      }
      if (row.de00_max > row.de00_max_max) {
        issues.push({ metric: 'de00_max', value: row.de00_max, threshold: row.de00_max_max, suggestion: 'Adjust levels black/white points' });
        suggestedOps.levels = { black_point: 5, white_point: 250 };
      }
      if (row.neutral_mean > row.neutral_mean_max) {
        issues.push({ metric: 'neutral_mean', value: row.neutral_mean, threshold: row.neutral_mean_max, suggestion: 'Reduce saturation for neutral accuracy' });
        suggestedOps.saturation = { amount: -15 };
      }
      if (row.trc_rmse > row.trc_rmse_max) {
        issues.push({ metric: 'trc_rmse', value: row.trc_rmse, threshold: row.trc_rmse_max, suggestion: 'Apply tone curve correction' });
        suggestedOps.tone = { contrast: -10 };
      }

      if (issues.length === 0) return null;

      return { session_id: sessionId, issues, suggested_ops: suggestedOps };
    }, null);
  }

  /**
   * Batch-analyze CMS sessions for quality failures.
   */
  batchAnalyze(opts?: { limit?: number }): BatchAnalysisResult {
    const limit = opts?.limit ?? 100;
    return safeQuery(this.db, () => {
      const total = (this.db.prepare('SELECT COUNT(*) AS cnt FROM cms_sessions').get() as any).cnt;
      const rows = this.db.prepare(`
        SELECT s.session_id, s.de00_mean, s.passed
        FROM cms_scorecards s
        WHERE s.passed = 0
        ORDER BY s.de00_mean DESC
        LIMIT ?
      `).all(limit) as any[];

      return {
        total_sessions: total,
        failing_sessions: rows.length,
        failures: rows.map((r) => ({ session_id: r.session_id, de00_mean: r.de00_mean, passed: r.passed })),
      };
    }, { total_sessions: 0, failing_sessions: 0, failures: [] });
  }

  /**
   * Find the most successful edit patterns (graph shapes with best scorecard results).
   */
  getTopPresets(limit?: number): PresetPattern[] {
    const n = limit ?? 10;
    return safeQuery(this.db, () => {
      const rows = this.db.prepare(`
        SELECT g.graph_json, COUNT(*) AS session_count, AVG(s.de00_mean) AS avg_de00_mean
        FROM cms_edit_graphs g
        JOIN cms_scorecards s ON g.session_id = s.session_id
        WHERE s.passed = 1
        GROUP BY g.graph_json
        ORDER BY session_count DESC, avg_de00_mean ASC
        LIMIT ?
      `).all(n) as any[];

      return rows.map((r) => ({
        graph_json: r.graph_json,
        session_count: r.session_count,
        avg_de00_mean: r.avg_de00_mean,
      }));
    }, []);
  }

  /**
   * Record recipe quality outcome in memory (for learning).
   */
  recordRecipeQuality(params: { recipe_id: string; session_id: string; quality_score: number }): void {
    this.qualityLog.push({
      recipe_id: params.recipe_id,
      session_id: params.session_id,
      quality_score: params.quality_score,
      timestamp: new Date().toISOString(),
    });
  }

  /** Expose quality log for testing. */
  getQualityLog() {
    return [...this.qualityLog];
  }
}
