import { randomUUID } from 'crypto';

const DEAL_STAGES = ['inquiry','qualified','proposal','negotiation','legal_review','pending_approval','approved','signing','active','renewal','closed_won','closed_lost'];

export class LicensingDealPipelineService {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  create(orgId: string, title: string, params: { description?: string; priority?: string; totalValueCents?: number; requesterId?: string; assigneeId?: string; source?: string }): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO licensing_deals (deal_id, org_id, title, description, stage, priority, total_value_cents, requester_id, assignee_id, source, requested_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'inquiry', ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, orgId, title, params.description ?? null, params.priority ?? 'medium', params.totalValueCents ?? 0, params.requesterId ?? null, params.assigneeId ?? null, params.source ?? null, now, now, now);
    return this.db.prepare('SELECT * FROM licensing_deals WHERE deal_id = ?').get(id);
  }

  get(dealId: string): any {
    const deal = this.db.prepare('SELECT * FROM licensing_deals WHERE deal_id = ?').get(dealId);
    if (!deal) return null;
    const assets = this.db.prepare('SELECT * FROM licensing_deal_assets WHERE deal_id = ?').all(dealId);
    const messages = this.db.prepare('SELECT * FROM licensing_deal_messages WHERE deal_id = ? ORDER BY created_at DESC LIMIT 20').all(dealId);
    return { ...deal, assets, messages };
  }

  list(orgId?: string, stage?: string, limit: number = 50): any[] {
    let query = 'SELECT * FROM licensing_deals WHERE 1=1';
    const params: any[] = [];
    if (orgId) { query += ' AND org_id = ?'; params.push(orgId); }
    if (stage) { query += ' AND stage = ?'; params.push(stage); }
    query += ' ORDER BY updated_at DESC LIMIT ?';
    params.push(limit);
    return this.db.prepare(query).all(...params);
  }

  advanceStage(dealId: string, newStage: string): any {
    if (!DEAL_STAGES.includes(newStage)) throw new Error(`Invalid stage: ${newStage}`);
    const now = new Date().toISOString();
    const closedAt = (newStage === 'closed_won' || newStage === 'closed_lost') ? now : null;
    this.db.prepare('UPDATE licensing_deals SET stage = ?, closed_at = ?, updated_at = ? WHERE deal_id = ?').run(newStage, closedAt, now, dealId);
    this.logger.info?.({ deal_id: dealId, stage: newStage }, 'Deal stage advanced');
    return this.db.prepare('SELECT * FROM licensing_deals WHERE deal_id = ?').get(dealId);
  }

  attachAsset(dealId: string, assetId: string, rightIds?: string[], notes?: string): any {
    const now = new Date().toISOString();
    try {
      this.db.prepare('INSERT INTO licensing_deal_assets (deal_id, asset_id, right_ids, notes, added_at) VALUES (?, ?, ?, ?, ?)').run(dealId, assetId, JSON.stringify(rightIds ?? []), notes ?? null, now);
    } catch (err: any) {
      if (err.message?.includes('UNIQUE constraint') || err.message?.includes('PRIMARY KEY')) return null;
      throw err;
    }
    return { deal_id: dealId, asset_id: assetId };
  }

  addMessage(dealId: string, senderId: string, senderName: string, body: string): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare('INSERT INTO licensing_deal_messages (message_id, deal_id, sender_id, sender_name, body, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, dealId, senderId, senderName, body, now);
    return this.db.prepare('SELECT * FROM licensing_deal_messages WHERE message_id = ?').get(id);
  }

  getDealsByStage(): Record<string, number> {
    const rows = this.db.prepare('SELECT stage, COUNT(*) as c FROM licensing_deals GROUP BY stage').all() as any[];
    const byStage: Record<string, number> = {};
    for (const r of rows) byStage[r.stage] = r.c;
    return byStage;
  }
}
