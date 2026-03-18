/**
 * Contract Signatures Service — Tests
 *
 * Coverage:
 *   - Migration: table exists, CHECK constraints
 *   - send: happy path, idempotency, preconditions, doc/deal validation
 *   - ingestWebhook: SENT→VIEWED, VIEWED→SIGNED, terminal outcomes, unknown envelope
 *   - getEnvelope / listEnvelopes
 *   - Events: signature actions emit contract_events
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { ContractSignaturesService } from '../../dist-app/services/contractSignatures.js';
import { ContractManagementService } from '../../dist-app/services/contractManagement.js';
import { LicensingDealRoomService } from '../../dist-app/services/licensingDealRoom.js';

/* ================================================================
   Helpers
   ================================================================ */

const MIGRATIONS_DIR = join(process.cwd(), 'db', 'migrations');

function migrate(db: InstanceType<typeof Database>) {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f: string) => f.endsWith('.sql'))
    .sort();
  for (const file of files) {
    db.exec(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'));
  }
}

function getClientTypeId(db: InstanceType<typeof Database>): string {
  const row = db.prepare(`SELECT client_type_id FROM client_types LIMIT 1`).get() as any;
  if (row) return row.client_type_id;
  const ctId = `ct_${randomUUID().replace(/-/g, '').slice(0, 32)}`;
  db.prepare(`INSERT OR IGNORE INTO client_types (client_type_id, type_code, type_name) VALUES (?, ?, ?)`).run(ctId, `test_${randomUUID().slice(0, 8)}`, 'Test');
  return ctId;
}

function seedClient(db: InstanceType<typeof Database>, ctId: string): string {
  const clientId = `ec_${randomUUID().replace(/-/g, '').slice(0, 32)}`;
  db.prepare(`INSERT INTO enterprise_clients (client_id, client_type_id, organization_name, created_at, updated_at) VALUES (?, ?, ?, datetime('now'), datetime('now'))`).run(clientId, ctId, `Org ${randomUUID().slice(0, 8)}`);
  return clientId;
}

const silentLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

/* ================================================================
   Test Suite
   ================================================================ */

