import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubCulturalSignalService } from '../../dist-app/src/services/hubCulturalSignalService.js';

describe('HubCulturalSignalService', () => {
  let db: any;
  let service: HubCulturalSignalService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (person_id TEXT PRIMARY KEY, identity_type TEXT NOT NULL DEFAULT 'artist', full_name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS master_assets (master_id TEXT PRIMARY KEY, title TEXT NOT NULL, creator_person_id TEXT NOT NULL, era_id TEXT NOT NULL DEFAULT 'modern', state TEXT NOT NULL DEFAULT 'captured', lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation', fingerprint_hash TEXT NOT NULL DEFAULT 'hash', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS exhibition_loans (loan_id TEXT PRIMARY KEY, master_id TEXT NOT NULL, borrower_institution TEXT, exhibition_name TEXT, status TEXT DEFAULT 'active', start_date TEXT, end_date TEXT, daily_fee_usd REAL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS quality_score_history (score_id TEXT PRIMARY KEY, master_id TEXT NOT NULL, overall_score REAL NOT NULL, calculated_by TEXT NOT NULL DEFAULT 'system', created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS forum_threads (thread_id TEXT PRIMARY KEY, category TEXT NOT NULL DEFAULT 'general', title TEXT NOT NULL, body TEXT NOT NULL, author_person_id TEXT NOT NULL, is_question INTEGER NOT NULL DEFAULT 0, entity_type TEXT, entity_id TEXT, vote_count INTEGER NOT NULL DEFAULT 0, reply_count INTEGER NOT NULL DEFAULT 0, accepted_reply_id TEXT, pinned INTEGER NOT NULL DEFAULT 0, locked INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS tokens (token_id TEXT PRIMARY KEY, master_id TEXT NOT NULL, status TEXT DEFAULT 'minted', owner_person_id TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS financial_transactions (transaction_id TEXT PRIMARY KEY, transaction_type TEXT NOT NULL DEFAULT 'sale', related_order_id TEXT, from_person_id TEXT, to_person_id TEXT, amount_usd REAL NOT NULL, status TEXT DEFAULT 'completed', created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS hub_institutional_partners (partner_id TEXT PRIMARY KEY, institution_name TEXT NOT NULL, institution_type TEXT NOT NULL CHECK(institution_type IN ('museum','gallery','university','foundation','archive','media')), contact_person_id TEXT, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive','pending')), prestige_weight REAL NOT NULL DEFAULT 1.0, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS hub_endorsements (endorsement_id TEXT PRIMARY KEY, partner_id TEXT NOT NULL, master_id TEXT, artist_person_id TEXT, endorsement_type TEXT NOT NULL CHECK(endorsement_type IN ('curatorial_pick','exhibition_feature','academic_citation','media_mention','permanent_collection','acquisition_interest')), title TEXT NOT NULL, description TEXT, significance_weight REAL NOT NULL DEFAULT 1.0, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS hub_cultural_scores (master_id TEXT PRIMARY KEY, exhibition_signal REAL NOT NULL DEFAULT 0, quality_signal REAL NOT NULL DEFAULT 0, community_signal REAL NOT NULL DEFAULT 0, institutional_signal REAL NOT NULL DEFAULT 0, market_signal REAL NOT NULL DEFAULT 0, overall_cultural_score REAL NOT NULL DEFAULT 0, computed_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS hub_cultural_score_history (history_id TEXT PRIMARY KEY, master_id TEXT NOT NULL, dimension TEXT NOT NULL CHECK(dimension IN ('exhibition','quality','community','institutional','market')), delta REAL NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    `);
    service = new HubCulturalSignalService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    for (const t of ['hub_cultural_score_history','hub_cultural_scores','hub_endorsements','hub_institutional_partners','financial_transactions','tokens','forum_threads','quality_score_history','exhibition_loans','master_assets','people']) {
      db.exec(`DELETE FROM ${t}`);
    }
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'artist', 'Alice', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Sunset', 'p1', 'h1');
  });

  it('creates institutional partners', () => {
    const partner = service.createPartner('MoMA', 'museum', 'p1', 2.0) as any;
    assert.ok(partner.partner_id);
    assert.equal(partner.institution_name, 'MoMA');
    assert.equal(partner.prestige_weight, 2.0);
  });

  it('lists active partners', () => {
    service.createPartner('MoMA', 'museum');
    service.createPartner('Tate', 'gallery');
    const partners = service.listPartners();
    assert.equal(partners.length, 2);
  });

  it('creates endorsements for assets and artists', () => {
    const partner = service.createPartner('MoMA', 'museum') as any;
    const endorse = service.createEndorsement(partner.partner_id, 'curatorial_pick', 'Featured in Spring Show', 'Outstanding work', 'm1', 'p1') as any;
    assert.ok(endorse.endorsement_id);
    assert.equal(endorse.partner_name, 'MoMA');
    assert.equal(endorse.endorsement_type, 'curatorial_pick');
  });

  it('gets endorsements for asset', () => {
    const partner = service.createPartner('MoMA', 'museum') as any;
    service.createEndorsement(partner.partner_id, 'curatorial_pick', 'Pick 1', null, 'm1');
    service.createEndorsement(partner.partner_id, 'exhibition_feature', 'Feature 1', null, 'm1');
    const endorsements = service.getEndorsementsForAsset('m1');
    assert.equal(endorsements.length, 2);
  });

  it('gets endorsements for artist', () => {
    const partner = service.createPartner('Tate', 'gallery') as any;
    service.createEndorsement(partner.partner_id, 'media_mention', 'Press coverage', null, undefined, 'p1');
    const endorsements = service.getEndorsementsForArtist('p1');
    assert.equal(endorsements.length, 1);
  });

  it('computes cultural score from multiple signals', () => {
    // Add exhibition
    db.prepare('INSERT INTO exhibition_loans (loan_id, master_id) VALUES (?, ?)').run('ex1', 'm1');
    db.prepare('INSERT INTO exhibition_loans (loan_id, master_id) VALUES (?, ?)').run('ex2', 'm1');
    // Add quality
    db.prepare('INSERT INTO quality_score_history (score_id, master_id, overall_score, calculated_by) VALUES (?, ?, ?, ?)').run('q1', 'm1', 80, 'system');
    // Add forum activity
    db.prepare("INSERT INTO forum_threads (thread_id, category, title, body, author_person_id, entity_type, entity_id, vote_count, reply_count) VALUES (?, 'general', ?, ?, ?, 'asset', ?, ?, ?)").run('t1', 'About Sunset', 'body', 'p1', 'm1', 5, 3);
    // Add endorsement
    const partner = service.createPartner('MoMA', 'museum', undefined, 2.0) as any;
    service.createEndorsement(partner.partner_id, 'curatorial_pick', 'Featured', null, 'm1');

    const score = service.computeScore('m1');
    assert.ok(score);
    assert.equal(score.master_id, 'm1');
    assert.equal(score.exhibition_signal, 20); // 2 exhibitions * 10
    assert.equal(score.quality_signal, 20);    // 80/4 = 20
    assert.ok(score.community_signal > 0);
    assert.ok(score.institutional_signal > 0);
    assert.ok(score.overall_cultural_score > 0);
  });

  it('returns null for nonexistent asset', () => {
    const score = service.computeScore('nonexistent');
    assert.equal(score, null);
  });

  it('persists score and retrieves via getScore', () => {
    service.computeScore('m1');
    const score = service.getScore('m1');
    assert.ok(score);
    assert.equal(score.master_id, 'm1');
    assert.equal(score.title, 'Sunset');
  });

  it('logs deltas on recompute', () => {
    service.computeScore('m1');
    db.prepare('INSERT INTO exhibition_loans (loan_id, master_id) VALUES (?, ?)').run('ex1', 'm1');
    service.computeScore('m1');
    const history = service.getScoreHistory('m1', 10);
    assert.ok(history.length > 0);
    assert.equal(history[0].dimension, 'exhibition');
  });

  it('returns leaderboard sorted by cultural score', () => {
    service.computeScore('m1');
    const board = service.getLeaderboard(10);
    assert.equal(board.length, 1);
    assert.equal(board[0].title, 'Sunset');
    assert.equal(board[0].artist_name, 'Alice');
  });
});
