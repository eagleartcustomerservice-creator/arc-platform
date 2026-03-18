import type Database from 'better-sqlite3';

export interface Holding {
  token_id: string;
  master_id: string;
  title: string;
  creator_name: string | null;
  edition_type: string;
  edition_number: number | null;
  price_usd: number | null;
}

export interface Portfolio {
  holdings: Holding[];
  total_value_usd: number;
  token_count: number;
}

export interface CompositionEntry {
  edition_type: string;
  count: number;
  total_value_usd: number;
}

export interface ActivityEvent {
  event_id: string;
  event_type: string;
  occurred_at: string;
  aggregate_type: string;
  aggregate_id: string;
  event_data: Record<string, unknown>;
}

export interface WatchlistItem {
  token_id: string;
  master_id: string;
  title: string;
  creator_name: string | null;
  edition_type: string;
  price_usd: number | null;
}

export class HubCollectorIntelligenceService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  getPortfolio(personId: string): Portfolio {
    const rows = this.db.prepare(`
      SELECT
        t.token_id, t.master_id, t.edition_type, t.edition_number, t.price_usd,
        m.title,
        p.full_name AS creator_name
      FROM tokens t
      JOIN master_assets m ON m.master_id = t.master_id
      LEFT JOIN people p ON p.person_id = m.creator_person_id
      WHERE t.owner_person_id = ?
      ORDER BY t.created_at DESC
    `).all(personId) as any[];

    const holdings: Holding[] = rows.map((r) => ({
      token_id: r.token_id,
      master_id: r.master_id,
      title: r.title,
      creator_name: r.creator_name,
      edition_type: r.edition_type,
      edition_number: r.edition_number,
      price_usd: r.price_usd,
    }));

    const totalValue = holdings.reduce((sum, h) => sum + (h.price_usd ?? 0), 0);

    return {
      holdings,
      total_value_usd: totalValue,
      token_count: holdings.length,
    };
  }

  getComposition(personId: string): CompositionEntry[] {
    return this.db.prepare(`
      SELECT
        t.edition_type,
        COUNT(*) AS count,
        COALESCE(SUM(t.price_usd), 0) AS total_value_usd
      FROM tokens t
      WHERE t.owner_person_id = ?
      GROUP BY t.edition_type
      ORDER BY count DESC
    `).all(personId) as CompositionEntry[];
  }

  getActivity(personId: string, limit: number): ActivityEvent[] {
    const rows = this.db.prepare(`
      SELECT event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data
      FROM domain_events
      WHERE actor_id = ?
      ORDER BY occurred_at DESC
      LIMIT ?
    `).all(personId, limit) as any[];

    return rows.map((r) => ({
      event_id: r.event_id,
      event_type: r.event_type,
      occurred_at: r.occurred_at,
      aggregate_type: r.aggregate_type,
      aggregate_id: r.aggregate_id,
      event_data: typeof r.event_data === 'string' ? JSON.parse(r.event_data) : r.event_data,
    }));
  }

  getWatchlist(personId: string): WatchlistItem[] {
    return this.db.prepare(`
      SELECT
        t.token_id, t.master_id, t.edition_type, t.price_usd,
        m.title,
        p.full_name AS creator_name
      FROM collector_wishlists w
      JOIN tokens t ON t.token_id = w.token_id
      JOIN master_assets m ON m.master_id = t.master_id
      LEFT JOIN people p ON p.person_id = m.creator_person_id
      WHERE w.person_id = ?
      ORDER BY w.created_at DESC
    `).all(personId) as WatchlistItem[];
  }
}
