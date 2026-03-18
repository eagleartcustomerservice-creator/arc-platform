export class LicensingRevenueService {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  calculateDealRevenue(dealId: string): { totalFeeCents: number; totalInvoicedCents: number; totalPaidCents: number; licenseCount: number } {
    const fees = this.db.prepare(
      'SELECT SUM(fee_cents) as total, COUNT(*) as c FROM licensing_licenses WHERE deal_id = ?',
    ).get(dealId) as any;

    const invoiced = this.db.prepare(
      `SELECT SUM(total_cents) as s FROM licensing_invoices WHERE deal_id = ?`,
    ).get(dealId) as any;

    const paid = this.db.prepare(
      `SELECT SUM(total_cents) as s FROM licensing_invoices WHERE deal_id = ? AND status = 'paid'`,
    ).get(dealId) as any;

    return {
      totalFeeCents: fees?.total ?? 0,
      totalInvoicedCents: invoiced?.s ?? 0,
      totalPaidCents: paid?.s ?? 0,
      licenseCount: fees?.c ?? 0,
    };
  }

  calculateOrgRevenue(orgId: string, since?: string): { totalFeeCents: number; totalPaidCents: number; licenseCount: number } {
    const sinceClause = since ? 'AND created_at >= ?' : '';
    const params: any[] = [orgId];
    if (since) params.push(since);

    const fees = this.db.prepare(
      `SELECT SUM(fee_cents) as total, COUNT(*) as c FROM licensing_licenses WHERE org_id = ? ${sinceClause}`,
    ).get(...params) as any;

    const paid = this.db.prepare(
      `SELECT SUM(amount_cents) as s FROM licensing_payments WHERE org_id = ? AND status = 'completed' ${sinceClause}`,
    ).get(...params) as any;

    return { totalFeeCents: fees?.total ?? 0, totalPaidCents: paid?.s ?? 0, licenseCount: fees?.c ?? 0 };
  }

  getRoyaltyDistribution(licenseId: string, platformFeePct: number = 0.15): {
    totalFeeCents: number; platformFeeCents: number; artistRoyaltyCents: number; revenueSharePct: number | null;
  } {
    const license = this.db.prepare('SELECT fee_cents, revenue_share_pct FROM licensing_licenses WHERE license_id = ?').get(licenseId) as any;
    if (!license) return { totalFeeCents: 0, platformFeeCents: 0, artistRoyaltyCents: 0, revenueSharePct: null };

    const total = license.fee_cents ?? 0;
    const platformFee = Math.round(total * platformFeePct);
    const artistRoyalty = total - platformFee;

    return {
      totalFeeCents: total,
      platformFeeCents: platformFee,
      artistRoyaltyCents: artistRoyalty,
      revenueSharePct: license.revenue_share_pct,
    };
  }

  getRevenueReport(): {
    totalInvoicedCents: number; totalPaidCents: number; outstandingCents: number;
    byOrg: Array<{ orgId: string; totalCents: number }>;
    byRightType: Array<{ rightType: string; totalCents: number }>;
  } {
    const invoiced = (this.db.prepare('SELECT SUM(total_cents) as s FROM licensing_invoices').get() as any)?.s ?? 0;
    const paid = (this.db.prepare("SELECT SUM(total_cents) as s FROM licensing_invoices WHERE status = 'paid'").get() as any)?.s ?? 0;
    const outstanding = (this.db.prepare("SELECT SUM(total_cents) as s FROM licensing_invoices WHERE status IN ('sent','overdue')").get() as any)?.s ?? 0;

    const byOrg = this.db.prepare(
      'SELECT org_id as orgId, SUM(fee_cents) as totalCents FROM licensing_licenses GROUP BY org_id',
    ).all() as any[];

    const byRightType = this.db.prepare(`
      SELECT r.right_type as rightType, SUM(l.fee_cents) as totalCents
      FROM licensing_licenses l
      JOIN licensing_rights r ON l.right_id = r.right_id
      GROUP BY r.right_type
    `).all() as any[];

    return { totalInvoicedCents: invoiced, totalPaidCents: paid, outstandingCents: outstanding, byOrg, byRightType };
  }
}
