import { randomUUID } from 'crypto';

export class FollowService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  follow(followerId: string, followingId: string): any {
    if (followerId === followingId) throw new Error('Cannot follow yourself');
    const id = randomUUID();
    const now = new Date().toISOString();
    try {
      this.db.prepare(
        'INSERT INTO community_follows (follow_id, follower_id, following_id, created_at) VALUES (?, ?, ?, ?)',
      ).run(id, followerId, followingId, now);
    } catch (err: any) {
      if (err.message?.includes('UNIQUE constraint')) return null; // already following
      throw err;
    }
    return this.db.prepare('SELECT * FROM community_follows WHERE follow_id = ?').get(id);
  }

  unfollow(followerId: string, followingId: string): boolean {
    const result = this.db.prepare(
      'DELETE FROM community_follows WHERE follower_id = ? AND following_id = ?',
    ).run(followerId, followingId);
    return result.changes > 0;
  }

  getFollowers(personId: string, limit: number = 50): any[] {
    return this.db.prepare(
      'SELECT * FROM community_follows WHERE following_id = ? ORDER BY created_at DESC LIMIT ?',
    ).all(personId, limit);
  }

  getFollowing(personId: string, limit: number = 50): any[] {
    return this.db.prepare(
      'SELECT * FROM community_follows WHERE follower_id = ? ORDER BY created_at DESC LIMIT ?',
    ).all(personId, limit);
  }

  isFollowing(followerId: string, followingId: string): boolean {
    const row = this.db.prepare(
      'SELECT follow_id FROM community_follows WHERE follower_id = ? AND following_id = ?',
    ).get(followerId, followingId);
    return !!row;
  }

  getFollowCounts(personId: string): { followers: number; following: number } {
    const followers = (this.db.prepare(
      'SELECT COUNT(*) as c FROM community_follows WHERE following_id = ?',
    ).get(personId) as any)?.c ?? 0;
    const following = (this.db.prepare(
      'SELECT COUNT(*) as c FROM community_follows WHERE follower_id = ?',
    ).get(personId) as any)?.c ?? 0;
    return { followers, following };
  }
}
