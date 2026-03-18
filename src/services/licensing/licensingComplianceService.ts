import { randomUUID } from 'crypto';

export class LicensingComplianceService {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  logEvent(licenseId: string | null, orgId: string, eventType: string, severity: string, description: string, evidence?: Record<string, unknown>, contractId?: string, createdBy?: string): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO licensing_compliance_events (event_id, license_id, contract_id, org_id, event_type, severity, description, evidence_json, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, licenseId, contractId ?? null, orgId, eventType, severity, description, evidence ? JSON.stringify(evidence) : '{}', createdBy ?? null, now);
    this.logger.info?.({ event_id: id, type: eventType, severity, org_id: orgId }, 'Compliance event logged');
    return this.db.prepare('SELECT * FROM licensing_compliance_events WHERE event_id = ?').get(id);
  }

  resolveEvent(eventId: string, resolution: string, resolvedBy: string): any {
    const now = new Date().toISOString();
    this.db.prepare('UPDATE licensing_compliance_events SET resolution = ?, resolved_at = ?, resolved_by = ? WHERE event_id = ?')
      .run(resolution, now, resolvedBy, eventId);
    return this.db.prepare('SELECT * FROM licensing_compliance_events WHERE event_id = ?').get(eventId);
  }

  getEventsByLicense(licenseId: string): any[] {
    return this.db.prepare('SELECT * FROM licensing_compliance_events WHERE license_id = ? ORDER BY created_at DESC').all(licenseId);
  }

  getEventsByOrg(orgId: string, severity?: string): any[] {
    if (severity) return this.db.prepare('SELECT * FROM licensing_compliance_events WHERE org_id = ? AND severity = ? ORDER BY created_at DESC').all(orgId, severity);
    return this.db.prepare('SELECT * FROM licensing_compliance_events WHERE org_id = ? ORDER BY created_at DESC').all(orgId);
  }

  getComplianceDashboard(orgId?: string): {
    activeBreaches: number; warnings: number; overdueReports: number;
    upcomingExpirations: number; totalEvents: number; unresolvedEvents: number;
  } {
    const orgClause = orgId ? 'AND org_id = ?' : '';
    const params: any[] = orgId ? [orgId] : [];

    const breaches = (this.db.prepare(`SELECT COUNT(*) as c FROM licensing_compliance_events WHERE event_type = 'breach' AND resolved_at IS NULL ${orgClause}`).get(...params) as any)?.c ?? 0;
    const warnings = (this.db.prepare(`SELECT COUNT(*) as c FROM licensing_compliance_events WHERE event_type = 'warning' AND resolved_at IS NULL ${orgClause}`).get(...params) as any)?.c ?? 0;
    const unresolved = (this.db.prepare(`SELECT COUNT(*) as c FROM licensing_compliance_events WHERE resolved_at IS NULL ${orgClause}`).get(...params) as any)?.c ?? 0;
    const total = (this.db.prepare(`SELECT COUNT(*) as c FROM licensing_compliance_events WHERE 1=1 ${orgClause}`).get(...params) as any)?.c ?? 0;

    // Overdue usage reports
    const now = new Date().toISOString();
    const overdueParams = orgId ? [now, orgId] : [now];
    const overdueClause = orgId ? 'AND org_id = ?' : '';
    const overdue = (this.db.prepare(`SELECT COUNT(*) as c FROM licensing_usage_reports WHERE status = 'overdue' OR (due_date < ? AND status = 'pending') ${overdueClause}`).get(...overdueParams) as any)?.c ?? 0;

    // Upcoming expirations (licenses expiring in 30 days)
    const thirtyDays = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const expParams = orgId ? [now, thirtyDays, orgId] : [now, thirtyDays];
    const expClause = orgId ? 'AND org_id = ?' : '';
    const expirations = (this.db.prepare(`SELECT COUNT(*) as c FROM licensing_licenses WHERE status = 'active' AND end_date IS NOT NULL AND end_date BETWEEN ? AND ? ${expClause}`).get(...expParams) as any)?.c ?? 0;

    return { activeBreaches: breaches, warnings, overdueReports: overdue, upcomingExpirations: expirations, totalEvents: total, unresolvedEvents: unresolved };
  }

  checkLicenseCompliance(licenseId: string): { compliant: boolean; issues: string[] } {
    const license = this.db.prepare('SELECT * FROM licensing_licenses WHERE license_id = ?').get(licenseId) as any;
    if (!license) return { compliant: false, issues: ['license_not_found'] };

    const issues: string[] = [];
    const now = new Date().toISOString();

    // Check expiration
    if (license.end_date && license.end_date < now && license.status === 'active') {
      issues.push('expired');
    }

    // Check usage caps
    const usage = this.db.prepare(`
      SELECT SUM(impressions) as total_imp, SUM(units_used) as total_units
      FROM licensing_usage_reports WHERE license_id = ? AND status IN ('submitted','accepted')
    `).get(licenseId) as any;

    if (license.max_impressions && (usage?.total_imp ?? 0) > license.max_impressions) issues.push('impressions_exceeded');
    if (license.max_units && (usage?.total_units ?? 0) > license.max_units) issues.push('units_exceeded');

    // Check overdue reports
    const overdueReports = (this.db.prepare(
      `SELECT COUNT(*) as c FROM licensing_usage_reports WHERE license_id = ? AND (status = 'overdue' OR (due_date < ? AND status = 'pending'))`,
    ).get(licenseId, now) as any)?.c ?? 0;
    if (overdueReports > 0) issues.push('overdue_reports');

    return { compliant: issues.length === 0, issues };
  }
}
