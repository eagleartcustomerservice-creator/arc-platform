/**
 * ARC Contracts — Route Tests
 *
 * Tests all 21 endpoints:
 *   POST /v1/arc/licensing/templates
 *   GET  /v1/arc/licensing/templates
 *   GET  /v1/arc/licensing/templates/:template_id
 *   POST /v1/arc/licensing/templates/:template_id/activate
 *   POST /v1/arc/licensing/templates/:template_id/deactivate
 *   GET  /v1/arc/licensing/metrics
 *   GET  /v1/arc/licensing/deals/:deal_id/contract-snapshot
 *   POST /v1/arc/licensing/deals/:deal_id/documents/generate
 *   POST /v1/arc/licensing/deals/:deal_id/documents/upload
 *   GET  /v1/arc/licensing/deals/:deal_id/documents
 *   GET  /v1/arc/licensing/documents/:doc_id
 *   GET  /v1/arc/licensing/documents/:doc_id/timeline
 *   GET  /v1/arc/licensing/documents/:doc_id/download
 *   POST /v1/arc/licensing/documents/:doc_id/signed-url
 *   GET  /v1/arc/public/licensing/documents/:doc_id
 *   PATCH /v1/arc/licensing/documents/:doc_id/status
 *   POST /v1/arc/licensing/documents/:doc_id/void
 *   GET  /v1/arc/licensing/deals/:deal_id/approvals
 *   GET  /v1/arc/licensing/approvals
 *   POST /v1/arc/licensing/deals/:deal_id/approvals
 *   PATCH /v1/arc/licensing/approvals/:approval_id
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

function migrateInMemory() {
  const Database = require('better-sqlite3');
  const fs = require('fs');
  const path = require('path');
  const tmpDb = new Database(':memory:');
  tmpDb.pragma('journal_mode = WAL');
  tmpDb.pragma('foreign_keys = OFF');

  const migrationsDir = path.join(process.cwd(), 'db', 'migrations');
  const files = fs.readdirSync(migrationsDir)
    .filter((f: string) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    tmpDb.exec(sql);
  }
  return tmpDb;
}

const ACTOR_ID = 'test-contracts-admin';

describe('ARC Contracts Routes', () => {
  let app: FastifyInstance;
  let db: any;
  let dealId: string;
  let templateId: string;

  before(async () => {
    process.env.NODE_ENV = 'test';
    const crypto = require('crypto');
    db = migrateInMemory();

    // Seed client + deal
    const ctRow = db.prepare(`SELECT client_type_id FROM client_types LIMIT 1`).get() as any;
    const clientId = `ec_${crypto.randomUUID().replace(/-/g, '').slice(0, 32)}`;
    db.prepare(`INSERT INTO enterprise_clients (client_id, client_type_id, organization_name, created_at, updated_at) VALUES (?, ?, 'Route Org', datetime('now'), datetime('now'))`).run(clientId, ctRow.client_type_id);

    app = Fastify({ logger: false });
    app.decorate('db', db);

    const { LicensingDealRoomService } = await import('../../dist-app/src/services/licensingDealRoom.js');
    const dealSvc = new LicensingDealRoomService(db, { info: () => {}, warn: () => {}, error: () => {} });
    app.decorate('licensingDealRoomService', dealSvc);

    const { ContractManagementService } = await import('../../dist-app/src/services/contractManagement.js');
    app.decorate('contractManagementService', new ContractManagementService(db, { info: () => {}, warn: () => {}, error: () => {} }));

    // Mock actor
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        sub: ACTOR_ID,
        actor_person_id: ACTOR_ID,
        roles: ['admin'],
        caps: [],
        scopes: [],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    // Register both deal + contract routes (contract routes live alongside deal routes under same prefix)
    const arcLicensingDealsRoutes = (await import('../../dist-app/src/routes/arcLicensingDeals.js')).default;
    const arcContractsRoutes = (await import('../../dist-app/src/routes/arcContracts.js')).default;
    await app.register(arcLicensingDealsRoutes, { prefix: '/v1/arc' });
    await app.register(arcContractsRoutes, { prefix: '/v1/arc' });

    await app.ready();

    // Create a deal via route
    const dealRes = await app.inject({
      method: 'POST',
      url: '/v1/arc/licensing/deals',
      payload: { client_id: clientId, title: 'Contracts Route Deal', owner_user_id: 'u1' },
    });
    dealId = dealRes.json().data.deal.deal_id;
  });

  after(async () => {
    await app.close();
    if (db) db.close();
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/licensing/templates
  // ═══════════════════════════════════════════════════════════════

  describe('POST /v1/arc/licensing/templates', () => {
    it('creates a template — 201', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/templates',
        payload: {
          name: 'Route Template',
          storage_uri: 's3://templates/route.docx',
          sha256: 'routehash',
          variables_schema_json: '{"type":"object"}',
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.template.template_id);
      templateId = body.data.template.template_id;
    });

    it('returns 400 for missing required fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/templates',
        payload: { name: 'No URI' },
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/licensing/templates
  // ═══════════════════════════════════════════════════════════════

  describe('GET /v1/arc/licensing/templates', () => {
    it('lists templates — 200', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/licensing/templates',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.templates.length >= 1);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/licensing/templates/:template_id
  // ═══════════════════════════════════════════════════════════════

  describe('GET /v1/arc/licensing/templates/:template_id', () => {
    it('gets a template by id — 200', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/templates/${templateId}`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.template.template_id, templateId);
    });

    it('returns 404 for unknown template', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/licensing/templates/nonexistent-template',
      });
      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/licensing/templates/:template_id/activate|deactivate
  // ═══════════════════════════════════════════════════════════════

  describe('POST /v1/arc/licensing/templates/:template_id/activate|deactivate', () => {
    it('enforces single-active template per name', async () => {
      const name = 'Lifecycle Route Template';

      const t1 = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/templates',
        payload: {
          name,
          version: 1,
          storage_uri: 's3://templates/lifecycle-v1.docx',
          sha256: 'lifecyclev1',
          variables_schema_json: '{"type":"object"}',
        },
      });
      assert.equal(t1.statusCode, 201);
      const t1Id = t1.json().data.template.template_id as string;

      const t2 = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/templates',
        payload: {
          name,
          version: 2,
          storage_uri: 's3://templates/lifecycle-v2.docx',
          sha256: 'lifecyclev2',
          variables_schema_json: '{"type":"object"}',
        },
      });
      assert.equal(t2.statusCode, 201);
      const t2Id = t2.json().data.template.template_id as string;

      const t1AfterCreate = await app.inject({ method: 'GET', url: `/v1/arc/licensing/templates/${t1Id}` });
      const t2AfterCreate = await app.inject({ method: 'GET', url: `/v1/arc/licensing/templates/${t2Id}` });
      assert.equal(t1AfterCreate.json().data.template.is_active, 0);
      assert.equal(t2AfterCreate.json().data.template.is_active, 1);

      const activate = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/templates/${t1Id}/activate`,
      });
      assert.equal(activate.statusCode, 200);
      assert.equal(activate.json().data.template.is_active, 1);

      const t1AfterActivate = await app.inject({ method: 'GET', url: `/v1/arc/licensing/templates/${t1Id}` });
      const t2AfterActivate = await app.inject({ method: 'GET', url: `/v1/arc/licensing/templates/${t2Id}` });
      assert.equal(t1AfterActivate.json().data.template.is_active, 1);
      assert.equal(t2AfterActivate.json().data.template.is_active, 0);

      const deactivate = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/templates/${t1Id}/deactivate`,
      });
      assert.equal(deactivate.statusCode, 200);
      assert.equal(deactivate.json().data.template.is_active, 0);
    });

    it('returns 404 for unknown template lifecycle action', async () => {
      const activate = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/templates/unknown-template/activate',
      });
      assert.equal(activate.statusCode, 404);

      const deactivate = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/templates/unknown-template/deactivate',
      });
      assert.equal(deactivate.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/licensing/metrics
  // ═══════════════════════════════════════════════════════════════

  describe('GET /licensing/metrics', () => {
    before(async () => {
      if (!templateId) {
        const templateRes = await app.inject({
          method: 'POST',
          url: '/v1/arc/licensing/templates',
          payload: {
            name: 'Metrics Template',
            storage_uri: 's3://templates/metrics.docx',
            sha256: 'metricshash',
            variables_schema_json: '{"type":"object"}',
          },
        });
        templateId = templateRes.json().data.template.template_id;
      }

      const approvedDocRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/documents/generate`,
        payload: { template_id: templateId },
      });
      const approvedDocId = approvedDocRes.json().data.document.doc_id as string;

      const approvedGateRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/approvals`,
        payload: { doc_id: approvedDocId, approver_user_id: 'metrics-approved' },
      });
      const approvedGateId = approvedGateRes.json().data.approval.approval_id as string;
      await app.inject({
        method: 'PATCH',
        url: `/v1/arc/licensing/approvals/${approvedGateId}`,
        payload: { status: 'APPROVED', comment: 'metrics setup' },
      });

      const pendingDocRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/documents/generate`,
        payload: { template_id: templateId },
      });
      const pendingDocId = pendingDocRes.json().data.document.doc_id as string;
      await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/approvals`,
        payload: { doc_id: pendingDocId, approver_user_id: 'metrics-pending' },
      });
    });

    it('returns aggregate metrics — 200', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/licensing/metrics',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      const metrics = body.data.metrics;
      assert.equal(metrics.scope.deal_id, null);
      assert.ok(metrics.templates.total >= 1);
      assert.ok(metrics.templates.active >= 1);
      assert.ok(metrics.documents.total >= 1);
      assert.ok(metrics.documents.by_status.DRAFT >= 0);
      assert.ok(metrics.documents.by_status.APPROVED >= 1);
      assert.ok(metrics.approvals.pending >= 1);
      assert.ok(metrics.approvals.approved >= 1);
      assert.ok(metrics.events.last_24h >= 1);
    });

    it('supports deal_id scoping — 200', async () => {
      const globalRes = await app.inject({
        method: 'GET',
        url: '/v1/arc/licensing/metrics',
      });
      assert.equal(globalRes.statusCode, 200);
      const globalMetrics = globalRes.json().data.metrics;

      const scopedRes = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/metrics?deal_id=${encodeURIComponent(dealId)}`,
      });
      assert.equal(scopedRes.statusCode, 200);
      const scoped = scopedRes.json().data.metrics;

      assert.equal(scoped.scope.deal_id, dealId);
      assert.ok(scoped.documents.total <= globalMetrics.documents.total);
      assert.ok(scoped.approvals.total <= globalMetrics.approvals.total);
      assert.ok(scoped.signatures.total <= globalMetrics.signatures.total);
    });

    it('returns 404 for unknown deal_id', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/licensing/metrics?deal_id=nonexistent',
      });
      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/licensing/deals/:deal_id/contract-snapshot
  // ═══════════════════════════════════════════════════════════════

  describe('GET /deals/:deal_id/contract-snapshot', () => {
    it('returns unified contracts workspace payload — 200', async () => {
      const docRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/documents/generate`,
        payload: { template_id: templateId },
      });
      assert.equal(docRes.statusCode, 201);
      const docId = docRes.json().data.document.doc_id as string;

      const approvalRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/approvals`,
        payload: { doc_id: docId, approver_user_id: 'snapshot-approver' },
      });
      assert.equal(approvalRes.statusCode, 201);

      const crypto = require('crypto');
      const envelopeId = crypto.randomUUID();
      db.prepare(`
        INSERT INTO contract_signatures (
          envelope_id, deal_id, doc_id, provider, status, signers_json, created_at
        ) VALUES (?, ?, ?, 'DOCUSIGN', 'CREATED', '[]', datetime('now'))
      `).run(envelopeId, dealId, docId);

      const res = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/deals/${dealId}/contract-snapshot?events_limit=25&events_offset=0&approvals_limit=200&approvals_offset=0`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);

      assert.equal(body.data.room.deal.deal_id, dealId);
      assert.ok(Array.isArray(body.data.contracts.documents));
      assert.ok(Array.isArray(body.data.contracts.approvals));
      assert.ok(Array.isArray(body.data.contracts.signatures));
      assert.ok(Array.isArray(body.data.contracts.events));
      assert.equal(body.data.contracts.metrics.scope.deal_id, dealId);

      assert.ok(body.data.contracts.documents.some((d: any) => d.doc_id === docId));
      assert.ok(body.data.contracts.approvals.some((a: any) => a.doc_id === docId));
      assert.ok(body.data.contracts.signatures.some((s: any) => s.envelope_id === envelopeId));
      assert.ok(body.data.contracts.events_total >= body.data.contracts.events.length);
      assert.ok(body.data.contracts.approvals_total >= body.data.contracts.approvals.length);
    });

    it('supports event filtering and returns 404 for unknown deal', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/deals/${dealId}/contract-snapshot?event_type=APPROVAL_REQUESTED&events_limit=50`,
      });
      assert.equal(res.statusCode, 200);
      assert.ok(res.json().data.contracts.events.every((evt: any) => evt.event_type === 'APPROVAL_REQUESTED'));

      const missing = await app.inject({
        method: 'GET',
        url: '/v1/arc/licensing/deals/nonexistent/contract-snapshot',
      });
      assert.equal(missing.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/licensing/deals/:deal_id/documents/generate
  // ═══════════════════════════════════════════════════════════════

  describe('POST /documents/generate', () => {
    it('generates document — 201', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/documents/generate`,
        payload: { template_id: templateId },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.document.status, 'DRAFT');
      assert.equal(body.data.document.deal_id, dealId);
    });

    it('returns 404 for nonexistent template', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/documents/generate`,
        payload: { template_id: 'nonexistent' },
      });
      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/licensing/deals/:deal_id/documents/upload
  // ═══════════════════════════════════════════════════════════════

  describe('POST /documents/upload', () => {
    it('uploads document — 201', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/documents/upload`,
        payload: {
          storage_uri: 's3://uploads/redline.pdf',
          sha256: 'uploadhash',
          doc_format: 'PDF',
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.document.doc_format, 'PDF');
    });

    it('returns 400 for missing required fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/documents/upload`,
        payload: { storage_uri: 's3://x' },
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/licensing/deals/:deal_id/documents
  // ═══════════════════════════════════════════════════════════════

  describe('GET /documents', () => {
    it('lists documents — 200', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/deals/${dealId}/documents`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.documents.length >= 1);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/licensing/documents/:doc_id/timeline
  // ═══════════════════════════════════════════════════════════════

  describe('GET /documents/:doc_id/timeline', () => {
    it('returns document-scoped timeline with approvals/signatures/events', async () => {
      const docRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/documents/generate`,
        payload: { template_id: templateId },
      });
      assert.equal(docRes.statusCode, 201);
      const docId = docRes.json().data.document.doc_id as string;

      const approvalRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/approvals`,
        payload: { doc_id: docId, approver_user_id: 'timeline-approver' },
      });
      assert.equal(approvalRes.statusCode, 201);

      const res = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/documents/${docId}/timeline?limit=50&offset=0`,
      });
      assert.equal(res.statusCode, 200);

      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.document.doc_id, docId);
      assert.ok(Array.isArray(body.data.approvals));
      assert.ok(Array.isArray(body.data.signatures));
      assert.ok(Array.isArray(body.data.events));
      assert.ok(body.data.approvals.some((a: any) => a.doc_id === docId));
      assert.ok(body.data.events.some((e: any) => e.event_type === 'APPROVAL_REQUESTED'));
      assert.equal(body.data.pagination.limit, 50);
      assert.equal(body.data.pagination.offset, 0);
      assert.ok(body.data.pagination.total >= body.data.pagination.count);
    });

    it('supports event_type filtering and returns 404 for unknown doc', async () => {
      const docRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/documents/generate`,
        payload: { template_id: templateId },
      });
      assert.equal(docRes.statusCode, 201);
      const docId = docRes.json().data.document.doc_id as string;

      const approvalRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/approvals`,
        payload: { doc_id: docId, approver_user_id: 'timeline-filter' },
      });
      assert.equal(approvalRes.statusCode, 201);

      const filtered = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/documents/${docId}/timeline?event_type=APPROVAL_REQUESTED`,
      });
      assert.equal(filtered.statusCode, 200);
      assert.ok(filtered.json().data.events.every((evt: any) => evt.event_type === 'APPROVAL_REQUESTED'));

      const missing = await app.inject({
        method: 'GET',
        url: '/v1/arc/licensing/documents/nonexistent/timeline',
      });
      assert.equal(missing.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/licensing/documents/:doc_id/download
  // ═══════════════════════════════════════════════════════════════

  describe('GET /documents/:doc_id/download', () => {
    it('streams document artifact — 200', async () => {
      const { default: ObjectStorageService, computeBufferHashes } = await import('../../dist-app/src/services/objectStorage.js');
      const storage = ObjectStorageService.fromEnv();

      const bytes = Buffer.from('contract-download-bytes', 'utf8');
      const hashes = computeBufferHashes(bytes);
      const objectKey = `contracts/tests/${Date.now()}-${Math.random().toString(16).slice(2)}.pdf`;

      await storage.putObjectBytes({
        objectKey,
        data: bytes,
        contentType: 'application/pdf',
      });

      const uploadRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/documents/upload`,
        payload: {
          storage_uri: objectKey,
          sha256: hashes.sha256,
          doc_format: 'PDF',
        },
      });
      assert.equal(uploadRes.statusCode, 201);
      const docId = uploadRes.json().data.document.doc_id as string;

      const res = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/documents/${docId}/download`,
      });

      assert.equal(res.statusCode, 200);
      assert.ok(String(res.headers['content-type'] || '').startsWith('application/pdf'));
      assert.equal(res.headers['x-contract-document-sha256'], hashes.sha256);
      assert.equal((res as any).rawPayload.toString('utf8'), bytes.toString('utf8'));
    });

    it('returns 404 for unknown document', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/licensing/documents/nonexistent/download',
      });
      assert.equal(res.statusCode, 404);
    });

    it('returns 404 when artifact is missing', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/documents/generate`,
        payload: { template_id: templateId },
      });
      assert.equal(createRes.statusCode, 201);
      const missingDocId = createRes.json().data.document.doc_id as string;

      const res = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/documents/${missingDocId}/download`,
      });
      assert.equal(res.statusCode, 404);
      assert.equal(res.json().error, 'CONTRACT_ARTIFACT_NOT_FOUND');
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/licensing/documents/:doc_id/signed-url
  // GET  /v1/arc/public/licensing/documents/:doc_id
  // ═══════════════════════════════════════════════════════════════

  describe('signed document URLs', () => {
    it('returns 404 when issuing signed URL for unknown document', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/documents/nonexistent/signed-url',
        payload: {},
      });
      assert.equal(res.statusCode, 404);
    });

    it('issues signed URL and serves tokenized public download', async () => {
      const { default: ObjectStorageService, computeBufferHashes } = await import('../../dist-app/src/services/objectStorage.js');
      const storage = ObjectStorageService.fromEnv();

      const bytes = Buffer.from('signed-contract-bytes', 'utf8');
      const hashes = computeBufferHashes(bytes);
      const objectKey = `contracts/tests/${Date.now()}-${Math.random().toString(16).slice(2)}.docx`;

      await storage.putObjectBytes({
        objectKey,
        data: bytes,
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });

      const uploadRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/documents/upload`,
        payload: {
          storage_uri: objectKey,
          sha256: hashes.sha256,
          doc_format: 'DOCX',
        },
      });
      assert.equal(uploadRes.statusCode, 201);
      const docId = uploadRes.json().data.document.doc_id as string;

      const signedRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/documents/${docId}/signed-url`,
        payload: { expires_in_seconds: 600, disposition: 'attachment' },
      });
      assert.equal(signedRes.statusCode, 200);
      const signedBody = signedRes.json();
      assert.equal(signedBody.ok, true);
      assert.equal(signedBody.data.doc_id, docId);
      assert.equal(signedBody.data.disposition, 'attachment');
      assert.ok(typeof signedBody.data.signed_url === 'string');
      assert.ok(String(signedBody.data.signed_url).startsWith(`/v1/arc/public/licensing/documents/${docId}?token=`));

      const publicNoToken = await app.inject({
        method: 'GET',
        url: `/v1/arc/public/licensing/documents/${docId}`,
      });
      assert.equal(publicNoToken.statusCode, 401);
      assert.equal(publicNoToken.json().error, 'TOKEN_REQUIRED');

      const publicBadToken = await app.inject({
        method: 'GET',
        url: `/v1/arc/public/licensing/documents/${docId}?token=invalid-token`,
      });
      assert.equal(publicBadToken.statusCode, 401);
      assert.equal(publicBadToken.json().error, 'INVALID_TOKEN');

      const mismatchUrl = String(signedBody.data.signed_url).replace(`/documents/${docId}?`, '/documents/not-the-same-doc?');
      const scopeMismatch = await app.inject({
        method: 'GET',
        url: mismatchUrl,
      });
      assert.equal(scopeMismatch.statusCode, 403);
      assert.equal(scopeMismatch.json().error, 'TOKEN_SCOPE_MISMATCH');

      const publicOk = await app.inject({
        method: 'GET',
        url: signedBody.data.signed_url,
      });
      assert.equal(publicOk.statusCode, 200);
      assert.equal(publicOk.headers['x-contract-document-sha256'], hashes.sha256);
      assert.ok(String(publicOk.headers['content-disposition'] || '').startsWith('attachment;'));
      assert.equal((publicOk as any).rawPayload.toString('utf8'), bytes.toString('utf8'));
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // /v1/arc/licensing/documents/:doc_id lifecycle endpoints
  // ═══════════════════════════════════════════════════════════════

  describe('/documents/:doc_id lifecycle', () => {
    let lifecycleDocId: string;

    before(async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/documents/generate`,
        payload: { template_id: templateId },
      });
      lifecycleDocId = createRes.json().data.document.doc_id;
    });

    it('GET returns document by id — 200', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/documents/${lifecycleDocId}`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.document.doc_id, lifecycleDocId);
    });

    it('PATCH status transitions document — 200', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v1/arc/licensing/documents/${lifecycleDocId}/status`,
        payload: { status: 'IN_REVIEW', reason: 'legal triage' },
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.document.status, 'IN_REVIEW');
    });

    it('POST void marks document VOID — 200', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/documents/${lifecycleDocId}/void`,
        payload: { reason: 'superseded' },
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.document.status, 'VOID');
    });

    it('PATCH status rejects invalid transition from VOID — 400', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v1/arc/licensing/documents/${lifecycleDocId}/status`,
        payload: { status: 'APPROVED' },
      });
      assert.equal(res.statusCode, 400);
    });

    it('POST void rejects signed document — 400', async () => {
      const signedDocRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/documents/generate`,
        payload: { template_id: templateId },
      });
      const signedDocId = signedDocRes.json().data.document.doc_id as string;

      db.prepare(`UPDATE contract_documents SET status = 'SIGNED' WHERE doc_id = ?`).run(signedDocId);

      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/documents/${signedDocId}/void`,
        payload: { reason: 'should fail' },
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/licensing/deals/:deal_id/approvals
  // ═══════════════════════════════════════════════════════════════

  describe('GET /deals/:deal_id/approvals', () => {
    let dealDocId: string;

    before(async () => {
      const docRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/documents/generate`,
        payload: { template_id: templateId },
      });
      dealDocId = docRes.json().data.document.doc_id;

      await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/approvals`,
        payload: { doc_id: dealDocId, approver_user_id: 'deal-approvals-rt' },
      });
    });

    it('lists approvals for deal — 200', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/deals/${dealId}/approvals`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.total >= 1);
      assert.ok(body.data.approvals.every((a: any) => a.deal_id === dealId));
    });

    it('applies query filters — 200', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/deals/${dealId}/approvals?status=PENDING&doc_id=${encodeURIComponent(dealDocId)}`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.approvals.every((a: any) => a.status === 'PENDING'));
      assert.ok(body.data.approvals.every((a: any) => a.doc_id === dealDocId));
    });

    it('returns 404 for nonexistent deal', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/licensing/deals/nonexistent/approvals',
      });
      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/licensing/approvals
  // ═══════════════════════════════════════════════════════════════

  describe('GET /licensing/approvals', () => {
    it('returns global approvals queue with joined metadata — 200', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/licensing/approvals?status=PENDING&limit=25',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.approvals));
      if (body.data.approvals.length > 0) {
        const first = body.data.approvals[0];
        assert.ok(typeof first.deal_title === 'string');
        assert.ok(typeof first.doc_status === 'string');
        assert.ok(Object.prototype.hasOwnProperty.call(first, 'organization_name'));
      }
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/licensing/deals/:deal_id/approvals
  // ═══════════════════════════════════════════════════════════════

  describe('POST /approvals', () => {
    let testDocId: string;

    before(async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/documents/generate`,
        payload: { template_id: templateId },
      });
      testDocId = res.json().data.document.doc_id;
    });

    it('requests approval — 201', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/approvals`,
        payload: { doc_id: testDocId, approver_user_id: 'legal-rt' },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.approval.status, 'PENDING');
    });

    it('is idempotent for duplicate pending requests', async () => {
      const first = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/approvals`,
        payload: { doc_id: testDocId, approver_user_id: 'idem-rt' },
      });
      assert.equal(first.statusCode, 201);

      const second = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/approvals`,
        payload: { doc_id: testDocId, approver_user_id: 'idem-rt' },
      });
      assert.equal(second.statusCode, 201);

      const a = first.json().data.approval.approval_id;
      const b = second.json().data.approval.approval_id;
      assert.equal(a, b);
    });

    it('returns 400 for missing required fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/approvals`,
        payload: { approver_user_id: 'legal' },
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // PATCH /v1/arc/licensing/approvals/:approval_id
  // ═══════════════════════════════════════════════════════════════

  describe('PATCH /approvals/:approval_id', () => {
    let approvalId: string;
    let docForApproval: string;

    before(async () => {
      const docRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/documents/generate`,
        payload: { template_id: templateId },
      });
      docForApproval = docRes.json().data.document.doc_id;

      const appRes = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/approvals`,
        payload: { doc_id: docForApproval, approver_user_id: 'decide-rt' },
      });
      approvalId = appRes.json().data.approval.approval_id;
    });

    it('approves — 200', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v1/arc/licensing/approvals/${approvalId}`,
        payload: { status: 'APPROVED', comment: 'All good' },
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.approval.status, 'APPROVED');
    });

    it('returns 400 for invalid status', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v1/arc/licensing/approvals/${approvalId}`,
        payload: { status: 'INVALID' },
      });
      assert.equal(res.statusCode, 400);
    });

    it('returns 404 for nonexistent approval', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: '/v1/arc/licensing/approvals/nonexistent',
        payload: { status: 'APPROVED' },
      });
      assert.equal(res.statusCode, 404);
    });
  });
});
