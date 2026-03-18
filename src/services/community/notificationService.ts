import { randomUUID } from 'crypto';

export class NotificationService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  create(personId: string, type: string, title: string, body?: string, sourceType?: string, sourceId?: string, actorId?: string): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO community_notifications (notification_id, person_id, type, title, body, source_type, source_id, actor_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, personId, type, title, body ?? null, sourceType ?? null, sourceId ?? null, actorId ?? null, now);
    return this.db.prepare('SELECT * FROM community_notifications WHERE notification_id = ?').get(id);
  }

  getNotifications(personId: string, limit: number = 30, unreadOnly: boolean = false): any[] {
    if (unreadOnly) {
      return this.db.prepare(
        'SELECT * FROM community_notifications WHERE person_id = ? AND read = 0 ORDER BY created_at DESC LIMIT ?',
      ).all(personId, limit);
    }
    return this.db.prepare(
      'SELECT * FROM community_notifications WHERE person_id = ? ORDER BY created_at DESC LIMIT ?',
    ).all(personId, limit);
  }

  markRead(notificationId: string): void {
    this.db.prepare('UPDATE community_notifications SET read = 1 WHERE notification_id = ?').run(notificationId);
  }

  markAllRead(personId: string): number {
    const result = this.db.prepare('UPDATE community_notifications SET read = 1 WHERE person_id = ? AND read = 0').run(personId);
    return result.changes;
  }

  getUnreadCount(personId: string): number {
    const row = this.db.prepare(
      'SELECT COUNT(*) as c FROM community_notifications WHERE person_id = ? AND read = 0',
    ).get(personId) as any;
    return row?.c ?? 0;
  }

  deleteOld(daysOld: number = 90): number {
    const cutoff = new Date(Date.now() - daysOld * 24 * 60 * 60 * 1000).toISOString();
    const result = this.db.prepare('DELETE FROM community_notifications WHERE created_at < ? AND read = 1').run(cutoff);
    return result.changes;
  }
}
