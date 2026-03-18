import type Database from 'better-sqlite3';
import { randomBytes } from 'crypto';

type InsightType = 'rising_star' | 'declining' | 'breakout' | 'sleeper' | 'institutional_darling' | 'community_favorite';
type TrendDimension = 'exhibition' | 'quality' | 'community' | 'institutional' | 'market' | 'overall';
type TrendPeriod = 'daily' | 'weekly' | 'monthly';

export class HubCulturalIntelligenceService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  // ── Trend Snapshots ──

  recordTrend(dimension: TrendDimension, period: TrendPeriod, periodStart: string) {
    const column = dimension === 'overall' ? 'overall_cultural_score' : `${dimension}_signal`;
    const stats = this.db.prepare(`
      SELECT AVG(${column}) AS avg_score, COUNT(*) AS asset_count
      FROM hub_cultural_scores
    `).get() as Record<string, number>;

    const top = this.db.prepare(`
      SELECT master_id, ${column} AS score
      FROM hub_cultural_scores
      ORDER BY ${column} DESC LIMIT 1
    `).get() as Record<string, unknown> | undefined;

    const id = `trend-${randomBytes(12).toString('hex')}`;
    this.db.prepare(`
      INSERT OR REPLACE INTO hub_cultural_trends (trend_id, dimension, period, period_start, avg_score, top_master_id, top_score, asset_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, dimension, period, periodStart,
      stats.avg_score ?? 0,
      (top?.master_id as string) ?? null,
      (top?.score as number) ?? null,
      stats.asset_count ?? 0,
      new Date().toISOString()
    );

    return this.db.prepare('SELECT * FROM hub_cultural_trends WHERE trend_id = ?').get(id);
  }

  getTrends(dimension: TrendDimension, period: TrendPeriod, limit = 30) {
    return this.db.prepare(
      'SELECT * FROM hub_cultural_trends WHERE dimension = ? AND period = ? ORDER BY period_start DESC LIMIT ?'
    ).all(dimension, period, limit);
  }

  // ── Insights ──

  generateInsights() {
    const now = new Date().toISOString();
    const insights: Record<string, unknown>[] = [];

    // Rising stars: assets with high institutional signal but low market signal
    const risers = this.db.prepare(`
      SELECT cs.master_id, m.title, cs.institutional_signal, cs.market_signal, cs.overall_cultural_score
      FROM hub_cultural_scores cs
      JOIN master_assets m ON cs.master_id = m.master_id
      WHERE cs.institutional_signal > 15 AND cs.market_signal < 5
      ORDER BY cs.institutional_signal DESC LIMIT 5
    `).all() as Record<string, unknown>[];

    for (const r of risers) {
      const id = `insight-${randomBytes(12).toString('hex')}`;
      this.db.prepare(`
        INSERT INTO hub_cultural_insights (insight_id, insight_type, master_id, title, description, confidence, created_at)
        VALUES (?, 'rising_star', ?, ?, ?, 0.7, ?)
      `).run(id, r.master_id, `Rising Star: ${r.title}`, `High institutional signal (${r.institutional_signal}) with untapped market potential`, now);
      insights.push(this.db.prepare('SELECT * FROM hub_cultural_insights WHERE insight_id = ?').get(id) as Record<string, unknown>);
    }

    // Community favorites: high community signal
    const community = this.db.prepare(`
      SELECT cs.master_id, m.title, cs.community_signal, cs.overall_cultural_score
      FROM hub_cultural_scores cs
      JOIN master_assets m ON cs.master_id = m.master_id
      WHERE cs.community_signal > 10
      ORDER BY cs.community_signal DESC LIMIT 5
    `).all() as Record<string, unknown>[];

    for (const c of community) {
      const id = `insight-${randomBytes(12).toString('hex')}`;
      this.db.prepare(`
        INSERT INTO hub_cultural_insights (insight_id, insight_type, master_id, title, description, confidence, created_at)
        VALUES (?, 'community_favorite', ?, ?, ?, 0.8, ?)
      `).run(id, c.master_id, `Community Favorite: ${c.title}`, `Strong community engagement signal (${c.community_signal})`, now);
      insights.push(this.db.prepare('SELECT * FROM hub_cultural_insights WHERE insight_id = ?').get(id) as Record<string, unknown>);
    }

    return insights;
  }

  getInsights(limit = 20) {
    return this.db.prepare(
      'SELECT * FROM hub_cultural_insights ORDER BY created_at DESC LIMIT ?'
    ).all(limit);
  }

  getInsightsForAsset(masterId: string) {
    return this.db.prepare(
      'SELECT * FROM hub_cultural_insights WHERE master_id = ? ORDER BY created_at DESC'
    ).all(masterId);
  }

  // ── Comparative Analysis ──

  compareAssets(masterIds: string[]) {
    if (masterIds.length === 0) return [];
    const placeholders = masterIds.map(() => '?').join(',');
    return this.db.prepare(`
      SELECT cs.*, m.title, p.full_name AS artist_name
      FROM hub_cultural_scores cs
      JOIN master_assets m ON cs.master_id = m.master_id
      LEFT JOIN people p ON m.creator_person_id = p.person_id
      WHERE cs.master_id IN (${placeholders})
      ORDER BY cs.overall_cultural_score DESC
    `).all(...masterIds);
  }

  // ── Intelligence Stats ──

  getIntelligenceStats() {
    const scores = this.db.prepare('SELECT COUNT(*) AS count FROM hub_cultural_scores').get() as Record<string, number>;
    const trends = this.db.prepare('SELECT COUNT(*) AS count FROM hub_cultural_trends').get() as Record<string, number>;
    const insights = this.db.prepare('SELECT COUNT(*) AS count FROM hub_cultural_insights').get() as Record<string, number>;
    const avgScore = this.db.prepare('SELECT AVG(overall_cultural_score) AS avg FROM hub_cultural_scores').get() as Record<string, number>;

    return {
      scored_assets: scores.count,
      trend_snapshots: trends.count,
      total_insights: insights.count,
      avg_cultural_score: Math.round((avgScore.avg ?? 0) * 100) / 100,
    };
  }
}
