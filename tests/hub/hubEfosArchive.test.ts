import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubEfosArchiveService } from '../../dist-app/src/services/hubEfosArchiveService.js';

describe('HubEfosArchiveService', () => {
  let db: any;
  let service: HubEfosArchiveService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (person_id TEXT PRIMARY KEY, identity_type TEXT NOT NULL DEFAULT 'artist', full_name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS master_assets (master_id TEXT PRIMARY KEY, title TEXT NOT NULL, creator_person_id TEXT NOT NULL, era_id TEXT NOT NULL DEFAULT 'modern', state TEXT NOT NULL DEFAULT 'captured', lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation', fingerprint_hash TEXT NOT NULL DEFAULT 'hash', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS efos_jobs (job_id TEXT PRIMARY KEY, master_id TEXT, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT (datetime('now')), completed_at TEXT);
      CREATE TABLE IF NOT EXISTS efos_print_manifests (manifest_id TEXT PRIMARY KEY, job_id TEXT, master_id TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS anchor_jobs (anchor_job_id TEXT PRIMARY KEY, master_id TEXT, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS anchor_attestations (attestation_id TEXT PRIMARY KEY, anchor_job_id TEXT NOT NULL, chain_name TEXT, tx_hash TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS efos_incidents (incident_id TEXT PRIMARY KEY, severity TEXT NOT NULL DEFAULT 'warning', description TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    `);
    service = new HubEfosArchiveService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    for (const t of ['efos_incidents','anchor_attestations','anchor_jobs','efos_print_manifests','efos_jobs','master_assets','people']) {
      db.exec(`DELETE FROM ${t}`);
    }
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'artist', 'Alice', new Date().toISOString());
    db.prepare("INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash, lifecycle_phase) VALUES (?, ?, ?, ?, 'archived')").run('m1', 'Archived Sunset', 'p1', 'h1');
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m2', 'Active Dawn', 'p1', 'h2');
  });

  it('lists archived assets only', () => {
    const result = service.getArchivedAssets();
    assert.equal(result.items.length, 1);
    assert.equal(result.total, 1);
    assert.equal((result.items[0] as any).title, 'Archived Sunset');
  });

  it('paginates archived assets', () => {
    const result = service.getArchivedAssets(1, 0);
    assert.equal(result.items.length, 1);
    const result2 = service.getArchivedAssets(1, 1);
    assert.equal(result2.items.length, 0);
  });

  it('lists recent print jobs', () => {
    db.prepare("INSERT INTO efos_jobs (job_id, master_id, status) VALUES (?, ?, ?)").run('j1', 'm1', 'completed');
    db.prepare("INSERT INTO efos_jobs (job_id, master_id, status) VALUES (?, ?, ?)").run('j2', 'm2', 'pending');
    const jobs = service.getRecentPrintJobs(10);
    assert.equal(jobs.length, 2);
  });

  it('gets print job detail', () => {
    db.prepare("INSERT INTO efos_jobs (job_id, master_id, status) VALUES (?, ?, ?)").run('j1', 'm1', 'completed');
    db.prepare('INSERT INTO efos_print_manifests (manifest_id, job_id, master_id) VALUES (?, ?, ?)').run('mf1', 'j1', 'm1');
    const detail = service.getPrintJobDetail('j1');
    assert.ok(detail);
    assert.ok(detail.manifest);
    assert.equal((detail.job as any).asset_title, 'Archived Sunset');

    assert.equal(service.getPrintJobDetail('nonexistent'), null);
  });

  it('gets manifests for asset', () => {
    db.prepare("INSERT INTO efos_jobs (job_id, master_id, status) VALUES (?, ?, ?)").run('j1', 'm1', 'completed');
    db.prepare('INSERT INTO efos_print_manifests (manifest_id, job_id, master_id) VALUES (?, ?, ?)').run('mf1', 'j1', 'm1');
    db.prepare('INSERT INTO efos_print_manifests (manifest_id, job_id, master_id) VALUES (?, ?, ?)').run('mf2', 'j1', 'm1');
    const manifests = service.getManifests('m1');
    assert.equal(manifests.length, 2);
  });

  it('returns archive stats', () => {
    db.prepare("INSERT INTO efos_jobs (job_id, master_id, status) VALUES (?, ?, ?)").run('j1', 'm1', 'completed');
    db.prepare('INSERT INTO efos_print_manifests (manifest_id, job_id, master_id) VALUES (?, ?, ?)').run('mf1', 'j1', 'm1');
    db.prepare('INSERT INTO anchor_jobs (anchor_job_id, master_id) VALUES (?, ?)').run('aj1', 'm1');
    db.prepare('INSERT INTO anchor_attestations (attestation_id, anchor_job_id, chain_name) VALUES (?, ?, ?)').run('att1', 'aj1', 'ethereum');
    const stats = service.getArchiveStats();
    assert.equal(stats.archived_assets, 1);
    assert.equal(stats.total_print_jobs, 1);
    assert.equal(stats.completed_print_jobs, 1);
    assert.equal(stats.total_manifests, 1);
    assert.equal(stats.blockchain_attestations, 1);
  });

  it('gets attestations for asset', () => {
    db.prepare('INSERT INTO anchor_jobs (anchor_job_id, master_id) VALUES (?, ?)').run('aj1', 'm1');
    db.prepare('INSERT INTO anchor_attestations (attestation_id, anchor_job_id, chain_name, tx_hash) VALUES (?, ?, ?, ?)').run('att1', 'aj1', 'ethereum', '0xabc123');
    const attestations = service.getAttestations('m1');
    assert.equal(attestations.length, 1);
    assert.equal((attestations[0] as any).chain_name, 'ethereum');
  });

  it('gets recent incidents', () => {
    db.prepare("INSERT INTO efos_incidents (incident_id, severity, description) VALUES (?, ?, ?)").run('inc1', 'warning', 'Color drift detected');
    const incidents = service.getRecentIncidents(10);
    assert.equal(incidents.length, 1);
  });
});
