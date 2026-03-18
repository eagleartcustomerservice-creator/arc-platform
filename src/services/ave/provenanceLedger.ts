import { randomUUID, createHash } from 'crypto';

export type ProvenanceEventType = 'creation' | 'transfer' | 'license_grant' | 'license_revoke' | 'certificate_issue' | 'verification';

export interface ProvenanceEntry {
  ledger_id: string;
  artwork_id: string;
  event_type: ProvenanceEventType;
  from_entity: string | null;
  to_entity: string | null;
  transaction_hash: string | null;
  metadata_json: string | null;
  created_at: string;
}

export class ProvenanceLedger {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  logEvent(
    artworkId: string,
    eventType: ProvenanceEventType,
    fromEntity?: string,
    toEntity?: string,
    metadata?: Record<string, unknown>,
  ): ProvenanceEntry {
    const id = randomUUID();
    const now = new Date().toISOString();
    const metadataJson = metadata ? JSON.stringify(metadata) : null;

    // Compute transaction hash for integrity
    const hashData = `${artworkId}:${eventType}:${fromEntity || ''}:${toEntity || ''}:${now}`;
    const transactionHash = createHash('sha256').update(hashData).digest('hex');

    this.db.prepare(`
      INSERT INTO ave_provenance_ledger (
        ledger_id, artwork_id, event_type, from_entity, to_entity,
        transaction_hash, metadata_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, artworkId, eventType, fromEntity ?? null, toEntity ?? null, transactionHash, metadataJson, now);

    return this.db.prepare('SELECT * FROM ave_provenance_ledger WHERE ledger_id = ?').get(id) as ProvenanceEntry;
  }

  getOwnershipChain(artworkId: string): ProvenanceEntry[] {
    return this.db.prepare(
      `SELECT * FROM ave_provenance_ledger WHERE artwork_id = ? ORDER BY created_at`,
    ).all(artworkId) as ProvenanceEntry[];
  }

  verifyTransactionHash(ledgerId: string): boolean {
    const entry = this.db.prepare(
      'SELECT * FROM ave_provenance_ledger WHERE ledger_id = ?',
    ).get(ledgerId) as ProvenanceEntry | undefined;

    if (!entry) return false;

    const hashData = `${entry.artwork_id}:${entry.event_type}:${entry.from_entity || ''}:${entry.to_entity || ''}:${entry.created_at}`;
    const expected = createHash('sha256').update(hashData).digest('hex');

    return expected === entry.transaction_hash;
  }

  getEventsByType(artworkId: string, eventType: ProvenanceEventType): ProvenanceEntry[] {
    return this.db.prepare(
      'SELECT * FROM ave_provenance_ledger WHERE artwork_id = ? AND event_type = ? ORDER BY created_at',
    ).all(artworkId, eventType) as ProvenanceEntry[];
  }
}
