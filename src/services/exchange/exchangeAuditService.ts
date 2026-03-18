import { randomUUID } from 'crypto';

export class ExchangeAuditService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  logAction(actionType: string, entityType: string, entityId: string, personId?: string, details?: Record<string, unknown>): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO exchange_audit_trail (audit_id, action_type, entity_type, entity_id, person_id, details_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, actionType, entityType, entityId, personId ?? null, details ? JSON.stringify(details) : null, now);
    return this.db.prepare('SELECT * FROM exchange_audit_trail WHERE audit_id = ?').get(id);
  }

  getAuditTrail(entityId?: string, limit: number = 100): any[] {
    if (entityId) {
      return this.db.prepare('SELECT * FROM exchange_audit_trail WHERE entity_id = ? ORDER BY created_at DESC LIMIT ?').all(entityId, limit);
    }
    return this.db.prepare('SELECT * FROM exchange_audit_trail ORDER BY created_at DESC LIMIT ?').all(limit);
  }

  getPersonActions(personId: string, since?: string, limit: number = 100): any[] {
    if (since) {
      return this.db.prepare('SELECT * FROM exchange_audit_trail WHERE person_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT ?').all(personId, since, limit);
    }
    return this.db.prepare('SELECT * FROM exchange_audit_trail WHERE person_id = ? ORDER BY created_at DESC LIMIT ?').all(personId, limit);
  }

  getActionsByType(actionType: string, limit: number = 50): any[] {
    return this.db.prepare('SELECT * FROM exchange_audit_trail WHERE action_type = ? ORDER BY created_at DESC LIMIT ?').all(actionType, limit);
  }

  getAuditStats(): Record<string, number> {
    const rows = this.db.prepare('SELECT action_type, COUNT(*) as c FROM exchange_audit_trail GROUP BY action_type').all() as any[];
    const stats: Record<string, number> = {};
    for (const r of rows) stats[r.action_type] = r.c;
    return stats;
  }
}
