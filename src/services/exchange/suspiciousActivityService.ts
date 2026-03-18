import { randomUUID } from 'crypto';

export class SuspiciousActivityService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  flagActivity(personId: string, activityType: string, description: string, listingId?: string, evidence?: Record<string, unknown>, severity: string = 'medium'): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO exchange_suspicious_activities (activity_id, person_id, listing_id, activity_type, severity, description, evidence_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, personId, listingId ?? null, activityType, severity, description, evidence ? JSON.stringify(evidence) : null, now);
    return this.db.prepare('SELECT * FROM exchange_suspicious_activities WHERE activity_id = ?').get(id);
  }

  getPersonRiskProfile(personId: string): {
    personId: string; totalFlags: number; unresolvedFlags: number;
    flagsByType: Record<string, number>; highestSeverity: string; sarsFiled: number;
  } {
    const total = (this.db.prepare('SELECT COUNT(*) as c FROM exchange_suspicious_activities WHERE person_id = ?').get(personId) as any)?.c ?? 0;
    const unresolved = (this.db.prepare('SELECT COUNT(*) as c FROM exchange_suspicious_activities WHERE person_id = ? AND resolved = 0').get(personId) as any)?.c ?? 0;
    const sars = (this.db.prepare('SELECT COUNT(*) as c FROM exchange_suspicious_activities WHERE person_id = ? AND sar_filed = 1').get(personId) as any)?.c ?? 0;

    const types = this.db.prepare('SELECT activity_type, COUNT(*) as c FROM exchange_suspicious_activities WHERE person_id = ? GROUP BY activity_type').all(personId) as any[];
    const flagsByType: Record<string, number> = {};
    for (const t of types) flagsByType[t.activity_type] = t.c;

    const severities = ['critical', 'high', 'medium', 'low'];
    let highestSeverity = 'none';
    for (const sev of severities) {
      const has = this.db.prepare('SELECT 1 FROM exchange_suspicious_activities WHERE person_id = ? AND severity = ? AND resolved = 0 LIMIT 1').get(personId, sev);
      if (has) { highestSeverity = sev; break; }
    }

    return { personId, totalFlags: total, unresolvedFlags: unresolved, flagsByType, highestSeverity, sarsFiled: sars };
  }

  generateSARReport(since?: string): {
    reportDate: string; totalActivities: number; bySeverity: Record<string, number>;
    byType: Record<string, number>; highRiskPersons: any[];
  } {
    const sinceClause = since ? 'WHERE created_at >= ?' : '';
    const params = since ? [since] : [];

    const total = (this.db.prepare(`SELECT COUNT(*) as c FROM exchange_suspicious_activities ${sinceClause}`).get(...params) as any)?.c ?? 0;

    const bySeverity: Record<string, number> = {};
    const sevRows = this.db.prepare(`SELECT severity, COUNT(*) as c FROM exchange_suspicious_activities ${sinceClause} GROUP BY severity`).all(...params) as any[];
    for (const r of sevRows) bySeverity[r.severity] = r.c;

    const byType: Record<string, number> = {};
    const typeRows = this.db.prepare(`SELECT activity_type, COUNT(*) as c FROM exchange_suspicious_activities ${sinceClause} GROUP BY activity_type`).all(...params) as any[];
    for (const r of typeRows) byType[r.activity_type] = r.c;

    const highRisk = this.db.prepare(`
      SELECT person_id, COUNT(*) as flag_count, MAX(severity) as max_severity
      FROM exchange_suspicious_activities ${sinceClause ? sinceClause + ' AND' : 'WHERE'} resolved = 0
      GROUP BY person_id HAVING flag_count >= 2
      ORDER BY flag_count DESC LIMIT 20
    `).all(...params) as any[];

    // Mark as SAR filed
    const now = new Date().toISOString();
    this.db.prepare(`UPDATE exchange_suspicious_activities SET sar_filed = 1 ${sinceClause ? 'WHERE created_at >= ? AND sar_filed = 0' : 'WHERE sar_filed = 0'}`).run(...params);

    return { reportDate: now, totalActivities: total, bySeverity, byType, highRiskPersons: highRisk };
  }

  getHighRiskTraders(minFlags: number = 2): any[] {
    return this.db.prepare(`
      SELECT person_id, COUNT(*) as flag_count, MAX(severity) as max_severity
      FROM exchange_suspicious_activities WHERE resolved = 0
      GROUP BY person_id HAVING flag_count >= ?
      ORDER BY flag_count DESC
    `).all(minFlags);
  }

  resolveActivity(activityId: string, resolvedBy: string): any {
    const now = new Date().toISOString();
    this.db.prepare('UPDATE exchange_suspicious_activities SET resolved = 1, resolved_by = ?, resolved_at = ? WHERE activity_id = ?').run(resolvedBy, now, activityId);
    return this.db.prepare('SELECT * FROM exchange_suspicious_activities WHERE activity_id = ?').get(activityId);
  }
}
