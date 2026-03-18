/**
 * ARC Signatures — Route Tests
 *
 * Coverage:
 *   - POST /send: 201 + doc not approved + deal not found
 *   - GET /signatures: 200 + empty
 *   - POST /webhook: SIGNED triggers reducer + unknown envelope + idempotent
 *   - Auth: send requires cap, webhook doesn't
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import Database from 'better-sqlite3';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { createHmac, randomUUID } from 'crypto';
import arcSignaturesRoutes from '../../dist-app/src/routes/arcSignatures.js';
import { ContractSignaturesService } from '../../dist-app/src/services/contractSignatures.js';
import { ContractToRightsReducer } from '../../dist-app/src/services/contractToRightsReducer.js';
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

function seedMasterAsset(db: InstanceType<typeof Database>): string {
  const personId = randomUUID();
  const eraId = randomUUID();
  const masterId = randomUUID();
  const now = new Date().toISOString();

  db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Test Artist', ?, ?)`).run(personId, now, now);
  db.prepare(`INSERT OR IGNORE INTO eras (era_id, status) VALUES (?, 'active')`).run(eraId);
  db.prepare(`INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES (?, ?, 'Test Asset', ?, 'captured', 'active_circulation', 'hash123', ?, ?)`).run(masterId, personId, eraId, now, now);
  return masterId;
}

/* ================================================================
   Test Suite
   ================================================================ */

