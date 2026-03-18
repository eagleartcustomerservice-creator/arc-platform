import { randomUUID } from 'crypto';

export class LicensingInvoiceService {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  create(params: { dealId?: string; licenseId?: string; orgId: string; amountCents: number; lineItemsJson?: string; dueDate?: string; currency?: string }): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    const invoiceNumber = `INV-${Date.now()}-${id.slice(0, 8)}`;
    this.db.prepare(`
      INSERT INTO licensing_invoices (invoice_id, invoice_number, deal_id, license_id, org_id, total_cents, currency, line_items_json, due_date, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)
    `).run(id, invoiceNumber, params.dealId ?? null, params.licenseId ?? null, params.orgId, params.amountCents, params.currency ?? 'USD', params.lineItemsJson ?? '[]', params.dueDate ?? null, now, now);
    return this.db.prepare('SELECT * FROM licensing_invoices WHERE invoice_id = ?').get(id);
  }

  get(invoiceId: string): any { return this.db.prepare('SELECT * FROM licensing_invoices WHERE invoice_id = ?').get(invoiceId) ?? null; }

  listByOrg(orgId: string, status?: string): any[] {
    if (status) return this.db.prepare('SELECT * FROM licensing_invoices WHERE org_id = ? AND status = ? ORDER BY created_at DESC').all(orgId, status);
    return this.db.prepare('SELECT * FROM licensing_invoices WHERE org_id = ? ORDER BY created_at DESC').all(orgId);
  }

  updateStatus(invoiceId: string, status: string): any {
    const now = new Date().toISOString();
    const paidAt = status === 'paid' ? now : null;
    this.db.prepare('UPDATE licensing_invoices SET status = ?, paid_at = ?, updated_at = ? WHERE invoice_id = ?').run(status, paidAt, now, invoiceId);
    return this.get(invoiceId);
  }

  getRevenueSummary(): { totalInvoicedCents: number; totalPaidCents: number; outstandingCents: number } {
    const invoiced = (this.db.prepare('SELECT SUM(total_cents) as s FROM licensing_invoices').get() as any)?.s ?? 0;
    const paid = (this.db.prepare("SELECT SUM(total_cents) as s FROM licensing_invoices WHERE status = 'paid'").get() as any)?.s ?? 0;
    const outstanding = (this.db.prepare("SELECT SUM(total_cents) as s FROM licensing_invoices WHERE status IN ('sent','overdue')").get() as any)?.s ?? 0;
    return { totalInvoicedCents: invoiced, totalPaidCents: paid, outstandingCents: outstanding };
  }
}
