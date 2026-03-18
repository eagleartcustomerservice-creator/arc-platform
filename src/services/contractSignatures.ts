/**
 * Contract Signatures Service — E-Sign Envelope Management
 *
 * Manages e-sign envelope lifecycle: CREATED → SENT → VIEWED → SIGNED
 * On SIGNED, triggers the contract-to-rights reducer to issue grants.
 */

import type { Database } from 'better-sqlite3';
import { randomUUID } from 'crypto';
import type {
  ContractSignatureRow,
  ContractSignatureWebhookReceiptRow,
  ContractDocumentRow,
  SendForSignatureInput,
  WebhookPayload,
} from '../types/licensingDealRoom.js';

export class ContractSignaturesService {
  private db: Database;
  private logger: any;

  constructor(db: Database, logger?: any) {
    this.db = db;
    this.logger = logger ?? console;
  }

  claimWebhookReceipt(input: {
    provider: string;
    provider_event_id: string;
    envelope_id?: string | null;
    payload_sha256: string;
    signature?: string | null;
  }): {
    claimed: boolean;
    receipt_id: string;
    conflict?: {
      code: 'WEBHOOK_ENVELOPE_MISMATCH' | 'WEBHOOK_PAYLOAD_MISMATCH';
      reason: string;
    };
  } {
    const receiptId = randomUUID();

    const insert = this.db.prepare(`
      INSERT OR IGNORE INTO contract_signature_webhook_receipts (
        receipt_id, provider, provider_event_id, envelope_id, payload_sha256, signature, received_at
      ) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
    `).run(
      receiptId,
      input.provider,
      input.provider_event_id,
      input.envelope_id ?? null,
      input.payload_sha256,
      input.signature ?? null,
    );

    if (insert.changes === 1) {
      return { claimed: true, receipt_id: receiptId };
    }

    const existing = this.db.prepare(`
      SELECT receipt_id, envelope_id, payload_sha256
      FROM contract_signature_webhook_receipts
      WHERE provider = ? AND provider_event_id = ?
      LIMIT 1
    `).get(input.provider, input.provider_event_id) as
      | { receipt_id: string; envelope_id: string | null; payload_sha256: string }
      | undefined;

    if (!existing) {
      return { claimed: false, receipt_id: receiptId };
    }

    if (existing.payload_sha256 !== input.payload_sha256) {
      return {
        claimed: false,
        receipt_id: existing.receipt_id,
        conflict: {
          code: 'WEBHOOK_PAYLOAD_MISMATCH',
          reason: 'provider_event_id already exists with a different payload hash',
        },
      };
    }

    const existingEnvelope = existing.envelope_id ?? null;
    const incomingEnvelope = input.envelope_id ?? null;
    if (existingEnvelope && incomingEnvelope && existingEnvelope !== incomingEnvelope) {
      return {
        claimed: false,
        receipt_id: existing.receipt_id,
        conflict: {
          code: 'WEBHOOK_ENVELOPE_MISMATCH',
          reason: 'provider_event_id already exists for a different envelope',
        },
      };
    }

    // Safe enrichment: if first receipt had no envelope_id and now we know it, update it.
    if (!existingEnvelope && incomingEnvelope) {
      this.db.prepare(`
        UPDATE contract_signature_webhook_receipts
        SET envelope_id = ?
        WHERE receipt_id = ?
      `).run(incomingEnvelope, existing.receipt_id);
    }

    return { claimed: false, receipt_id: existing.receipt_id };
  }

