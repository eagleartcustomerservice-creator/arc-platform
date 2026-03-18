import { randomUUID, createHash } from 'crypto';

export class LicensingContractService {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  createContract(dealId: string, orgId: string, title: string, params: {
    documentUrl?: string; effectiveDate?: string; expirationDate?: string;
    governingLaw?: string; createdBy?: string;
  } = {}): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    const canonical = JSON.stringify({ dealId, orgId, title, ...params, created: now });
    const contractHash = createHash('sha256').update(canonical).digest('hex');

    this.db.prepare(`
      INSERT INTO licensing_contracts (
        contract_id, deal_id, org_id, title, version, status,
        document_url, effective_date, expiration_date, governing_law,
        contract_hash, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 1, 'draft', ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, dealId, orgId, title,
      params.documentUrl ?? null, params.effectiveDate ?? null,
      params.expirationDate ?? null, params.governingLaw ?? 'US-NY',
      contractHash, params.createdBy ?? null, now, now,
    );

    this.addEvent(id, 'created', params.createdBy, { title });
    this.logger.info?.({ contract_id: id, deal_id: dealId }, 'Contract created');
    return this.db.prepare('SELECT * FROM licensing_contracts WHERE contract_id = ?').get(id);
  }

  getContract(contractId: string): any {
    const contract = this.db.prepare('SELECT * FROM licensing_contracts WHERE contract_id = ?').get(contractId);
    if (!contract) return null;
    const events = this.getTimeline(contractId);
    return { ...contract, events };
  }

  listByDeal(dealId: string): any[] {
    return this.db.prepare('SELECT * FROM licensing_contracts WHERE deal_id = ? ORDER BY version DESC').all(dealId);
  }

  listByOrg(orgId: string, status?: string): any[] {
    if (status) return this.db.prepare('SELECT * FROM licensing_contracts WHERE org_id = ? AND status = ? ORDER BY created_at DESC').all(orgId, status);
    return this.db.prepare('SELECT * FROM licensing_contracts WHERE org_id = ? ORDER BY created_at DESC').all(orgId);
  }

  updateStatus(contractId: string, status: string, actorId?: string, actorName?: string): any {
    const now = new Date().toISOString();
    this.db.prepare('UPDATE licensing_contracts SET status = ?, updated_at = ? WHERE contract_id = ?').run(status, now, contractId);

    // Map status to event type
    const eventMap: Record<string, string> = {
      'review': 'submitted_for_review',
      'pending_signature': 'sent_for_signature',
      'signed': 'signed',
      'countersigned': 'countersigned',
      'active': 'activated',
      'expired': 'expired',
      'terminated': 'terminated',
      'voided': 'voided',
    };
    const eventType = eventMap[status] ?? 'updated';
    this.addEvent(contractId, eventType, actorId, { status }, actorName);

    return this.db.prepare('SELECT * FROM licensing_contracts WHERE contract_id = ?').get(contractId);
  }

  addEvent(contractId: string, eventType: string, actorId?: string, details?: Record<string, unknown>, actorName?: string): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO licensing_contract_events (event_id, contract_id, event_type, actor_id, actor_name, details_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, contractId, eventType, actorId ?? null, actorName ?? null, details ? JSON.stringify(details) : '{}', now);
    return this.db.prepare('SELECT * FROM licensing_contract_events WHERE event_id = ?').get(id);
  }

  getTimeline(contractId: string): any[] {
    return this.db.prepare('SELECT * FROM licensing_contract_events WHERE contract_id = ? ORDER BY created_at').all(contractId);
  }

  verifyHash(contractId: string): { valid: boolean; storedHash: string | null } {
    const contract = this.db.prepare('SELECT contract_hash FROM licensing_contracts WHERE contract_id = ?').get(contractId) as any;
    return { valid: !!contract?.contract_hash, storedHash: contract?.contract_hash ?? null };
  }
}
