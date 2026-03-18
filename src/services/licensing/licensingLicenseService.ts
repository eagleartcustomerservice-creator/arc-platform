import { randomUUID, createHash } from 'crypto';

export class LicensingLicenseService {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  create(rightId: string, assetId: string, orgId: string, params: {
    territory?: string; channel?: string; exclusivity?: string;
    startDate: string; endDate?: string; feeCents?: number; feeModel?: string;
    maxImpressions?: number; maxUnits?: number; dealId?: string; createdBy?: string;
  }): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    const canonical = JSON.stringify({ rightId, assetId, orgId, ...params, created: now });
    const hash = createHash('sha256').update(canonical).digest('hex');

    this.db.prepare(`
      INSERT INTO licensing_licenses (
        license_id, right_id, asset_id, org_id, deal_id, territory, channel, exclusivity,
        start_date, end_date, fee_cents, fee_model, max_impressions, max_units,
        status, license_hash, canonical_json, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?)
    `).run(
      id, rightId, assetId, orgId, params.dealId ?? null,
      params.territory ?? 'worldwide', params.channel ?? 'all', params.exclusivity ?? 'non-exclusive',
      params.startDate, params.endDate ?? null, params.feeCents ?? 0, params.feeModel ?? 'flat',
      params.maxImpressions ?? null, params.maxUnits ?? null,
      hash, canonical, params.createdBy ?? null, now, now,
    );

    this.logger.info?.({ license_id: id, org_id: orgId, right_id: rightId }, 'License created');
    return this.db.prepare('SELECT * FROM licensing_licenses WHERE license_id = ?').get(id);
  }

  get(licenseId: string): any { return this.db.prepare('SELECT * FROM licensing_licenses WHERE license_id = ?').get(licenseId) ?? null; }

  listByOrg(orgId: string, status?: string): any[] {
    if (status) return this.db.prepare('SELECT * FROM licensing_licenses WHERE org_id = ? AND status = ? ORDER BY created_at DESC').all(orgId, status);
    return this.db.prepare('SELECT * FROM licensing_licenses WHERE org_id = ? ORDER BY created_at DESC').all(orgId);
  }

  listByAsset(assetId: string): any[] {
    return this.db.prepare('SELECT * FROM licensing_licenses WHERE asset_id = ? ORDER BY created_at DESC').all(assetId);
  }

  updateStatus(licenseId: string, status: string, approvedBy?: string): any {
    const now = new Date().toISOString();
    if (status === 'active' && approvedBy) {
      this.db.prepare('UPDATE licensing_licenses SET status = ?, approved_by = ?, approved_at = ?, updated_at = ? WHERE license_id = ?')
        .run(status, approvedBy, now, now, licenseId);
    } else {
      this.db.prepare('UPDATE licensing_licenses SET status = ?, updated_at = ? WHERE license_id = ?').run(status, now, licenseId);
    }
    return this.get(licenseId);
  }

  checkCaps(licenseId: string, impressions: number = 0, units: number = 0): { withinCaps: boolean; exceeded: string[] } {
    const license = this.get(licenseId);
    if (!license) return { withinCaps: false, exceeded: ['license_not_found'] };

    const exceeded: string[] = [];
    if (license.max_impressions && impressions > license.max_impressions) exceeded.push('impressions');
    if (license.max_units && units > license.max_units) exceeded.push('units');

    return { withinCaps: exceeded.length === 0, exceeded };
  }

  getStats(): { total: number; active: number; totalFeeCents: number; byStatus: Record<string, number> } {
    const total = (this.db.prepare('SELECT COUNT(*) as c FROM licensing_licenses').get() as any)?.c ?? 0;
    const active = (this.db.prepare("SELECT COUNT(*) as c FROM licensing_licenses WHERE status = 'active'").get() as any)?.c ?? 0;
    const revenue = (this.db.prepare('SELECT SUM(fee_cents) as s FROM licensing_licenses').get() as any)?.s ?? 0;
    const statuses = this.db.prepare('SELECT status, COUNT(*) as c FROM licensing_licenses GROUP BY status').all() as any[];
    const byStatus: Record<string, number> = {};
    for (const s of statuses) byStatus[s.status] = s.c;
    return { total, active, totalFeeCents: revenue, byStatus };
  }
}
