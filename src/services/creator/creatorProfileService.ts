import { randomUUID } from 'crypto';

export class CreatorProfileService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  getOrCreateProfile(personId: string): any {
    let profile = this.db.prepare('SELECT * FROM artist_profiles WHERE person_id = ?').get(personId);
    if (!profile) {
      const id = randomUUID();
      const now = new Date().toISOString();
      // Pull full_name from people table as default display_name
      const person = this.db.prepare('SELECT full_name FROM people WHERE person_id = ?').get(personId) as any;
      this.db.prepare(`
        INSERT INTO artist_profiles (profile_id, person_id, display_name, status, created_at, updated_at)
        VALUES (?, ?, ?, 'active', ?, ?)
      `).run(id, personId, person?.full_name ?? null, now, now);
      profile = this.db.prepare('SELECT * FROM artist_profiles WHERE profile_id = ?').get(id);
    }
    return profile;
  }

  updateProfile(personId: string, updates: Record<string, any>): any {
    this.getOrCreateProfile(personId); // ensure exists
    const allowedFields = ['display_name', 'bio', 'avatar_url', 'cover_image_url', 'website_url', 'instagram_handle', 'twitter_handle', 'location', 'medium_tags', 'portfolio_visibility'];
    const sets: string[] = [];
    const values: any[] = [];

    for (const [key, val] of Object.entries(updates)) {
      if (allowedFields.includes(key)) {
        sets.push(`${key} = ?`);
        values.push(key === 'medium_tags' && Array.isArray(val) ? JSON.stringify(val) : val);
      }
    }

    if (sets.length === 0) return this.getOrCreateProfile(personId);

    const now = new Date().toISOString();
    sets.push('updated_at = ?');
    values.push(now, personId);

    this.db.prepare(`UPDATE artist_profiles SET ${sets.join(', ')} WHERE person_id = ?`).run(...values);
    return this.db.prepare('SELECT * FROM artist_profiles WHERE person_id = ?').get(personId);
  }

  getPublicProfile(personId: string): any {
    const profile = this.db.prepare('SELECT * FROM artist_profiles WHERE person_id = ? AND status = \'active\'').get(personId) as any;
    if (!profile) return null;
    if (profile.portfolio_visibility === 'private') return null;

    // Enrich with cross-system data
    const followerCount = (this.db.prepare('SELECT COUNT(*) as c FROM community_follows WHERE following_id = ?').get(personId) as any)?.c ?? 0;
    const followingCount = (this.db.prepare('SELECT COUNT(*) as c FROM community_follows WHERE follower_id = ?').get(personId) as any)?.c ?? 0;
    const badgeCount = (this.db.prepare('SELECT COUNT(*) as c FROM community_badge_awards WHERE person_id = ?').get(personId) as any)?.c ?? 0;
    const reputation = this.db.prepare('SELECT * FROM reputation_scores WHERE person_id = ?').get(personId) as any;

    // Trust data
    const trust = this.db.prepare('SELECT trust_score FROM vgs_artist_trust_scores WHERE artist_id = ?').get(personId) as any;
    const verified = (this.db.prepare('SELECT COUNT(*) as c FROM ave_authorship_certificates WHERE artist_id = ? AND status = \'active\'').get(personId) as any)?.c ?? 0;

    // Featured works
    let featuredWorks: any[] = [];
    if (profile.featured_work_ids) {
      try {
        const ids = JSON.parse(profile.featured_work_ids) as string[];
        if (ids.length > 0) {
          const placeholders = ids.map(() => '?').join(',');
          featuredWorks = this.db.prepare(`SELECT master_id, title, state FROM master_assets WHERE master_id IN (${placeholders})`).all(...ids);
        }
      } catch { /* invalid JSON */ }
    }

    return {
      ...profile,
      medium_tags: profile.medium_tags ? JSON.parse(profile.medium_tags) : [],
      followerCount,
      followingCount,
      badgeCount,
      reputation: reputation ? { creator: reputation.creator_score, collector: reputation.collector_score, community: reputation.community_score, overall: reputation.overall_score } : null,
      trustScore: trust?.trust_score ?? 100,
      verified: verified > 0,
      featuredWorks,
    };
  }

  setFeaturedWorks(personId: string, workIds: string[]): any {
    const limited = workIds.slice(0, 6);
    const now = new Date().toISOString();
    this.db.prepare('UPDATE artist_profiles SET featured_work_ids = ?, updated_at = ? WHERE person_id = ?')
      .run(JSON.stringify(limited), now, personId);
    return this.getOrCreateProfile(personId);
  }

  setPortfolioVisibility(personId: string, visibility: string): any {
    const now = new Date().toISOString();
    this.db.prepare('UPDATE artist_profiles SET portfolio_visibility = ?, updated_at = ? WHERE person_id = ?')
      .run(visibility, now, personId);
    return this.getOrCreateProfile(personId);
  }
}
