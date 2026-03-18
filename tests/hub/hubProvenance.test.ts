import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubProvenanceService } from '../../dist-app/src/services/hubProvenanceService.js';

describe('HubProvenanceService', () => {
  let db: any;
  let service: HubProvenanceService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (person_id TEXT PRIMARY KEY, identity_type TEXT NOT NULL DEFAULT 'artist', full_name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS master_assets (master_id TEXT PRIMARY KEY, title TEXT NOT NULL, creator_person_id TEXT NOT NULL, era_id TEXT NOT NULL DEFAULT 'modern', state TEXT NOT NULL DEFAULT 'captured', lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation', fingerprint_hash TEXT NOT NULL DEFAULT 'hash', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS provenance_edges (edge_id TEXT PRIMARY KEY, source_master_id TEXT NOT NULL, destination_master_id TEXT NOT NULL, edge_type TEXT NOT NULL CHECK(edge_type IN ('derivative_of','edition_of','restoration_of','scan_of','reprint_of','license_deliverable_of')), created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS passport_disputes (dispute_id TEXT PRIMARY KEY, master_id TEXT NOT NULL, reporter_person_id TEXT NOT NULL, dispute_type TEXT NOT NULL DEFAULT 'authenticity', status TEXT NOT NULL DEFAULT 'open', reason TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS dispute_evidence (evidence_id TEXT PRIMARY KEY, dispute_id TEXT NOT NULL, evidence_type TEXT NOT NULL DEFAULT 'doc', file_url TEXT, evidence_hash TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS cortex_poq_certificates (certificate_id TEXT PRIMARY KEY, master_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS hub_provenance_reports (report_id TEXT PRIMARY KEY, master_id TEXT NOT NULL, requested_by TEXT NOT NULL, report_type TEXT NOT NULL CHECK(report_type IN ('lineage','chain_of_custody','authenticity','full')), status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','generating','complete','failed')), summary_json TEXT, edge_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), completed_at TEXT);
      CREATE TABLE IF NOT EXISTS hub_provenance_bookmarks (bookmark_id TEXT PRIMARY KEY, person_id TEXT NOT NULL, master_id TEXT NOT NULL, label TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(person_id, master_id));
    `);
    service = new HubProvenanceService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    for (const t of ['hub_provenance_bookmarks','hub_provenance_reports','cortex_poq_certificates','dispute_evidence','passport_disputes','provenance_edges','master_assets','people']) {
      db.exec(`DELETE FROM ${t}`);
    }
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'artist', 'Alice', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Sunset', 'p1', 'hash1');
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m2', 'Derivative', 'p1', 'hash2');
  });

  it('returns lineage with ancestors and descendants', () => {
    db.prepare('INSERT INTO provenance_edges (edge_id, source_master_id, destination_master_id, edge_type) VALUES (?, ?, ?, ?)').run('e1', 'm1', 'm2', 'derivative_of');
    const lineage = service.getLineage('m1');
    assert.ok(lineage);
    assert.equal(lineage.descendants.length, 1);
    assert.equal((lineage.asset as any).title, 'Sunset');

    const lineage2 = service.getLineage('m2');
    assert.ok(lineage2);
    assert.equal(lineage2.ancestors.length, 1);
  });

  it('returns null for nonexistent asset', () => {
    assert.equal(service.getLineage('nonexistent'), null);
  });

  it('gets disputes for asset', () => {
    db.prepare('INSERT INTO passport_disputes (dispute_id, master_id, reporter_person_id, dispute_type) VALUES (?, ?, ?, ?)').run('d1', 'm1', 'p1', 'authenticity');
    const disputes = service.getDisputes('m1');
    assert.equal(disputes.length, 1);
    assert.equal((disputes[0] as any).reporter_name, 'Alice');
  });

  it('gets dispute detail with evidence', () => {
    db.prepare('INSERT INTO passport_disputes (dispute_id, master_id, reporter_person_id) VALUES (?, ?, ?)').run('d1', 'm1', 'p1');
    db.prepare('INSERT INTO dispute_evidence (evidence_id, dispute_id, evidence_type) VALUES (?, ?, ?)').run('ev1', 'd1', 'photo');
    const detail = service.getDisputeDetail('d1');
    assert.ok(detail);
    assert.equal(detail.evidence.length, 1);

    assert.equal(service.getDisputeDetail('nonexistent'), null);
  });

  it('generates a provenance report', () => {
    db.prepare('INSERT INTO provenance_edges (edge_id, source_master_id, destination_master_id, edge_type) VALUES (?, ?, ?, ?)').run('e1', 'm1', 'm2', 'derivative_of');
    db.prepare('INSERT INTO cortex_poq_certificates (certificate_id, master_id, status) VALUES (?, ?, ?)').run('c1', 'm1', 'active');
    const report = service.generateReport('m1', 'p1', 'full') as any;
    assert.ok(report);
    assert.equal(report.status, 'complete');
    assert.equal(report.edge_count, 1);
    const summary = JSON.parse(report.summary_json);
    assert.equal(summary.certificate_count, 1);
  });

  it('returns null for report on nonexistent asset', () => {
    assert.equal(service.generateReport('nonexistent', 'p1', 'full'), null);
  });

  it('lists reports for asset', () => {
    service.generateReport('m1', 'p1', 'lineage');
    service.generateReport('m1', 'p1', 'full');
    const reports = service.listReports('m1');
    assert.equal(reports.length, 2);
  });

  it('toggles bookmarks', () => {
    const add = service.toggleBookmark('p1', 'm1', 'Favorite');
    assert.equal(add.bookmarked, true);

    const bookmarks = service.getBookmarks('p1');
    assert.equal(bookmarks.length, 1);
    assert.equal((bookmarks[0] as any).asset_title, 'Sunset');

    const remove = service.toggleBookmark('p1', 'm1');
    assert.equal(remove.bookmarked, false);

    assert.equal(service.getBookmarks('p1').length, 0);
  });

  it('returns provenance stats', () => {
    db.prepare('INSERT INTO provenance_edges (edge_id, source_master_id, destination_master_id, edge_type) VALUES (?, ?, ?, ?)').run('e1', 'm1', 'm2', 'derivative_of');
    db.prepare('INSERT INTO passport_disputes (dispute_id, master_id, reporter_person_id, status) VALUES (?, ?, ?, ?)').run('d1', 'm1', 'p1', 'open');
    db.prepare('INSERT INTO cortex_poq_certificates (certificate_id, master_id, status) VALUES (?, ?, ?)').run('c1', 'm1', 'active');
    const stats = service.getProvenanceStats();
    assert.equal(stats.total_edges, 1);
    assert.equal(stats.total_disputes, 1);
    assert.equal(stats.open_disputes, 1);
    assert.equal(stats.active_certificates, 1);
  });
});
