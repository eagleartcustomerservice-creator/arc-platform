import { randomUUID } from 'crypto';

export class BadgeService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  awardBadge(badgeId: string, personId: string): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    try {
      this.db.prepare(
        'INSERT INTO community_badge_awards (award_id, badge_id, person_id, awarded_at) VALUES (?, ?, ?, ?)',
      ).run(id, badgeId, personId, now);
    } catch (err: any) {
      if (err.message?.includes('UNIQUE constraint')) return null; // already awarded
      throw err;
    }
    this.logger.info?.({ badge_id: badgeId, person_id: personId }, 'Badge awarded');
    return this.db.prepare('SELECT * FROM community_badge_awards WHERE award_id = ?').get(id);
  }

  getUserBadges(personId: string): any[] {
    return this.db.prepare(`
      SELECT ba.*, b.name, b.description, b.icon, b.category
      FROM community_badge_awards ba
      JOIN community_badges b ON ba.badge_id = b.badge_id
      WHERE ba.person_id = ?
      ORDER BY ba.awarded_at DESC
    `).all(personId);
  }

  hasBadge(personId: string, badgeId: string): boolean {
    const row = this.db.prepare(
      'SELECT award_id FROM community_badge_awards WHERE person_id = ? AND badge_id = ?',
    ).get(personId, badgeId);
    return !!row;
  }

  getAllBadges(): any[] {
    return this.db.prepare("SELECT * FROM community_badges WHERE status = 'active' ORDER BY category, name").all();
  }

  getBadgeLeaderboard(limit: number = 20): any[] {
    return this.db.prepare(`
      SELECT person_id, COUNT(*) as badge_count
      FROM community_badge_awards
      GROUP BY person_id
      ORDER BY badge_count DESC
      LIMIT ?
    `).all(limit);
  }
}
