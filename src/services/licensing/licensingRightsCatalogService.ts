import { randomUUID } from 'crypto';

export class LicensingRightsCatalogService {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  createRight(assetId: string, rightType: string, territory?: string, exclusivity?: string, pricingModel?: string, basePriceCents?: number): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO licensing_rights (right_id, asset_id, right_type, territory, exclusivity, pricing_model, base_price_cents, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, assetId, rightType, territory ?? 'worldwide', exclusivity ?? 'non-exclusive', pricingModel ?? 'flat', basePriceCents ?? 0, now, now);
    return this.db.prepare('SELECT * FROM licensing_rights WHERE right_id = ?').get(id);
  }

  get(rightId: string): any { return this.db.prepare('SELECT * FROM licensing_rights WHERE right_id = ?').get(rightId) ?? null; }

  listByAsset(assetId: string): any[] {
    return this.db.prepare('SELECT * FROM licensing_rights WHERE asset_id = ? ORDER BY right_type').all(assetId);
  }

  search(filters: { rightType?: string; territory?: string; exclusivity?: string; available?: boolean; minPrice?: number; maxPrice?: number }, limit: number = 50): any[] {
    let query = 'SELECT * FROM licensing_rights WHERE 1=1';
    const params: any[] = [];
    if (filters.rightType) { query += ' AND right_type = ?'; params.push(filters.rightType); }
    if (filters.territory) { query += ' AND territory = ?'; params.push(filters.territory); }
    if (filters.exclusivity) { query += ' AND exclusivity = ?'; params.push(filters.exclusivity); }
    if (filters.available !== undefined) { query += ' AND available = ?'; params.push(filters.available ? 1 : 0); }
    if (filters.minPrice !== undefined) { query += ' AND base_price_cents >= ?'; params.push(filters.minPrice); }
    if (filters.maxPrice !== undefined) { query += ' AND base_price_cents <= ?'; params.push(filters.maxPrice); }
    query += ' ORDER BY created_at DESC LIMIT ?';
    params.push(limit);
    return this.db.prepare(query).all(...params);
  }

  setAvailability(rightId: string, available: boolean): any {
    const now = new Date().toISOString();
    this.db.prepare('UPDATE licensing_rights SET available = ?, updated_at = ? WHERE right_id = ?').run(available ? 1 : 0, now, rightId);
    return this.get(rightId);
  }

  getCatalogStats(): { total: number; available: number; byType: Record<string, number> } {
    const total = (this.db.prepare('SELECT COUNT(*) as c FROM licensing_rights').get() as any)?.c ?? 0;
    const available = (this.db.prepare('SELECT COUNT(*) as c FROM licensing_rights WHERE available = 1').get() as any)?.c ?? 0;
    const types = this.db.prepare('SELECT right_type, COUNT(*) as c FROM licensing_rights GROUP BY right_type').all() as any[];
    const byType: Record<string, number> = {};
    for (const t of types) byType[t.right_type] = t.c;
    return { total, available, byType };
  }
}
