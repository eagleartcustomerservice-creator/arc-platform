import type Database from 'better-sqlite3';
import { randomBytes } from 'crypto';

type ArtistTier = 'founding' | 'pioneer' | 'established' | 'emerging';
type MilestoneType = 'first_asset' | 'first_sale' | 'first_exhibition' | 'quality_threshold' | 'community_contribution' | 'ten_assets' | 'hundred_sales' | 'institutional_recognition';

export class HubFoundingArtistService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  getArtistTier(personId: string): any | null {
    const row = this.db.prepare(`
      SELECT t.*, p.full_name
      FROM hub_artist_tiers t
      JOIN people p ON p.person_id = t.person_id
      WHERE t.person_id = ?
    `).get(personId) as any;
    return row ?? null;
  }

  enrollArtist(personId: string, tier: ArtistTier = 'emerging'): any {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO hub_artist_tiers (person_id, tier, enrolled_at, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(person_id) DO UPDATE SET tier = excluded.tier, updated_at = excluded.updated_at
    `).run(personId, tier, now, now);
    return this.getArtistTier(personId);
  }

  upgradeTier(personId: string, newTier: ArtistTier): { ok: boolean; error?: string } {
    const current = this.getArtistTier(personId);
    if (!current) return { ok: false, error: 'Artist not enrolled' };

    const tierOrder: Record<string, number> = { emerging: 0, established: 1, pioneer: 2, founding: 3 };
    if (tierOrder[newTier] <= tierOrder[current.tier]) {
      return { ok: false, error: 'Cannot downgrade tier' };
    }

    const now = new Date().toISOString();
    this.db.prepare('UPDATE hub_artist_tiers SET tier = ?, updated_at = ? WHERE person_id = ?')
      .run(newTier, now, personId);
    return { ok: true };
  }

  awardMilestone(personId: string, milestoneType: MilestoneType, detail?: Record<string, unknown>): any {
    const existing = this.db.prepare(
      'SELECT milestone_id FROM hub_artist_milestones WHERE person_id = ? AND milestone_type = ?'
    ).get(personId, milestoneType);
    if (existing) return existing;

    const id = `ms-${randomBytes(12).toString('hex')}`;
    this.db.prepare(`
      INSERT INTO hub_artist_milestones (milestone_id, person_id, milestone_type, detail_json, achieved_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, personId, milestoneType, detail ? JSON.stringify(detail) : null, new Date().toISOString());

    // Increment milestone count
    this.db.prepare('UPDATE hub_artist_tiers SET milestone_count = milestone_count + 1, updated_at = ? WHERE person_id = ?')
      .run(new Date().toISOString(), personId);

    return this.db.prepare('SELECT * FROM hub_artist_milestones WHERE milestone_id = ?').get(id);
  }

  getMilestones(personId: string): any[] {
    return this.db.prepare(
      'SELECT * FROM hub_artist_milestones WHERE person_id = ? ORDER BY achieved_at DESC'
    ).all(personId);
  }

  getFoundingRoster(limit = 50): any[] {
    return this.db.prepare(`
      SELECT t.*, p.full_name,
        (SELECT COUNT(*) FROM hub_artist_milestones m WHERE m.person_id = t.person_id) AS milestone_count
      FROM hub_artist_tiers t
      JOIN people p ON p.person_id = t.person_id
      WHERE t.tier IN ('founding', 'pioneer')
      ORDER BY
        CASE t.tier WHEN 'founding' THEN 0 WHEN 'pioneer' THEN 1 END,
        t.enrolled_at ASC
      LIMIT ?
    `).all(limit);
  }

  getProgramStats() {
    const row = this.db.prepare(`
      SELECT
        COUNT(*) AS total_enrolled,
        SUM(CASE WHEN tier = 'founding' THEN 1 ELSE 0 END) AS founding_count,
        SUM(CASE WHEN tier = 'pioneer' THEN 1 ELSE 0 END) AS pioneer_count,
        SUM(CASE WHEN tier = 'established' THEN 1 ELSE 0 END) AS established_count,
        SUM(CASE WHEN tier = 'emerging' THEN 1 ELSE 0 END) AS emerging_count
      FROM hub_artist_tiers
    `).get() as any;
    const milestones = this.db.prepare('SELECT COUNT(*) AS total FROM hub_artist_milestones').get() as any;
    return {
      total_enrolled: row.total_enrolled ?? 0,
      founding_count: row.founding_count ?? 0,
      pioneer_count: row.pioneer_count ?? 0,
      established_count: row.established_count ?? 0,
      emerging_count: row.emerging_count ?? 0,
      total_milestones: milestones.total ?? 0,
    };
  }
}
