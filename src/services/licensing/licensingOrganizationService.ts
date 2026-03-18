import { randomUUID } from 'crypto';

export class LicensingOrganizationService {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  create(name: string, orgType: string, domain?: string, billingEmail?: string, tier?: string): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO licensing_organizations (org_id, name, org_type, domain, billing_email, tier, status, onboarding_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'active', 'pending', ?, ?)
    `).run(id, name, orgType, domain ?? null, billingEmail ?? null, tier ?? 'standard', now, now);
    return this.db.prepare('SELECT * FROM licensing_organizations WHERE org_id = ?').get(id);
  }

  get(orgId: string): any { return this.db.prepare('SELECT * FROM licensing_organizations WHERE org_id = ?').get(orgId) ?? null; }

  list(status?: string, limit: number = 50): any[] {
    if (status) return this.db.prepare('SELECT * FROM licensing_organizations WHERE status = ? ORDER BY created_at DESC LIMIT ?').all(status, limit);
    return this.db.prepare('SELECT * FROM licensing_organizations ORDER BY created_at DESC LIMIT ?').all(limit);
  }

  update(orgId: string, updates: Record<string, any>): any {
    const allowed = ['name', 'org_type', 'domain', 'billing_email', 'billing_address', 'tax_id', 'tier', 'status', 'onboarding_status'];
    const sets: string[] = [];
    const values: any[] = [];
    for (const [k, v] of Object.entries(updates)) {
      if (allowed.includes(k)) { sets.push(`${k} = ?`); values.push(v); }
    }
    if (sets.length === 0) return this.get(orgId);
    sets.push('updated_at = ?');
    values.push(new Date().toISOString(), orgId);
    this.db.prepare(`UPDATE licensing_organizations SET ${sets.join(', ')} WHERE org_id = ?`).run(...values);
    return this.get(orgId);
  }

  getStats(): { total: number; active: number; byType: Record<string, number> } {
    const total = (this.db.prepare('SELECT COUNT(*) as c FROM licensing_organizations').get() as any)?.c ?? 0;
    const active = (this.db.prepare("SELECT COUNT(*) as c FROM licensing_organizations WHERE status = 'active'").get() as any)?.c ?? 0;
    const types = this.db.prepare('SELECT org_type, COUNT(*) as c FROM licensing_organizations GROUP BY org_type').all() as any[];
    const byType: Record<string, number> = {};
    for (const t of types) byType[t.org_type] = t.c;
    return { total, active, byType };
  }
}
