/**
 * Search Service
 *
 * Implements full-text search using SQLite FTS5:
 * - Search across title, creator, keywords, description
 * - Filter by price, edition type, availability
 * - Sort by relevance, date, price, popularity
 */

export interface SearchFilters {
  query?: string;
  creatorId?: string;
  minPrice?: number;
  maxPrice?: number;
  editionType?: string;
  tier?: string;
  status?: string;
  certifiedOnly?: boolean;
}

export interface SearchOptions {
  limit?: number;
  offset?: number;
  sortBy?: 'relevance' | 'recent' | 'price_asc' | 'price_desc' | 'popular';
}

export class SearchService {
  private db: any;

  constructor(db: any) {
    this.db = db;
  }

  /**
   * Search for tokens/artworks
   */
  search(
    filters: SearchFilters,
    options: SearchOptions = {},
  ): {
    results: any[];
    total: number;
  } {
    const limit = Math.min(options.limit || 50, 100);
    const offset = options.offset || 0;
    const sortBy = options.sortBy || 'relevance';

    let baseSql = '';
    const params: any[] = [];

    const listingWhere = `
      l.status = 'active'
      AND (l.expires_at IS NULL OR l.expires_at > datetime('now'))
      AND t.status = 'minted'
    `;

    if (filters.query) {
      baseSql = `
        SELECT
          t.*,
          l.listing_id,
          l.price_usd AS listing_price_usd,
          l.list_price_usd AS listing_list_price_usd,
          l.listing_type AS listing_type,
          l.status AS listing_status,
          l.listed_at AS listed_at,
          l.expires_at AS listing_expires_at,
          l.seller_person_id AS seller_person_id,
          ma.title,
          ma.creator_person_id,
          p.full_name as creator_name,
          ma.is_certified,
          bm25(asset_search) AS rank
        FROM asset_search
        JOIN master_assets ma ON asset_search.master_id = ma.master_id
        JOIN tokens t ON t.master_id = ma.master_id
        JOIN token_listings l ON l.token_id = t.token_id
        LEFT JOIN people p ON ma.creator_person_id = p.person_id
        WHERE asset_search MATCH ?
          AND ${listingWhere}
      `;
      params.push(filters.query);
    } else {
      baseSql = `
        SELECT
          t.*,
          l.listing_id,
          l.price_usd AS listing_price_usd,
          l.list_price_usd AS listing_list_price_usd,
          l.listing_type AS listing_type,
          l.status AS listing_status,
          l.listed_at AS listed_at,
          l.expires_at AS listing_expires_at,
          l.seller_person_id AS seller_person_id,
          ma.title,
          ma.creator_person_id,
          p.full_name as creator_name,
          ma.is_certified
        FROM token_listings l
        JOIN tokens t ON l.token_id = t.token_id
        JOIN master_assets ma ON t.master_id = ma.master_id
        LEFT JOIN people p ON ma.creator_person_id = p.person_id
        WHERE ${listingWhere}
      `;
    }

    // Apply filters (always against the listing-driven surface)
    if (filters.creatorId) {
      baseSql += ' AND ma.creator_person_id = ?';
      params.push(filters.creatorId);
    }

    if (filters.minPrice !== undefined) {
      baseSql += ' AND l.price_usd >= ?';
      params.push(filters.minPrice);
    }

    if (filters.maxPrice !== undefined) {
      baseSql += ' AND l.price_usd <= ?';
      params.push(filters.maxPrice);
    }

    if (filters.editionType) {
      baseSql += ' AND t.edition_type = ?';
      params.push(filters.editionType);
    }

    if (filters.tier) {
      baseSql += ' AND t.tier = ?';
      params.push(filters.tier);
    }

    if (filters.certifiedOnly) {
      baseSql += ' AND ma.is_certified = 1';
    }

    // Get total count
    const countResult: any = this.db.prepare(`SELECT COUNT(*) as total FROM (${baseSql}) AS sub`).get(...params);
    const total = countResult?.total || 0;

    let sql = baseSql;

    // Apply sorting
    switch (sortBy) {
      case 'recent':
        sql += ' ORDER BY l.listed_at DESC';
        break;
      case 'price_asc':
        sql += ' ORDER BY l.price_usd ASC';
        break;
      case 'price_desc':
        sql += ' ORDER BY l.price_usd DESC';
        break;
      case 'popular':
        // Rank by sales volume per master with time-decay weighting
        // Recent sales (90d) weighted 3×, medium-term (365d) 1×, older 0.5×
        sql += ` ORDER BY (
          SELECT COALESCE(SUM(
            CASE
              WHEN mo.ordered_at >= datetime('now', '-90 days') THEN 3.0
              WHEN mo.ordered_at >= datetime('now', '-365 days') THEN 1.0
              ELSE 0.5
            END
          ), 0)
          FROM marketplace_orders mo
          JOIN tokens t2 ON mo.token_id = t2.token_id
          WHERE t2.master_id = ma.master_id
            AND mo.status IN ('paid', 'completed', 'shipped')
        ) DESC, l.listed_at DESC`;
        break;
      case 'relevance':
      default:
        if (filters.query) {
          sql += ' ORDER BY rank';
        } else {
          sql += ' ORDER BY l.listed_at DESC';
        }
        break;
    }

    // Pagination
    sql += ' LIMIT ? OFFSET ?';
    const results = this.db.prepare(sql).all(...params, limit, offset);

    return {
      results,
      total,
    };
  }