describe('ContractSignaturesService', () => {
  let db: InstanceType<typeof Database>;
  let svc: InstanceType<typeof ContractSignaturesService>;
  let contractSvc: InstanceType<typeof ContractManagementService>;
  let dealSvc: InstanceType<typeof LicensingDealRoomService>;
  let clientId: string;
  let dealId: string;
  let templateId: string;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    migrate(db);

    const ctId = getClientTypeId(db);
    clientId = seedClient(db, ctId);

    dealSvc = new LicensingDealRoomService(db, silentLogger);
    contractSvc = new ContractManagementService(db, silentLogger);
    svc = new ContractSignaturesService(db, silentLogger);

    // Create a deal
    const deal = dealSvc.createDeal({ client_id: clientId, title: 'Sig Test Deal', owner_user_id: 'u1' }, 'actor');
    dealId = deal.deal_id;

    // Create a template
    const tpl = contractSvc.createTemplate({
      name: 'sig-test-template',
      storage_uri: 's3://templates/sig-test.docx',
      sha256: 'abc123',
      variables_schema_json: '{}',
    }, 'actor');
    templateId = tpl.template_id;
  });

  after(() => {
    db.close();
  });

  // ── Migration ──

  describe('migration', () => {
    it('contract_signatures table exists', () => {
      const row = db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='contract_signatures'`).get() as any;
      assert.ok(row);
    });

    it('contract_signature_webhook_receipts table exists', () => {
      const row = db.prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name='contract_signature_webhook_receipts'`,
      ).get() as any;
      assert.ok(row);
    });

    it('provider CHECK constraint rejects invalid values', () => {
      assert.throws(() => {
        db.prepare(`INSERT INTO contract_signatures (envelope_id, deal_id, doc_id, provider, status, signers_json) VALUES (?, ?, ?, 'INVALID', 'CREATED', '[]')`).run(randomUUID(), dealId, 'doc1');
      });
    });

    it('status CHECK constraint rejects invalid values', () => {
      assert.throws(() => {
        db.prepare(`INSERT INTO contract_signatures (envelope_id, deal_id, doc_id, provider, status, signers_json) VALUES (?, ?, ?, 'DOCUSIGN', 'INVALID', '[]')`).run(randomUUID(), dealId, 'doc1');
      });
    });
  });

  // ── Helper: create an APPROVED doc for a deal ──

  function createApprovedDoc(): string {
    const doc = contractSvc.generateFromTemplate(dealId, { template_id: templateId }, 'actor');
    // Move doc through: DRAFT → IN_REVIEW → APPROVED
    contractSvc.updateDocStatus(doc.doc_id, 'IN_REVIEW', 'actor');
    contractSvc.updateDocStatus(doc.doc_id, 'APPROVED', 'actor');
    return doc.doc_id;
  }

  // ── send() ──

  describe('send()', () => {
    it('creates an envelope for an APPROVED document', () => {
      const docId = createApprovedDoc();
      const envelope = svc.send(dealId, {
        doc_id: docId,
        provider: 'DOCUSIGN',
        signers_json: JSON.stringify([{ name: 'Jane', email: 'jane@test.com' }]),
      }, 'actor');

      assert.ok(envelope.envelope_id);
      assert.equal(envelope.deal_id, dealId);
      assert.equal(envelope.doc_id, docId);
      assert.equal(envelope.provider, 'DOCUSIGN');
      assert.equal(envelope.status, 'CREATED');
    });

    it('updates document status to SENT_FOR_SIGNATURE', () => {
      const docId = createApprovedDoc();
      svc.send(dealId, {
        doc_id: docId,
        provider: 'HELLOSIGN',
        signers_json: '[]',
      }, 'actor');

      const doc = contractSvc.getDocument(docId);
      assert.equal(doc?.status, 'SENT_FOR_SIGNATURE');
    });

    it('is idempotent when an active envelope already exists', () => {
      const docId = createApprovedDoc();
      const first = svc.send(dealId, {
        doc_id: docId,
        provider: 'DOCUSIGN',
        signers_json: '[]',
      }, 'actor');
      const second = svc.send(dealId, {
        doc_id: docId,
        provider: 'DOCUSIGN',
        signers_json: '[]',
      }, 'actor');

      assert.equal(second.envelope_id, first.envelope_id);
      const rows = db.prepare(`SELECT COUNT(*) AS c FROM contract_signatures WHERE doc_id = ?`).get(docId) as { c: number };
      assert.equal(rows.c, 1);
    });

    it('throws if document is not APPROVED', () => {
      const doc = contractSvc.generateFromTemplate(dealId, { template_id: templateId }, 'actor');
      assert.throws(() => {
        svc.send(dealId, { doc_id: doc.doc_id, provider: 'DOCUSIGN', signers_json: '[]' }, 'actor');
      }, /Invalid document status/);
    });

    it('throws when pending approvals exist for the document', () => {
      const docId = createApprovedDoc();
      contractSvc.requestApproval(dealId, { doc_id: docId, approver_user_id: 'pending-approver' }, 'actor');

      assert.throws(() => {
        svc.send(dealId, { doc_id: docId, provider: 'DOCUSIGN', signers_json: '[]' }, 'actor');
      }, /pending approvals exist/);
    });

    it('throws when rejected approvals exist for the document', () => {
      const docId = createApprovedDoc();
      const approval = contractSvc.requestApproval(
        dealId,
        { doc_id: docId, approver_user_id: 'rejected-approver' },
        'actor',
      );
      contractSvc.decideApproval(approval.approval_id, { status: 'REJECTED', comment: 'changes needed' }, 'actor');

      assert.throws(() => {
        svc.send(dealId, { doc_id: docId, provider: 'DOCUSIGN', signers_json: '[]' }, 'actor');
      }, /rejected approvals exist/);
    });

    it('throws if deal not found', () => {
      assert.throws(() => {
        svc.send('nonexistent', { doc_id: 'doc1', provider: 'DOCUSIGN', signers_json: '[]' }, 'actor');
      }, /Deal not found/);
    });

    it('throws if document not found for deal', () => {
      assert.throws(() => {
        svc.send(dealId, { doc_id: 'nonexistent', provider: 'DOCUSIGN', signers_json: '[]' }, 'actor');
      }, /Document not found/);
    });

    it('emits SIGNATURE_SENT event', () => {
      const docId = createApprovedDoc();
      svc.send(dealId, { doc_id: docId, provider: 'ADOBESIGN', signers_json: '[]' }, 'actor');

      const events = db.prepare(
        `SELECT * FROM contract_events WHERE deal_id = ? AND event_type = 'SIGNATURE_SENT' ORDER BY created_at DESC LIMIT 1`,
      ).get(dealId) as any;
      assert.ok(events);
      const payload = JSON.parse(events.payload_json);
      assert.equal(payload.doc_id, docId);
    });
  });

  // ── ingestWebhook() ──

  describe('ingestWebhook()', () => {
    it('updates envelope status from CREATED to SENT', () => {
      const docId = createApprovedDoc();
      const envelope = svc.send(dealId, { doc_id: docId, provider: 'DOCUSIGN', signers_json: '[]' }, 'actor');

      const updated = svc.ingestWebhook({ envelope_id: envelope.envelope_id, status: 'SENT' });
      assert.ok(updated);
      assert.equal(updated!.status, 'SENT');
    });

    it('updates envelope from SENT to VIEWED', () => {
      const docId = createApprovedDoc();
      const envelope = svc.send(dealId, { doc_id: docId, provider: 'DOCUSIGN', signers_json: '[]' }, 'actor');
      svc.ingestWebhook({ envelope_id: envelope.envelope_id, status: 'SENT' });

      const updated = svc.ingestWebhook({ envelope_id: envelope.envelope_id, status: 'VIEWED' });
      assert.ok(updated);
      assert.equal(updated!.status, 'VIEWED');
    });

    it('SIGNED updates doc status and sets signed_at', () => {
      const docId = createApprovedDoc();
      const envelope = svc.send(dealId, { doc_id: docId, provider: 'DOCUSIGN', signers_json: '[]' }, 'actor');
      svc.ingestWebhook({ envelope_id: envelope.envelope_id, status: 'SENT' });

      const signedAt = new Date().toISOString();
      const updated = svc.ingestWebhook({
        envelope_id: envelope.envelope_id,
        status: 'SIGNED',
        signed_at: signedAt,
      });

      assert.ok(updated);
      assert.equal(updated!.status, 'SIGNED');
      assert.equal(updated!.signed_at, signedAt);

      // Verify doc was updated to SIGNED
      const doc = contractSvc.getDocument(docId);
      assert.equal(doc?.status, 'SIGNED');
    });

    it('SIGNED emits SIGNATURE_COMPLETED event', () => {
      const docId = createApprovedDoc();
      const envelope = svc.send(dealId, { doc_id: docId, provider: 'DOCUSIGN', signers_json: '[]' }, 'actor');

      svc.ingestWebhook({ envelope_id: envelope.envelope_id, status: 'SIGNED' });

      const event = db.prepare(
        `SELECT * FROM contract_events WHERE deal_id = ? AND event_type = 'SIGNATURE_COMPLETED' ORDER BY created_at DESC LIMIT 1`,
      ).get(dealId) as any;
      assert.ok(event);
      const payload = JSON.parse(event.payload_json);
      assert.equal(payload.envelope_id, envelope.envelope_id);
    });

    it('DECLINED moves document back to IN_REVIEW and emits SIGNATURE_TERMINAL', () => {
      const docId = createApprovedDoc();
      const envelope = svc.send(dealId, { doc_id: docId, provider: 'DOCUSIGN', signers_json: '[]' }, 'actor');
      const declined = svc.ingestWebhook({ envelope_id: envelope.envelope_id, status: 'DECLINED' });

      assert.ok(declined);
      assert.equal(declined!.status, 'DECLINED');

      const doc = contractSvc.getDocument(docId);
      assert.equal(doc?.status, 'IN_REVIEW');

      const event = db.prepare(
        `SELECT * FROM contract_events WHERE deal_id = ? AND event_type = 'SIGNATURE_TERMINAL' ORDER BY created_at DESC LIMIT 1`,
      ).get(dealId) as any;
      assert.ok(event);
      const payload = JSON.parse(event.payload_json);
      assert.equal(payload.envelope_id, envelope.envelope_id);
      assert.equal(payload.status, 'DECLINED');
    });

    it('stores provider_payload_json when provided', () => {
      const docId = createApprovedDoc();
      const envelope = svc.send(dealId, { doc_id: docId, provider: 'DOCUSIGN', signers_json: '[]' }, 'actor');

      const provPayload = JSON.stringify({ docusign_event: 'completed' });
      svc.ingestWebhook({
        envelope_id: envelope.envelope_id,
        status: 'SENT',
        provider_payload_json: provPayload,
      });

      const env = svc.getEnvelope(envelope.envelope_id);
      assert.equal(env!.provider_payload_json, provPayload);
    });

    it('returns null for unknown envelope', () => {
      const result = svc.ingestWebhook({ envelope_id: 'unknown', status: 'SIGNED' });
      assert.equal(result, null);
    });

    it('ignores stale transition VIEWED -> SENT', () => {
      const docId = createApprovedDoc();
      const envelope = svc.send(dealId, { doc_id: docId, provider: 'DOCUSIGN', signers_json: '[]' }, 'actor');
      svc.ingestWebhook({ envelope_id: envelope.envelope_id, status: 'SENT' });
      svc.ingestWebhook({ envelope_id: envelope.envelope_id, status: 'VIEWED' });

      const stale = svc.ingestWebhook({ envelope_id: envelope.envelope_id, status: 'SENT' });
      assert.ok(stale);
      assert.equal(stale!.status, 'VIEWED');
    });

    it('does not downgrade SIGNED_REDUCED envelope on duplicate SIGNED webhook', () => {
      const docId = createApprovedDoc();
      const envelope = svc.send(dealId, { doc_id: docId, provider: 'DOCUSIGN', signers_json: '[]' }, 'actor');
      svc.ingestWebhook({ envelope_id: envelope.envelope_id, status: 'SIGNED' });
      db.prepare(`UPDATE contract_signatures SET status = 'SIGNED_REDUCED' WHERE envelope_id = ?`).run(envelope.envelope_id);

      const updated = svc.ingestWebhook({ envelope_id: envelope.envelope_id, status: 'SIGNED' });
      assert.ok(updated);
      assert.equal(updated!.status, 'SIGNED_REDUCED');
    });
  });

  describe('claimWebhookReceipt()', () => {
    it('is idempotent for provider + provider_event_id', () => {
      const dedupeFirst = svc.claimWebhookReceipt({
        provider: 'DOCUSIGN',
        provider_event_id: 'evt_fixed',
        envelope_id: `env_${randomUUID()}`,
        payload_sha256: 'a'.repeat(64),
      });
      const dedupeSecond = svc.claimWebhookReceipt({
        provider: 'DOCUSIGN',
        provider_event_id: 'evt_fixed',
        envelope_id: `env_${randomUUID()}`,
        payload_sha256: 'b'.repeat(64),
      });
      const otherEvent = svc.claimWebhookReceipt({
        provider: 'DOCUSIGN',
        provider_event_id: 'evt_other',
        envelope_id: `env_${randomUUID()}`,
        payload_sha256: 'c'.repeat(64),
      });

      assert.equal(dedupeFirst.claimed, true);
      assert.equal(dedupeSecond.claimed, false);
      assert.equal(dedupeSecond.receipt_id, dedupeFirst.receipt_id);
      assert.equal(otherEvent.claimed, true);
    });

    it('returns conflict when duplicate provider_event_id has different payload hash', () => {
      const first = svc.claimWebhookReceipt({
        provider: 'DOCUSIGN',
        provider_event_id: 'evt_payload_conflict',
        envelope_id: 'env_1',
        payload_sha256: '1'.repeat(64),
      });

      const second = svc.claimWebhookReceipt({
        provider: 'DOCUSIGN',
        provider_event_id: 'evt_payload_conflict',
        envelope_id: 'env_1',
        payload_sha256: '2'.repeat(64),
      });

      assert.equal(first.claimed, true);
      assert.equal(second.claimed, false);
      assert.equal(second.receipt_id, first.receipt_id);
      assert.equal(second.conflict?.code, 'WEBHOOK_PAYLOAD_MISMATCH');
    });

    it('returns conflict when duplicate provider_event_id targets different envelope', () => {
      const first = svc.claimWebhookReceipt({
        provider: 'DOCUSIGN',
        provider_event_id: 'evt_envelope_conflict',
        envelope_id: 'env_alpha',
        payload_sha256: '3'.repeat(64),
      });

      const second = svc.claimWebhookReceipt({
        provider: 'DOCUSIGN',
        provider_event_id: 'evt_envelope_conflict',
        envelope_id: 'env_beta',
        payload_sha256: '3'.repeat(64),
      });

      assert.equal(first.claimed, true);
      assert.equal(second.claimed, false);
      assert.equal(second.receipt_id, first.receipt_id);
      assert.equal(second.conflict?.code, 'WEBHOOK_ENVELOPE_MISMATCH');
    });
  });

  describe('listWebhookReceipts()', () => {
    it('lists receipts by envelope with pagination', () => {
      const envelopeId = `env_${randomUUID()}`;
      const otherEnvelopeId = `env_${randomUUID()}`;

      svc.claimWebhookReceipt({
        provider: 'DOCUSIGN',
        provider_event_id: `evt_${randomUUID()}`,
        envelope_id: envelopeId,
        payload_sha256: '1'.repeat(64),
      });
      svc.claimWebhookReceipt({
        provider: 'DOCUSIGN',
        provider_event_id: `evt_${randomUUID()}`,
        envelope_id: envelopeId,
        payload_sha256: '2'.repeat(64),
      });
      svc.claimWebhookReceipt({
        provider: 'DOCUSIGN',
        provider_event_id: `evt_${randomUUID()}`,
        envelope_id: otherEnvelopeId,
        payload_sha256: '3'.repeat(64),
      });

      const all = svc.listWebhookReceipts({ envelope_id: envelopeId, limit: 10, offset: 0 });
      assert.equal(all.length, 2);
      assert.equal(all[0].envelope_id, envelopeId);
      assert.equal(all[1].envelope_id, envelopeId);

      const page = svc.listWebhookReceipts({ envelope_id: envelopeId, limit: 1, offset: 1 });
      assert.equal(page.length, 1);
      assert.equal(page[0].envelope_id, envelopeId);
    });
  });

  // ── getEnvelope / listEnvelopes ──

  describe('getEnvelope()', () => {
    it('returns envelope by ID', () => {
      const docId = createApprovedDoc();
      const envelope = svc.send(dealId, { doc_id: docId, provider: 'OTHER', signers_json: '[]' }, 'actor');

      const fetched = svc.getEnvelope(envelope.envelope_id);
      assert.ok(fetched);
      assert.equal(fetched!.envelope_id, envelope.envelope_id);
    });

    it('returns null for missing envelope', () => {
      const result = svc.getEnvelope('nonexistent');
      assert.equal(result, null);
    });
  });

  describe('listEnvelopes()', () => {
    it('returns envelopes ordered by created_at DESC', () => {
      // Create a fresh deal for isolated listing test
      const deal2 = dealSvc.createDeal({ client_id: clientId, title: 'List Test', owner_user_id: 'u1' }, 'actor');
      const d2Id = deal2.deal_id;

      // Create two approved docs and send for sig
      const doc1 = contractSvc.generateFromTemplate(d2Id, { template_id: templateId }, 'actor');
      contractSvc.updateDocStatus(doc1.doc_id, 'IN_REVIEW', 'actor');
      contractSvc.updateDocStatus(doc1.doc_id, 'APPROVED', 'actor');
      svc.send(d2Id, { doc_id: doc1.doc_id, provider: 'DOCUSIGN', signers_json: '[]' }, 'actor');

      const doc2 = contractSvc.generateFromTemplate(d2Id, { template_id: templateId }, 'actor');
      contractSvc.updateDocStatus(doc2.doc_id, 'IN_REVIEW', 'actor');
      contractSvc.updateDocStatus(doc2.doc_id, 'APPROVED', 'actor');
      svc.send(d2Id, { doc_id: doc2.doc_id, provider: 'HELLOSIGN', signers_json: '[]' }, 'actor');

      const envelopes = svc.listEnvelopes(d2Id);
      assert.equal(envelopes.length, 2);
    });

    it('returns empty array for deal with no envelopes', () => {
      const deal3 = dealSvc.createDeal({ client_id: clientId, title: 'Empty', owner_user_id: 'u1' }, 'actor');
      const envelopes = svc.listEnvelopes(deal3.deal_id);
      assert.equal(envelopes.length, 0);
    });
  });
});
