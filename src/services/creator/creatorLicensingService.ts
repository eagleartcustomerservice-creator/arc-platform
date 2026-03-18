export class CreatorLicensingService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  getIncomingDeals(personId: string): any[] {
    try {
      return this.db.prepare(`
        SELECT ld.*, m.title as artwork_title
        FROM licensing_deals ld
        LEFT JOIN master_assets m ON ld.master_id = m.master_id
        WHERE ld.licensor_person_id = ?
        ORDER BY ld.created_at DESC
      `).all(personId);
    } catch {
      // licensing_deals table may not exist or have different schema
      return [];
    }
  }

  getDealDetail(dealId: string, personId: string): any {
    try {
      const deal = this.db.prepare(
        'SELECT * FROM licensing_deals WHERE deal_id = ? AND (licensor_person_id = ? OR licensee_person_id = ?)',
      ).get(dealId, personId, personId);
      return deal ?? null;
    } catch {
      return null;
    }
  }

  respondToDeal(dealId: string, personId: string, response: 'accepted' | 'rejected'): any {
    try {
      const now = new Date().toISOString();
      this.db.prepare(
        'UPDATE licensing_deals SET status = ?, updated_at = ? WHERE deal_id = ? AND licensor_person_id = ?',
      ).run(response, now, dealId, personId);

      this.logger.info?.({ deal_id: dealId, response }, 'Licensing deal response');
      return this.getDealDetail(dealId, personId);
    } catch {
      return null;
    }
  }

  getRoyaltySummary(personId: string): { totalRoyaltiesCents: number; dealCount: number; activeDealCount: number } {
    try {
      const stats = this.db.prepare(`
        SELECT
          COUNT(*) as deal_count,
          COUNT(CASE WHEN status = 'active' OR status = 'accepted' THEN 1 END) as active_deals
        FROM licensing_deals
        WHERE licensor_person_id = ?
      `).get(personId) as any;

      return {
        totalRoyaltiesCents: 0, // would compute from royalty payments table
        dealCount: stats?.deal_count ?? 0,
        activeDealCount: stats?.active_deals ?? 0,
      };
    } catch {
      return { totalRoyaltiesCents: 0, dealCount: 0, activeDealCount: 0 };
    }
  }
}
