/**
 * Contract Management Service — Tests
 *
 * Coverage:
 *   - Migration: 3 tables exist, CHECK constraints
 *   - Templates: CRUD, version uniqueness
 *   - Documents: generate, upload, status transitions, list
 *   - Approvals: request, approve, reject, list, areAllApproved
 *   - Events: actions emit contract_events
 *   - Integration: full flow template → generate → approve
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { ContractManagementService } from '../../dist-app/src/services/contractManagement.js';
import { LicensingDealRoomService } from '../../dist-app/src/services/licensingDealRoom.js';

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

describe('ContractManagementService', () => {
  let db: InstanceType<typeof Database>;
  let svc: InstanceType<typeof ContractManagementService>;
  let dealSvc: InstanceType<typeof LicensingDealRoomService>;
  let clientId: string;
  let dealId: string;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    migrate(db);

    const ctId = getClientTypeId(db);
    clientId = seedClient(db, ctId);

    dealSvc = new LicensingDealRoomService(db, silentLogger);
    svc = new ContractManagementService(db, silentLogger);

    // Create a deal to use throughout tests
    const deal = dealSvc.createDeal({ client_id: clientId, title: 'Contract Test Deal', owner_user_id: 'u1' }, 'actor');
    dealId = deal.deal_id;
  });

  after(() => {
    db.close();
  });

  // ── Migration Tests ─────────────────────────────────────────────

  describe('Migration — tables exist', () => {
    const tables = ['contract_templates', 'contract_documents', 'contract_approvals'];
    for (const table of tables) {
      it(`${table} exists`, () => {
        const row = db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`).get(table) as any;
        assert.ok(row, `Table ${table} should exist`);
      });
    }
  });

  describe('Migration — CHECK constraints', () => {
    it('contract_documents.status rejects invalid value', () => {
      assert.throws(() => {
        db.prepare(`INSERT INTO contract_documents (doc_id, deal_id, status, doc_format, storage_uri, sha256) VALUES (?, ?, 'INVALID', 'PDF', 'uri', 'hash')`).run(randomUUID(), dealId);
      });
    });

    it('contract_approvals.status rejects invalid value', () => {
      assert.throws(() => {
        db.prepare(`INSERT INTO contract_approvals (approval_id, deal_id, doc_id, approver_user_id, status) VALUES (?, ?, ?, 'user1', 'INVALID')`).run(randomUUID(), dealId, randomUUID());
      });
    });
  });

  // ── Templates ───────────────────────────────────────────────────

  describe('templates', () => {
    it('creates a template', () => {
      const t = svc.createTemplate({
        name: 'Standard License Agreement',
        storage_uri: 's3://templates/sla-v1.docx',
        sha256: 'abc123def456',
        variables_schema_json: JSON.stringify({ type: 'object', properties: { client_name: { type: 'string' } } }),
      }, 'admin');

      assert.ok(t.template_id);
      assert.equal(t.name, 'Standard License Agreement');
      assert.equal(t.version, 1);
      assert.equal(t.doc_format, 'DOCX');
      assert.equal(t.is_active, 1);
    });

    it('creates versioned templates', () => {
      const t1 = svc.createTemplate({
        name: 'Versioned Template',
        storage_uri: 's3://v1.docx',
        sha256: 'v1hash',
        variables_schema_json: '{}',
        version: 1,
      }, 'admin');

      const t2 = svc.createTemplate({
        name: 'Versioned Template',
        storage_uri: 's3://v2.docx',
        sha256: 'v2hash',
        variables_schema_json: '{}',
        version: 2,
      }, 'admin');

      assert.equal(t1.version, 1);
      assert.equal(t2.version, 2);
      assert.equal(t2.is_active, 1);

      const refreshedT1 = svc.getTemplate(t1.template_id);
      assert.equal(refreshedT1?.is_active, 0);
    });

    it('rejects duplicate (name, version)', () => {
      svc.createTemplate({
        name: 'Unique Test',
        storage_uri: 's3://u1.docx',
        sha256: 'u1',
        variables_schema_json: '{}',
        version: 1,
      }, 'admin');

      assert.throws(() => {
        svc.createTemplate({
          name: 'Unique Test',
          storage_uri: 's3://u1-dup.docx',
          sha256: 'u1dup',
          variables_schema_json: '{}',
          version: 1,
        }, 'admin');
      });
    });

    it('lists active templates', () => {
      const result = svc.listTemplates({ active_only: true });
      assert.ok(result.templates.length >= 1);
      assert.ok(result.templates.every((t: any) => t.is_active === 1));
    });

    it('gets a template by ID', () => {
      const t = svc.createTemplate({
        name: `Get Test ${randomUUID().slice(0, 8)}`,
        storage_uri: 's3://get.docx',
        sha256: 'gethash',
        variables_schema_json: '{}',
      }, 'admin');

      const found = svc.getTemplate(t.template_id);
      assert.ok(found);
      assert.equal(found!.template_id, t.template_id);
    });

    it('returns null for nonexistent template', () => {
      assert.equal(svc.getTemplate('nonexistent'), null);
    });

    it('activates one template version and deactivates sibling versions', () => {
      const name = `Lifecycle ${randomUUID().slice(0, 8)}`;
      const older = svc.createTemplate({
        name,
        storage_uri: 's3://lifecycle-v1.docx',
        sha256: 'lifecycle-v1',
        variables_schema_json: '{}',
        version: 1,
      }, 'admin');

      const newer = svc.createTemplate({
        name,
        storage_uri: 's3://lifecycle-v2.docx',
        sha256: 'lifecycle-v2',
        variables_schema_json: '{}',
        version: 2,
      }, 'admin');

      assert.equal(svc.getTemplate(older.template_id)?.is_active, 0);
      assert.equal(svc.getTemplate(newer.template_id)?.is_active, 1);

      const activated = svc.setTemplateActive(older.template_id, true, 'admin');
      assert.equal(activated.is_active, 1);
      assert.equal(svc.getTemplate(newer.template_id)?.is_active, 0);
    });

    it('deactivates a template version', () => {
      const template = svc.createTemplate({
        name: `Deactivate ${randomUUID().slice(0, 8)}`,
        storage_uri: 's3://deactivate.docx',
        sha256: 'deactivate',
        variables_schema_json: '{}',
      }, 'admin');

      const deactivated = svc.setTemplateActive(template.template_id, false, 'admin');
      assert.equal(deactivated.is_active, 0);
    });

    it('throws when toggling unknown template', () => {
      assert.throws(() => {
        svc.setTemplateActive('unknown-template', true, 'admin');
      }, /Template not found/);
    });
  });

  // ── Documents ───────────────────────────────────────────────────

  describe('documents', () => {
    let templateId: string;

    before(() => {
      const t = svc.createTemplate({
        name: `Doc Test Template ${randomUUID().slice(0, 8)}`,
        storage_uri: 's3://doc-test.docx',
        sha256: 'doctest',
        variables_schema_json: '{}',
      }, 'admin');
      templateId = t.template_id;
    });

    it('generates document from template', () => {
      const doc = svc.generateFromTemplate(dealId, { template_id: templateId }, 'actor');
      assert.ok(doc.doc_id);
      assert.equal(doc.deal_id, dealId);
      assert.equal(doc.template_id, templateId);
      assert.equal(doc.status, 'DRAFT');
      assert.equal(doc.doc_format, 'DOCX');
      assert.ok(doc.storage_uri.includes(dealId));
    });

    it('generates with PDF output format', () => {
      const doc = svc.generateFromTemplate(dealId, { template_id: templateId, output_format: 'PDF' }, 'actor');
      assert.equal(doc.doc_format, 'PDF');
    });

    it('throws for nonexistent template', () => {
      assert.throws(() => {
        svc.generateFromTemplate(dealId, { template_id: 'nonexistent' }, 'actor');
      }, /Template not found/);
    });

    it('throws for nonexistent deal', () => {
      assert.throws(() => {
        svc.generateFromTemplate('nonexistent-deal', { template_id: templateId }, 'actor');
      }, /Deal not found/);
    });

    it('uploads a document', () => {
      const doc = svc.uploadDocument(dealId, {
        storage_uri: 's3://uploads/redline.pdf',
        sha256: 'upload-hash',
        doc_format: 'PDF',
      }, 'actor');
      assert.ok(doc.doc_id);
      assert.equal(doc.status, 'DRAFT');
      assert.equal(doc.template_id, null);
      assert.equal(doc.doc_format, 'PDF');
    });

    it('lists documents for a deal', () => {
      const docs = svc.listDocuments(dealId);
      assert.ok(docs.length >= 2);
    });

    it('updates document status', () => {
      const doc = svc.generateFromTemplate(dealId, { template_id: templateId }, 'actor');
      const updated = svc.updateDocStatus(doc.doc_id, 'IN_REVIEW', 'actor');
      assert.equal(updated.status, 'IN_REVIEW');
    });

    it('rejects invalid document status transition', () => {
      const doc = svc.generateFromTemplate(dealId, { template_id: templateId }, 'actor');
      assert.throws(() => {
        svc.updateDocStatus(doc.doc_id, 'SIGNED', 'actor');
      }, /Invalid document status transition/);
    });

    it('throws for nonexistent document on status update', () => {
      assert.throws(() => {
        svc.updateDocStatus('nonexistent', 'APPROVED', 'actor');
      }, /Document not found/);
    });

    it('gets a document by ID', () => {
      const doc = svc.generateFromTemplate(dealId, { template_id: templateId }, 'actor');
      const found = svc.getDocument(doc.doc_id);
      assert.ok(found);
      assert.equal(found!.doc_id, doc.doc_id);
    });

    it('emits DOCUMENT_GENERATED event', () => {
      const doc = svc.generateFromTemplate(dealId, { template_id: templateId }, 'actor-gen');
      const events = db.prepare(
        `SELECT * FROM contract_events WHERE deal_id = ? AND event_type = 'DOCUMENT_GENERATED' AND payload_json LIKE ?`,
      ).all(dealId, `%${doc.doc_id}%`) as any[];
      assert.ok(events.length >= 1);
    });

    it('emits DOCUMENT_UPLOADED event', () => {
      const doc = svc.uploadDocument(dealId, { storage_uri: 's3://evt.pdf', sha256: 'evthash', doc_format: 'PDF' }, 'actor-up');
      const events = db.prepare(
        `SELECT * FROM contract_events WHERE deal_id = ? AND event_type = 'DOCUMENT_UPLOADED' AND payload_json LIKE ?`,
      ).all(dealId, `%${doc.doc_id}%`) as any[];
      assert.ok(events.length >= 1);
    });

    it('voids a document and emits DOC_VOIDED event', () => {
      const doc = svc.generateFromTemplate(dealId, { template_id: templateId }, 'actor');
      const voided = svc.voidDocument(doc.doc_id, 'actor', 'superseded draft');
      assert.equal(voided.status, 'VOID');

      const evt = db.prepare(
        `SELECT * FROM contract_events WHERE deal_id = ? AND event_type = 'DOC_VOIDED' AND payload_json LIKE ? ORDER BY created_at DESC LIMIT 1`,
      ).get(dealId, `%${doc.doc_id}%`) as any;
      assert.ok(evt);
      assert.ok((evt.payload_json as string).includes('superseded draft'));
    });

    it('rejects voiding signed documents', () => {
      const doc = svc.generateFromTemplate(dealId, { template_id: templateId }, 'actor');
      db.prepare(`UPDATE contract_documents SET status = 'SIGNED' WHERE doc_id = ?`).run(doc.doc_id);
      assert.throws(() => {
        svc.voidDocument(doc.doc_id, 'actor', 'should fail');
      }, /Invalid document status for void/);
    });
  });

  // ── Approvals ───────────────────────────────────────────────────

  describe('approvals', () => {
    let docId: string;
    let templateId2: string;

    before(() => {
      const t = svc.createTemplate({
        name: `Approval Test ${randomUUID().slice(0, 8)}`,
        storage_uri: 's3://approve.docx',
        sha256: 'apphash',
        variables_schema_json: '{}',
      }, 'admin');
      templateId2 = t.template_id;
      const doc = svc.generateFromTemplate(dealId, { template_id: templateId2 }, 'actor');
      docId = doc.doc_id;
    });

    it('requests an approval', () => {
      const appr = svc.requestApproval(dealId, { doc_id: docId, approver_user_id: 'legal-1' }, 'actor');
      assert.ok(appr.approval_id);
      assert.equal(appr.status, 'PENDING');
      assert.equal(appr.approver_user_id, 'legal-1');
      assert.equal(appr.doc_id, docId);
    });

    it('is idempotent for duplicate pending approvals (same doc + approver)', () => {
      const first = svc.requestApproval(dealId, { doc_id: docId, approver_user_id: 'idem-approver' }, 'actor');
      const second = svc.requestApproval(dealId, { doc_id: docId, approver_user_id: 'idem-approver' }, 'actor');
      assert.equal(second.approval_id, first.approval_id);

      const rows = db.prepare(
        `SELECT * FROM contract_approvals WHERE deal_id = ? AND doc_id = ? AND approver_user_id = ?`,
      ).all(dealId, docId, 'idem-approver') as any[];
      assert.equal(rows.length, 1);
    });

    it('allows a new approval request after prior decision', () => {
      const first = svc.requestApproval(dealId, { doc_id: docId, approver_user_id: 'reopen-approver' }, 'actor');
      svc.decideApproval(first.approval_id, { status: 'REJECTED', comment: 'round 1' }, 'reopen-approver');

      const second = svc.requestApproval(dealId, { doc_id: docId, approver_user_id: 'reopen-approver' }, 'actor');
      assert.notEqual(second.approval_id, first.approval_id);
      assert.equal(second.status, 'PENDING');

      const rows = db.prepare(
        `SELECT status FROM contract_approvals WHERE deal_id = ? AND doc_id = ? AND approver_user_id = ? ORDER BY rowid ASC`,
      ).all(dealId, docId, 'reopen-approver') as Array<{ status: string }>;
      assert.equal(rows.length, 2);
      assert.deepEqual(rows.map((r) => r.status), ['REJECTED', 'PENDING']);
    });

    it('approves a pending approval', () => {
      const appr = svc.requestApproval(dealId, { doc_id: docId, approver_user_id: 'mgr-1' }, 'actor');
      const decided = svc.decideApproval(appr.approval_id, { status: 'APPROVED', comment: 'Looks good' }, 'mgr-1');
      assert.equal(decided.status, 'APPROVED');
      assert.equal(decided.comment, 'Looks good');
      assert.ok(decided.decided_at);
    });

    it('rejects a pending approval', () => {
      const appr = svc.requestApproval(dealId, { doc_id: docId, approver_user_id: 'finance-1' }, 'actor');
      const decided = svc.decideApproval(appr.approval_id, { status: 'REJECTED', comment: 'Pricing issue' }, 'finance-1');
      assert.equal(decided.status, 'REJECTED');
      assert.equal(decided.comment, 'Pricing issue');
    });

    it('throws when deciding already-decided approval', () => {
      const appr = svc.requestApproval(dealId, { doc_id: docId, approver_user_id: 'already-1' }, 'actor');
      svc.decideApproval(appr.approval_id, { status: 'APPROVED' }, 'already-1');
      assert.throws(() => {
        svc.decideApproval(appr.approval_id, { status: 'REJECTED' }, 'already-1');
      }, /already decided/);
    });

    it('throws for nonexistent approval', () => {
      assert.throws(() => {
        svc.decideApproval('nonexistent', { status: 'APPROVED' }, 'actor');
      }, /Approval not found/);
    });

    it('lists approvals for a document', () => {
      const approvals = svc.listApprovals(docId);
      assert.ok(approvals.length >= 3);
    });

    it('lists approvals for a deal with filters', () => {
      const all = svc.listApprovalsForDeal(dealId);
      assert.ok(all.total >= 1);
      assert.equal(all.approvals.every((a) => a.deal_id === dealId), true);

      const pending = svc.listApprovalsForDeal(dealId, { status: 'PENDING' });
      assert.equal(pending.approvals.every((a) => a.status === 'PENDING'), true);
    });

    it('lists global approval queue with enriched fields', () => {
      const queue = svc.listApprovalQueue({ status: 'PENDING', limit: 10, offset: 0 });
      if (queue.approvals.length > 0) {
        const first = queue.approvals[0];
        assert.ok(first.deal_title);
        assert.ok(first.doc_status);
        assert.ok(Object.prototype.hasOwnProperty.call(first, 'organization_name'));
      }
    });

    it('areAllApproved returns false when some pending', () => {
      // Create a fresh doc with one pending approval
      const doc = svc.generateFromTemplate(dealId, { template_id: templateId2 }, 'actor');
      svc.requestApproval(dealId, { doc_id: doc.doc_id, approver_user_id: 'pending-1' }, 'actor');
      assert.equal(svc.areAllApproved(doc.doc_id), false);
    });

    it('areAllApproved returns true when all approved', () => {
      const doc = svc.generateFromTemplate(dealId, { template_id: templateId2 }, 'actor');
      const a1 = svc.requestApproval(dealId, { doc_id: doc.doc_id, approver_user_id: 'all-1' }, 'actor');
      const a2 = svc.requestApproval(dealId, { doc_id: doc.doc_id, approver_user_id: 'all-2' }, 'actor');
      svc.decideApproval(a1.approval_id, { status: 'APPROVED' }, 'all-1');
      svc.decideApproval(a2.approval_id, { status: 'APPROVED' }, 'all-2');
      assert.equal(svc.areAllApproved(doc.doc_id), true);
    });

    it('auto-promotes document to APPROVED when all approvals are approved', () => {
      const doc = svc.generateFromTemplate(dealId, { template_id: templateId2 }, 'actor');
      svc.updateDocStatus(doc.doc_id, 'IN_REVIEW', 'actor');

      const a1 = svc.requestApproval(dealId, { doc_id: doc.doc_id, approver_user_id: 'auto-1' }, 'actor');
      const a2 = svc.requestApproval(dealId, { doc_id: doc.doc_id, approver_user_id: 'auto-2' }, 'actor');

      svc.decideApproval(a1.approval_id, { status: 'APPROVED' }, 'auto-1');
      let refreshed = svc.getDocument(doc.doc_id);
      assert.equal(refreshed?.status, 'IN_REVIEW');

      svc.decideApproval(a2.approval_id, { status: 'APPROVED' }, 'auto-2');
      refreshed = svc.getDocument(doc.doc_id);
      assert.equal(refreshed?.status, 'APPROVED');
    });

    it('areAllApproved returns false for doc with no approvals', () => {
      const doc = svc.generateFromTemplate(dealId, { template_id: templateId2 }, 'actor');
      assert.equal(svc.areAllApproved(doc.doc_id), false);
    });

    it('emits APPROVAL_REQUESTED event', () => {
      const doc = svc.generateFromTemplate(dealId, { template_id: templateId2 }, 'actor');
      svc.requestApproval(dealId, { doc_id: doc.doc_id, approver_user_id: 'evt-1' }, 'actor-ar');
      const events = db.prepare(
        `SELECT * FROM contract_events WHERE deal_id = ? AND event_type = 'APPROVAL_REQUESTED' AND payload_json LIKE ?`,
      ).all(dealId, `%${doc.doc_id}%`) as any[];
      assert.ok(events.length >= 1);
    });

    it('emits APPROVAL_DECIDED event', () => {
      const doc = svc.generateFromTemplate(dealId, { template_id: templateId2 }, 'actor');
      const appr = svc.requestApproval(dealId, { doc_id: doc.doc_id, approver_user_id: 'evt-d1' }, 'actor');
      svc.decideApproval(appr.approval_id, { status: 'APPROVED' }, 'evt-d1');
      const events = db.prepare(
        `SELECT * FROM contract_events WHERE deal_id = ? AND event_type = 'APPROVAL_DECIDED'`,
      ).all(dealId) as any[];
      assert.ok(events.length >= 1);
    });

    it('throws for doc not belonging to deal', () => {
      assert.throws(() => {
        svc.requestApproval(dealId, { doc_id: 'nonexistent-doc', approver_user_id: 'u1' }, 'actor');
      }, /Document not found/);
    });

    it('rejects approval requests for VOID documents', () => {
      const doc = svc.generateFromTemplate(dealId, { template_id: templateId2 }, 'actor');
      svc.updateDocStatus(doc.doc_id, 'VOID', 'actor');
      assert.throws(() => {
        svc.requestApproval(dealId, { doc_id: doc.doc_id, approver_user_id: 'void-approver' }, 'actor');
      }, /Invalid document status/);
    });
  });

  // ── Integration ─────────────────────────────────────────────────

  describe('integration', () => {
    it('full flow: template → generate → review → approve → ready for signature', () => {
      // Create template
      const template = svc.createTemplate({
        name: `Integration ${randomUUID().slice(0, 8)}`,
        storage_uri: 's3://integration.docx',
        sha256: 'inthash',
        variables_schema_json: '{}',
      }, 'admin');

      // Generate document
      const doc = svc.generateFromTemplate(dealId, { template_id: template.template_id }, 'actor');
      assert.equal(doc.status, 'DRAFT');

      // Move to review
      svc.updateDocStatus(doc.doc_id, 'IN_REVIEW', 'actor');

      // Request approvals
      const a1 = svc.requestApproval(dealId, { doc_id: doc.doc_id, approver_user_id: 'legal' }, 'actor');
      const a2 = svc.requestApproval(dealId, { doc_id: doc.doc_id, approver_user_id: 'finance' }, 'actor');

      // Approve both
      svc.decideApproval(a1.approval_id, { status: 'APPROVED' }, 'legal');
      svc.decideApproval(a2.approval_id, { status: 'APPROVED' }, 'finance');

      // All approved
      assert.equal(svc.areAllApproved(doc.doc_id), true);

      // Move to approved
      const approved = svc.updateDocStatus(doc.doc_id, 'APPROVED', 'actor');
      assert.equal(approved.status, 'APPROVED');
    });
  });
});
