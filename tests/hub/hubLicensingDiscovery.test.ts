import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubLicensingDiscoveryService } from '../../dist-app/src/services/hubLicensingDiscoveryService.js';

describe('HubLicensingDiscoveryService', () => {
  let db: any;
  let service: HubLicensingDiscoveryService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (person_id TEXT PRIMARY KEY, identity_type TEXT NOT NULL DEFAULT 'artist', full_name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS master_assets (master_id TEXT PRIMARY KEY, title TEXT NOT NULL, creator_person_id TEXT NOT NULL, era_id TEXT NOT NULL DEFAULT 'modern', state TEXT NOT NULL DEFAULT 'captured', lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation', fingerprint_hash TEXT NOT NULL DEFAULT 'hash', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS licensing_organizations (organization_id TEXT PRIMARY KEY, organization_name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS licensing_rights (right_id TEXT PRIMARY KEY, master_id TEXT, organization_id TEXT, right_type TEXT NOT NULL DEFAULT 'reproduction', territory TEXT DEFAULT 'worldwide', base_fee_usd REAL DEFAULT 0, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS licensing_deals (deal_id TEXT PRIMARY KEY, title TEXT, organization_id TEXT, stage TEXT NOT NULL DEFAULT 'inquiry', deal_value_usd REAL, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
    `);
    service = new HubLicensingDiscoveryService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM licensing_deals');
    db.exec('DELETE FROM licensing_rights');
    db.exec('DELETE FROM licensing_organizations');
    db.exec('DELETE FROM master_assets');
    db.exec('DELETE FROM people');
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'artist', 'Alice', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Sunset', 'p1', 'h1');
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m2', 'Dawn', 'p1', 'h2');
    db.prepare('INSERT INTO licensing_organizations (organization_id, organization_name) VALUES (?, ?)').run('org1', 'Museum Corp');
    db.prepare('INSERT INTO licensing_rights (right_id, master_id, organization_id, right_type, territory, base_fee_usd, status) VALUES (?, ?, ?, ?, ?, ?, ?)').run('r1', 'm1', 'org1', 'reproduction', 'worldwide', 500, 'active');
    db.prepare('INSERT INTO licensing_rights (right_id, master_id, organization_id, right_type, territory, base_fee_usd, status) VALUES (?, ?, ?, ?, ?, ?, ?)').run('r2', 'm2', 'org1', 'exhibition', 'north_america', 1000, 'active');
    db.prepare('INSERT INTO licensing_rights (right_id, master_id, right_type, base_fee_usd, status) VALUES (?, ?, ?, ?, ?)').run('r3', 'm1', 'digital', 200, 'expired');
  });

  it('discovers active licensing rights with pagination', () => {
    const result = service.discoverRights();
    assert.equal(result.rights.length, 2);
    assert.equal(result.total, 2);
    const titles = result.rights.map((r: any) => r.asset_title).sort();
    assert.deepEqual(titles, ['Dawn', 'Sunset']);
    assert.equal(result.rights[0].artist_name, 'Alice');
  });

  it('filters by right_type', () => {
    const result = service.discoverRights({ rightType: 'exhibition' });
    assert.equal(result.rights.length, 1);
    assert.equal(result.rights[0].right_type, 'exhibition');
  });

  it('filters by price range', () => {
    const result = service.discoverRights({ minPrice: 400, maxPrice: 600 });
    assert.equal(result.rights.length, 1);
    assert.equal(result.rights[0].base_fee_usd, 500);
  });

  it('filters by territory', () => {
    const result = service.discoverRights({ territory: 'north_america' });
    assert.equal(result.rights.length, 1);
  });

  it('gets right detail', () => {
    const detail = service.getRightDetail('r1');
    assert.ok(detail);
    assert.equal(detail.asset_title, 'Sunset');
    assert.equal(detail.organization_name, 'Museum Corp');

    const notFound = service.getRightDetail('nonexistent');
    assert.equal(notFound, null);
  });

  it('returns licensing stats', () => {
    const stats = service.getLicensingStats();
    assert.equal(stats.total_rights, 3);
    assert.equal(stats.active_rights, 2);
    assert.equal(stats.assets_with_rights, 2);
  });

  it('returns recent deals', () => {
    db.prepare('INSERT INTO licensing_deals (deal_id, title, organization_id, stage, deal_value_usd) VALUES (?, ?, ?, ?, ?)').run('d1', 'Museum License', 'org1', 'active', 5000);
    const deals = service.getRecentDeals(10);
    assert.equal(deals.length, 1);
    assert.equal(deals[0].buyer_name, 'Museum Corp');
  });

  it('returns active deals summary', () => {
    db.prepare('INSERT INTO licensing_deals (deal_id, title, stage) VALUES (?, ?, ?)').run('d1', 'Deal 1', 'inquiry');
    db.prepare('INSERT INTO licensing_deals (deal_id, title, stage) VALUES (?, ?, ?)').run('d2', 'Deal 2', 'negotiation');
    db.prepare('INSERT INTO licensing_deals (deal_id, title, stage) VALUES (?, ?, ?)').run('d3', 'Deal 3', 'closed_won');
    const summary = service.getActiveDealsSummary();
    assert.equal(summary.total_deals, 3);
    assert.equal(summary.early_stage, 1);
    assert.equal(summary.mid_stage, 1);
    assert.equal(summary.closed_won, 1);
  });
});