  /**
   * Index a master asset for search
   */
  indexMasterAsset(masterId: string): void {
    const asset: any = this.db
      .prepare(
        `
      SELECT
        ma.master_id,
        ma.title,
        p.full_name as creator_name,
        ma.asset_kind
      FROM master_assets ma
      LEFT JOIN people p ON ma.creator_person_id = p.person_id
      WHERE ma.master_id = ?
    `,
      )
      .get(masterId);

    if (!asset) return;

    // Get keywords and description from metadata
    const metadata = this.db
      .prepare(
        `
      SELECT key, value FROM asset_metadata
      WHERE master_id = ? AND metadata_type = 'descriptive'
        AND key IN ('keywords', 'description')
    `,
      )
      .all(masterId);

    let keywords = '';
    let description = '';

    for (const meta of metadata) {
      if (meta.key === 'keywords') keywords = meta.value;
      if (meta.key === 'description') description = meta.value;
    }

    // Delete existing entry
    this.db.prepare('DELETE FROM asset_search WHERE master_id = ?').run(masterId);

    // Insert new entry
    this.db
      .prepare(
        `
      INSERT INTO asset_search (master_id, title, creator_name, keywords, description)
      VALUES (?, ?, ?, ?, ?)
    `,
      )
      .run(masterId, asset.title, asset.creator_name || '', keywords, description);
  }

  /**
   * Reindex all master assets
   */
  reindexAll(): number {
    const assets = this.db.prepare('SELECT master_id FROM master_assets').all();

    for (const asset of assets) {
      this.indexMasterAsset(asset.master_id);
    }

    return assets.length;
  }

  /**
   * Get featured/discover tokens
   */
  discover(options: SearchOptions = {}): any[] {
    const limit = Math.min(options.limit || 20, 100);
    const offset = options.offset || 0;

    // Get recently listed tokens (public browse must reflect listings)
    const sql = `
      SELECT
        t.*,
        l.listing_id,
        l.price_usd AS listing_price_usd,
        l.listed_at AS listed_at,
        l.expires_at AS listing_expires_at,
        l.seller_person_id AS seller_person_id,
        ma.title,
        ma.creator_person_id,
        p.full_name as creator_name,
        ma.is_certified
      FROM token_listings l
      JOIN tokens t ON l.token_id = t.token_id
      JOIN master_assets ma ON t.master_id = ma.master_id
      LEFT JOIN people p ON ma.creator_person_id = p.person_id
      WHERE l.status = 'active'
        AND (l.expires_at IS NULL OR l.expires_at > datetime('now'))
        AND t.status = 'minted'
      ORDER BY l.listed_at DESC
      LIMIT ? OFFSET ?
    `;

    return this.db.prepare(sql).all(limit, offset);
  }
}

export default SearchService;
