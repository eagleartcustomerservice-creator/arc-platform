import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubForumService } from '../../dist-app/src/services/hubForumService.js';

describe('HubForumService', () => {
  let db: any;
  let service: HubForumService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (
        person_id TEXT PRIMARY KEY, identity_type TEXT NOT NULL DEFAULT 'artist',
        full_name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS forum_threads (
        thread_id TEXT PRIMARY KEY,
        category TEXT NOT NULL CHECK(category IN ('market','artist_spotlight','technical','collecting','platform_news','general')),
        title TEXT NOT NULL, body TEXT NOT NULL, author_person_id TEXT NOT NULL,
        is_question INTEGER NOT NULL DEFAULT 0,
        entity_type TEXT CHECK(entity_type IN ('asset','artist','era')), entity_id TEXT,
        vote_count INTEGER NOT NULL DEFAULT 0, reply_count INTEGER NOT NULL DEFAULT 0,
        accepted_reply_id TEXT, pinned INTEGER NOT NULL DEFAULT 0, locked INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS forum_replies (
        reply_id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, parent_reply_id TEXT,
        author_person_id TEXT NOT NULL, body TEXT NOT NULL,
        is_accepted_answer INTEGER NOT NULL DEFAULT 0, vote_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS forum_votes (
        vote_id TEXT PRIMARY KEY, thread_id TEXT, reply_id TEXT,
        person_id TEXT NOT NULL, value INTEGER NOT NULL CHECK(value IN (-1, 1)),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(thread_id, reply_id, person_id)
      );
    `);
    service = new HubForumService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM forum_votes');
    db.exec('DELETE FROM forum_replies');
    db.exec('DELETE FROM forum_threads');
    db.exec('DELETE FROM people');
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'artist', 'Alice', new Date().toISOString());
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p2', 'collector', 'Bob', new Date().toISOString());
  });

  it('creates a thread and retrieves it', () => {
    const t = service.createThread('p1', 'general', 'Hello World', 'First post', false);
    assert.ok(t.thread_id);
    assert.equal(t.category, 'general');
    assert.equal(t.author_name, 'Alice');
    const detail = service.getThread(t.thread_id);
    assert.ok(detail);
    assert.equal(detail.thread.title, 'Hello World');
    assert.equal(detail.replies.length, 0);
  });

  it('lists threads with category filter', () => {
    service.createThread('p1', 'market', 'Market talk', 'body', false);
    service.createThread('p1', 'technical', 'Tech talk', 'body', false);
    const { threads, total } = service.listThreads({ category: 'market' }, 1, 10);
    assert.equal(threads.length, 1);
    assert.equal(total, 1);
    assert.equal(threads[0].category, 'market');
  });

  it('lists threads with entity filter', () => {
    service.createThread('p1', 'general', 'About Sunset', 'nice', false, 'asset', 'ma-1');
    service.createThread('p1', 'general', 'Other', 'stuff', false);
    const { threads } = service.listThreads({ entityType: 'asset', entityId: 'ma-1' }, 1, 10);
    assert.equal(threads.length, 1);
    assert.equal(threads[0].entity_id, 'ma-1');
  });

  it('creates replies and increments reply_count', () => {
    const t = service.createThread('p1', 'general', 'Q', 'body', false);
    const r1 = service.createReply(t.thread_id, 'p2', 'Great post!');
    assert.ok(!('error' in r1));
    assert.equal((r1 as any).author_name, 'Bob');
    const r2 = service.createReply(t.thread_id, 'p1', 'Thanks!', (r1 as any).reply_id);
    assert.ok(!('error' in r2));
    assert.equal((r2 as any).parent_reply_id, (r1 as any).reply_id);
    const detail = service.getThread(t.thread_id);
    assert.equal(detail!.thread.reply_count, 2);
    assert.equal(detail!.replies.length, 2);
  });

  it('rejects replies to locked threads', () => {
    const t = service.createThread('p1', 'general', 'Locked', 'body', false);
    service.lockThread(t.thread_id);
    const result = service.createReply(t.thread_id, 'p2', 'Nope');
    assert.ok('error' in result);
    assert.equal((result as any).error, 'Thread is locked');
  });

  it('handles voting on threads', () => {
    const t = service.createThread('p1', 'general', 'Vote me', 'body', false);
    service.vote('p1', t.thread_id, null, 1);
    service.vote('p2', t.thread_id, null, 1);
    let detail = service.getThread(t.thread_id);
    assert.equal(detail!.thread.vote_count, 2);
    service.vote('p2', t.thread_id, null, -1);
    detail = service.getThread(t.thread_id);
    assert.equal(detail!.thread.vote_count, 0);
  });

  it('handles Q&A accept answer flow', () => {
    const t = service.createThread('p1', 'technical', 'How?', 'question', true);
    const r = service.createReply(t.thread_id, 'p2', 'Like this');
    assert.ok(!('error' in r));
    const fail = service.acceptAnswer(t.thread_id, (r as any).reply_id, 'p2');
    assert.equal(fail.ok, false);
    const ok = service.acceptAnswer(t.thread_id, (r as any).reply_id, 'p1');
    assert.equal(ok.ok, true);
    const detail = service.getThread(t.thread_id);
    assert.equal(detail!.thread.accepted_reply_id, (r as any).reply_id);
    assert.equal(detail!.replies[0].is_accepted_answer, 1);
  });

  it('rejects acceptAnswer on non-question threads', () => {
    const t = service.createThread('p1', 'general', 'Not Q', 'body', false);
    const r = service.createReply(t.thread_id, 'p2', 'reply');
    const result = service.acceptAnswer(t.thread_id, (r as any).reply_id, 'p1');
    assert.equal(result.ok, false);
    assert.equal(result.error, 'Thread is not a question');
  });

  it('toggles pin and lock', () => {
    const t = service.createThread('p1', 'general', 'Pinnable', 'body', false);
    service.pinThread(t.thread_id);
    let detail = service.getThread(t.thread_id);
    assert.equal(detail!.thread.pinned, 1);
    service.pinThread(t.thread_id);
    detail = service.getThread(t.thread_id);
    assert.equal(detail!.thread.pinned, 0);
  });

  it('getEntityThreads returns threads for a specific entity', () => {
    service.createThread('p1', 'general', 'About Asset', 'body', false, 'asset', 'a1');
    service.createThread('p1', 'general', 'Unrelated', 'body', false);
    const { threads } = service.getEntityThreads('asset', 'a1', 1, 10);
    assert.equal(threads.length, 1);
  });
});
