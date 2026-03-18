import { randomUUID } from 'crypto';

export class CreatorAnalyticsService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  trackView(masterAssetId: string, viewerId?: string, source: string = 'direct'): void {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(
      'INSERT INTO creator_work_views (view_id, master_asset_id, viewer_id, source, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(id, masterAssetId, viewerId ?? null, source, now);
  }

  getWorkViews(masterAssetId: string, since?: string): { total: number; bySource: Record<string, number> } {
    const sinceClause = since ? 'AND created_at >= ?' : '';
    const params: any[] = [masterAssetId];
    if (since) params.push(since);

    const total = (this.db.prepare(
      `SELECT COUNT(*) as c FROM creator_work_views WHERE master_asset_id = ? ${sinceClause}`,
    ).get(...params) as any)?.c ?? 0;

    const sources = this.db.prepare(
      `SELECT source, COUNT(*) as c FROM creator_work_views WHERE master_asset_id = ? ${sinceClause} GROUP BY source`,
    ).all(...params) as any[];

    const bySource: Record<string, number> = {};
    for (const row of sources) bySource[row.source] = row.c;

    return { total, bySource };
  }

  getCreatorStats(personId: string): Record<string, any> {
    const totalWorks = (this.db.prepare(
      'SELECT COUNT(*) as c FROM artist_work_visibility WHERE person_id = ?',
    ).get(personId) as any)?.c ?? 0;

    const publicWorks = (this.db.prepare(
      `SELECT COUNT(*) as c FROM artist_work_visibility WHERE person_id = ? AND visibility IN ('public','featured')`,
    ).get(personId) as any)?.c ?? 0;

    const followerCount = (this.db.prepare(
      'SELECT COUNT(*) as c FROM community_follows WHERE following_id = ?',
    ).get(personId) as any)?.c ?? 0;

    const followingCount = (this.db.prepare(
      'SELECT COUNT(*) as c FROM community_follows WHERE follower_id = ?',
    ).get(personId) as any)?.c ?? 0;

    const badgeCount = (this.db.prepare(
      'SELECT COUNT(*) as c FROM community_badge_awards WHERE person_id = ?',
    ).get(personId) as any)?.c ?? 0;

    const reputation = this.db.prepare(
      'SELECT overall_score FROM reputation_scores WHERE person_id = ?',
    ).get(personId) as any;

    const trust = this.db.prepare(
      'SELECT trust_score FROM vgs_artist_trust_scores WHERE artist_id = ?',
    ).get(personId) as any;

    // Total views across all works
    const totalViews = (this.db.prepare(`
      SELECT COUNT(*) as c FROM creator_work_views v
      JOIN artist_work_visibility w ON v.master_asset_id = w.master_asset_id
      WHERE w.person_id = ?
    `).get(personId) as any)?.c ?? 0;

    return {
      totalWorks,
      publicWorks,
      followerCount,
      followingCount,
      badgeCount,
      reputationScore: reputation?.overall_score ?? null,
      trustScore: trust?.trust_score ?? 100,
      totalViews,
    };
  }

  takeSnapshot(personId: string): any {
    const stats = this.getCreatorStats(personId);
    const id = randomUUID();
    const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

    this.db.prepare(`
      INSERT INTO creator_analytics_snapshots (
        snapshot_id, person_id, total_works, public_works,
        follower_count, following_count, badge_count,
        reputation_score, trust_score, snapshot_date
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, personId, stats.totalWorks, stats.publicWorks,
      stats.followerCount, stats.followingCount, stats.badgeCount,
      stats.reputationScore, stats.trustScore, today,
    );

    return this.db.prepare('SELECT * FROM creator_analytics_snapshots WHERE snapshot_id = ?').get(id);
  }

  getGrowthTrend(personId: string, days: number = 30): any[] {
    return this.db.prepare(
      'SELECT * FROM creator_analytics_snapshots WHERE person_id = ? ORDER BY snapshot_date DESC LIMIT ?',
    ).all(personId, days);
  }

  getTopWorks(personId: string, limit: number = 10): any[] {
    return this.db.prepare(`
      SELECT w.master_asset_id, w.visibility, COUNT(v.view_id) as view_count
      FROM artist_work_visibility w
      LEFT JOIN creator_work_views v ON w.master_asset_id = v.master_asset_id
      WHERE w.person_id = ?
      GROUP BY w.master_asset_id
      ORDER BY view_count DESC
      LIMIT ?
    `).all(personId, limit);
  }
}
