// digestGenerator.ts
// Pure function that queries all Cortex subsystems and produces
// an IntelligenceDigest summarizing the last 24 hours of activity.

import type { Database } from 'better-sqlite3';

// ── Types ──

export interface IntelligenceDigest {
  generated_at: string;
  period_start: string;
  period_end: string;
  goals: { completed: number; in_progress: number; failed: number; new: number };
  tasks: { dispatched: number; completed: number; failed: number; skipped: number };
  fraud: { scans_completed: number; clusters_detected: number; high_risk_count: number };
  assets: { verified: number; total: number; verification_pct: number };
  learning: { experiences_recorded: number; avg_score: number; trend: string };
  highlights: string[];
}

// ── Generator ──

/**
 * Generate a 24-hour intelligence digest by querying DB state.
 * Pure function — no side effects, all data comes from DB.
 */
export function generateDigest(db: Database): IntelligenceDigest {
  const now = new Date();
  const periodEnd = now.toISOString();
  const periodStart = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const highlights: string[] = [];

  // ── Goals ──
  const goalStats = queryGoalStats(db, periodStart);

  if (goalStats.completed > 0) {
    highlights.push(`${goalStats.completed} goal(s) completed in the last 24h`);
  }
  if (goalStats.failed > 0) {
    highlights.push(`${goalStats.failed} goal(s) failed — review recommended`);
  }

  // ── Tasks (from cortex_audit_events) ──
  const taskStats = queryTaskStats(db, periodStart);

  // ── Fraud ──
  const fraudStats = queryFraudStats(db, periodStart);

  if (fraudStats.high_risk_count > 0) {
    highlights.push(`${fraudStats.high_risk_count} high-risk fraud scan(s) detected`);
  }

  // ── Assets ──
  const assetStats = queryAssetStats(db);

  // ── Learning ──
  const learningStats = queryLearningStats(db, periodStart);

  if (learningStats.trend === 'improving') {
    highlights.push('Learning trend is improving — system getting smarter');
  } else if (learningStats.trend === 'declining') {
    highlights.push('Learning trend is declining — investigation recommended');
  }

  if (highlights.length === 0) {
    highlights.push('Normal operations — no notable events in last 24h');
  }

  return {
    generated_at: periodEnd,
    period_start: periodStart,
    period_end: periodEnd,
    goals: goalStats,
    tasks: taskStats,
    fraud: fraudStats,
    assets: assetStats,
    learning: learningStats,
    highlights,
  };
}

// ── Query Helpers ──

function queryGoalStats(db: Database, since: string): IntelligenceDigest['goals'] {
  try {
    const row = db.prepare(`
      SELECT
        SUM(CASE WHEN status = 'completed' AND completed_at >= ? THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
        SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS new_count
      FROM cortex_goals
    `).get(since, since) as { completed: number | null; in_progress: number | null; failed: number | null; new_count: number | null } | undefined;

    return {
      completed: row?.completed ?? 0,
      in_progress: row?.in_progress ?? 0,
      failed: row?.failed ?? 0,
      new: row?.new_count ?? 0,
    };
  } catch {
    return { completed: 0, in_progress: 0, failed: 0, new: 0 };
  }
}

function queryTaskStats(db: Database, since: string): IntelligenceDigest['tasks'] {
  try {
    const row = db.prepare(`
      SELECT
        COUNT(*) AS dispatched,
        SUM(CASE WHEN action LIKE '%completed%' OR outcome LIKE '%completed%' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN action LIKE '%failed%' OR outcome LIKE '%failed%' THEN 1 ELSE 0 END) AS failed,
        SUM(CASE WHEN action LIKE '%skipped%' OR outcome LIKE '%skipped%' THEN 1 ELSE 0 END) AS skipped
      FROM cortex_audit_events
      WHERE created_at >= ?
    `).get(since) as { dispatched: number; completed: number; failed: number; skipped: number } | undefined;

    return {
      dispatched: row?.dispatched ?? 0,
      completed: row?.completed ?? 0,
      failed: row?.failed ?? 0,
      skipped: row?.skipped ?? 0,
    };
  } catch {
    return { dispatched: 0, completed: 0, failed: 0, skipped: 0 };
  }
}

function queryFraudStats(db: Database, since: string): IntelligenceDigest['fraud'] {
  try {
    const row = db.prepare(`
      SELECT
        COUNT(*) AS scans_completed,
        SUM(CASE WHEN risk_score >= 0.7 THEN 1 ELSE 0 END) AS high_risk_count
      FROM fraud_detection_scans
      WHERE scanned_at >= ?
    `).get(since) as { scans_completed: number; high_risk_count: number } | undefined;

    // Clusters: creators with 3+ flagged assets
    let clusters = 0;
    try {
      const clusterRow = db.prepare(`
        SELECT COUNT(*) AS cnt FROM (
          SELECT m.creator_person_id
          FROM fraud_detection_scans f
          JOIN master_assets m ON m.master_id = f.master_id
          WHERE f.risk_score >= 0.5
          GROUP BY m.creator_person_id
          HAVING COUNT(*) >= 3
        )
      `).get() as { cnt: number } | undefined;
      clusters = clusterRow?.cnt ?? 0;
    } catch { /* */ }

    return {
      scans_completed: row?.scans_completed ?? 0,
      clusters_detected: clusters,
      high_risk_count: row?.high_risk_count ?? 0,
    };
  } catch {
    return { scans_completed: 0, clusters_detected: 0, high_risk_count: 0 };
  }
}

function queryAssetStats(db: Database): IntelligenceDigest['assets'] {
  try {
    const row = db.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN fraud_scanned = 1 AND fraud_status IS NOT NULL THEN 1 ELSE 0 END) AS verified
      FROM master_assets
    `).get() as { total: number; verified: number } | undefined;

    const total = row?.total ?? 0;
    const verified = row?.verified ?? 0;
    return {
      verified,
      total,
      verification_pct: total > 0 ? Math.round((verified / total) * 100) : 0,
    };
  } catch {
    return { verified: 0, total: 0, verification_pct: 0 };
  }
}

function queryLearningStats(db: Database, since: string): IntelligenceDigest['learning'] {
  try {
    const row = db.prepare(`
      SELECT
        COUNT(*) AS experiences_recorded,
        AVG(feedback_score) AS avg_score
      FROM cortex_execution_experiences
      WHERE created_at >= ?
    `).get(since) as { experiences_recorded: number; avg_score: number | null } | undefined;

    const count = row?.experiences_recorded ?? 0;
    const avg = Math.round((row?.avg_score ?? 0) * 100) / 100;

    // Trend: compare recent 10 vs older 10
    let trend = 'stable';
    try {
      if (count >= 10) {
        const recent = db.prepare(
          'SELECT AVG(feedback_score) AS avg FROM cortex_execution_experiences ORDER BY created_at DESC LIMIT 10',
        ).get() as { avg: number | null } | undefined;
        const older = db.prepare(`
          SELECT AVG(feedback_score) AS avg FROM (
            SELECT feedback_score FROM cortex_execution_experiences
            ORDER BY created_at DESC LIMIT 10 OFFSET 10
          )
        `).get() as { avg: number | null } | undefined;

        const recentAvg = recent?.avg ?? 0;
        const olderAvg = older?.avg ?? recentAvg;
        if (recentAvg > olderAvg + 5) trend = 'improving';
        else if (recentAvg < olderAvg - 5) trend = 'declining';
      }
    } catch { /* */ }

    return { experiences_recorded: count, avg_score: avg, trend };
  } catch {
    return { experiences_recorded: 0, avg_score: 0, trend: 'stable' };
  }
}
