import { randomUUID, createHash } from 'crypto';

export class LicensingRenewalService {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  getUpcomingRenewals(daysAhead: number = 30): any[] {
    const now = new Date().toISOString();
    const future = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000).toISOString();
    return this.db.prepare(`
      SELECT l.*, o.name as org_name
      FROM licensing_licenses l
      LEFT JOIN licensing_organizations o ON l.org_id = o.org_id
      WHERE l.status = 'active' AND l.end_date IS NOT NULL AND l.end_date BETWEEN ? AND ?
      ORDER BY l.end_date
    `).all(now, future);
  }

  initiateRenewal(licenseId: string): any {
    const original = this.db.prepare('SELECT * FROM licensing_licenses WHERE license_id = ?').get(licenseId) as any;
    if (!original) throw new Error('License not found');

    const newId = randomUUID();
    const now = new Date().toISOString();

    // Calculate new dates: start from old end_date, same duration
    const oldStart = new Date(original.start_date).getTime();
    const oldEnd = original.end_date ? new Date(original.end_date).getTime() : oldStart + 365 * 24 * 60 * 60 * 1000;
    const duration = oldEnd - oldStart;
    const newStart = original.end_date || now;
    const newEnd = new Date(new Date(newStart).getTime() + duration).toISOString();

    const canonical = JSON.stringify({ renewal_of: licenseId, ...original, newStart, newEnd, created: now });
    const hash = createHash('sha256').update(canonical).digest('hex');

    this.db.prepare(`
      INSERT INTO licensing_licenses (
        license_id, right_id, asset_id, org_id, deal_id, territory, channel, exclusivity,
        start_date, end_date, auto_renew, max_impressions, max_units,
        fee_cents, fee_model, revenue_share_pct, currency,
        status, license_hash, canonical_json, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?)
    `).run(
      newId, original.right_id, original.asset_id, original.org_id, original.deal_id,
      original.territory, original.channel, original.exclusivity,
      newStart, newEnd, original.auto_renew, original.max_impressions, original.max_units,
      original.fee_cents, original.fee_model, original.revenue_share_pct, original.currency,
      hash, canonical, `Renewal of ${licenseId}`, now, now,
    );

    this.logger.info?.({ original_id: licenseId, renewal_id: newId }, 'License renewal initiated');
    return this.db.prepare('SELECT * FROM licensing_licenses WHERE license_id = ?').get(newId);
  }

  getRenewalHistory(licenseId: string): any[] {
    // Find renewals by looking at notes containing the license ID
    return this.db.prepare(
      `SELECT * FROM licensing_licenses WHERE notes LIKE ? ORDER BY created_at`,
    ).all(`%${licenseId}%`);
  }

  getAutoRenewCandidates(): any[] {
    const now = new Date().toISOString();
    const sevenDays = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    return this.db.prepare(`
      SELECT * FROM licensing_licenses
      WHERE status = 'active' AND auto_renew = 1 AND end_date IS NOT NULL AND end_date BETWEEN ? AND ?
    `).all(now, sevenDays);
  }
}
