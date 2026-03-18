// SignalCollector.ts
// Queries DB state across 6 domains to produce an EnvironmentSnapshot.
// Each query is wrapped in try/catch to tolerate missing tables.

import type { Database } from 'better-sqlite3';

export interface SignalCollectorConfig {
  lookbackDays: number;
  fraudThresholdScore: number;
}

const DEFAULT_CONFIG: SignalCollectorConfig = {
  lookbackDays: 7,
  fraudThresholdScore: 0.7,
};

export interface FraudSignals {
  high_risk_scans_recent: number;
  avg_risk_score: number;
  flagged_creators: number;
}

export interface AssetSignals {
  total: number;
  unverified_count: number;
  unverified_ratio: number;
  new_recent: number;
}

export interface GoalSignals {
  completion_rate_7d: number;
  stalled_count: number;
  pending_count: number;
  active_count: number;
  category_distribution: Record<string, number>;
}

export interface LearningSignals {
  recent_avg_score: number;
  trend: number;
  weakest_category: string | null;
}

export interface LicensingSignals {
  active: number;
  pending_approvals: number;
  expiring_soon: number;
}

export interface DatasetSignals {
  unpackaged_count: number;
  published_ratio: number;
}

export interface EnvironmentSnapshot {
  collected_at: string;
  fraud: FraudSignals;
  assets: AssetSignals;
  goals: GoalSignals;
  learning: LearningSignals;
  licensing: LicensingSignals;
  datasets: DatasetSignals;
}

