import { randomUUID, createHash } from 'crypto';

export class LicensingSignatureService {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  requestSignature(contractId: string, signerName: string, signerEmail: string, provider: string = 'manual'): any {
    const now = new Date().toISOString();
    // Update contract with signer info and move to pending_signature
    this.db.prepare(`
      UPDATE licensing_contracts SET signer_name = ?, signer_email = ?, status = 'pending_signature', updated_at = ?
      WHERE contract_id = ?
    `).run(signerName, signerEmail, now, contractId);

    // Log event
    const eventId = randomUUID();
    this.db.prepare(`
      INSERT INTO licensing_contract_events (event_id, contract_id, event_type, details_json, created_at)
      VALUES (?, ?, 'sent_for_signature', ?, ?)
    `).run(eventId, contractId, JSON.stringify({ signer: signerName, email: signerEmail, provider }), now);

    this.logger.info?.({ contract_id: contractId, signer: signerName, provider }, 'Signature requested');
    return this.db.prepare('SELECT * FROM licensing_contracts WHERE contract_id = ?').get(contractId);
  }

  recordSignature(contractId: string, signerType: 'primary' | 'counter', signerName: string): any {
    const now = new Date().toISOString();

    if (signerType === 'primary') {
      this.db.prepare('UPDATE licensing_contracts SET signed_at = ?, status = ?, updated_at = ? WHERE contract_id = ?')
        .run(now, 'signed', now, contractId);

      const eventId = randomUUID();
      this.db.prepare(`
        INSERT INTO licensing_contract_events (event_id, contract_id, event_type, actor_name, created_at)
        VALUES (?, ?, 'signed', ?, ?)
      `).run(eventId, contractId, signerName, now);
    } else {
      this.db.prepare('UPDATE licensing_contracts SET countersigner_name = ?, countersigned_at = ?, status = ?, updated_at = ? WHERE contract_id = ?')
        .run(signerName, now, 'countersigned', now, contractId);

      const eventId = randomUUID();
      this.db.prepare(`
        INSERT INTO licensing_contract_events (event_id, contract_id, event_type, actor_name, created_at)
        VALUES (?, ?, 'countersigned', ?, ?)
      `).run(eventId, contractId, signerName, now);
    }

    this.logger.info?.({ contract_id: contractId, signer_type: signerType, signer: signerName }, 'Signature recorded');
    return this.db.prepare('SELECT * FROM licensing_contracts WHERE contract_id = ?').get(contractId);
  }

  getSignatureStatus(contractId: string): { fullyExecuted: boolean; primarySigned: boolean; counterSigned: boolean } {
    const contract = this.db.prepare('SELECT signed_at, countersigned_at, status FROM licensing_contracts WHERE contract_id = ?').get(contractId) as any;
    if (!contract) return { fullyExecuted: false, primarySigned: false, counterSigned: false };

    return {
      fullyExecuted: !!contract.signed_at && !!contract.countersigned_at,
      primarySigned: !!contract.signed_at,
      counterSigned: !!contract.countersigned_at,
    };
  }

  verifyContractHash(contractId: string): { valid: boolean; hash: string | null } {
    const contract = this.db.prepare('SELECT contract_hash, document_hash FROM licensing_contracts WHERE contract_id = ?').get(contractId) as any;
    if (!contract) return { valid: false, hash: null };
    return { valid: !!contract.contract_hash, hash: contract.contract_hash };
  }
}
