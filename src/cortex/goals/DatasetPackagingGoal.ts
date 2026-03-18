// DatasetPackagingGoal.ts
// Encapsulates the "package_datasets" goal type — discovers datasets
// in draft or curating status that need packaging.

import type { Database } from 'better-sqlite3';
import type { GoalManager, Goal } from './GoalManager.js';

// ── Configuration ──

export interface DatasetPackagingConfig {
  /** Maximum datasets to process per tick (default: 5) */
  batch_size: number;
  /** Target statuses to discover (default: ['draft', 'curating']) */
  target_statuses: string[];
}

export const DEFAULT_DATASET_PACKAGING_CONFIG: DatasetPackagingConfig = {
  batch_size: 5,
  target_statuses: ['draft', 'curating'],
};

// ── Query Result ──

export interface UnpackagedDataset {
  dataset_id: string;
  name: string;
  status: string;
  created_at: string;
}

// ── Progress ──

export interface PackagingProgress {
  packaged: number;
  total: number;
  pct: number;
}

// ── Pure Functions ──

/**
 * Find datasets in draft/curating status that need packaging.
 */
export function findUnpackagedDatasets(
  db: Database,
  config: DatasetPackagingConfig = DEFAULT_DATASET_PACKAGING_CONFIG,
): UnpackagedDataset[] {
  try {
    const placeholders = config.target_statuses.map(() => '?').join(', ');
    return db.prepare(`
      SELECT dataset_id, name, status, created_at
      FROM datasets
      WHERE status IN (${placeholders})
      ORDER BY created_at ASC
      LIMIT ?
    `).all(...config.target_statuses, config.batch_size) as UnpackagedDataset[];
  } catch {
    return [];
  }
}

/**
 * Calculate dataset packaging progress.
 */
export function calculatePackagingProgress(db: Database): PackagingProgress {
  try {
    const row = db.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'published' OR status = 'verified' THEN 1 ELSE 0 END) AS packaged
      FROM datasets
    `).get() as { total: number; packaged: number } | undefined;

    const total = row?.total ?? 0;
    const packaged = row?.packaged ?? 0;
    const pct = total > 0 ? Math.round((packaged / total) * 100) : 0;

    return { packaged, total, pct };
  } catch {
    return { packaged: 0, total: 0, pct: 0 };
  }
}

/**
 * Seed the dataset packaging goal.
 */
export function seedDatasetPackagingGoal(goalManager: GoalManager): Goal {
  return goalManager.create({
    title: 'Dataset packaging pipeline',
    description: 'Autonomously discovers unpackaged datasets in draft/curating status and routes them through the packaging workflow.',
    category: 'system_operation',
    priority: 'medium',
    context: {
      type: 'package_datasets',
      batch_size: DEFAULT_DATASET_PACKAGING_CONFIG.batch_size,
      target_statuses: DEFAULT_DATASET_PACKAGING_CONFIG.target_statuses,
    },
  });
}