function safeQuery<T>(db: Database, fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export class SignalCollector {
  private readonly db: Database;
  private readonly config: SignalCollectorConfig;

  constructor(db: Database, config?: Partial<SignalCollectorConfig>) {
    this.db = db;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  collect(): EnvironmentSnapshot {
    const cutoff = new Date(Date.now() - this.config.lookbackDays * 86400000).toISOString();

    return {
      collected_at: new Date().toISOString(),
      fraud: this.collectFraud(cutoff),
      assets: this.collectAssets(cutoff),
      goals: this.collectGoals(cutoff),
      learning: this.collectLearning(cutoff),
      licensing: this.collectLicensing(),
      datasets: this.collectDatasets(),
    };
  }

  private collectFraud(cutoff: string): FraudSignals {
    return safeQuery(this.db, () => {
      const row = this.db.prepare(`
        SELECT
          COUNT(CASE WHEN risk_score >= ? THEN 1 END) AS high_risk,
          COALESCE(AVG(risk_score), 0) AS avg_score,
          COUNT(DISTINCT CASE WHEN risk_score >= ? THEN master_id END) AS flagged
        FROM fraud_detection_scans
        WHERE scanned_at >= ?
      `).get(this.config.fraudThresholdScore, this.config.fraudThresholdScore, cutoff) as any;
      return {
        high_risk_scans_recent: row.high_risk ?? 0,
        avg_risk_score: row.avg_score ?? 0,
        flagged_creators: row.flagged ?? 0,
      };
    }, { high_risk_scans_recent: 0, avg_risk_score: 0, flagged_creators: 0 });
  }

  private collectAssets(cutoff: string): AssetSignals {
    return safeQuery(this.db, () => {
      const row = this.db.prepare(`
        SELECT
          COUNT(*) AS total,
          COUNT(CASE WHEN state = 'captured' THEN 1 END) AS unverified,
          COUNT(CASE WHEN created_at >= ? THEN 1 END) AS new_recent
        FROM master_assets
      `).get(cutoff) as any;
      const total = row.total ?? 0;
      const unverified = row.unverified ?? 0;
      return {
        total,
        unverified_count: unverified,
        unverified_ratio: total > 0 ? unverified / total : 0,
        new_recent: row.new_recent ?? 0,
      };
    }, { total: 0, unverified_count: 0, unverified_ratio: 0, new_recent: 0 });
  }

  private collectGoals(cutoff: string): GoalSignals {
    return safeQuery(this.db, () => {
      const stats = this.db.prepare(`
        SELECT
          COUNT(CASE WHEN status = 'completed' AND updated_at >= ? THEN 1 END) AS completed_recent,
          COUNT(CASE WHEN updated_at >= ? THEN 1 END) AS total_recent,
          COUNT(CASE WHEN status = 'blocked' THEN 1 END) AS stalled,
          COUNT(CASE WHEN status = 'pending' THEN 1 END) AS pending,
          COUNT(CASE WHEN status = 'in_progress' THEN 1 END) AS active
        FROM cortex_goals
      `).get(cutoff, cutoff) as any;

      const catRows = this.db.prepare(`
        SELECT category, COUNT(*) AS cnt
        FROM cortex_goals WHERE status IN ('pending','in_progress','scheduled')
        GROUP BY category
      `).all() as { category: string; cnt: number }[];

      const distribution: Record<string, number> = {};
      for (const r of catRows) distribution[r.category] = r.cnt;

      const totalRecent = stats.total_recent ?? 0;
      return {
        completion_rate_7d: totalRecent > 0 ? (stats.completed_recent ?? 0) / totalRecent : 0,
        stalled_count: stats.stalled ?? 0,
        pending_count: stats.pending ?? 0,
        active_count: stats.active ?? 0,
        category_distribution: distribution,
      };
    }, { completion_rate_7d: 0, stalled_count: 0, pending_count: 0, active_count: 0, category_distribution: {} });
  }

  private collectLearning(cutoff: string): LearningSignals {
    return safeQuery(this.db, () => {
      const row = this.db.prepare(`
        SELECT
          COALESCE(AVG(quality_score), 0) AS avg_score,
          COALESCE(AVG(CASE WHEN created_at >= ? THEN quality_score END), 0) AS recent_score,
          COALESCE(AVG(CASE WHEN created_at < ? THEN quality_score END), 0) AS older_score
        FROM cortex_execution_experiences
      `).get(cutoff, cutoff) as any;

      // Weakest category
      const weakest = this.db.prepare(`
        SELECT category, AVG(quality_score) AS avg_s
        FROM cortex_execution_experiences
        WHERE created_at >= ?
        GROUP BY category
        ORDER BY avg_s ASC
        LIMIT 1
      `).get(cutoff) as any;

      const recentScore = row.recent_score ?? 0;
      const olderScore = row.older_score ?? 0;
      return {
        recent_avg_score: recentScore,
        trend: recentScore - olderScore,
        weakest_category: weakest?.category ?? null,
      };
    }, { recent_avg_score: 0, trend: 0, weakest_category: null });
  }

  private collectLicensing(): LicensingSignals {
    return safeQuery(this.db, () => {
      const thirtyDaysOut = new Date(Date.now() + 30 * 86400000).toISOString();
      const row = this.db.prepare(`
        SELECT
          COUNT(CASE WHEN status = 'active' THEN 1 END) AS active,
          COUNT(CASE WHEN status = 'pending' THEN 1 END) AS pending,
          COUNT(CASE WHEN status = 'active' AND expires_at IS NOT NULL AND expires_at <= ? THEN 1 END) AS expiring
        FROM licensing_licenses
      `).get(thirtyDaysOut) as any;
      return {
        active: row.active ?? 0,
        pending_approvals: row.pending ?? 0,
        expiring_soon: row.expiring ?? 0,
      };
    }, { active: 0, pending_approvals: 0, expiring_soon: 0 });
  }

  private collectDatasets(): DatasetSignals {
    return safeQuery(this.db, () => {
      const row = this.db.prepare(`
        SELECT
          COUNT(*) AS total,
          COUNT(CASE WHEN status IN ('draft','curating') THEN 1 END) AS unpackaged,
          COUNT(CASE WHEN status = 'published' THEN 1 END) AS published
        FROM datasets
      `).get() as any;
      const total = row.total ?? 0;
      return {
        unpackaged_count: row.unpackaged ?? 0,
        published_ratio: total > 0 ? (row.published ?? 0) / total : 0,
      };
    }, { unpackaged_count: 0, published_ratio: 0 });
  }
}
