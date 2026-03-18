import type Database from 'better-sqlite3';

export interface DiscoveryAsset {
  master_id: string;
  title: string;
  creator_person_id: string;
  creator_name: string | null;
  state: string;
  era_id: string;
  quality_score: number | null;
  created_at: string;
  event_count?: number;
}

export class HubDiscoveryService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  getTrending(limit: number): DiscoveryAsset[] {
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    const rows = this.db.prepare(`
      SELECT
        m.master_id, m.title, m.creator_person_id, m.state, m.era_id,
        m.quality_score, m.created_at,
        p.full_name AS creator_name,
        COUNT(e.event_id) AS event_count
      FROM master_assets m
      LEFT JOIN people p ON p.person_id = m.creator_person_id
      JOIN domain_events e ON e.aggregate_id = m.master_id AND e.occurred_at >= ?
      GROUP BY m.master_id
      ORDER BY event_count DESC
      LIMIT ?
    `).all(since, limit) as any[];

    return rows.map((r) => ({
      master_id: r.master_id,
      title: r.title,
      creator_person_id: r.creator_person_id,
      creator_name: r.creator_name,
      state: r.state,
      era_id: r.era_id,
      quality_score: r.quality_score,
      created_at: r.created_at,
      event_count: r.event_count,
    }));
  }

  getNewlyMinted(limit: number): DiscoveryAsset[] {
    const rows = this.db.prepare(`
      SELECT
        m.master_id, m.title, m.creator_person_id, m.state, m.era_id,
        m.quality_score, m.created_at,
        p.full_name AS creator_name
      FROM tokens t
      JOIN master_assets m ON m.master_id = t.master_id
      LEFT JOIN people p ON p.person_id = m.creator_person_id
      WHERE t.status = 'minted'
      GROUP BY m.master_id
      ORDER BY t.created_at DESC
      LIMIT ?
    `).all(limit) as any[];

    return rows.map((r) => ({
      master_id: r.master_id,
      title: r.title,
      creator_person_id: r.creator_person_id,
      creator_name: r.creator_name,
      state: r.state,
      era_id: r.era_id,
      quality_score: r.quality_score,
      created_at: r.created_at,
    }));
  }

  getRecentlyCertified(limit: number): DiscoveryAsset[] {
    const rows = this.db.prepare(`
      SELECT
        m.master_id, m.title, m.creator_person_id, m.state, m.era_id,
        m.quality_score, m.created_at,
        p.full_name AS creator_name
      FROM master_assets m
      LEFT JOIN people p ON p.person_id = m.creator_person_id
      WHERE m.state = 'mastered'
      ORDER BY m.updated_at DESC
      LIMIT ?
    `).all(limit) as any[];

    return rows.map((r) => ({
      master_id: r.master_id,
      title: r.title,
      creator_person_id: r.creator_person_id,
      creator_name: r.creator_name,
      state: r.state,
      era_id: r.era_id,
      quality_score: r.quality_score,
      created_at: r.created_at,
    }));
  }

  /**
   * Assets with active fractional listings on the exchange
   */
  getExchangeListed(limit: number): DiscoveryAsset[] {
    try {
      const rows = this.db.prepare(`
        SELECT
          m.master_id, m.title, m.creator_person_id, m.state, m.era_id,
          m.quality_score, m.created_at,
          p.full_name AS creator_name,
          fl.price_per_share_usd, fl.sold_shares, fl.total_shares
        FROM fractional_listings fl
        JOIN master_assets m ON m.master_id = fl.master_id
        LEFT JOIN people p ON p.person_id = m.creator_person_id
        WHERE fl.status = 'active'
        ORDER BY fl.sold_shares DESC
        LIMIT ?
      `).all(limit) as any[];

      return rows.map((r) => ({
        master_id: r.master_id,
        title: r.title,
        creator_person_id: r.creator_person_id,
        creator_name: r.creator_name,
        state: r.state,
        era_id: r.era_id,
        quality_score: r.quality_score,
        created_at: r.created_at,
        exchange_data: {
          price_per_share: r.price_per_share_usd,
          sold_shares: r.sold_shares,
          total_shares: r.total_shares,
        },
      }));
    } catch {
      return [];
    }
  }

  /**
   * Assets eligible for licensing (activated/distributed with no active exclusive license)
   */
  getLicensingEligible(limit: number): DiscoveryAsset[] {
    try {
      const rows = this.db.prepare(`
        SELECT
          m.master_id, m.title, m.creator_person_id, m.state, m.era_id,
          m.quality_score, m.created_at,
          p.full_name AS creator_name
        FROM master_assets m
        LEFT JOIN people p ON p.person_id = m.creator_person_id
        WHERE m.state IN ('activated', 'distributed')
          AND m.master_id NOT IN (
            SELECT ll.asset_id FROM licensing_licenses ll
            JOIN licensing_rights lr ON lr.right_id = ll.right_id
            WHERE ll.status = 'active' AND lr.exclusivity = 'exclusive'
          )
        ORDER BY m.quality_score DESC NULLS LAST
        LIMIT ?
      `).all(limit) as any[];

      return rows.map((r) => ({
        master_id: r.master_id,
        title: r.title,
        creator_person_id: r.creator_person_id,
        creator_name: r.creator_name,
        state: r.state,
        era_id: r.era_id,
        quality_score: r.quality_score,
        created_at: r.created_at,
      }));
    } catch {
      return [];
    }
  }

  getByEra(eraId: string, limit: number): DiscoveryAsset[] {
    const rows = this.db.prepare(`
      SELECT
        m.master_id, m.title, m.creator_person_id, m.state, m.era_id,
        m.quality_score, m.created_at,
        p.full_name AS creator_name
      FROM master_assets m
      LEFT JOIN people p ON p.person_id = m.creator_person_id
      WHERE m.era_id = ?
      ORDER BY m.created_at DESC
      LIMIT ?
    `).all(eraId, limit) as any[];

    return rows.map((r) => ({
      master_id: r.master_id,
      title: r.title,
      creator_person_id: r.creator_person_id,
      creator_name: r.creator_name,
      state: r.state,
      era_id: r.era_id,
      quality_score: r.quality_score,
      created_at: r.created_at,
    }));
  }
}
