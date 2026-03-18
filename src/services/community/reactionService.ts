import { randomUUID } from 'crypto';

export class ReactionService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  addReaction(personId: string, targetType: string, targetId: string, reactionType: string): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    try {
      this.db.prepare(
        'INSERT INTO community_reactions (reaction_id, person_id, target_type, target_id, reaction_type, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(id, personId, targetType, targetId, reactionType, now);
    } catch (err: any) {
      if (err.message?.includes('UNIQUE constraint')) return null; // already reacted
      throw err;
    }
    return this.db.prepare('SELECT * FROM community_reactions WHERE reaction_id = ?').get(id);
  }

  removeReaction(personId: string, targetType: string, targetId: string, reactionType: string): boolean {
    const result = this.db.prepare(
      'DELETE FROM community_reactions WHERE person_id = ? AND target_type = ? AND target_id = ? AND reaction_type = ?',
    ).run(personId, targetType, targetId, reactionType);
    return result.changes > 0;
  }

  getReactions(targetType: string, targetId: string): any[] {
    return this.db.prepare(
      'SELECT * FROM community_reactions WHERE target_type = ? AND target_id = ? ORDER BY created_at',
    ).all(targetType, targetId);
  }

  getReactionCounts(targetType: string, targetId: string): Record<string, number> {
    const rows = this.db.prepare(
      'SELECT reaction_type, COUNT(*) as count FROM community_reactions WHERE target_type = ? AND target_id = ? GROUP BY reaction_type',
    ).all(targetType, targetId) as any[];
    const counts: Record<string, number> = {};
    for (const row of rows) counts[row.reaction_type] = row.count;
    return counts;
  }

  hasReacted(personId: string, targetType: string, targetId: string, reactionType: string): boolean {
    const row = this.db.prepare(
      'SELECT reaction_id FROM community_reactions WHERE person_id = ? AND target_type = ? AND target_id = ? AND reaction_type = ?',
    ).get(personId, targetType, targetId, reactionType);
    return !!row;
  }
}
