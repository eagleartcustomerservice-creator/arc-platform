// AssetIntegrityGoal.ts
// Encapsulates the "verify_new_assets" goal type — discovery of unverified
// assets, progress calculation, and initial goal seeding.

import type { Database } from 'better-sqlite3';
import type { GoalManager, Goal } from './GoalManager.js';

// ── Configuration ──

export interface AssetIntegrityConfig {
  /** Number of unverified assets to process per tick (default: 10) */
  batch_size: number;
  /** Hours after which a previous scan is considered stale (default: 24) */
  rescan_after_hours: number;
  /** Whether to include stale scans in the discovery query (default: true) */
  include_stale: boolean;
}

export const DEFAULT_ASSET_INTEGRITY_CONFIG: AssetIntegrityConfig = {
  batch_size: 10,
  rescan_after_hours: 24,
  include_stale: true,
};

// ── Query Result ──

export interface UnverifiedAsset {
  master_id: string;
  title: string;
  creator_person_id: string;
  state: string;
  fingerprint_hash: string;
  fraud_scanned: number | null;
  fraud_status: string | null;
  fraud_last_scan_at: string | null;
}

// ── Progress ──

export interface IntegrityProgress {
  verified: number;
  total: number;
  pct: number;
}

// ── Pure Functions ──

/**
 * Find master assets that have not been verified (fraud_scanned = 0 / NULL,
 * fraud_status IS NULL) or whose scan is stale. Results ordered by newest
 * first, capped to batch_size.
 */
export function findUnverifiedAssets(
  db: Database,
  config: AssetIntegrityConfig = DEFAULT_ASSET_INTEGRITY_CONFIG,
): UnverifiedAsset[] {
  const conditions = [
    'fraud_scanned = 0',
    'fraud_scanned IS NULL',
    'fraud_status IS NULL',
  ];

  if (config.include_stale) {
    conditions.push(
      `(fraud_last_scan_at IS NOT NULL AND fraud_last_scan_at < datetime('now', '-${Math.floor(config.rescan_after_hours)} hours'))`,
    );
  }

  const sql = `
    SELECT master_id, title, creator_person_id, state, fingerprint_hash,
           fraud_scanned, fraud_status, fraud_last_scan_at
    FROM master_assets
    WHERE ${conditions.join(' OR ')}
    ORDER BY created_at DESC
    LIMIT ?
  `;

  return db.prepare(sql).all(config.batch_size) as UnverifiedAsset[];
}

/**
 * Calculate overall verification progress:
 *   verified = fraud_scanned = 1 AND fraud_status IS NOT NULL
 *   total    = COUNT(*)
 *   pct      = (verified / total) * 100, or 0 for empty tables
 */
export function calculateProgress(db: Database): IntegrityProgress {
  const row = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN fraud_scanned = 1 AND fraud_status IS NOT NULL THEN 1 ELSE 0 END) AS verified
    FROM master_assets
  `).get() as { total: number; verified: number } | undefined;

  const total = row?.total ?? 0;
  const verified = row?.verified ?? 0;
  const pct = total > 0 ? Math.round((verified / total) * 100) : 0;

  return { verified, total, pct };
}

/**
 * Seed the continuous asset integrity goal if one doesn't already exist.
 * Returns the created goal.
 */
export function seedGoal(goalManager: GoalManager): Goal {
  return goalManager.create({
    title: 'Continuous asset integrity verification',
    description: 'Autonomously discovers unverified master assets and routes them through the verification pipeline (fingerprint → fraud scan → licensing check → memory).',
    category: 'asset_verification',
    priority: 'high',
    context: {
      type: 'verify_new_assets',
      batch_size: DEFAULT_ASSET_INTEGRITY_CONFIG.batch_size,
      rescan_after_hours: DEFAULT_ASSET_INTEGRITY_CONFIG.rescan_after_hours,
      include_stale: DEFAULT_ASSET_INTEGRITY_CONFIG.include_stale,
    },
  });
}
