// OpportunityDetector.ts
// Stateless pattern matching: takes an EnvironmentSnapshot, returns StrategicOpportunity[].

import type { EnvironmentSnapshot } from './SignalCollector.js';
import type { GoalPriority } from '../goals/GoalManager.js';

export interface OpportunityThresholds {
  fraud_surge_count: number;
  verification_backlog_ratio: number;
  stale_scan_backlog_count: number;
  licensing_expiry_count: number;
  dataset_backlog_count: number;
  learning_degradation_score: number;
  category_imbalance_ratio: number;
}

const DEFAULT_THRESHOLDS: OpportunityThresholds = {
  fraud_surge_count: 10,
  verification_backlog_ratio: 0.3,
  stale_scan_backlog_count: 20,
  licensing_expiry_count: 5,
  dataset_backlog_count: 3,
  learning_degradation_score: 50,
  category_imbalance_ratio: 0.6,
};

export type OpportunityType =
  | 'fraud_surge'
  | 'verification_backlog'
  | 'stale_scan_backlog'
  | 'licensing_expiry'
  | 'dataset_backlog'
  | 'learning_degradation'
  | 'goal_category_imbalance';

export interface StrategicOpportunity {
  type: OpportunityType;
  category: string;
  suggested_priority: GoalPriority;
  signal_strength: number;
  evidence: Record<string, unknown>;
  detected_at: string;
}

// ── Individual detectors (pure, exported for testing) ──

export function detectFraudSurge(
  snap: EnvironmentSnapshot,
  threshold: number,
): StrategicOpportunity | null {
  const count = snap.fraud.high_risk_scans_recent;
  if (count <= threshold) return null;
  return {
    type: 'fraud_surge',
    category: 'security_event',
    suggested_priority: 'critical',
    signal_strength: Math.min(1, count / (threshold * 3)),
    evidence: { high_risk_scans: count, avg_risk_score: snap.fraud.avg_risk_score, flagged_creators: snap.fraud.flagged_creators },
    detected_at: snap.collected_at,
  };
}

export function detectVerificationBacklog(
  snap: EnvironmentSnapshot,
  threshold: number,
): StrategicOpportunity | null {
  const ratio = snap.assets.unverified_ratio;
  if (ratio <= threshold) return null;
  return {
    type: 'verification_backlog',
    category: 'asset_verification',
    suggested_priority: 'high',
    signal_strength: Math.min(1, ratio / 1),
    evidence: { unverified_count: snap.assets.unverified_count, total: snap.assets.total, ratio },
    detected_at: snap.collected_at,
  };
}

export function detectStaleScanBacklog(
  snap: EnvironmentSnapshot,
  threshold: number,
): StrategicOpportunity | null {
  const count = snap.assets.unverified_count;
  if (count <= threshold) return null;
  return {
    type: 'stale_scan_backlog',
    category: 'asset_verification',
    suggested_priority: 'medium',
    signal_strength: Math.min(1, count / (threshold * 3)),
    evidence: { unverified_count: count, total: snap.assets.total },
    detected_at: snap.collected_at,
  };
}

export function detectLicensingExpiry(
  snap: EnvironmentSnapshot,
  threshold: number,
): StrategicOpportunity | null {
  const count = snap.licensing.expiring_soon;
  if (count <= threshold) return null;
  return {
    type: 'licensing_expiry',
    category: 'licensing_operation',
    suggested_priority: 'high',
    signal_strength: Math.min(1, count / (threshold * 3)),
    evidence: { expiring_soon: count, active: snap.licensing.active },
    detected_at: snap.collected_at,
  };
}

export function detectDatasetBacklog(
  snap: EnvironmentSnapshot,
  threshold: number,
): StrategicOpportunity | null {
  const count = snap.datasets.unpackaged_count;
  if (count <= threshold) return null;
  return {
    type: 'dataset_backlog',
    category: 'dataset_packaging',
    suggested_priority: 'medium',
    signal_strength: Math.min(1, count / (threshold * 3)),
    evidence: { unpackaged_count: count, published_ratio: snap.datasets.published_ratio },
    detected_at: snap.collected_at,
  };
}

export function detectLearningDegradation(
  snap: EnvironmentSnapshot,
  threshold: number,
): StrategicOpportunity | null {
  const score = snap.learning.recent_avg_score;
  if (score === 0 || score >= threshold) return null;
  return {
    type: 'learning_degradation',
    category: 'workflow_automation',
    suggested_priority: 'high',
    signal_strength: Math.min(1, (threshold - score) / threshold),
    evidence: { avg_score: score, trend: snap.learning.trend, weakest_category: snap.learning.weakest_category },
    detected_at: snap.collected_at,
  };
}

export function detectCategoryImbalance(
  snap: EnvironmentSnapshot,
  threshold: number,
): StrategicOpportunity | null {
  const dist = snap.goals.category_distribution;
  const values = Object.values(dist);
  const total = values.reduce((a, b) => a + b, 0);
  if (total === 0) return null;

  for (const [cat, cnt] of Object.entries(dist)) {
    const ratio = cnt / total;
    if (ratio > threshold) {
      return {
        type: 'goal_category_imbalance',
        category: 'workflow_automation',
        suggested_priority: 'low',
        signal_strength: Math.min(1, (ratio - threshold) / (1 - threshold)),
        evidence: { dominant_category: cat, ratio, distribution: dist },
        detected_at: snap.collected_at,
      };
    }
  }
  return null;
}

// ── Main detector ──

export class OpportunityDetector {
  private readonly thresholds: OpportunityThresholds;

  constructor(thresholds?: Partial<OpportunityThresholds>) {
    this.thresholds = { ...DEFAULT_THRESHOLDS, ...thresholds };
  }

  detect(snapshot: EnvironmentSnapshot): StrategicOpportunity[] {
    const results: StrategicOpportunity[] = [];
    const t = this.thresholds;

    const checks = [
      detectFraudSurge(snapshot, t.fraud_surge_count),
      detectVerificationBacklog(snapshot, t.verification_backlog_ratio),
      detectStaleScanBacklog(snapshot, t.stale_scan_backlog_count),
      detectLicensingExpiry(snapshot, t.licensing_expiry_count),
      detectDatasetBacklog(snapshot, t.dataset_backlog_count),
      detectLearningDegradation(snapshot, t.learning_degradation_score),
      detectCategoryImbalance(snapshot, t.category_imbalance_ratio),
    ];

    for (const opp of checks) {
      if (opp) results.push(opp);
    }

    return results;
  }
}