describe('ARC Signatures Routes', () => {
  let db: InstanceType<typeof Database>;
  let app: ReturnType<typeof Fastify>;
  let dealSvc: InstanceType<typeof LicensingDealRoomService>;
  let contractSvc: InstanceType<typeof ContractManagementService>;
  let sigSvc: InstanceType<typeof ContractSignaturesService>;
  let clientId: string;
  let dealId: string;
  let templateId: string;

  before(async () => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    migrate(db);

    const ctId = getClientTypeId(db);
    clientId = seedClient(db, ctId);

    const silentLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
    dealSvc = new LicensingDealRoomService(db, silentLogger);
    contractSvc = new ContractManagementService(db, silentLogger);
    sigSvc = new ContractSignaturesService(db, silentLogger);
    const reducer = new ContractToRightsReducer(db, silentLogger);

    app = Fastify({ logger: false });
    app.decorate('db', db);
    app.decorate('contractSignaturesService', sigSvc);
    app.decorate('contractToRightsReducer', reducer);
    app.decorateRequest('actor', undefined);

    // Mock actor injection
    app.addHook('preHandler', async (request) => {
      (request as any).actor = { sub: 'test-user', personId: 'p1' };
    });

    await app.register(arcSignaturesRoutes, { prefix: '/v1/arc' });
    await app.ready();

    // Seed deal + template
    const deal = dealSvc.createDeal({ client_id: clientId, title: 'Route Test Deal', owner_user_id: 'u1' }, 'actor');
    dealId = deal.deal_id;

    const tpl = contractSvc.createTemplate({
      name: 'route-test-template',
      storage_uri: 's3://templates/route-test.docx',
      sha256: 'abc789',
      variables_schema_json: '{}',
    }, 'actor');
    templateId = tpl.template_id;
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // Helper: create approved doc
  function createApprovedDoc(dId?: string): string {
    const id = dId ?? dealId;
    const doc = contractSvc.generateFromTemplate(id, { template_id: templateId }, 'actor');
    contractSvc.updateDocStatus(doc.doc_id, 'IN_REVIEW', 'actor');
    contractSvc.updateDocStatus(doc.doc_id, 'APPROVED', 'actor');
    return doc.doc_id;
  }

  // ── POST /licensing/deals/:deal_id/signatures/send ──

  describe('POST /v1/arc/licensing/deals/:deal_id/signatures/send', () => {
    it('201 — creates envelope for APPROVED document', async () => {
      const docId = createApprovedDoc();
      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/signatures/send`,
        payload: {
          doc_id: docId,
          provider: 'DOCUSIGN',
          signers_json: JSON.stringify([{ name: 'Test', email: 'test@test.com' }]),
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.envelope.envelope_id);
      assert.equal(body.data.envelope.status, 'CREATED');
    });

    it('201 — idempotently returns existing active envelope on retry', async () => {
      const docId = createApprovedDoc();
      const first = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/signatures/send`,
        payload: {
          doc_id: docId,
          provider: 'DOCUSIGN',
          signers_json: '[]',
        },
      });
      assert.equal(first.statusCode, 201);

      const second = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/signatures/send`,
        payload: {
          doc_id: docId,
          provider: 'DOCUSIGN',
          signers_json: '[]',
        },
      });
      assert.equal(second.statusCode, 201);

      const firstEnvelopeId = first.json().data.envelope.envelope_id;
      const secondEnvelopeId = second.json().data.envelope.envelope_id;
      assert.equal(secondEnvelopeId, firstEnvelopeId);
    });

    it('400 — document not APPROVED', async () => {
      const doc = contractSvc.generateFromTemplate(dealId, { template_id: templateId }, 'actor');
      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/signatures/send`,
        payload: {
          doc_id: doc.doc_id,
          provider: 'DOCUSIGN',
          signers_json: '[]',
        },
      });
      assert.equal(res.statusCode, 400);
    });

    it('400 — rejects send when pending approvals exist', async () => {
      const docId = createApprovedDoc();
      contractSvc.requestApproval(dealId, { doc_id: docId, approver_user_id: 'pending-route' }, 'actor');

      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/signatures/send`,
        payload: {
          doc_id: docId,
          provider: 'DOCUSIGN',
          signers_json: '[]',
        },
      });
      assert.equal(res.statusCode, 400);
    });

    it('404 — deal not found', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/deals/nonexistent/signatures/send',
        payload: {
          doc_id: 'doc1',
          provider: 'DOCUSIGN',
          signers_json: '[]',
        },
      });
      assert.equal(res.statusCode, 404);
    });

    it('400 — schema validation rejects missing fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/deals/${dealId}/signatures/send`,
        payload: { doc_id: 'x' },
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ── GET /licensing/deals/:deal_id/signatures ──

  describe('GET /v1/arc/licensing/deals/:deal_id/signatures', () => {
    it('200 — returns envelopes for deal', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/deals/${dealId}/signatures`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.envelopes));
    });

    it('200 — empty list for new deal', async () => {
      const deal2 = dealSvc.createDeal({ client_id: clientId, title: 'Empty Sigs', owner_user_id: 'u1' }, 'actor');
      const res = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/deals/${deal2.deal_id}/signatures`,
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.envelopes.length, 0);
    });
  });

  // ── POST /licensing/signatures/webhook ──

  describe('POST /v1/arc/licensing/signatures/webhook', () => {
    const globalSecret = 'test-secret-global';
    const docusignSecret = 'test-secret-docusign';
    let prevStrictHeaders: string | undefined;
    let prevGlobalSecret: string | undefined;
    let prevDocusignSecret: string | undefined;

    before(() => {
      prevStrictHeaders = process.env.ARC_SIGNATURES_WEBHOOK_STRICT_HEADERS;
      prevGlobalSecret = process.env.ARC_SIGNATURES_WEBHOOK_SECRET;
      prevDocusignSecret = process.env.ARC_SIGNATURES_DOCUSIGN_WEBHOOK_SECRET;

      process.env.ARC_SIGNATURES_WEBHOOK_STRICT_HEADERS = '1';
      process.env.ARC_SIGNATURES_WEBHOOK_SECRET = globalSecret;
      process.env.ARC_SIGNATURES_DOCUSIGN_WEBHOOK_SECRET = docusignSecret;
    });

    after(() => {
      if (prevStrictHeaders === undefined) delete process.env.ARC_SIGNATURES_WEBHOOK_STRICT_HEADERS;
      else process.env.ARC_SIGNATURES_WEBHOOK_STRICT_HEADERS = prevStrictHeaders;

      if (prevGlobalSecret === undefined) delete process.env.ARC_SIGNATURES_WEBHOOK_SECRET;
      else process.env.ARC_SIGNATURES_WEBHOOK_SECRET = prevGlobalSecret;

      if (prevDocusignSecret === undefined) delete process.env.ARC_SIGNATURES_DOCUSIGN_WEBHOOK_SECRET;
      else process.env.ARC_SIGNATURES_DOCUSIGN_WEBHOOK_SECRET = prevDocusignSecret;
    });

    async function injectSignedWebhook(
      payload: Record<string, unknown>,
      opts?: {
        provider?: 'DOCUSIGN' | 'ADOBESIGN' | 'HELLOSIGN' | 'OTHER';
        secret?: string;
        eventId?: string;
        timestamp?: string;
        signature?: string;
        includeProviderHeader?: boolean;
        includeEventIdHeader?: boolean;
      },
    ) {
      const payloadJson = JSON.stringify(payload);
      const provider = opts?.provider ?? 'DOCUSIGN';
      const secret = opts?.secret ?? (provider === 'DOCUSIGN' ? docusignSecret : globalSecret);
      const eventId = opts?.eventId ?? `evt_${randomUUID()}`;
      const timestamp = opts?.timestamp ?? String(Math.floor(Date.now() / 1000));
      const signature = opts?.signature
        ?? createHmac('sha256', secret)
          .update(`${timestamp}.${payloadJson}`)
          .digest('hex');

      return app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/signatures/webhook',
        headers: {
          'content-type': 'application/json',
          'x-arc-timestamp': timestamp,
          'x-arc-signature': `v1=${signature}`,
          ...(opts?.includeProviderHeader === false ? {} : { 'x-arc-provider': provider }),
          ...(opts?.includeEventIdHeader === false ? {} : { 'x-arc-event-id': eventId }),
        },
        payload: payloadJson,
      });
    }

    it('200 — processes webhook and triggers reducer on SIGNED', async () => {
      // Full setup: deal + asset + terms + doc + send
      const assetId = seedMasterAsset(db);
      const deal = dealSvc.createDeal({ client_id: clientId, title: 'Webhook Test', owner_user_id: 'u1' }, 'actor');
      dealSvc.attachAssets(deal.deal_id, { assets: [{ asset_id: assetId }] }, 'actor');
      dealSvc.setTerms(deal.deal_id, { scope: 'PRINT', fee_model: 'FLAT', fee_cents: 5000 }, 'actor');

      const docId = createApprovedDoc(deal.deal_id);
      const envelope = sigSvc.send(deal.deal_id, {
        doc_id: docId,
        provider: 'DOCUSIGN',
        signers_json: '[]',
      }, 'actor');

      // First send SENT webhook
      await injectSignedWebhook({ envelope_id: envelope.envelope_id, status: 'SENT' });

      // Then send SIGNED webhook — should trigger reducer
      const res = await injectSignedWebhook({
        envelope_id: envelope.envelope_id,
        status: 'SIGNED',
        signed_at: new Date().toISOString(),
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.reducer);
      assert.equal(body.data.reducer.ok, true);
      assert.equal(body.data.reducer.grants_issued, 1);

      // Verify grant was created
      const grant = db.prepare(
        `SELECT * FROM arc_rights_grants WHERE master_asset_id = ? AND granted_by = 'system:contract-reducer'`,
      ).get(assetId) as any;
      assert.ok(grant);
    });

    it('200 — returns ok for unknown envelope (defensive)', async () => {
      const res = await injectSignedWebhook({ envelope_id: 'unknown-id', status: 'SENT' });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.envelope, null);
    });

    it('200 — non-SIGNED status does not trigger reducer', async () => {
      const docId = createApprovedDoc();
      const envelope = sigSvc.send(dealId, {
        doc_id: docId,
        provider: 'DOCUSIGN',
        signers_json: '[]',
      }, 'actor');

      const res = await injectSignedWebhook({ envelope_id: envelope.envelope_id, status: 'VIEWED' });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      // No reducer key in response when not SIGNED
      assert.equal(body.data.reducer, undefined);
    });

    it('400 — schema validation rejects missing envelope_id', async () => {
      const res = await injectSignedWebhook({ status: 'SIGNED' });
      assert.equal(res.statusCode, 400);
    });

    it('200 — duplicate provider event is idempotently ignored', async () => {
      const assetId = seedMasterAsset(db);
      const deal = dealSvc.createDeal({ client_id: clientId, title: 'Webhook Replay Test', owner_user_id: 'u1' }, 'actor');
      dealSvc.attachAssets(deal.deal_id, { assets: [{ asset_id: assetId }] }, 'actor');
      dealSvc.setTerms(deal.deal_id, { scope: 'PRINT', fee_model: 'FLAT', fee_cents: 5000 }, 'actor');

      const docId = createApprovedDoc(deal.deal_id);
      const envelope = sigSvc.send(deal.deal_id, {
        doc_id: docId,
        provider: 'DOCUSIGN',
        signers_json: '[]',
      }, 'actor');

      const payload = {
        envelope_id: envelope.envelope_id,
        status: 'SIGNED',
        signed_at: new Date().toISOString(),
      };

      const first = await injectSignedWebhook(payload, { eventId: 'evt_duplicate_1' });
      assert.equal(first.statusCode, 200);
      assert.equal(first.json().data.duplicate, false);

      const second = await injectSignedWebhook(payload, { eventId: 'evt_duplicate_1' });
      assert.equal(second.statusCode, 200);
      assert.equal(second.json().data.duplicate, true);

      const grants = db.prepare(
        `SELECT COUNT(*) AS c FROM arc_rights_grants WHERE master_asset_id = ?`,
      ).get(assetId) as any;
      assert.equal(grants.c, 1);
    });

    it('409 — duplicate provider event with different payload is rejected', async () => {
      const eventId = `evt_conflict_${randomUUID()}`;

      const first = await injectSignedWebhook(
        { envelope_id: 'unknown-id', status: 'SENT' },
        { eventId },
      );
      assert.equal(first.statusCode, 200);
      assert.equal(first.json().data.duplicate, false);

      const second = await injectSignedWebhook(
        { envelope_id: 'unknown-id', status: 'VIEWED' },
        { eventId },
      );
      assert.equal(second.statusCode, 409);
      const body = second.json();
      assert.equal(body.ok, false);
      assert.equal(body.error, 'WEBHOOK_PAYLOAD_MISMATCH');
    });

    it('400 — missing provider header in strict mode', async () => {
      const res = await injectSignedWebhook(
        { envelope_id: 'unknown-id', status: 'SENT' },
        { includeProviderHeader: false },
      );
      assert.equal(res.statusCode, 400);
    });

    it('400 — provider mismatch between header and payload is rejected', async () => {
      const res = await injectSignedWebhook({
        envelope_id: 'unknown-id',
        status: 'SENT',
        provider: 'HELLOSIGN',
      }, { provider: 'DOCUSIGN' });
      assert.equal(res.statusCode, 400);
    });

    it('401 — missing signature headers in strict mode', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/signatures/webhook',
        headers: {
          'content-type': 'application/json',
          'x-arc-provider': 'DOCUSIGN',
          'x-arc-event-id': `evt_${randomUUID()}`,
        },
        payload: { envelope_id: 'unknown-id', status: 'SENT' },
      });
      assert.equal(res.statusCode, 401);
    });

    it('401 — invalid webhook signature is rejected', async () => {
      const res = await injectSignedWebhook(
        { envelope_id: 'unknown-id', status: 'SENT' },
        { signature: '0'.repeat(64) },
      );
      assert.equal(res.statusCode, 401);
    });

    it('200 — provider-specific secret overrides global fallback', async () => {
      const res = await injectSignedWebhook(
        { envelope_id: 'unknown-id', status: 'SENT' },
        { secret: docusignSecret, provider: 'DOCUSIGN' },
      );
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.duplicate, false);
    });

    it('401 — DOCUSIGN rejects signatures made with only global secret', async () => {
      const res = await injectSignedWebhook(
        { envelope_id: 'unknown-id', status: 'SENT' },
        { secret: globalSecret, provider: 'DOCUSIGN' },
      );
      assert.equal(res.statusCode, 401);
    });

    it('200 — OTHER provider uses global fallback secret', async () => {
      const res = await injectSignedWebhook(
        { envelope_id: 'unknown-id', status: 'SENT' },
        { provider: 'OTHER', secret: globalSecret },
      );
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.duplicate, false);
    });
  });

  describe('GET /v1/arc/licensing/signatures/:envelope_id/webhook-events', () => {
    it('200 — returns webhook timeline for envelope', async () => {
      const docId = createApprovedDoc();
      const envelope = sigSvc.send(dealId, {
        doc_id: docId,
        provider: 'DOCUSIGN',
        signers_json: '[]',
      }, 'actor');

      sigSvc.claimWebhookReceipt({
        provider: 'DOCUSIGN',
        provider_event_id: `evt_${randomUUID()}`,
        envelope_id: envelope.envelope_id,
        payload_sha256: 'a'.repeat(64),
      });
      sigSvc.claimWebhookReceipt({
        provider: 'DOCUSIGN',
        provider_event_id: `evt_${randomUUID()}`,
        envelope_id: envelope.envelope_id,
        payload_sha256: 'b'.repeat(64),
      });

      const res = await app.inject({
        method: 'GET',
        url: `/v1/arc/licensing/signatures/${envelope.envelope_id}/webhook-events?limit=10&offset=0`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.envelope.envelope_id, envelope.envelope_id);
      assert.equal(body.data.events.length, 2);
    });

    it('404 — unknown envelope', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/licensing/signatures/unknown-envelope/webhook-events',
      });
      assert.equal(res.statusCode, 404);
    });
  });

  describe('POST /v1/arc/licensing/signatures/:envelope_id/replay', () => {
    it('400 — rejects replay for non-signed envelope', async () => {
      const docId = createApprovedDoc();
      const envelope = sigSvc.send(dealId, {
        doc_id: docId,
        provider: 'DOCUSIGN',
        signers_json: '[]',
      }, 'actor');

      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/signatures/${envelope.envelope_id}/replay`,
      });
      assert.equal(res.statusCode, 400);
    });

    it('200 — replays reducer for signed envelope', async () => {
      const assetId = seedMasterAsset(db);
      const replayDeal = dealSvc.createDeal({ client_id: clientId, title: 'Replay Test', owner_user_id: 'u1' }, 'actor');
      dealSvc.attachAssets(replayDeal.deal_id, { assets: [{ asset_id: assetId }] }, 'actor');
      dealSvc.setTerms(replayDeal.deal_id, { scope: 'PRINT', fee_model: 'FLAT', fee_cents: 5000 }, 'actor');

      const docId = createApprovedDoc(replayDeal.deal_id);
      const envelope = sigSvc.send(replayDeal.deal_id, {
        doc_id: docId,
        provider: 'DOCUSIGN',
        signers_json: '[]',
      }, 'actor');
      sigSvc.ingestWebhook({ envelope_id: envelope.envelope_id, status: 'SIGNED' });

      const first = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/signatures/${envelope.envelope_id}/replay`,
      });
      assert.equal(first.statusCode, 200);
      const firstBody = first.json();
      assert.equal(firstBody.ok, true);
      assert.equal(firstBody.data.reducer.ok, true);
      assert.equal(firstBody.data.reducer.grants_issued, 1);

      const second = await app.inject({
        method: 'POST',
        url: `/v1/arc/licensing/signatures/${envelope.envelope_id}/replay`,
      });
      assert.equal(second.statusCode, 200);
      const secondBody = second.json();
      assert.equal(secondBody.ok, true);
      assert.equal(secondBody.data.reducer.idempotent, true);

      const grants = db.prepare(
        `SELECT COUNT(*) as c FROM arc_rights_grants WHERE master_asset_id = ?`,
      ).get(assetId) as any;
      assert.equal(grants.c, 1);
    });

    it('404 — unknown envelope', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/licensing/signatures/unknown-envelope/replay',
      });
      assert.equal(res.statusCode, 404);
    });
  });
});
