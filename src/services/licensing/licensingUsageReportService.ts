import { randomUUID, createHash } from 'crypto';

export class LicensingUsageReportService {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  submit(licenseId: string, orgId: string, periodStart: string, periodEnd: string, params: { impressions?: number; unitsUsed?: number; revenueCents?: number; evidenceUrl?: string; submittedBy?: string }): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    const reportData = JSON.stringify({ licenseId, periodStart, periodEnd, ...params });
    const reportHash = createHash('sha256').update(reportData).digest('hex');

    this.db.prepare(`
      INSERT INTO licensing_usage_reports (
        report_id, license_id, org_id, period_start, period_end, status,
        impressions, units_used, revenue_cents, evidence_url, report_hash,
        submitted_by, submitted_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'submitted', ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, licenseId, orgId, periodStart, periodEnd,
      params.impressions ?? 0, params.unitsUsed ?? 0, params.revenueCents ?? 0,
      params.evidenceUrl ?? null, reportHash,
      params.submittedBy ?? null, now, now, now,
    );
    return this.db.prepare('SELECT * FROM licensing_usage_reports WHERE report_id = ?').get(id);
  }

  get(reportId: string): any { return this.db.prepare('SELECT * FROM licensing_usage_reports WHERE report_id = ?').get(reportId) ?? null; }

  listByLicense(licenseId: string): any[] {
    return this.db.prepare('SELECT * FROM licensing_usage_reports WHERE license_id = ? ORDER BY period_start DESC').all(licenseId);
  }

  listByOrg(orgId: string, status?: string): any[] {
    if (status) return this.db.prepare('SELECT * FROM licensing_usage_reports WHERE org_id = ? AND status = ? ORDER BY created_at DESC').all(orgId, status);
    return this.db.prepare('SELECT * FROM licensing_usage_reports WHERE org_id = ? ORDER BY created_at DESC').all(orgId);
  }

  reviewReport(reportId: string, status: 'accepted' | 'disputed', reviewedBy: string, notes?: string): any {
    const now = new Date().toISOString();
    this.db.prepare('UPDATE licensing_usage_reports SET status = ?, reviewed_by = ?, reviewed_at = ?, notes = ?, updated_at = ? WHERE report_id = ?')
      .run(status, reviewedBy, now, notes ?? null, now, reportId);
    return this.get(reportId);
  }

  validateAgainstCaps(licenseId: string): { withinCaps: boolean; details: Record<string, { used: number; max: number | null }> } {
    const license = this.db.prepare('SELECT * FROM licensing_licenses WHERE license_id = ?').get(licenseId) as any;
    if (!license) return { withinCaps: false, details: {} };

    const totals = this.db.prepare(`
      SELECT SUM(impressions) as total_impressions, SUM(units_used) as total_units
      FROM licensing_usage_reports WHERE license_id = ? AND status IN ('submitted','accepted')
    `).get(licenseId) as any;

    const details: Record<string, { used: number; max: number | null }> = {
      impressions: { used: totals?.total_impressions ?? 0, max: license.max_impressions },
      units: { used: totals?.total_units ?? 0, max: license.max_units },
    };

    let withinCaps = true;
    if (license.max_impressions && (totals?.total_impressions ?? 0) > license.max_impressions) withinCaps = false;
    if (license.max_units && (totals?.total_units ?? 0) > license.max_units) withinCaps = false;

    return { withinCaps, details };
  }
}
