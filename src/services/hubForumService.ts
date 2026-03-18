import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';

export interface ForumThread {
  thread_id: string;
  category: string;
  title: string;
  body: string;
  author_person_id: string;
  author_name: string | null;
  is_question: number;
  entity_type: string | null;
  entity_id: string | null;
  vote_count: number;
  reply_count: number;
  accepted_reply_id: string | null;
  pinned: number;
  locked: number;
  created_at: string;
  updated_at: string;
}

export interface ForumReply {
  reply_id: string;
  thread_id: string;
  parent_reply_id: string | null;
  author_person_id: string;
  author_name: string | null;
  body: string;
  is_accepted_answer: number;
  vote_count: number;
  created_at: string;
  updated_at: string;
}

export class HubForumService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  createThread(
    authorId: string,
    category: string,
    title: string,
    body: string,
    isQuestion: boolean,
    entityType?: string,
    entityId?: string,
  ): ForumThread {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO forum_threads (thread_id, category, title, body, author_person_id, is_question, entity_type, entity_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, category, title, body, authorId, isQuestion ? 1 : 0, entityType ?? null, entityId ?? null, now, now);

    const author = this.db.prepare('SELECT full_name FROM people WHERE person_id = ?').get(authorId) as { full_name: string | null } | undefined;

    return {
      thread_id: id, category, title, body, author_person_id: authorId,
      author_name: author?.full_name ?? null, is_question: isQuestion ? 1 : 0,
      entity_type: entityType ?? null, entity_id: entityId ?? null,
      vote_count: 0, reply_count: 0, accepted_reply_id: null,
      pinned: 0, locked: 0, created_at: now, updated_at: now,
    };
  }

  listThreads(
    filters: { category?: string; entityType?: string; entityId?: string; isQuestion?: boolean; authorId?: string },
    page: number,
    limit: number,
  ): { threads: ForumThread[]; total: number } {
    const conditions: string[] = [];
    const params: any[] = [];

    if (filters.category) { conditions.push('t.category = ?'); params.push(filters.category); }
    if (filters.entityType) { conditions.push('t.entity_type = ?'); params.push(filters.entityType); }
    if (filters.entityId) { conditions.push('t.entity_id = ?'); params.push(filters.entityId); }
    if (filters.isQuestion != null) { conditions.push('t.is_question = ?'); params.push(filters.isQuestion ? 1 : 0); }
    if (filters.authorId) { conditions.push('t.author_person_id = ?'); params.push(filters.authorId); }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = (page - 1) * limit;

    const total = (this.db.prepare(`SELECT COUNT(*) AS cnt FROM forum_threads t ${where}`).get(...params) as any)?.cnt ?? 0;

    const threads = this.db.prepare(`
      SELECT t.*, p.full_name AS author_name
      FROM forum_threads t
      LEFT JOIN people p ON p.person_id = t.author_person_id
      ${where}
      ORDER BY t.pinned DESC, t.updated_at DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset) as ForumThread[];

    return { threads, total };
  }

  getThread(threadId: string): { thread: ForumThread; replies: ForumReply[] } | null {
    const thread = this.db.prepare(`
      SELECT t.*, p.full_name AS author_name
      FROM forum_threads t
      LEFT JOIN people p ON p.person_id = t.author_person_id
      WHERE t.thread_id = ?
    `).get(threadId) as ForumThread | undefined;
    if (!thread) return null;

    const replies = this.db.prepare(`
      SELECT r.*, p.full_name AS author_name
      FROM forum_replies r
      LEFT JOIN people p ON p.person_id = r.author_person_id
      WHERE r.thread_id = ?
      ORDER BY r.created_at ASC
    `).all(threadId) as ForumReply[];

    return { thread, replies };
  }

  createReply(threadId: string, authorId: string, body: string, parentReplyId?: string): ForumReply | { error: string } {
    const thread = this.db.prepare('SELECT locked FROM forum_threads WHERE thread_id = ?').get(threadId) as { locked: number } | undefined;
    if (!thread) return { error: 'Thread not found' };
    if (thread.locked) return { error: 'Thread is locked' };

    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO forum_replies (reply_id, thread_id, parent_reply_id, author_person_id, body, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, threadId, parentReplyId ?? null, authorId, body, now, now);

    this.db.prepare('UPDATE forum_threads SET reply_count = reply_count + 1, updated_at = ? WHERE thread_id = ?').run(now, threadId);

    const author = this.db.prepare('SELECT full_name FROM people WHERE person_id = ?').get(authorId) as { full_name: string | null } | undefined;

    return {
      reply_id: id, thread_id: threadId, parent_reply_id: parentReplyId ?? null,
      author_person_id: authorId, author_name: author?.full_name ?? null,
      body, is_accepted_answer: 0, vote_count: 0, created_at: now, updated_at: now,
    };
  }

  vote(personId: string, threadId: string | null, replyId: string | null, value: number): void {
    const now = new Date().toISOString();

    // Delete existing vote then insert
    this.db.prepare(
      'DELETE FROM forum_votes WHERE person_id = ? AND thread_id IS ? AND reply_id IS ?'
    ).run(personId, threadId, replyId);

    this.db.prepare(`
      INSERT INTO forum_votes (vote_id, thread_id, reply_id, person_id, value, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(randomUUID(), threadId, replyId, personId, value, now);

    // Recompute cached vote_count
    if (threadId && !replyId) {
      const sum = (this.db.prepare('SELECT COALESCE(SUM(value), 0) AS s FROM forum_votes WHERE thread_id = ? AND reply_id IS NULL').get(threadId) as any).s;
      this.db.prepare('UPDATE forum_threads SET vote_count = ? WHERE thread_id = ?').run(sum, threadId);
    }
    if (replyId) {
      const sum = (this.db.prepare('SELECT COALESCE(SUM(value), 0) AS s FROM forum_votes WHERE reply_id = ?').get(replyId) as any).s;
      this.db.prepare('UPDATE forum_replies SET vote_count = ? WHERE reply_id = ?').run(sum, replyId);
    }
  }

  acceptAnswer(threadId: string, replyId: string, authorId: string): { ok: boolean; error?: string } {
    const thread = this.db.prepare('SELECT author_person_id, is_question FROM forum_threads WHERE thread_id = ?').get(threadId) as any;
    if (!thread) return { ok: false, error: 'Thread not found' };
    if (!thread.is_question) return { ok: false, error: 'Thread is not a question' };
    if (thread.author_person_id !== authorId) return { ok: false, error: 'Only thread author can accept answers' };

    this.db.prepare('UPDATE forum_replies SET is_accepted_answer = 0 WHERE thread_id = ?').run(threadId);
    this.db.prepare('UPDATE forum_replies SET is_accepted_answer = 1 WHERE reply_id = ?').run(replyId);
    this.db.prepare('UPDATE forum_threads SET accepted_reply_id = ? WHERE thread_id = ?').run(replyId, threadId);
    return { ok: true };
  }

  getEntityThreads(entityType: string, entityId: string, page: number, limit: number) {
    return this.listThreads({ entityType, entityId }, page, limit);
  }

  pinThread(threadId: string): void {
    this.db.prepare('UPDATE forum_threads SET pinned = CASE WHEN pinned = 1 THEN 0 ELSE 1 END WHERE thread_id = ?').run(threadId);
  }

  lockThread(threadId: string): void {
    this.db.prepare('UPDATE forum_threads SET locked = CASE WHEN locked = 1 THEN 0 ELSE 1 END WHERE thread_id = ?').run(threadId);
  }
}
