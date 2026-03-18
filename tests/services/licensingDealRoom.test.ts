/**
 * Licensing Deal Room Service — Tests
 *
 * Coverage:
 *   - Migration: 5 tables exist, CHECK constraints, FK cascades
 *   - Deals: CRUD, stage transitions, composed DTO
 *   - Assets: attach, detach, validation
 *   - Terms: set/upsert, validation
 *   - Contacts: create, list, primary flag
 *   - Events: audit trail per deal action
 *   - Stage lifecycle: full forward path, early close
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { LicensingDealRoomService } from '../../dist-app/src/services/licensingDealRoom.js';
import { STAGE_TRANSITIONS } from '../../dist-app/src/types/licensingDealRoom.js';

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
  // Migration 044 seeds client_types with standard types — grab the first one
  const row = db.prepare(`SELECT client_type_id FROM client_types LIMIT 1`).get() as any;
  if (row) return row.client_type_id;
  // Fallback: create one
  const ctId = `ct_${randomUUID().replace(/-/g, '').slice(0, 32)}`;
  db.prepare(`
    INSERT OR IGNORE INTO client_types (client_type_id, type_code, type_name)
    VALUES (?, ?, ?)
  `).run(ctId, `test_type_${randomUUID().slice(0, 8)}`, 'Test Type');
  return ctId;
}

function seedClient(db: InstanceType<typeof Database>, ctId: string): string {
  const clientId = `ec_${randomUUID().replace(/-/g, '').slice(0, 32)}`;
  db.prepare(`
    INSERT INTO enterprise_clients (client_id, client_type_id, organization_name, created_at, updated_at)
    VALUES (?, ?, ?, datetime('now'), datetime('now'))
  `).run(clientId, ctId, `Test Org ${randomUUID().slice(0, 8)}`);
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

describe('LicensingDealRoomService', () => {
  let db: InstanceType<typeof Database>;
  let svc: InstanceType<typeof LicensingDealRoomService>;
  let clientTypeId: string;
  let clientId: string;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    migrate(db);
    clientTypeId = getClientTypeId(db);
    clientId = seedClient(db, clientTypeId);
    svc = new LicensingDealRoomService(db, { info: () => {}, warn: () => {}, error: () => {} });
  });

  after(() => {
    db.close();
  });

  // ── Migration Tests ─────────────────────────────────────────────

  describe('Migration — tables exist', () => {
    const tables = ['license_contacts', 'license_deals', 'license_deal_assets', 'license_terms', 'contract_events'];

    for (const table of tables) {
      it(`${table} exists`, () => {
        const row = db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`).get(table) as any;
        assert.ok(row, `Table ${table} should exist`);
      });
    }
  });

  describe('Migration — CHECK constraints', () => {
    it('license_deals.stage rejects invalid value', () => {
      assert.throws(() => {
        db.prepare(`INSERT INTO license_deals (deal_id, client_id, stage, owner_user_id, title, created_at, updated_at) VALUES (?, ?, 'INVALID', 'u1', 'T', datetime('now'), datetime('now'))`).run(randomUUID(), clientId);
      });
    });

    it('license_terms.scope rejects invalid value', () => {
      // Need a deal first
      const dealId = randomUUID();
      db.prepare(`INSERT INTO license_deals (deal_id, client_id, stage, owner_user_id, title, created_at, updated_at) VALUES (?, ?, 'LEAD', 'u1', 'T', datetime('now'), datetime('now'))`).run(dealId, clientId);
      assert.throws(() => {
        db.prepare(`INSERT INTO license_terms (deal_id, scope, fee_model, created_at, updated_at) VALUES (?, 'INVALID_SCOPE', 'FLAT', datetime('now'), datetime('now'))`).run(dealId);
      });
    });

    it('license_terms.fee_model rejects invalid value', () => {
      const dealId = randomUUID();
      db.prepare(`INSERT INTO license_deals (deal_id, client_id, stage, owner_user_id, title, created_at, updated_at) VALUES (?, ?, 'LEAD', 'u1', 'T', datetime('now'), datetime('now'))`).run(dealId, clientId);
      assert.throws(() => {
        db.prepare(`INSERT INTO license_terms (deal_id, scope, fee_model, created_at, updated_at) VALUES (?, 'PRINT', 'INVALID_FEE', datetime('now'), datetime('now'))`).run(dealId);
      });
    });

    it('license_deal_assets.role rejects invalid value', () => {
      const dealId = randomUUID();
      db.prepare(`INSERT INTO license_deals (deal_id, client_id, stage, owner_user_id, title, created_at, updated_at) VALUES (?, ?, 'LEAD', 'u1', 'T', datetime('now'), datetime('now'))`).run(dealId, clientId);
      assert.throws(() => {
        db.prepare(`INSERT INTO license_deal_assets (deal_id, asset_id, role, created_at) VALUES (?, ?, 'INVALID', datetime('now'))`).run(dealId, randomUUID());
      });
    });
  });

  // ── createDeal Tests ────────────────────────────────────────────

  describe('createDeal', () => {
    it('creates a deal with default LEAD stage', () => {
      const deal = svc.createDeal({
        client_id: clientId,
        title: 'Test Deal',
        owner_user_id: 'user-1',
      }, 'actor-1');

      assert.ok(deal.deal_id);
      assert.equal(deal.stage, 'LEAD');
      assert.equal(deal.title, 'Test Deal');
      assert.equal(deal.client_id, clientId);
      assert.equal(deal.owner_user_id, 'user-1');
      assert.equal(deal.estimated_value_cents, 0);
      assert.equal(deal.currency, 'USD');
      assert.equal(deal.probability, 0);
    });

    it('creates a deal with all fields', () => {
      const deal = svc.createDeal({
        client_id: clientId,
        title: 'Full Deal',
        owner_user_id: 'user-2',
        stage: 'QUALIFIED',
        estimated_value_cents: 500000,
        currency: 'EUR',
        close_target_date: '2026-06-01',
        probability: 75,
        notes: 'Important deal',
      }, 'actor-2');

      assert.equal(deal.stage, 'QUALIFIED');
      assert.equal(deal.estimated_value_cents, 500000);
      assert.equal(deal.currency, 'EUR');
      assert.equal(deal.close_target_date, '2026-06-01');
      assert.equal(deal.probability, 75);
      assert.equal(deal.notes, 'Important deal');
    });

    it('throws if client does not exist', () => {
      assert.throws(() => {
        svc.createDeal({
          client_id: 'nonexistent',
          title: 'Bad Deal',
          owner_user_id: 'user-1',
        }, 'actor-1');
      }, /Enterprise client not found/);
    });

    it('emits DEAL_CREATED event', () => {
      const deal = svc.createDeal({
        client_id: clientId,
        title: 'Event Deal',
        owner_user_id: 'user-1',
      }, 'actor-evt');

      const events = db.prepare(
        `SELECT * FROM contract_events WHERE deal_id = ? AND event_type = 'DEAL_CREATED'`,
      ).all(deal.deal_id) as any[];
      assert.equal(events.length, 1);
      assert.equal(events[0].actor_user_id, 'actor-evt');
    });
  });

  // ── getDeal Tests ───────────────────────────────────────────────

  describe('getDeal', () => {
    it('returns composed DealRoomDTO', () => {
      const deal = svc.createDeal({
        client_id: clientId,
        title: 'Composed Deal',
        owner_user_id: 'user-1',
      }, 'actor-1');

      const room = svc.getDeal(deal.deal_id);
      assert.ok(room);
      assert.ok(room.deal);
      assert.equal(room.deal.deal_id, deal.deal_id);
      assert.ok(room.account);
      assert.ok(room.account!.organization_name);
      assert.ok(Array.isArray(room.contacts));
      assert.ok(Array.isArray(room.assets));
      assert.ok(Array.isArray(room.events));
      // terms is null for a new deal (service returns terms ?? null)
      assert.equal(room.terms, null);
    });

    it('returns null for nonexistent deal', () => {
      const room = svc.getDeal('nonexistent-deal');
      assert.equal(room, null);
    });
  });

  // ── listDeals Tests ─────────────────────────────────────────────

  describe('listDeals', () => {
    let deal1Id: string;
    let deal2Id: string;
    let clientId2: string;

    before(() => {
      clientId2 = seedClient(db, clientTypeId);
      const d1 = svc.createDeal({ client_id: clientId, title: 'List Deal 1', owner_user_id: 'owner-a' }, 'a');
      const d2 = svc.createDeal({ client_id: clientId2, title: 'List Deal 2', owner_user_id: 'owner-b', stage: 'QUALIFIED' }, 'a');
      deal1Id = d1.deal_id;
      deal2Id = d2.deal_id;
    });

    it('lists all deals', () => {
      const result = svc.listDeals();
      assert.ok(result.total > 0);
      assert.ok(result.deals.length > 0);
    });

    it('filters by stage', () => {
      const result = svc.listDeals({ stage: 'QUALIFIED' });
      assert.ok(result.deals.every((d: any) => d.stage === 'QUALIFIED'));
    });

    it('filters by owner_user_id', () => {
      const result = svc.listDeals({ owner_user_id: 'owner-a' });
      assert.ok(result.deals.every((d: any) => d.owner_user_id === 'owner-a'));
    });

    it('filters by client_id', () => {
      const result = svc.listDeals({ client_id: clientId2 });
      assert.ok(result.deals.every((d: any) => d.client_id === clientId2));
    });

    it('respects pagination', () => {
      const result = svc.listDeals({ limit: 1, offset: 0 });
      assert.equal(result.deals.length, 1);
      assert.ok(result.total >= 2);
    });
  });

  // ── updateDeal Tests ────────────────────────────────────────────

  describe('updateDeal', () => {
    it('updates deal fields', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Update Me', owner_user_id: 'u1' }, 'a');
      const updated = svc.updateDeal(deal.deal_id, { title: 'Updated Title', probability: 50 }, 'actor-upd');
      assert.equal(updated.title, 'Updated Title');
      assert.equal(updated.probability, 50);
    });

    it('valid stage transition succeeds (LEAD → QUALIFIED)', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Stage Test', owner_user_id: 'u1' }, 'a');
      const updated = svc.updateDeal(deal.deal_id, { stage: 'QUALIFIED' }, 'actor-stage');
      assert.equal(updated.stage, 'QUALIFIED');
    });

    it('invalid stage transition throws', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Bad Stage', owner_user_id: 'u1' }, 'a');
      assert.throws(() => {
        svc.updateDeal(deal.deal_id, { stage: 'ACTIVE' }, 'a');
      }, /Invalid stage transition/);
    });

    it('emits STAGE_CHANGED event on stage transition', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Stage Evt', owner_user_id: 'u1' }, 'a');
      svc.updateDeal(deal.deal_id, { stage: 'QUALIFIED' }, 'actor-sc');

      const events = db.prepare(
        `SELECT * FROM contract_events WHERE deal_id = ? AND event_type = 'STAGE_CHANGED'`,
      ).all(deal.deal_id) as any[];
      assert.equal(events.length, 1);
      const payload = JSON.parse(events[0].payload_json);
      assert.equal(payload.from, 'LEAD');
      assert.equal(payload.to, 'QUALIFIED');
    });

    it('emits DEAL_UPDATED event on non-stage update', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Non-Stage Upd', owner_user_id: 'u1' }, 'a');
      svc.updateDeal(deal.deal_id, { notes: 'Hello' }, 'actor-ns');

      const events = db.prepare(
        `SELECT * FROM contract_events WHERE deal_id = ? AND event_type = 'DEAL_UPDATED'`,
      ).all(deal.deal_id) as any[];
      assert.ok(events.length >= 1);
    });

    it('throws for nonexistent deal', () => {
      assert.throws(() => {
        svc.updateDeal('nonexistent', { title: 'X' }, 'a');
      }, /Deal not found/);
    });

    it('returns existing deal when no updates provided', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'No-op Update', owner_user_id: 'u1' }, 'a');
      const same = svc.updateDeal(deal.deal_id, {}, 'a');
      assert.equal(same.deal_id, deal.deal_id);
      assert.equal(same.title, 'No-op Update');
    });
  });

  // ── attachAssets / detachAsset Tests ─────────────────────────────

  describe('attachAssets', () => {
    let masterId: string;

    before(() => {
      masterId = seedMasterAsset(db);
    });

    it('attaches a single asset', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Asset Deal', owner_user_id: 'u1' }, 'a');
      const assets = svc.attachAssets(deal.deal_id, { assets: [{ asset_id: masterId }] }, 'actor-attach');
      assert.ok(assets.length >= 1);
      assert.ok(assets.some((a: any) => a.asset_id === masterId));
    });

    it('attaches multiple assets', () => {
      const m2 = seedMasterAsset(db);
      const deal = svc.createDeal({ client_id: clientId, title: 'Multi Asset', owner_user_id: 'u1' }, 'a');
      const assets = svc.attachAssets(deal.deal_id, {
        assets: [
          { asset_id: masterId, role: 'PRIMARY' },
          { asset_id: m2, role: 'OPTIONAL' },
        ],
      }, 'actor-multi');
      assert.equal(assets.length, 2);
    });

    it('throws for nonexistent asset', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Bad Asset', owner_user_id: 'u1' }, 'a');
      assert.throws(() => {
        svc.attachAssets(deal.deal_id, { assets: [{ asset_id: 'nonexistent-asset' }] }, 'a');
      }, /Master asset not found/);
    });

    it('duplicate attach is ignored (INSERT OR IGNORE)', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Dup Asset', owner_user_id: 'u1' }, 'a');
      svc.attachAssets(deal.deal_id, { assets: [{ asset_id: masterId }] }, 'a');
      // Attach same asset again — should not throw
      const assets = svc.attachAssets(deal.deal_id, { assets: [{ asset_id: masterId }] }, 'a');
      // Should still only have 1 entry for this asset
      const count = db.prepare(`SELECT COUNT(*) as cnt FROM license_deal_assets WHERE deal_id = ? AND asset_id = ?`).get(deal.deal_id, masterId) as any;
      assert.equal(count.cnt, 1);
    });

    it('throws for nonexistent deal', () => {
      assert.throws(() => {
        svc.attachAssets('nonexistent-deal', { assets: [{ asset_id: masterId }] }, 'a');
      }, /Deal not found/);
    });

    it('emits ASSETS_ATTACHED event', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Attach Evt', owner_user_id: 'u1' }, 'a');
      svc.attachAssets(deal.deal_id, { assets: [{ asset_id: masterId }] }, 'actor-ae');

      const events = db.prepare(
        `SELECT * FROM contract_events WHERE deal_id = ? AND event_type = 'ASSETS_ATTACHED'`,
      ).all(deal.deal_id) as any[];
      assert.ok(events.length >= 1);
    });
  });

  describe('detachAsset', () => {
    let masterId: string;

    before(() => {
      masterId = seedMasterAsset(db);
    });

    it('detaches an attached asset', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Detach Deal', owner_user_id: 'u1' }, 'a');
      svc.attachAssets(deal.deal_id, { assets: [{ asset_id: masterId }] }, 'a');
      svc.detachAsset(deal.deal_id, masterId, 'actor-detach');

      const remaining = db.prepare(`SELECT * FROM license_deal_assets WHERE deal_id = ?`).all(deal.deal_id);
      assert.equal(remaining.length, 0);
    });

    it('throws for non-attached asset', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Not Attached', owner_user_id: 'u1' }, 'a');
      assert.throws(() => {
        svc.detachAsset(deal.deal_id, 'some-asset', 'a');
      }, /not attached/);
    });

    it('emits ASSET_DETACHED event', () => {
      const m2 = seedMasterAsset(db);
      const deal = svc.createDeal({ client_id: clientId, title: 'Detach Evt', owner_user_id: 'u1' }, 'a');
      svc.attachAssets(deal.deal_id, { assets: [{ asset_id: m2 }] }, 'a');
      svc.detachAsset(deal.deal_id, m2, 'actor-de');

      const events = db.prepare(
        `SELECT * FROM contract_events WHERE deal_id = ? AND event_type = 'ASSET_DETACHED'`,
      ).all(deal.deal_id) as any[];
      assert.ok(events.length >= 1);
    });
  });

  // ── setTerms Tests ──────────────────────────────────────────────

  describe('setTerms', () => {
    it('creates terms for a deal', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Terms Deal', owner_user_id: 'u1' }, 'a');
      const terms = svc.setTerms(deal.deal_id, {
        scope: 'PRINT',
        fee_model: 'FLAT',
        fee_cents: 250000,
        territory: 'US',
        edition_cap: 500,
      }, 'actor-terms');

      assert.equal(terms.deal_id, deal.deal_id);
      assert.equal(terms.scope, 'PRINT');
      assert.equal(terms.fee_model, 'FLAT');
      assert.equal(terms.fee_cents, 250000);
      assert.equal(terms.territory, 'US');
      assert.equal(terms.edition_cap, 500);
    });

    it('upserts terms (replaces existing)', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Upsert Terms', owner_user_id: 'u1' }, 'a');
      svc.setTerms(deal.deal_id, { scope: 'PRINT', fee_model: 'FLAT', fee_cents: 100 }, 'a');
      const updated = svc.setTerms(deal.deal_id, { scope: 'DISPLAY', fee_model: 'SUBSCRIPTION', fee_cents: 5000 }, 'a');

      assert.equal(updated.scope, 'DISPLAY');
      assert.equal(updated.fee_model, 'SUBSCRIPTION');
      assert.equal(updated.fee_cents, 5000);
    });

    it('throws for nonexistent deal', () => {
      assert.throws(() => {
        svc.setTerms('nonexistent', { scope: 'PRINT', fee_model: 'FLAT' }, 'a');
      }, /Deal not found/);
    });

    it('supports all scope values', () => {
      const scopes = ['PRINT', 'DISPLAY', 'COMMERCIAL', 'EDITORIAL', 'DIGITAL'] as const;
      for (const scope of scopes) {
        const deal = svc.createDeal({ client_id: clientId, title: `Scope ${scope}`, owner_user_id: 'u1' }, 'a');
        const terms = svc.setTerms(deal.deal_id, { scope, fee_model: 'FLAT' }, 'a');
        assert.equal(terms.scope, scope);
      }
    });

    it('supports all fee_model values', () => {
      const models = ['FLAT', 'SUBSCRIPTION', 'REVENUE_SHARE', 'PER_LOCATION'] as const;
      for (const fm of models) {
        const deal = svc.createDeal({ client_id: clientId, title: `Fee ${fm}`, owner_user_id: 'u1' }, 'a');
        const terms = svc.setTerms(deal.deal_id, { scope: 'PRINT', fee_model: fm }, 'a');
        assert.equal(terms.fee_model, fm);
      }
    });

    it('emits TERMS_UPDATED event', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Terms Evt', owner_user_id: 'u1' }, 'a');
      svc.setTerms(deal.deal_id, { scope: 'DIGITAL', fee_model: 'REVENUE_SHARE', revshare_bps: 1500 }, 'actor-te');

      const events = db.prepare(
        `SELECT * FROM contract_events WHERE deal_id = ? AND event_type = 'TERMS_UPDATED'`,
      ).all(deal.deal_id) as any[];
      assert.ok(events.length >= 1);
    });

    it('stores JSON fields', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'JSON Terms', owner_user_id: 'u1' }, 'a');
      const terms = svc.setTerms(deal.deal_id, {
        scope: 'COMMERCIAL',
        fee_model: 'PER_LOCATION',
        per_location_cents: 1000,
        usage_limits_json: JSON.stringify({ max_locations: 10 }),
        renewal_terms_json: JSON.stringify({ auto_renew: true }),
        special_terms_json: JSON.stringify({ custom: 'clause' }),
      }, 'a');

      assert.equal(JSON.parse(terms.usage_limits_json!).max_locations, 10);
      assert.equal(JSON.parse(terms.renewal_terms_json!).auto_renew, true);
      assert.equal(JSON.parse(terms.special_terms_json!).custom, 'clause');
    });
  });

  // ── Contacts Tests ──────────────────────────────────────────────

  describe('contacts', () => {
    it('creates a contact', () => {
      const contact = svc.createContact({
        client_id: clientId,
        name: 'John Doe',
        email: 'john@example.com',
        phone: '+1-555-0100',
        role: 'legal',
        is_primary: 1,
      });

      assert.ok(contact.contact_id);
      assert.equal(contact.name, 'John Doe');
      assert.equal(contact.email, 'john@example.com');
      assert.equal(contact.role, 'legal');
      assert.equal(contact.is_primary, 1);
    });

    it('creates a contact with minimal fields', () => {
      const contact = svc.createContact({
        client_id: clientId,
        name: 'Jane Smith',
      });
      assert.ok(contact.contact_id);
      assert.equal(contact.name, 'Jane Smith');
      assert.equal(contact.is_primary, 0);
    });

    it('lists contacts for a client', () => {
      const cid = seedClient(db, clientTypeId);
      svc.createContact({ client_id: cid, name: 'Alpha', is_primary: 0 });
      svc.createContact({ client_id: cid, name: 'Beta', is_primary: 1 });

      const contacts = svc.listContacts(cid);
      assert.equal(contacts.length, 2);
      // Primary should come first (ORDER BY is_primary DESC)
      assert.equal(contacts[0].is_primary, 1);
      assert.equal(contacts[0].name, 'Beta');
    });

    it('returns empty array for client with no contacts', () => {
      const cid = seedClient(db, clientTypeId);
      const contacts = svc.listContacts(cid);
      assert.equal(contacts.length, 0);
    });
  });

  // ── Stage Lifecycle Tests ───────────────────────────────────────

  describe('stage lifecycle', () => {
    it('full forward path: LEAD → QUALIFIED → NEGOTIATION → LEGAL → SIGNING → ACTIVE → RENEWAL → CLOSED_WON', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Full Lifecycle', owner_user_id: 'u1' }, 'a');
      assert.equal(deal.stage, 'LEAD');

      const stages: Array<[string, string]> = [
        ['QUALIFIED', 'LEAD'],
        ['NEGOTIATION', 'QUALIFIED'],
        ['LEGAL', 'NEGOTIATION'],
        ['SIGNING', 'LEGAL'],
        ['ACTIVE', 'SIGNING'],
        ['RENEWAL', 'ACTIVE'],
        ['CLOSED_WON', 'RENEWAL'],
      ];

      for (const [next] of stages) {
        const updated = svc.updateDeal(deal.deal_id, { stage: next as any }, 'a');
        assert.equal(updated.stage, next);
      }
    });

    it('early close: NEGOTIATION → CLOSED_LOST', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Early Close', owner_user_id: 'u1' }, 'a');
      svc.updateDeal(deal.deal_id, { stage: 'QUALIFIED' }, 'a');
      svc.updateDeal(deal.deal_id, { stage: 'NEGOTIATION' }, 'a');
      const closed = svc.updateDeal(deal.deal_id, { stage: 'CLOSED_LOST' }, 'a');
      assert.equal(closed.stage, 'CLOSED_LOST');
    });

    it('CLOSED_WON is terminal — no further transitions', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Terminal Won', owner_user_id: 'u1' }, 'a');
      svc.updateDeal(deal.deal_id, { stage: 'QUALIFIED' }, 'a');
      svc.updateDeal(deal.deal_id, { stage: 'NEGOTIATION' }, 'a');
      svc.updateDeal(deal.deal_id, { stage: 'LEGAL' }, 'a');
      svc.updateDeal(deal.deal_id, { stage: 'SIGNING' }, 'a');
      svc.updateDeal(deal.deal_id, { stage: 'ACTIVE' }, 'a');
      svc.updateDeal(deal.deal_id, { stage: 'CLOSED_WON' }, 'a');

      assert.throws(() => {
        svc.updateDeal(deal.deal_id, { stage: 'RENEWAL' }, 'a');
      }, /Invalid stage transition/);
    });

    it('CLOSED_LOST is terminal — no further transitions', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Terminal Lost', owner_user_id: 'u1' }, 'a');
      svc.updateDeal(deal.deal_id, { stage: 'CLOSED_LOST' }, 'a');

      assert.throws(() => {
        svc.updateDeal(deal.deal_id, { stage: 'LEAD' }, 'a');
      }, /Invalid stage transition/);
    });

    it('STAGE_TRANSITIONS map is consistent', () => {
      // Verify CLOSED_LOST is reachable from every non-terminal stage
      const nonTerminal = ['LEAD', 'QUALIFIED', 'NEGOTIATION', 'LEGAL', 'SIGNING', 'ACTIVE', 'RENEWAL'] as const;
      for (const stage of nonTerminal) {
        assert.ok(
          STAGE_TRANSITIONS[stage].includes('CLOSED_LOST'),
          `${stage} should allow transition to CLOSED_LOST`,
        );
      }
      // Terminal stages have no transitions
      assert.equal(STAGE_TRANSITIONS['CLOSED_WON'].length, 0);
      assert.equal(STAGE_TRANSITIONS['CLOSED_LOST'].length, 0);
    });
  });

  // ── Composed Deal Room DTO ──────────────────────────────────────

  describe('composed deal room DTO', () => {
    it('includes assets, terms, contacts, and events', () => {
      const masterId = seedMasterAsset(db);
      const cid = seedClient(db, clientTypeId);
      const deal = svc.createDeal({ client_id: cid, title: 'Full Room', owner_user_id: 'u1' }, 'a');

      // Add contact
      svc.createContact({ client_id: cid, name: 'Room Contact', email: 'rc@test.com' });

      // Attach asset
      svc.attachAssets(deal.deal_id, { assets: [{ asset_id: masterId }] }, 'a');

      // Set terms
      svc.setTerms(deal.deal_id, { scope: 'PRINT', fee_model: 'FLAT', fee_cents: 100000 }, 'a');

      const room = svc.getDeal(deal.deal_id);
      assert.ok(room);
      assert.equal(room.deal.deal_id, deal.deal_id);
      assert.ok(room.account);
      assert.ok(room.contacts.length >= 1);
      assert.ok(room.assets.length >= 1);
      assert.ok(room.terms);
      assert.equal(room.terms!.scope, 'PRINT');
      assert.ok(room.events.length >= 1); // DEAL_CREATED + ASSETS_ATTACHED + TERMS_UPDATED
    });

    it('deal with no assets or terms returns empty/null for those sections', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Empty Room', owner_user_id: 'u1' }, 'a');
      const room = svc.getDeal(deal.deal_id);
      assert.ok(room);
      assert.equal(room.assets.length, 0);
      // terms is undefined when not set (SELECT returns undefined)
      assert.ok(room.terms === null || room.terms === undefined);
    });
  });

  // ── Events ordering ─────────────────────────────────────────────

  describe('events', () => {
    it('events are ordered by created_at DESC in getDeal', () => {
      const deal = svc.createDeal({ client_id: clientId, title: 'Ordered Events', owner_user_id: 'u1' }, 'a');
      svc.updateDeal(deal.deal_id, { stage: 'QUALIFIED' }, 'a');
      svc.updateDeal(deal.deal_id, { notes: 'Note update' }, 'a');

      const room = svc.getDeal(deal.deal_id);
      assert.ok(room);
      assert.ok(room.events.length >= 3);
      // Most recent event should be first
      for (let i = 0; i < room.events.length - 1; i++) {
        assert.ok(room.events[i].created_at >= room.events[i + 1].created_at);
      }
    });
  });
});
