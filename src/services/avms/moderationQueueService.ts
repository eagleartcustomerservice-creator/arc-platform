import { randomUUID } from 'crypto';

export class ModerationQueueService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  enqueue(scanId: string, priority: string = 'medium'): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO avms_moderation_queue (queue_id, scan_id, priority, status, created_at)
      VALUES (?, ?, ?, 'pending', ?)
    `).run(id, scanId, priority, now);
    return this.db.prepare('SELECT * FROM avms_moderation_queue WHERE queue_id = ?').get(id);
  }

  claimNext(moderatorId?: string): any {
    const item = this.db.prepare(
      `SELECT * FROM avms_moderation_queue WHERE status = 'pending'
       ORDER BY CASE priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, created_at LIMIT 1`,
    ).get();
    if (item) {
      this.db.prepare('UPDATE avms_moderation_queue SET status = ? WHERE queue_id = ?').run('in_review', item.queue_id);
    }
    return item ?? null;
  }

  resolve(queueId: string, decision: string, notes?: string): any {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE avms_moderation_queue SET status = 'resolved', moderator_decision = ?, moderator_notes = ?, resolved_at = ?
      WHERE queue_id = ?
    `).run(decision, notes ?? null, now, queueId);
    return this.db.prepare('SELECT * FROM avms_moderation_queue WHERE queue_id = ?').get(queueId);
  }

  getPending(limit: number = 20): any[] {
    return this.db.prepare(
      `SELECT q.*, s.upload_path, s.nsfw_score, s.logo_score, s.character_score
       FROM avms_moderation_queue q JOIN avms_scan_results s ON q.scan_id = s.scan_id
       WHERE q.status = 'pending' ORDER BY created_at LIMIT ?`,
    ).all(limit);
  }

  getStats(): { pending: number; inReview: number; resolved: number } {
    const row = this.db.prepare(`
      SELECT
        COUNT(CASE WHEN status='pending' THEN 1 END) as pending,
        COUNT(CASE WHEN status='in_review' THEN 1 END) as in_review,
        COUNT(CASE WHEN status='resolved' THEN 1 END) as resolved
      FROM avms_moderation_queue
    `).get() as any;
    return { pending: row?.pending ?? 0, inReview: row?.in_review ?? 0, resolved: row?.resolved ?? 0 };
  }
}
