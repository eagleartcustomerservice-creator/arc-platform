import { randomUUID } from 'crypto';

export class LicensingEnforcementService {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  enforceAtCommercePoint(assetId: string, action: string): { allowed: boolean; reason: string; activeLicenses: number } {
    // Check if asset has any active licenses that permit this action
    const licenses = this.db.prepare(
      `SELECT * FROM licensing_licenses WHERE asset_id = ? AND status = 'active'`,
    ).all(assetId) as any[];

    if (licenses.length === 0) {
      return { allowed: true, reason: 'No licensing restrictions — asset is unlicensed', activeLicenses: 0 };
    }

    // Check each license for compliance
    const now = new Date().toISOString();
    for (const lic of licenses) {
      if (lic.end_date && lic.end_date < now) continue; // skip expired
      if (lic.exclusivity === 'exclusive') {
        return { allowed: false, reason: `Asset under exclusive license ${lic.license_id}`, activeLicenses: licenses.length };
      }
    }

    return { allowed: true, reason: 'Non-exclusive licenses — commerce permitted', activeLicenses: licenses.length };
  }

  suspendLicense(licenseId: string, reason: string, suspendedBy?: string): any {
    const now = new Date().toISOString();
    this.db.prepare('UPDATE licensing_licenses SET status = ?, updated_at = ? WHERE license_id = ?').run('suspended', now, licenseId);

    // Log compliance event
    const license = this.db.prepare('SELECT org_id FROM licensing_licenses WHERE license_id = ?').get(licenseId) as any;
    if (license) {
      this.db.prepare(`
        INSERT INTO licensing_compliance_events (event_id, license_id, org_id, event_type, severity, description, created_by, created_at)
        VALUES (?, ?, ?, 'warning', 'high', ?, ?, ?)
      `).run(randomUUID(), licenseId, license.org_id, `License suspended: ${reason}`, suspendedBy ?? null, now);
    }

    this.logger.info?.({ license_id: licenseId, reason }, 'License suspended');
    return this.db.prepare('SELECT * FROM licensing_licenses WHERE license_id = ?').get(licenseId);
  }

  revokeLicense(licenseId: string, reason: string, revokedBy?: string): any {
    const now = new Date().toISOString();
    this.db.prepare('UPDATE licensing_licenses SET status = ?, updated_at = ? WHERE license_id = ?').run('revoked', now, licenseId);

    const license = this.db.prepare('SELECT org_id FROM licensing_licenses WHERE license_id = ?').get(licenseId) as any;
    if (license) {
      this.db.prepare(`
        INSERT INTO licensing_compliance_events (event_id, license_id, org_id, event_type, severity, description, created_by, created_at)
        VALUES (?, ?, ?, 'breach', 'critical', ?, ?, ?)
      `).run(randomUUID(), licenseId, license.org_id, `License revoked: ${reason}`, revokedBy ?? null, now);
    }

    this.logger.info?.({ license_id: licenseId, reason }, 'License revoked');
    return this.db.prepare('SELECT * FROM licensing_licenses WHERE license_id = ?').get(licenseId);
  }

  checkExpirations(): number {
    const now = new Date().toISOString();
    const expired = this.db.prepare(
      `SELECT license_id, org_id FROM licensing_licenses WHERE status = 'active' AND end_date IS NOT NULL AND end_date < ?`,
    ).all(now) as any[];

    for (const lic of expired) {
      this.db.prepare('UPDATE licensing_licenses SET status = ?, updated_at = ? WHERE license_id = ?').run('expired', now, lic.license_id);
      this.db.prepare(`
        INSERT INTO licensing_compliance_events (event_id, license_id, org_id, event_type, severity, description, created_at)
        VALUES (?, ?, ?, 'term_expiration', 'medium', 'License expired automatically', ?)
      `).run(randomUUID(), lic.license_id, lic.org_id, now);
    }

    this.logger.info?.({ expired_count: expired.length }, 'Expiration check completed');
    return expired.length;
  }

  checkOverdueReports(): number {
    const now = new Date().toISOString();
    const result = this.db.prepare(
      `UPDATE licensing_usage_reports SET status = 'overdue', updated_at = ? WHERE status = 'pending' AND due_date IS NOT NULL AND due_date < ?`,
    ).run(now, now);

    this.logger.info?.({ overdue_count: result.changes }, 'Overdue reports check completed');
    return result.changes;
  }
}
