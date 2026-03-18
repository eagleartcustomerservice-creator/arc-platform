import { randomUUID } from 'crypto';

export class LicensingPaymentService {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  recordPayment(invoiceId: string, amountCents: number, method: string = 'other', reference?: string): any {
    const id = randomUUID();
    const now = new Date().toISOString();

    // Get org from invoice
    const invoice = this.db.prepare('SELECT org_id FROM licensing_invoices WHERE invoice_id = ?').get(invoiceId) as any;
    const orgId = invoice?.org_id ?? '';

    this.db.prepare(`
      INSERT INTO licensing_payments (payment_id, invoice_id, org_id, amount_cents, payment_method, reference, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'completed', ?)
    `).run(id, invoiceId, orgId, amountCents, method, reference ?? null, now);

    // Update invoice status to paid
    this.db.prepare("UPDATE licensing_invoices SET status = 'paid', paid_at = ?, updated_at = ? WHERE invoice_id = ?").run(now, now, invoiceId);

    this.logger.info?.({ payment_id: id, invoice_id: invoiceId, amount: amountCents }, 'Payment recorded');
    return this.db.prepare('SELECT * FROM licensing_payments WHERE payment_id = ?').get(id);
  }

  getPaymentHistory(orgId: string, limit: number = 50): any[] {
    return this.db.prepare('SELECT * FROM licensing_payments WHERE org_id = ? ORDER BY created_at DESC LIMIT ?').all(orgId, limit);
  }

  getOutstandingInvoices(orgId?: string): any[] {
    if (orgId) {
      return this.db.prepare("SELECT * FROM licensing_invoices WHERE org_id = ? AND status IN ('sent','overdue','draft') ORDER BY due_date").all(orgId);
    }
    return this.db.prepare("SELECT * FROM licensing_invoices WHERE status IN ('sent','overdue','draft') ORDER BY due_date").all();
  }

  sendReminder(invoiceId: string): any {
    const now = new Date().toISOString();
    this.db.prepare("UPDATE licensing_invoices SET status = 'overdue', updated_at = ? WHERE invoice_id = ? AND status = 'sent'").run(now, invoiceId);
    this.logger.info?.({ invoice_id: invoiceId }, 'Payment reminder sent');
    return this.db.prepare('SELECT * FROM licensing_invoices WHERE invoice_id = ?').get(invoiceId);
  }

  getPaymentStats(): { totalCollectedCents: number; totalOutstandingCents: number; totalOverdueCents: number; avgDaysToPayment: number } {
    const collected = (this.db.prepare("SELECT SUM(amount_cents) as s FROM licensing_payments WHERE status = 'completed'").get() as any)?.s ?? 0;
    const outstanding = (this.db.prepare("SELECT SUM(total_cents) as s FROM licensing_invoices WHERE status IN ('sent','draft')").get() as any)?.s ?? 0;
    const overdue = (this.db.prepare("SELECT SUM(total_cents) as s FROM licensing_invoices WHERE status = 'overdue'").get() as any)?.s ?? 0;

    // Avg days to payment (from created to paid)
    const avgRow = this.db.prepare(`
      SELECT AVG(julianday(paid_at) - julianday(created_at)) as avg_days
      FROM licensing_invoices WHERE status = 'paid' AND paid_at IS NOT NULL
    `).get() as any;

    return {
      totalCollectedCents: collected,
      totalOutstandingCents: outstanding,
      totalOverdueCents: overdue,
      avgDaysToPayment: Math.round(avgRow?.avg_days ?? 0),
    };
  }
}