  /**
   * Send a document for signature. Creates an envelope with CREATED status.
   * The document must be in APPROVED status.
   */
  send(dealId: string, input: SendForSignatureInput, actor: string): ContractSignatureRow {
    // Verify deal exists
    const deal = this.db.prepare(
      `SELECT deal_id FROM license_deals WHERE deal_id = ?`,
    ).get(dealId);
    if (!deal) throw new Error(`Deal not found: ${dealId}`);

    // Verify document exists, belongs to deal, and is APPROVED
    const doc = this.db.prepare(
      `SELECT * FROM contract_documents WHERE doc_id = ? AND deal_id = ?`,
    ).get(input.doc_id, dealId) as ContractDocumentRow | undefined;
    if (!doc) throw new Error(`Document not found for deal: ${input.doc_id}`);

    const existingActive = this.db.prepare(`
      SELECT *
      FROM contract_signatures
      WHERE doc_id = ?
        AND status IN ('CREATED', 'SENT', 'VIEWED')
      ORDER BY created_at DESC, envelope_id DESC
      LIMIT 1
    `).get(input.doc_id) as ContractSignatureRow | undefined;

    if (existingActive) {
      this.logger.info?.(
        { envelopeId: existingActive.envelope_id, dealId, docId: input.doc_id, created: false },
        'Signature envelope reused (idempotent)',
      );
      return existingActive;
    }

    const existingSigned = this.db.prepare(`
      SELECT *
      FROM contract_signatures
      WHERE doc_id = ?
        AND status IN ('SIGNED', 'SIGNED_REDUCED')
      ORDER BY created_at DESC, envelope_id DESC
      LIMIT 1
    `).get(input.doc_id) as ContractSignatureRow | undefined;

    if (existingSigned) {
      throw new Error(`Document already signed: ${input.doc_id}`);
    }

    if (doc.status !== 'APPROVED') {
      throw new Error(`Invalid document status: expected APPROVED, got ${doc.status}`);
    }

    const approvalSummary = this.db.prepare(`
      SELECT
        SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pending_count,
        SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END) AS rejected_count
      FROM contract_approvals
      WHERE doc_id = ?
    `).get(input.doc_id) as { pending_count?: number; rejected_count?: number } | undefined;

    const pendingCount = approvalSummary?.pending_count ?? 0;
    const rejectedCount = approvalSummary?.rejected_count ?? 0;
    if (pendingCount > 0) {
      throw new Error(`Invalid signature precondition: pending approvals exist for document ${input.doc_id}`);
    }
    if (rejectedCount > 0) {
      throw new Error(`Invalid signature precondition: rejected approvals exist for document ${input.doc_id}`);
    }

    const result = this.db.transaction(() => {
      const activeInTx = this.db.prepare(`
        SELECT *
        FROM contract_signatures
        WHERE doc_id = ?
          AND status IN ('CREATED', 'SENT', 'VIEWED')
        ORDER BY created_at DESC, envelope_id DESC
        LIMIT 1
      `).get(input.doc_id) as ContractSignatureRow | undefined;

      if (activeInTx) {
        return { envelope: activeInTx, created: false };
      }

      const signedInTx = this.db.prepare(`
        SELECT *
        FROM contract_signatures
        WHERE doc_id = ?
          AND status IN ('SIGNED', 'SIGNED_REDUCED')
        ORDER BY created_at DESC, envelope_id DESC
        LIMIT 1
      `).get(input.doc_id) as ContractSignatureRow | undefined;

      if (signedInTx) {
        throw new Error(`Document already signed: ${input.doc_id}`);
      }

      const envelopeId = randomUUID();

      this.db.prepare(`
        INSERT INTO contract_signatures (
          envelope_id, deal_id, doc_id, provider, status, signers_json, created_at
        ) VALUES (?, ?, ?, ?, 'CREATED', ?, datetime('now'))
      `).run(envelopeId, dealId, input.doc_id, input.provider, input.signers_json);

      // Update document status to SENT_FOR_SIGNATURE
      this.db.prepare(
        `UPDATE contract_documents SET status = 'SENT_FOR_SIGNATURE' WHERE doc_id = ?`,
      ).run(input.doc_id);

      this.insertEvent(dealId, 'SIGNATURE_SENT', actor, {
        envelope_id: envelopeId,
        doc_id: input.doc_id,
        provider: input.provider,
      });

      const created = this.db.prepare(
        `SELECT * FROM contract_signatures WHERE envelope_id = ?`,
      ).get(envelopeId) as ContractSignatureRow | undefined;
      if (!created) {
        throw new Error(`Signature envelope create failed: ${envelopeId}`);
      }

      return { envelope: created, created: true };
    }).immediate();

    this.logger.info?.(
      { envelopeId: result.envelope.envelope_id, dealId, docId: input.doc_id, created: result.created },
      result.created ? 'Signature envelope created' : 'Signature envelope reused (idempotent)',
    );

    return result.envelope;
  }

