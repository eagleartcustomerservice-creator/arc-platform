import { randomUUID } from 'crypto';

export class LicensingBillingOrchestrator {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  generateInvoiceForLicense(licenseId: string): any {
    const license = this.db.prepare('SELECT * FROM licensing_licenses WHERE license_id = ?').get(licenseId) as any;
    if (!license || license.fee_cents <= 0) return null;

    const id = randomUUID();
    const now = new Date().toISOString();
    const invoiceNumber = `INV-${Date.now()}`;
    const dueDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const lineItems = JSON.stringify([{
      description: `License fee for ${licenseId}`,
      amount_cents: license.fee_cents,
      quantity: 1,
    }]);

    this.db.prepare(`
      INSERT INTO licensing_invoices (invoice_id, invoice_number, deal_id, license_id, org_id, total_cents, currency, line_items_json, due_date, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)
    `).run(id, invoiceNumber, license.deal_id, licenseId, license.org_id, license.fee_cents, license.currency ?? 'USD', lineItems, dueDate, now, now);

    this.logger.info?.({ invoice_id: id, license_id: licenseId, amount: license.fee_cents }, 'Invoice generated for license');
    return this.db.prepare('SELECT * FROM licensing_invoices WHERE invoice_id = ?').get(id);
  }

  generateInvoicesForDeal(dealId: string): any[] {
    const licenses = this.db.prepare(
      "SELECT license_id FROM licensing_licenses WHERE deal_id = ? AND fee_cents > 0",
    ).all(dealId) as any[];

    const invoices: any[] = [];
    for (const lic of licenses) {
      const invoice = this.generateInvoiceForLicense(lic.license_id);
      if (invoice) invoices.push(invoice);
    }
    return invoices;
  }

  processAutoRenewals(): { renewed: number; invoiced: number } {
    const now = new Date().toISOString();
    const sevenDays = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const candidates = this.db.prepare(`
      SELECT * FROM licensing_licenses
      WHERE status = 'active' AND auto_renew = 1 AND end_date IS NOT NULL AND end_date BETWEEN ? AND ?
    `).all(now, sevenDays) as any[];

    let renewed = 0;
    let invoiced = 0;

    for (const lic of candidates) {
      // Create renewal
      const { LicensingRenewalService } = require('./licensingRenewalService.js');
      const renewalSvc = new LicensingRenewalService(this.db, this.logger);

      try {
        const newLicense = renewalSvc.initiateRenewal(lic.license_id);
        if (newLicense) {
          renewed++;
          // Auto-activate
          this.db.prepare("UPDATE licensing_licenses SET status = 'active', updated_at = ? WHERE license_id = ?").run(now, newLicense.license_id);
          // Generate invoice
          const invoice = this.generateInvoiceForLicense(newLicense.license_id);
          if (invoice) invoiced++;
        }
      } catch {
        this.logger.error?.({ license_id: lic.license_id }, 'Auto-renewal failed');
      }
    }

    this.logger.info?.({ renewed, invoiced }, 'Auto-renewal cycle completed');
    return { renewed, invoiced };
  }

  runBillingCycle(): { overdueMarked: number; remindersNeeded: number; complianceEvents: number } {
    const now = new Date().toISOString();

    // Mark overdue invoices
    const overdue = this.db.prepare(
      "UPDATE licensing_invoices SET status = 'overdue', updated_at = ? WHERE status = 'sent' AND due_date IS NOT NULL AND due_date < ?",
    ).run(now, now);

    // Count invoices needing reminders (overdue without recent reminder)
    const reminders = (this.db.prepare(
      "SELECT COUNT(*) as c FROM licensing_invoices WHERE status = 'overdue'",
    ).get() as any)?.c ?? 0;

    // Log compliance events for overdue
    let complianceEvents = 0;
    if (overdue.changes > 0) {
      const overdueInvoices = this.db.prepare(
        "SELECT invoice_id, org_id, license_id FROM licensing_invoices WHERE status = 'overdue' AND updated_at = ?",
      ).all(now) as any[];

      for (const inv of overdueInvoices) {
        this.db.prepare(`
          INSERT INTO licensing_compliance_events (event_id, license_id, org_id, event_type, severity, description, created_at)
          VALUES (?, ?, ?, 'late_report', 'medium', ?, ?)
        `).run(randomUUID(), inv.license_id, inv.org_id, `Invoice ${inv.invoice_id} overdue`, now);
        complianceEvents++;
      }
    }

    this.logger.info?.({ overdueMarked: overdue.changes, remindersNeeded: reminders, complianceEvents }, 'Billing cycle completed');
    return { overdueMarked: overdue.changes, remindersNeeded: reminders, complianceEvents };
  }
}
