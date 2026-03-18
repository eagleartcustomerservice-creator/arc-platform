import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubWorkspaceService } from '../../dist-app/src/services/hubWorkspaceService.js';
import { HubForumService } from '../../dist-app/src/services/hubForumService.js';
import { HubReputationService } from '../../dist-app/src/services/hubReputationService.js';

describe('Hub Phase 3 integration', () => {
  let db: any;
  let wsService: HubWorkspaceService;
  let forumService: HubForumService;
  let repService: HubReputationService;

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
      CREATE TABLE IF NOT EXISTS workspace (workspace_id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT, workspace_type TEXT NOT NULL CHECK(workspace_type IN ('exhibition','licensing','collection','custom')), owner_person_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived')), created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS workspace_members (workspace_id TEXT NOT NULL, person_id TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'viewer' CHECK(role IN ('owner','editor','viewer')), joined_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (workspace_id, person_id));
      CREATE TABLE IF NOT EXISTS workspace_assets (workspace_id TEXT NOT NULL, master_id TEXT NOT NULL, added_by TEXT NOT NULL, note TEXT, status TEXT NOT NULL DEFAULT 'proposed' CHECK(status IN ('proposed','approved','removed')), added_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (workspace_id, master_id));
      CREATE TABLE IF NOT EXISTS workspace_activity (activity_id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, actor_id TEXT NOT NULL, action TEXT NOT NULL, detail_json TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS forum_threads (thread_id TEXT PRIMARY KEY, category TEXT NOT NULL CHECK(category IN ('market','artist_spotlight','technical','collecting','platform_news','general')), title TEXT NOT NULL, body TEXT NOT NULL, author_person_id TEXT NOT NULL, is_question INTEGER NOT NULL DEFAULT 0, entity_type TEXT CHECK(entity_type IN ('asset','artist','era')), entity_id TEXT, vote_count INTEGER NOT NULL DEFAULT 0, reply_count INTEGER NOT NULL DEFAULT 0, accepted_reply_id TEXT, pinned INTEGER NOT NULL DEFAULT 0, locked INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS forum_replies (reply_id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, parent_reply_id TEXT, author_person_id TEXT NOT NULL, body TEXT NOT NULL, is_accepted_answer INTEGER NOT NULL DEFAULT 0, vote_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS forum_votes (vote_id TEXT PRIMARY KEY, thread_id TEXT, reply_id TEXT, person_id TEXT NOT NULL, value INTEGER NOT NULL CHECK(value IN (-1, 1)), created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(thread_id, reply_id, person_id));
      CREATE TABLE IF NOT EXISTS reputation_scores (person_id TEXT PRIMARY KEY, creator_score REAL NOT NULL DEFAULT 0, collector_score REAL NOT NULL DEFAULT 0, community_score REAL NOT NULL DEFAULT 0, exchange_score REAL NOT NULL DEFAULT 0, licensing_score REAL NOT NULL DEFAULT 0, overall_score REAL NOT NULL DEFAULT 0, computed_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS reputation_history (history_id TEXT PRIMARY KEY, person_id TEXT NOT NULL, dimension TEXT NOT NULL CHECK(dimension IN ('creator','collector','community','exchange','licensing')), delta REAL NOT NULL, reason TEXT NOT NULL, source_type TEXT, source_id TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    `);
    wsService = new HubWorkspaceService(db);
    forumService = new HubForumService(db);
    repService = new HubReputationService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    for (const t of ['reputation_history','reputation_scores','forum_votes','forum_replies','forum_threads','workspace_activity','workspace_assets','workspace_members','workspace','master_assets','people']) {
      db.exec(`DELETE FROM ${t}`);
    }
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'artist', 'Alice', new Date().toISOString());
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p2', 'collector', 'Bob', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Sunset', 'p1', 'h1');
  });

  it('full pipeline: workspace → forum → reputation', () => {
    // 1. Create workspace + add asset
    const ws = wsService.createWorkspace('p1', 'Spring Show', 'Curator picks', 'exhibition');
    wsService.addMember(ws.workspace_id, 'p2', 'editor', 'p1');
    wsService.addAsset(ws.workspace_id, 'm1', 'p1', 'Hero piece');
    wsService.updateAssetStatus(ws.workspace_id, 'm1', 'approved', 'p1');
    const detail = wsService.getWorkspace(ws.workspace_id, 'p2');
    assert.ok(detail);
    assert.equal(detail.members.length, 2);
    assert.equal(detail.assets[0].status, 'approved');

    // 2. Create forum thread tagged to asset + reply + vote + accept
    const thread = forumService.createThread('p1', 'artist_spotlight', 'About Sunset', 'Discussion about this masterpiece', true, 'asset', 'm1');
    const reply = forumService.createReply(thread.thread_id, 'p2', 'Love the light!');
    assert.ok(!('error' in reply));
    forumService.vote('p2', thread.thread_id, null, 1);
    forumService.acceptAnswer(thread.thread_id, (reply as any).reply_id, 'p1');
    const threadDetail = forumService.getThread(thread.thread_id);
    assert.equal(threadDetail!.thread.vote_count, 1);
    assert.equal(threadDetail!.thread.reply_count, 1);
    assert.equal(threadDetail!.replies[0].is_accepted_answer, 1);

    // 3. Compute reputation for both
    const rep1 = repService.computeScore('p1');
    const rep2 = repService.computeScore('p2');
    assert.ok(rep1.community_score > 0); // created thread + accepted answer
    assert.ok(rep1.creator_score >= 0);
    assert.ok(rep2.community_score > 0); // reply + workspace

    // 4. Leaderboard
    const board = repService.getLeaderboard('community', 10);
    assert.equal(board.length, 2);
    assert.ok(board[0].score >= board[1].score);
  });
});
