import type Database from 'better-sqlite3';

export interface MarketOverview {
  total_volume_usd: number;
  active_listings: number;
  total_sales: number;
  avg_sale_price_usd: number;
}

export interface DailyTrend {
  date: string;
  volume_usd: number;
  sale_count: number;
  avg_price_usd: number;
}

export interface TopArtist {
  person_id: string;
  full_name: string;
  total_volume_usd: number;
  sale_count: number;
}

export interface EditionDistribution {
  edition_type: string;
  count: number;
}

export class HubMarketIntelligenceService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  getOverview(): MarketOverview {
    const vol = this.db.prepare(`
      SELECT COALESCE(SUM(amount_usd), 0) AS total_volume_usd,
             COUNT(*) AS total_sales
      FROM financial_transactions
      WHERE transaction_type = 'sale' AND status = 'completed'
    `).get() as any;

    const listings = this.db.prepare(`
      SELECT COUNT(*) AS cnt FROM token_listings WHERE status = 'active'
    `).get() as any;

    const totalVolume = vol?.total_volume_usd ?? 0;
    const totalSales = vol?.total_sales ?? 0;

    return {
      total_volume_usd: totalVolume,
      active_listings: listings?.cnt ?? 0,
      total_sales: totalSales,
      avg_sale_price_usd: totalSales > 0 ? Math.round((totalVolume / totalSales) * 100) / 100 : 0,
    };
  }

  getTrends(days: number): DailyTrend[] {
    const since = new Date(Date.now() - days * 86400000).toISOString();
    const rows = this.db.prepare(`
      SELECT
        SUBSTR(created_at, 1, 10) AS date,
        COALESCE(SUM(amount_usd), 0) AS volume_usd,
        COUNT(*) AS sale_count
      FROM financial_transactions
      WHERE transaction_type = 'sale' AND status = 'completed' AND created_at >= ?
      GROUP BY SUBSTR(created_at, 1, 10)
      ORDER BY date ASC
    `).all(since) as any[];

    return rows.map((r) => ({
      date: r.date,
      volume_usd: r.volume_usd,
      sale_count: r.sale_count,
      avg_price_usd: r.sale_count > 0 ? Math.round((r.volume_usd / r.sale_count) * 100) / 100 : 0,
    }));
  }

  getTopArtists(limit: number): TopArtist[] {
    const rows = this.db.prepare(`
      SELECT
        p.person_id,
        p.full_name,
        COALESCE(SUM(t.price_usd), 0) AS total_volume_usd,
        COUNT(t.token_id) AS sale_count
      FROM people p
      JOIN master_assets m ON m.creator_person_id = p.person_id
      JOIN tokens t ON t.master_id = m.master_id AND t.status = 'sold'
      GROUP BY p.person_id
      ORDER BY total_volume_usd DESC
      LIMIT ?
    `).all(limit) as any[];

    return rows.map((r) => ({
      person_id: r.person_id,
      full_name: r.full_name ?? r.person_id,
      total_volume_usd: r.total_volume_usd,
      sale_count: r.sale_count,
    }));
  }

  getEditionDistribution(): EditionDistribution[] {
    return this.db.prepare(`
      SELECT edition_type, COUNT(*) AS count
      FROM tokens
      GROUP BY edition_type
      ORDER BY count DESC
    `).all() as EditionDistribution[];
  }
}
