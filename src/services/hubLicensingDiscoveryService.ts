import type Database from 'better-sqlite3';

interface DiscoveryFilters {
  rightType?: string;
  minPrice?: number;
  maxPrice?: number;
  territory?: string;
  artistPersonId?: string;
  page?: number;
  limit?: number;
}

export class HubLicensingDiscoveryService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  discoverRights(filters: DiscoveryFilters = {}) {
    const page = Math.max(filters.page ?? 1, 1);
    const limit = Math.min(filters.limit ?? 20, 100);
    const offset = (page - 1) * limit;

    let where = 'WHERE lr.status = ?';
    const params: any[] = ['active'];

    if (filters.rightType) {
      where += ' AND lr.right_type = ?';
      params.push(filters.rightType);
    }
    if (filters.minPrice != null) {
      where += ' AND lr.base_fee_usd >= ?';
      params.push(filters.minPrice);
    }
    if (filters.maxPrice != null) {
      where += ' AND lr.base_fee_usd <= ?';
      params.push(filters.maxPrice);
    }
    if (filters.territory) {
      where += ' AND lr.territory = ?';
      params.push(filters.territory);
    }
    if (filters.artistPersonId) {
      where += ' AND ma.creator_person_id = ?';
      params.push(filters.artistPersonId);
    }

    const countRow = this.db.prepare(`
      SELECT COUNT(*) AS total
      FROM licensing_rights lr
      LEFT JOIN master_assets ma ON ma.master_id = lr.master_id
      ${where}
    `).get(...params) as any;

    const rows = this.db.prepare(`
      SELECT lr.*,
        ma.title AS asset_title,
        ma.creator_person_id,
        p.full_name AS artist_name,
        lo.organization_name
      FROM licensing_rights lr
      LEFT JOIN master_assets ma ON ma.master_id = lr.master_id
      LEFT JOIN people p ON p.person_id = ma.creator_person_id
      LEFT JOIN licensing_organizations lo ON lo.organization_id = lr.organization_id
      ${where}
      ORDER BY lr.created_at DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    return { rights: rows, total: countRow?.total ?? 0, page, limit };
  }

  getRightDetail(rightId: string) {
    const right = this.db.prepare(`
      SELECT lr.*,
        ma.title AS asset_title,
        ma.creator_person_id,
        p.full_name AS artist_name,
        lo.organization_name
      FROM licensing_rights lr
      LEFT JOIN master_assets ma ON ma.master_id = lr.master_id
      LEFT JOIN people p ON p.person_id = ma.creator_person_id
      LEFT JOIN licensing_organizations lo ON lo.organization_id = lr.organization_id
      WHERE lr.right_id = ?
    `).get(rightId) as any;
    return right ?? null;
  }

  getActiveDealsSummary() {
    const row = this.db.prepare(`
      SELECT
        COUNT(*) AS total_deals,
        SUM(CASE WHEN stage IN ('inquiry','qualified','proposal') THEN 1 ELSE 0 END) AS early_stage,
        SUM(CASE WHEN stage IN ('negotiation','legal_review','approval') THEN 1 ELSE 0 END) AS mid_stage,
        SUM(CASE WHEN stage IN ('signing','active') THEN 1 ELSE 0 END) AS active_stage,
        SUM(CASE WHEN stage = 'closed_won' THEN 1 ELSE 0 END) AS closed_won
      FROM licensing_deals
    `).get() as any;
    return {
      total_deals: row?.total_deals ?? 0,
      early_stage: row?.early_stage ?? 0,
      mid_stage: row?.mid_stage ?? 0,
      active_stage: row?.active_stage ?? 0,
      closed_won: row?.closed_won ?? 0,
    };
  }

  getRecentDeals(limit = 10) {
    return this.db.prepare(`
      SELECT ld.deal_id, ld.title, ld.stage, ld.deal_value_usd, ld.created_at,
        lo.organization_name AS buyer_name
      FROM licensing_deals ld
      LEFT JOIN licensing_organizations lo ON lo.organization_id = ld.organization_id
      ORDER BY ld.created_at DESC
      LIMIT ?
    `).all(limit);
  }

  getLicensingStats() {
    const rights = this.db.prepare(`
      SELECT
        COUNT(*) AS total_rights,
        COUNT(DISTINCT master_id) AS assets_with_rights,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_rights
      FROM licensing_rights
    `).get() as any;

    const deals = this.getActiveDealsSummary();

    return {
      total_rights: rights?.total_rights ?? 0,
      assets_with_rights: rights?.assets_with_rights ?? 0,
      active_rights: rights?.active_rights ?? 0,
      ...deals,
    };
  }
}
