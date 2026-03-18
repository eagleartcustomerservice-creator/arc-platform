import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubReputationService } from '../../dist-app/src/services/hubReputationService.js';

describe('HubReputationService', () => {
  let db: any;
  let service: HubReputationService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (person_id TEXT PRIMARY KEY, identity_type TEXT NOT NULL DEFAULT 'artist', full_name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS master_assets (master_id TEXT PRIMARY KEY, title TEXT NOT NULL, creator_person_id TEXT NOT NULL, era_id TEXT NOT NULL DEFAULT 'modern', state TEXT NOT NULL DEFAULT 'captured', lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation', fingerprint_hash TEXT NOT NULL DEFAULT 'hash', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS tokens (token_id TEXT PRIMARY KEY, master_id TEXT NOT NULL, edition_type TEXT DEFAULT 'open', edition_number INTEGER, price_usd REAL, status TEXT DEFAULT 'minted', owner_person_id TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS financial_transactions (transaction_id TEXT PRIMARY KEY, transaction_type TEXT NOT NULL DEFAULT 'sale', related_order_id TEXT, from_person_id TEXT, to_person_id TEXT, amount_usd REAL NOT NULL, status TEXT DEFAULT 'completed', created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS quality_score_history (score_id TEXT PRIMARY KEY, master_id TEXT NOT NULL, overall_score REAL NOT NULL, calculated_by TEXT NOT NULL DEFAULT 'system', created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS exhibition_loans (loan_id TEXT PRIMARY KEY, master_id TEXT NOT NULL, borrower_institution TEXT, exhibition_name TEXT, status TEXT DEFAULT 'active', start_date TEXT, end_date TEXT, daily_fee_usd REAL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS fraud_detection_scans (scan_id TEXT PRIMARY KEY, master_id TEXT NOT NULL, scan_type TEXT DEFAULT 'full', risk_score REAL DEFAULT 0, confidence REAL DEFAULT 1, status TEXT DEFAULT 'clean', scanned_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS forum_threads (thread_id TEXT PRIMARY KEY, category TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, author_person_id TEXT NOT NULL, is_question INTEGER NOT NULL DEFAULT 0, entity_type TEXT, entity_id TEXT, vote_count INTEGER NOT NULL DEFAULT 0, reply_count INTEGER NOT NULL DEFAULT 0, accepted_reply_id TEXT, pinned INTEGER NOT NULL DEFAULT 0, locked INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS forum_replies (reply_id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, parent_reply_id TEXT, author_person_id TEXT NOT NULL, body TEXT NOT NULL, is_accepted_answer INTEGER NOT NULL DEFAULT 0, vote_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS forum_votes (vote_id TEXT PRIMARY KEY, thread_id TEXT, reply_id TEXT, person_id TEXT NOT NULL, value INTEGER NOT NULL CHECK(value IN (-1, 1)), created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(thread_id, reply_id, person_id));
      CREATE TABLE IF NOT EXISTS workspace_members (workspace_id TEXT NOT NULL, person_id TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'viewer', joined_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (workspace_id, person_id));
      CREATE TABLE IF NOT EXISTS reputation_scores (person_id TEXT PRIMARY KEY, creator_score REAL NOT NULL DEFAULT 0, collector_score REAL NOT NULL DEFAULT 0, community_score REAL NOT NULL DEFAULT 0, exchange_score REAL NOT NULL DEFAULT 0, licensing_score REAL NOT NULL DEFAULT 0, overall_score REAL NOT NULL DEFAULT 0, computed_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS reputation_history (history_id TEXT PRIMARY KEY, person_id TEXT NOT NULL, dimension TEXT NOT NULL CHECK(dimension IN ('creator','collector','community','exchange','licensing')), delta REAL NOT NULL, reason TEXT NOT NULL, source_type TEXT, source_id TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    `);
    service = new HubReputationService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    for (const t of ['reputation_history','reputation_scores','workspace_members','forum_votes','forum_replies','forum_threads','fraud_detection_scans','exhibition_loans','quality_score_history','financial_transactions','tokens','master_assets','people']) {
      db.exec(`DELETE FROM ${t}`);
    }
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'artist', 'Alice', new Date().toISOString());
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p2', 'collector', 'Bob', new Date().toISOString());
  });

  it('returns zero score for user with no activity', () => {
    const score = service.computeScore('p1');
    assert.equal(score.person_id, 'p1');
    assert.equal(score.creator_score, 0);
    assert.equal(score.collector_score, 0);
    assert.equal(score.community_score, 0);
    assert.equal(score.overall_score, 0);
    assert.equal(score.full_name, 'Alice');
  });

  it('computes creator dimension from quality + assets + exhibitions', () => {
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, state, fingerprint_hash) VALUES (?, ?, ?, ?, ?)').run('m1', 'Art1', 'p1', 'mastered', 'h1');
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, state, fingerprint_hash) VALUES (?, ?, ?, ?, ?)').run('m2', 'Art2', 'p1', 'activated', 'h2');
    db.prepare('INSERT INTO quality_score_history (score_id, master_id, overall_score, calculated_by) VALUES (?, ?, ?, ?)').run('qs1', 'm1', 80, 'system');
    db.prepare('INSERT INTO quality_score_history (score_id, master_id, overall_score, calculated_by) VALUES (?, ?, ?, ?)').run('qs2', 'm2', 90, 'system');
    db.prepare('INSERT INTO exhibition_loans (loan_id, master_id) VALUES (?, ?)').run('ex1', 'm1');
    db.prepare('INSERT INTO fraud_detection_scans (scan_id, master_id, status) VALUES (?, ?, ?)').run('fs1', 'm1', 'clean');

    const score = service.computeScore('p1');
    assert.ok(score.creator_score > 50);
  });

  it('computes collector dimension from transactions + tokens', () => {
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art', 'p1', 'h1');
    db.prepare('INSERT INTO tokens (token_id, master_id, owner_person_id, status) VALUES (?, ?, ?, ?)').run('t1', 'm1', 'p2', 'minted');
    db.prepare('INSERT INTO tokens (token_id, master_id, owner_person_id, status) VALUES (?, ?, ?, ?)').run('t2', 'm1', 'p2', 'minted');
    db.prepare('INSERT INTO financial_transactions (transaction_id, from_person_id, to_person_id, amount_usd, status) VALUES (?, ?, ?, ?, ?)').run('ft1', 'p2', 'p1', 1000, 'completed');

    const score = service.computeScore('p2');
    assert.ok(score.collector_score > 0);
  });

  it('computes community dimension from forum activity', () => {
    db.prepare("INSERT INTO forum_threads (thread_id, category, title, body, author_person_id, is_question) VALUES (?, 'general', ?, ?, ?, ?)").run('t1', 'Title', 'Body', 'p1', 1);
    db.prepare("INSERT INTO forum_replies (reply_id, thread_id, author_person_id, body, is_accepted_answer) VALUES (?, ?, ?, ?, ?)").run('r1', 't1', 'p1', 'reply', 1);
    db.prepare("INSERT INTO forum_votes (vote_id, thread_id, reply_id, person_id, value) VALUES (?, 't1', NULL, ?, ?)").run('v1', 'p2', 1);

    const score = service.computeScore('p1');
    assert.ok(score.community_score >= 10);
  });

  it('persists score and retrieves via getScore', () => {
    service.computeScore('p1');
    const score = service.getScore('p1');
    assert.ok(score);
    assert.equal(score.person_id, 'p1');
    assert.equal(score.full_name, 'Alice');
  });

  it('logs deltas to reputation_history on recompute', () => {
    service.computeScore('p1');
    db.prepare("INSERT INTO forum_threads (thread_id, category, title, body, author_person_id) VALUES (?, 'general', ?, ?, ?)").run('t1', 'Title', 'Body', 'p1');
    service.computeScore('p1');
    const history = service.getHistory('p1', 10);
    assert.ok(history.length > 0);
    assert.equal(history[0].dimension, 'community');
    assert.ok(history[0].delta > 0);
  });

  it('returns leaderboard sorted by dimension', () => {
    service.computeScore('p1');
    service.computeScore('p2');
    const board = service.getLeaderboard('overall', 10);
    assert.equal(board.length, 2);
    assert.equal(board[0].rank, 1);
    assert.equal(board[1].rank, 2);
  });

  it('batchRecompute processes all people', () => {
    const count = service.batchRecompute();
    assert.equal(count, 2);
    assert.ok(service.getScore('p1'));
    assert.ok(service.getScore('p2'));
  });
});
