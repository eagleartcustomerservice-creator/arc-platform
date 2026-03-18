import { randomUUID } from 'crypto';

export class BookmarkService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  bookmark(personId: string, targetType: string, targetId: string): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    try {
      this.db.prepare(
        'INSERT INTO community_bookmarks (bookmark_id, person_id, target_type, target_id, created_at) VALUES (?, ?, ?, ?, ?)',
      ).run(id, personId, targetType, targetId, now);
    } catch (err: any) {
      if (err.message?.includes('UNIQUE constraint')) return null;
      throw err;
    }
    return this.db.prepare('SELECT * FROM community_bookmarks WHERE bookmark_id = ?').get(id);
  }

  unbookmark(personId: string, targetType: string, targetId: string): boolean {
    const result = this.db.prepare(
      'DELETE FROM community_bookmarks WHERE person_id = ? AND target_type = ? AND target_id = ?',
    ).run(personId, targetType, targetId);
    return result.changes > 0;
  }

  getBookmarks(personId: string, targetType?: string, limit: number = 50): any[] {
    if (targetType) {
      return this.db.prepare(
        'SELECT * FROM community_bookmarks WHERE person_id = ? AND target_type = ? ORDER BY created_at DESC LIMIT ?',
      ).all(personId, targetType, limit);
    }
    return this.db.prepare(
      'SELECT * FROM community_bookmarks WHERE person_id = ? ORDER BY created_at DESC LIMIT ?',
    ).all(personId, limit);
  }

  isBookmarked(personId: string, targetType: string, targetId: string): boolean {
    const row = this.db.prepare(
      'SELECT bookmark_id FROM community_bookmarks WHERE person_id = ? AND target_type = ? AND target_id = ?',
    ).get(personId, targetType, targetId);
    return !!row;
  }

  getBookmarkCount(targetType: string, targetId: string): number {
    const row = this.db.prepare(
      'SELECT COUNT(*) as c FROM community_bookmarks WHERE target_type = ? AND target_id = ?',
    ).get(targetType, targetId) as any;
    return row?.c ?? 0;
  }
}
