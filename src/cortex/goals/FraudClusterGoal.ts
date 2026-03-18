// FraudClusterGoal.ts
// Encapsulates the "detect_fraud_clusters" goal type — discovers creators
// with high concentrations of fraud-flagged assets.

import type { Database } from 'better-sqlite3';
import type { GoalManager, Goal } from './GoalManager.js';

// ── Configuration ──

export interface FraudClusterConfig {
  /** Minimum number of flagged assets for a creator to be considered a cluster (default: 3) */
  min_flagged_assets: number;
  /** Minimum risk score threshold (default: 0.5) */
  risk_threshold: number;
  /** Maximum creators to return per tick (default: 10) */
  batch_size: number;
}

export const DEFAULT_FRAUD_CLUSTER_CONFIG: FraudClusterConfig = {
  min_flagged_assets: 3,
  risk_threshold: 0.5,
  batch_size: 10,
};

// ── Query Result ──

export interface FraudCluster {
  creator_person_id: string;
  flagged_count: number;
  avg_risk_score: number;
  latest_scan_at: string | null;
}

// ── Progress ──

export interface FraudClusterProgress {
  clusters_detected: number;
  total_creators_scanned: number;
  pct: number;
}

// ── Pure Functions ──

/**
 * Find creators with clusters of fraud-flagged assets.
 * Joins fraud_detection_scans with master_assets, groups by creator,
 * and filters for creators with >= min_flagged_assets at >= risk_threshold.
 */
export function findFraudClusters(
  db: Database,
  config: FraudClusterConfig = DEFAULT_FRAUD_CLUSTER_CONFIG,
): FraudCluster[] {
  try {
    return db.prepare(`
      SELECT
        m.creator_person_id,
        COUNT(*) AS flagged_count,
        AVG(f.risk_score) AS avg_risk_score,
        MAX(f.scanned_at) AS latest_scan_at
      FROM fraud_detection_scans f
      JOIN master_assets m ON m.master_id = f.master_id
      WHERE f.risk_score >= ?
      GROUP BY m.creator_person_id
      HAVING COUNT(*) >= ?
      ORDER BY flagged_count DESC
      LIMIT ?
    `).all(
      config.risk_threshold,
      config.min_flagged_assets,
      config.batch_size,
    ) as FraudCluster[];
  } catch {
    return [];
  }
}

/**
 * Calculate fraud cluster detection progress.
 */
export function calculateFraudProgress(db: Database): FraudClusterProgress {
  try {
    const row = db.prepare(`
      SELECT
        COUNT(DISTINCT m.creator_person_id) AS total_creators,
        COUNT(DISTINCT CASE WHEN f.risk_score >= 0.5 THEN m.creator_person_id END) AS flagged_creators
      FROM master_assets m
      LEFT JOIN fraud_detection_scans f ON f.master_id = m.master_id
    `).get() as { total_creators: number; flagged_creators: number } | undefined;

    const total = row?.total_creators ?? 0;
    const clusters = row?.flagged_creators ?? 0;
    const pct = total > 0 ? Math.round((clusters / total) * 100) : 0;

    return { clusters_detected: clusters, total_creators_scanned: total, pct };
  } catch {
    return { clusters_detected: 0, total_creators_scanned: 0, pct: 0 };
  }
}

/**
 * Seed the fraud cluster detection goal.
 */
export function seedFraudClusterGoal(goalManager: GoalManager): Goal {
  return goalManager.create({
    title: 'Fraud cluster detection',
    description: 'Autonomously discovers creators with high concentrations of fraud-flagged assets for investigation.',
    category: 'security_event',
    priority: 'high',
    context: {
      type: 'detect_fraud_clusters',
      min_flagged_assets: DEFAULT_FRAUD_CLUSTER_CONFIG.min_flagged_assets,
      risk_threshold: DEFAULT_FRAUD_CLUSTER_CONFIG.risk_threshold,
      batch_size: DEFAULT_FRAUD_CLUSTER_CONFIG.batch_size,
    },
  });
}
