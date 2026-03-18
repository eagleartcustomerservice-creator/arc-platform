import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubAssetIntelligenceService } from '../../dist-app/src/services/hubAssetIntelligenceService.js';

describe('HubAssetIntelligenceService', () => {
  let db: any;
  let service: HubAssetIntelligenceService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (
        person_id TEXT PRIMARY KEY,
        identity_type TEXT NOT NULL DEFAULT 'artist',
        full_name TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS master_assets (
        master_id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        creator_person_id TEXT NOT NULL,
        era_id TEXT NOT NULL DEFAULT 'modern',
        state TEXT NOT NULL DEFAULT 'captured',
        lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation',
        fingerprint_hash TEXT NOT NULL DEFAULT 'hash',
        quality_score REAL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS tokens (
        token_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        edition_type TEXT DEFAULT 'open',
        edition_number INTEGER,
        price_usd REAL,
        status TEXT DEFAULT 'minted',
        owner_person_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS domain_events (
        event_id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        event_version TEXT NOT NULL DEFAULT '1.0',
        occurred_at TEXT NOT NULL,
        aggregate_type TEXT NOT NULL,
        aggregate_id TEXT NOT NULL,
        actor_id TEXT,
        actor_type TEXT DEFAULT 'person',
        event_data TEXT NOT NULL DEFAULT '{}',
        partition_key TEXT NOT NULL,
        correlation_id TEXT,
        causation_id TEXT,
        metadata TEXT
      );
      CREATE TABLE IF NOT EXISTS quality_score_history (
        score_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        quality_score REAL NOT NULL,
        sharpness REAL,
        glare_severity REAL,
        dynamic_range REAL,
        calibration_delta_e REAL,
        calculated_at TEXT NOT NULL,
        calculated_by TEXT NOT NULL DEFAULT 'system'
      );
      CREATE TABLE IF NOT EXISTS exhibition_loans (
        loan_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        borrower_institution TEXT,
        exhibition_name TEXT,
        loan_status TEXT DEFAULT 'pending_approval',
        exhibition_start_date TEXT,
        exhibition_end_date TEXT,
        exhibition_fee_usd REAL,
        requested_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS fraud_detection_scans (
        scan_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        scan_type TEXT DEFAULT 'full',
        risk_score REAL DEFAULT 0,
        confidence REAL DEFAULT 0,
        status TEXT DEFAULT 'completed',
        scanned_at TEXT NOT NULL DEFAULT (datetime('now')),
        completed_at TEXT
      );
    `);
    service = new HubAssetIntelligenceService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM fraud_detection_scans');
    db.exec('DELETE FROM exhibition_loans');
    db.exec('DELETE FROM quality_score_history');
    db.exec('DELETE FROM domain_events');
    db.exec('DELETE FROM tokens');
    db.exec('DELETE FROM master_assets');
    db.exec('DELETE FROM people');
  });

  it('returns null for non-existent asset', () => {
    const result = service.getAssetProfile('nonexistent');
    assert.equal(result, null);
  });

  it('returns full asset profile', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Jane', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, state, fingerprint_hash) VALUES (?, ?, ?, ?, ?)').run('m1', 'Masterpiece', 'a1', 'mastered', 'h1');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, status) VALUES (?, ?, ?, ?, ?)').run('t1', 'm1', 'limited', 500, 'minted');
    const result = service.getAssetProfile('m1');
    assert.ok(result);
    assert.equal(result.title, 'Masterpiece');
    assert.equal(result.creator_name, 'Jane');
    assert.equal(result.edition_count, 1);
  });

  it('returns quality score history', () => {
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art', 'a1', 'h1');
    db.prepare('INSERT INTO quality_score_history (score_id, master_id, quality_score, sharpness, calculated_at, calculated_by) VALUES (?, ?, ?, ?, ?, ?)').run('qs1', 'm1', 0.85, 0.9, new Date(Date.now() - 86400000).toISOString(), 'system');
    db.prepare('INSERT INTO quality_score_history (score_id, master_id, quality_score, sharpness, calculated_at, calculated_by) VALUES (?, ?, ?, ?, ?, ?)').run('qs2', 'm1', 0.92, 0.95, new Date().toISOString(), 'system');
    const history = service.getQualityHistory('m1');
    assert.equal(history.length, 2);
    assert.equal(history[1].quality_score, 0.92);
  });

  it('returns exhibition history', () => {
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art', 'a1', 'h1');
    db.prepare('INSERT INTO exhibition_loans (loan_id, master_id, borrower_institution, exhibition_name, loan_status) VALUES (?, ?, ?, ?, ?)').run('ex1', 'm1', 'MoMA', 'Great Show', 'on_display');
    const exh = service.getExhibitionHistory('m1');
    assert.equal(exh.length, 1);
    assert.equal(exh[0].borrower_institution, 'MoMA');
  });

  it('returns provenance events', () => {
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art', 'a1', 'h1');
    const now = new Date().toISOString();
    db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run('ev1', 'asset.captured', now, 'asset', 'm1', '{}', now.slice(0, 10));
    db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run('ev2', 'asset.mastered', now, 'asset', 'm1', '{}', now.slice(0, 10));
    const prov = service.getProvenance('m1');
    assert.equal(prov.length, 2);
  });

  it('returns fraud scan results', () => {
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art', 'a1', 'h1');
    db.prepare('INSERT INTO fraud_detection_scans (scan_id, master_id, scan_type, risk_score, confidence, status) VALUES (?, ?, ?, ?, ?, ?)').run('fs1', 'm1', 'full', 0.05, 0.98, 'completed');
    const auth = service.getAuthenticityStatus('m1');
    assert.ok(auth);
    assert.equal(auth.risk_score, 0.05);
    assert.equal(auth.confidence, 0.98);
  });
});
