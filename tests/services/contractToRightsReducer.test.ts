/**
 * Contract → Rights Reducer — Tests
 *
 * Coverage:
 *   - reduce: full success — signed contract creates rights grants
 *   - reduce: idempotent — SIGNED_REDUCED returns no-op
 *   - reduce: not signed yet — returns error
 *   - reduce: envelope not found
 *   - reduce: multiple assets get individual grants
 *   - reduce: scope-to-right mapping
 *   - reduce: territory, valid_from/until, edition_cap carried from terms
 *   - reduce: deal transitions to ACTIVE
 *   - reduce: contract_events emitted
 *   - Edge cases: no terms, no assets
 *   - Integration: full lifecycle
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { ContractToRightsReducer } from '../../dist-app/services/contractToRightsReducer.js';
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

const silentLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

/* ================================================================
   Test Suite
   ================================================================ */

describe('ContractToRightsReducer', () => {
  let db: InstanceType<typeof Database>;
  let reducer: InstanceType<typeof ContractToRightsReducer>;
  let sigSvc: InstanceType<typeof ContractSignaturesService>;
  let contractSvc: InstanceType<typeof ContractManagementService>;
  let dealSvc: InstanceType<typeof LicensingDealRoomService>;
  let clientId: string;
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
    sigSvc = new ContractSignaturesService(db, silentLogger);
    reducer = new ContractToRightsReducer(db, silentLogger);

    // Create a template
    const tpl = contractSvc.createTemplate({
      name: 'reducer-test-template',
      storage_uri: 's3://templates/reducer-test.docx',
      sha256: 'def456',
      variables_schema_json: '{}',
    }, 'actor');
    templateId = tpl.template_id;
  });

  after(() => {
    db.close();
  });

  // Helper: create a full deal + terms + assets + signed envelope
  function createSignedDeal(opts?: {
    scope?: string;
    territory?: string;
    edition_cap?: number;
    start_at?: string;
    end_at?: string;
    assetIds?: string[];
  }): { dealId: string; envelopeId: string; assetIds: string[] } {
    const deal = dealSvc.createDeal({
      client_id: clientId,
      title: `Reducer Test ${randomUUID().slice(0, 8)}`,
      owner_user_id: 'u1',
    }, 'actor');

    // Attach assets
    const assetIds = opts?.assetIds ?? [seedMasterAsset(db)];
    dealSvc.attachAssets(deal.deal_id, { assets: assetIds.map(id => ({ asset_id: id })) }, 'actor');

    // Set terms
    dealSvc.setTerms(deal.deal_id, {
      scope: opts?.scope ?? 'PRINT',
      fee_model: 'FLAT',
      fee_cents: 10000,
      territory: opts?.territory,
      start_at: opts?.start_at,
      end_at: opts?.end_at,
      edition_cap: opts?.edition_cap,
    }, 'actor');

    // Create doc, approve, send for signature
    const doc = contractSvc.generateFromTemplate(deal.deal_id, { template_id: templateId }, 'actor');
    contractSvc.updateDocStatus(doc.doc_id, 'IN_REVIEW', 'actor');
    contractSvc.updateDocStatus(doc.doc_id, 'APPROVED', 'actor');

    const envelope = sigSvc.send(deal.deal_id, {
      doc_id: doc.doc_id,
      provider: 'DOCUSIGN',
      signers_json: JSON.stringify([{ name: 'Jane', email: 'j@test.com' }]),
    }, 'actor');

    // Mark as SIGNED via webhook
    sigSvc.ingestWebhook({
      envelope_id: envelope.envelope_id,
      status: 'SIGNED',
      signed_at: new Date().toISOString(),
    });

    return { dealId: deal.deal_id, envelopeId: envelope.envelope_id, assetIds };
  }

  // ── reduce: success ──

  describe('reduce() — success', () => {
    it('creates rights grants for signed envelope', () => {
      const { envelopeId, assetIds } = createSignedDeal();
      const result = reducer.reduce(envelopeId);

      assert.equal(result.ok, true);
      assert.equal(result.grants_issued, 1);

      // Verify rights grant was created
      const grant = db.prepare(
        `SELECT * FROM arc_rights_grants WHERE master_asset_id = ?`,
      ).get(assetIds[0]) as any;
      assert.ok(grant);
      assert.equal(grant.right_type, 'PRINT');
      assert.equal(grant.grantee_type, 'institution');
      assert.equal(grant.status, 'active');
      assert.equal(grant.granted_by, 'system:contract-reducer');
    });

    it('marks envelope SIGNED_REDUCED', () => {
      const { envelopeId } = createSignedDeal();
      reducer.reduce(envelopeId);

      const env = sigSvc.getEnvelope(envelopeId);
      assert.equal(env!.status, 'SIGNED_REDUCED');
    });

    it('transitions deal to ACTIVE', () => {
      const { dealId, envelopeId } = createSignedDeal();
      reducer.reduce(envelopeId);

      const deal = dealSvc.getDeal(dealId);
      assert.equal(deal!.deal.stage, 'ACTIVE');
    });
  });

  // ── reduce: idempotent ──

  describe('reduce() — idempotent', () => {
    it('returns ok:true idempotent:true for already-reduced envelope', () => {
      const { envelopeId } = createSignedDeal();
      reducer.reduce(envelopeId);

      const result2 = reducer.reduce(envelopeId);
      assert.equal(result2.ok, true);
      assert.equal(result2.idempotent, true);
    });
  });

  // ── reduce: error cases ──

  describe('reduce() — error cases', () => {
    it('returns ENVELOPE_NOT_FOUND for missing envelope', () => {
      const result = reducer.reduce('nonexistent');
      assert.equal(result.ok, false);
      assert.equal(result.reason, 'ENVELOPE_NOT_FOUND');
    });

    it('returns NOT_SIGNED for unsent envelope', () => {
      const deal = dealSvc.createDeal({ client_id: clientId, title: 'Unsent', owner_user_id: 'u1' }, 'actor');
      const doc = contractSvc.generateFromTemplate(deal.deal_id, { template_id: templateId }, 'actor');
      contractSvc.updateDocStatus(doc.doc_id, 'IN_REVIEW', 'actor');
      contractSvc.updateDocStatus(doc.doc_id, 'APPROVED', 'actor');

      const envelope = sigSvc.send(deal.deal_id, {
        doc_id: doc.doc_id,
        provider: 'DOCUSIGN',
        signers_json: '[]',
      }, 'actor');

      // Envelope is CREATED, not SIGNED
      const result = reducer.reduce(envelope.envelope_id);
      assert.equal(result.ok, false);
      assert.equal(result.reason, 'NOT_SIGNED');
    });

    it('returns NO_TERMS for deal without terms', () => {
      const deal = dealSvc.createDeal({ client_id: clientId, title: 'No Terms', owner_user_id: 'u1' }, 'actor');
      const assetId = seedMasterAsset(db);
      dealSvc.attachAssets(deal.deal_id, { assets: [{ asset_id: assetId }] }, 'actor');

      // Create doc, approve, sign — but NO terms set
      const doc = contractSvc.generateFromTemplate(deal.deal_id, { template_id: templateId }, 'actor');
      contractSvc.updateDocStatus(doc.doc_id, 'IN_REVIEW', 'actor');
      contractSvc.updateDocStatus(doc.doc_id, 'APPROVED', 'actor');
      const envelope = sigSvc.send(deal.deal_id, { doc_id: doc.doc_id, provider: 'DOCUSIGN', signers_json: '[]' }, 'actor');
      sigSvc.ingestWebhook({ envelope_id: envelope.envelope_id, status: 'SIGNED' });

      const result = reducer.reduce(envelope.envelope_id);
      assert.equal(result.ok, false);
      assert.equal(result.reason, 'NO_TERMS');
    });

    it('returns NO_ASSETS for deal without assets', () => {
      const deal = dealSvc.createDeal({ client_id: clientId, title: 'No Assets', owner_user_id: 'u1' }, 'actor');
      dealSvc.setTerms(deal.deal_id, { scope: 'PRINT', fee_model: 'FLAT', fee_cents: 1000 }, 'actor');

      const doc = contractSvc.generateFromTemplate(deal.deal_id, { template_id: templateId }, 'actor');
      contractSvc.updateDocStatus(doc.doc_id, 'IN_REVIEW', 'actor');
      contractSvc.updateDocStatus(doc.doc_id, 'APPROVED', 'actor');
      const envelope = sigSvc.send(deal.deal_id, { doc_id: doc.doc_id, provider: 'DOCUSIGN', signers_json: '[]' }, 'actor');
      sigSvc.ingestWebhook({ envelope_id: envelope.envelope_id, status: 'SIGNED' });

      const result = reducer.reduce(envelope.envelope_id);
      assert.equal(result.ok, false);
      assert.equal(result.reason, 'NO_ASSETS');
    });
  });

  // ── reduce: scope mapping ──

  describe('reduce() — scope mapping', () => {
    it('PRINT scope maps to PRINT right_type', () => {
      const { envelopeId, assetIds } = createSignedDeal({ scope: 'PRINT' });
      reducer.reduce(envelopeId);

      const grant = db.prepare(
        `SELECT right_type FROM arc_rights_grants WHERE master_asset_id = ? AND granted_by = 'system:contract-reducer'`,
      ).get(assetIds[0]) as any;
      assert.equal(grant.right_type, 'PRINT');
    });

    it('DISPLAY scope maps to LICENSE right_type', () => {
      const { envelopeId, assetIds } = createSignedDeal({ scope: 'DISPLAY' });
      reducer.reduce(envelopeId);

      const grant = db.prepare(
        `SELECT right_type FROM arc_rights_grants WHERE master_asset_id = ? AND granted_by = 'system:contract-reducer'`,
      ).get(assetIds[0]) as any;
      assert.equal(grant.right_type, 'LICENSE');
    });

    it('COMMERCIAL scope maps to LICENSE right_type', () => {
      const { envelopeId, assetIds } = createSignedDeal({ scope: 'COMMERCIAL' });
      reducer.reduce(envelopeId);

      const grant = db.prepare(
        `SELECT right_type FROM arc_rights_grants WHERE master_asset_id = ? AND granted_by = 'system:contract-reducer'`,
      ).get(assetIds[0]) as any;
      assert.equal(grant.right_type, 'LICENSE');
    });

    it('EDITORIAL scope maps to LICENSE right_type', () => {
      const { envelopeId, assetIds } = createSignedDeal({ scope: 'EDITORIAL' });
      reducer.reduce(envelopeId);

      const grant = db.prepare(
        `SELECT right_type FROM arc_rights_grants WHERE master_asset_id = ? AND granted_by = 'system:contract-reducer'`,
      ).get(assetIds[0]) as any;
      assert.equal(grant.right_type, 'LICENSE');
    });

    it('DIGITAL scope maps to LICENSE right_type', () => {
      const { envelopeId, assetIds } = createSignedDeal({ scope: 'DIGITAL' });
      reducer.reduce(envelopeId);

      const grant = db.prepare(
        `SELECT right_type FROM arc_rights_grants WHERE master_asset_id = ? AND granted_by = 'system:contract-reducer'`,
      ).get(assetIds[0]) as any;
      assert.equal(grant.right_type, 'LICENSE');
    });
  });

  // ── reduce: terms carry-through ──

  describe('reduce() — terms carry-through', () => {
    it('carries territory from terms to grant', () => {
      const { envelopeId, assetIds } = createSignedDeal({ territory: 'North America' });
      reducer.reduce(envelopeId);

      const grant = db.prepare(
        `SELECT territory FROM arc_rights_grants WHERE master_asset_id = ? AND granted_by = 'system:contract-reducer'`,
      ).get(assetIds[0]) as any;
      assert.equal(grant.territory, 'North America');
    });

    it('carries edition_cap from terms to grant', () => {
      const { envelopeId, assetIds } = createSignedDeal({ edition_cap: 500 });
      reducer.reduce(envelopeId);

      const grant = db.prepare(
        `SELECT max_editions FROM arc_rights_grants WHERE master_asset_id = ? AND granted_by = 'system:contract-reducer'`,
      ).get(assetIds[0]) as any;
      assert.equal(grant.max_editions, 500);
    });

    it('carries valid_from/valid_until from terms', () => {
      const start = '2026-03-01T00:00:00.000Z';
      const end = '2027-03-01T00:00:00.000Z';
      const { envelopeId, assetIds } = createSignedDeal({ start_at: start, end_at: end });
      reducer.reduce(envelopeId);

      const grant = db.prepare(
        `SELECT valid_from, valid_until FROM arc_rights_grants WHERE master_asset_id = ? AND granted_by = 'system:contract-reducer'`,
      ).get(assetIds[0]) as any;
      assert.equal(grant.valid_from, start);
      assert.equal(grant.valid_until, end);
    });
  });

  // ── reduce: multiple assets ──

  describe('reduce() — multiple assets', () => {
    it('creates individual grants for each asset', () => {
      const asset1 = seedMasterAsset(db);
      const asset2 = seedMasterAsset(db);
      const asset3 = seedMasterAsset(db);

      const { envelopeId } = createSignedDeal({ assetIds: [asset1, asset2, asset3] });
      const result = reducer.reduce(envelopeId);

      assert.equal(result.ok, true);
      assert.equal(result.grants_issued, 3);

      // Verify each asset got a grant
      for (const assetId of [asset1, asset2, asset3]) {
        const grant = db.prepare(
          `SELECT * FROM arc_rights_grants WHERE master_asset_id = ? AND granted_by = 'system:contract-reducer'`,
        ).get(assetId) as any;
        assert.ok(grant, `Grant missing for asset ${assetId}`);
      }
    });
  });

  // ── reduce: events ──

  describe('reduce() — events', () => {
    it('emits RIGHTS_GRANT_ISSUED event for each asset', () => {
      const asset1 = seedMasterAsset(db);
      const asset2 = seedMasterAsset(db);
      const { dealId, envelopeId } = createSignedDeal({ assetIds: [asset1, asset2] });

      reducer.reduce(envelopeId);

      const events = db.prepare(
        `SELECT * FROM contract_events WHERE deal_id = ? AND event_type = 'RIGHTS_GRANT_ISSUED'`,
      ).all(dealId) as any[];
      assert.equal(events.length, 2);

      const payloads = events.map((e: any) => JSON.parse(e.payload_json));
      const assetIdsInEvents = payloads.map((p: any) => p.asset_id).sort();
      assert.deepEqual(assetIdsInEvents, [asset1, asset2].sort());
    });
  });

  // ── reduce: grantee info ──

  describe('reduce() — grantee info', () => {
    it('sets grantee_type=institution and grantee_id=client_id', () => {
      const { envelopeId, assetIds } = createSignedDeal();
      reducer.reduce(envelopeId);

      const grant = db.prepare(
        `SELECT grantee_type, grantee_id FROM arc_rights_grants WHERE master_asset_id = ? AND granted_by = 'system:contract-reducer'`,
      ).get(assetIds[0]) as any;
      assert.equal(grant.grantee_type, 'institution');
      assert.equal(grant.grantee_id, clientId);
    });

    it('sets source_contract_doc_id on the grant', () => {
      const { envelopeId, assetIds } = createSignedDeal();
      reducer.reduce(envelopeId);

      const grant = db.prepare(
        `SELECT source_contract_doc_id FROM arc_rights_grants WHERE master_asset_id = ? AND granted_by = 'system:contract-reducer'`,
      ).get(assetIds[0]) as any;
      assert.ok(grant.source_contract_doc_id);
    });
  });

  // ── Integration: full lifecycle ──

  describe('integration', () => {
    it('full lifecycle: deal → terms → doc → approve → sign → reduce → rights exist', () => {
      const assetId = seedMasterAsset(db);

      // 1. Create deal
      const deal = dealSvc.createDeal({ client_id: clientId, title: 'Full Lifecycle', owner_user_id: 'u1' }, 'actor');

      // 2. Attach asset
      dealSvc.attachAssets(deal.deal_id, { assets: [{ asset_id: assetId }] }, 'actor');

      // 3. Set terms
      dealSvc.setTerms(deal.deal_id, {
        scope: 'COMMERCIAL',
        fee_model: 'REVENUE_SHARE',
        fee_cents: 0,
        revshare_bps: 1500,
        territory: 'Global',
        edition_cap: 100,
        start_at: '2026-01-01T00:00:00.000Z',
        end_at: '2027-12-31T23:59:59.000Z',
      }, 'actor');

      // 4. Create and approve document
      const doc = contractSvc.generateFromTemplate(deal.deal_id, { template_id: templateId }, 'actor');
      contractSvc.updateDocStatus(doc.doc_id, 'IN_REVIEW', 'actor');
      contractSvc.updateDocStatus(doc.doc_id, 'APPROVED', 'actor');

      // 5. Send for signature
      const envelope = sigSvc.send(deal.deal_id, {
        doc_id: doc.doc_id,
        provider: 'DOCUSIGN',
        signers_json: JSON.stringify([{ name: 'Museum Director', email: 'director@museum.org' }]),
      }, 'actor');

      // 6. Simulate signed webhook
      sigSvc.ingestWebhook({ envelope_id: envelope.envelope_id, status: 'SIGNED', signed_at: new Date().toISOString() });

      // 7. Reduce
      const result = reducer.reduce(envelope.envelope_id);
      assert.equal(result.ok, true);
      assert.equal(result.grants_issued, 1);

      // 8. Verify rights grant
      const grant = db.prepare(
        `SELECT * FROM arc_rights_grants WHERE master_asset_id = ? AND granted_by = 'system:contract-reducer'`,
      ).get(assetId) as any;
      assert.ok(grant);
      assert.equal(grant.right_type, 'LICENSE'); // COMMERCIAL → LICENSE
      assert.equal(grant.grantee_id, clientId);
      assert.equal(grant.territory, 'Global');
      assert.equal(grant.max_editions, 100);
      assert.equal(grant.valid_from, '2026-01-01T00:00:00.000Z');
      assert.equal(grant.valid_until, '2027-12-31T23:59:59.000Z');

      // 9. Verify deal is ACTIVE
      const updatedDeal = dealSvc.getDeal(deal.deal_id);
      assert.equal(updatedDeal!.deal.stage, 'ACTIVE');

      // 10. Verify envelope is SIGNED_REDUCED
      const updatedEnv = sigSvc.getEnvelope(envelope.envelope_id);
      assert.equal(updatedEnv!.status, 'SIGNED_REDUCED');

      // 11. Idempotent re-run
      const result2 = reducer.reduce(envelope.envelope_id);
      assert.equal(result2.ok, true);
      assert.equal(result2.idempotent, true);
    });
  });
});