  /**
   * Ingest a webhook from the e-sign provider.
   * Updates envelope status. If SIGNED, marks doc and emits event.
   */
  ingestWebhook(payload: WebhookPayload): ContractSignatureRow | null {
    const envelope = this.db.prepare(
      `SELECT * FROM contract_signatures WHERE envelope_id = ?`,
    ).get(payload.envelope_id) as ContractSignatureRow | undefined;

    if (!envelope) {
      this.logger.warn?.({ envelopeId: payload.envelope_id }, 'Unknown envelope in webhook');
      return null;
    }

    if (this.shouldIgnoreTransition(envelope.status, payload.status)) {
      this.logger.info?.(
        {
          envelopeId: envelope.envelope_id,
          current_status: envelope.status,
          incoming_status: payload.status,
        },
        'Ignoring stale or invalid webhook transition',
      );
      return envelope;
    }

    if (envelope.status === payload.status) {
      if (payload.provider_payload_json && payload.provider_payload_json !== envelope.provider_payload_json) {
        this.db.prepare(
          `UPDATE contract_signatures SET provider_payload_json = ? WHERE envelope_id = ?`,
        ).run(payload.provider_payload_json, envelope.envelope_id);
      }

      return this.db.prepare(
        `SELECT * FROM contract_signatures WHERE envelope_id = ?`,
      ).get(envelope.envelope_id) as ContractSignatureRow;
    }

    const updates: string[] = ['status = ?'];
    const params: any[] = [payload.status];

    if (payload.provider_payload_json) {
      updates.push('provider_payload_json = ?');
      params.push(payload.provider_payload_json);
    }

    if (payload.status === 'SIGNED') {
      const signedAt = payload.signed_at ?? new Date().toISOString();
      updates.push('signed_at = ?');
      params.push(signedAt);

      // Update document to SIGNED
      this.db.prepare(
        `UPDATE contract_documents SET status = 'SIGNED' WHERE doc_id = ?`,
      ).run(envelope.doc_id);

      this.insertEvent(envelope.deal_id, 'SIGNATURE_COMPLETED', 'webhook', {
        envelope_id: envelope.envelope_id,
        doc_id: envelope.doc_id,
        signed_at: signedAt,
      });
    } else if (this.isTerminalStatus(payload.status)) {
      // Return the document to review when signature flow ends unsuccessfully.
      this.db.prepare(`
        UPDATE contract_documents
        SET status = 'IN_REVIEW'
        WHERE doc_id = ?
          AND status = 'SENT_FOR_SIGNATURE'
      `).run(envelope.doc_id);

      this.insertEvent(envelope.deal_id, 'SIGNATURE_TERMINAL', 'webhook', {
        envelope_id: envelope.envelope_id,
        doc_id: envelope.doc_id,
        status: payload.status,
      });
    }

    params.push(envelope.envelope_id);
    this.db.prepare(`
      UPDATE contract_signatures SET ${updates.join(', ')} WHERE envelope_id = ?
    `).run(...params);

    this.logger.info?.({ envelopeId: envelope.envelope_id, status: payload.status }, 'Webhook processed');
    return this.db.prepare(
      `SELECT * FROM contract_signatures WHERE envelope_id = ?`,
    ).get(envelope.envelope_id) as ContractSignatureRow;
  }

  getEnvelope(envelopeId: string): ContractSignatureRow | null {
    const row = this.db.prepare(
      `SELECT * FROM contract_signatures WHERE envelope_id = ?`,
    ).get(envelopeId) as ContractSignatureRow | undefined;
    return row ?? null;
  }

  listEnvelopes(dealId: string): ContractSignatureRow[] {
    return this.db.prepare(
      `SELECT * FROM contract_signatures WHERE deal_id = ? ORDER BY created_at DESC`,
    ).all(dealId) as ContractSignatureRow[];
  }

  listWebhookReceipts(input: {
    envelope_id: string;
    limit?: number;
    offset?: number;
  }): ContractSignatureWebhookReceiptRow[] {
    const limit = Math.min(Math.max(input.limit ?? 50, 1), 500);
    const offset = Math.max(input.offset ?? 0, 0);

    return this.db.prepare(`
      SELECT receipt_id, provider, provider_event_id, envelope_id, payload_sha256, signature, received_at
      FROM contract_signature_webhook_receipts
      WHERE envelope_id = ?
      ORDER BY received_at DESC, receipt_id DESC
      LIMIT ? OFFSET ?
    `).all(input.envelope_id, limit, offset) as ContractSignatureWebhookReceiptRow[];
  }

  private insertEvent(
    dealId: string,
    eventType: string,
    actor: string,
    payload?: Record<string, unknown>,
  ): void {
    this.db.prepare(`
      INSERT INTO contract_events (event_id, deal_id, event_type, payload_json, actor_user_id, created_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'))
    `).run(
      randomUUID(),
      dealId,
      eventType,
      payload ? JSON.stringify(payload) : null,
      actor,
    );
  }

  private shouldIgnoreTransition(current: string, incoming: string): boolean {
    // SIGNED_REDUCED is immutable after reducer has issued grants.
    if (current === 'SIGNED_REDUCED') return true;

    // Terminal outcomes are immutable after they are reached.
    if (this.isTerminalStatus(current) && incoming !== current) return true;

    const currentRank = this.statusRank(current);
    const incomingRank = this.statusRank(incoming);
    if (currentRank !== null && incomingRank !== null && incomingRank < currentRank) {
      return true;
    }

    return false;
  }

  private isTerminalStatus(status: string): boolean {
    return status === 'DECLINED' || status === 'EXPIRED' || status === 'VOID';
  }

  private statusRank(status: string): number | null {
    switch (status) {
      case 'CREATED': return 0;
      case 'SENT': return 1;
      case 'VIEWED': return 2;
      case 'SIGNED': return 3;
      case 'SIGNED_REDUCED': return 4;
      default: return null;
    }
  }
}
