import { randomUUID } from 'crypto';

const NOTIFICATION_TYPES = ['follow', 'reaction', 'message', 'sale', 'bid', 'moderation', 'system'];

export class CreatorNotificationPreferences {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  getPreferences(personId: string): any[] {
    let prefs = this.db.prepare(
      'SELECT * FROM creator_notification_preferences WHERE person_id = ? ORDER BY notification_type',
    ).all(personId) as any[];

    // Auto-create defaults for missing types
    if (prefs.length < NOTIFICATION_TYPES.length) {
      const existing = new Set(prefs.map((p: any) => p.notification_type));
      const now = new Date().toISOString();
      for (const type of NOTIFICATION_TYPES) {
        if (!existing.has(type)) {
          this.db.prepare(
            'INSERT OR IGNORE INTO creator_notification_preferences (pref_id, person_id, notification_type, email_enabled, push_enabled, updated_at) VALUES (?, ?, ?, 1, 1, ?)',
          ).run(randomUUID(), personId, type, now);
        }
      }
      prefs = this.db.prepare(
        'SELECT * FROM creator_notification_preferences WHERE person_id = ? ORDER BY notification_type',
      ).all(personId);
    }

    return prefs;
  }

  updatePreference(personId: string, notificationType: string, emailEnabled?: boolean, pushEnabled?: boolean): any {
    this.getPreferences(personId); // ensure defaults exist
    const now = new Date().toISOString();
    const sets: string[] = ['updated_at = ?'];
    const values: any[] = [now];

    if (emailEnabled !== undefined) { sets.push('email_enabled = ?'); values.push(emailEnabled ? 1 : 0); }
    if (pushEnabled !== undefined) { sets.push('push_enabled = ?'); values.push(pushEnabled ? 1 : 0); }

    values.push(personId, notificationType);
    this.db.prepare(`UPDATE creator_notification_preferences SET ${sets.join(', ')} WHERE person_id = ? AND notification_type = ?`).run(...values);

    return this.db.prepare(
      'SELECT * FROM creator_notification_preferences WHERE person_id = ? AND notification_type = ?',
    ).get(personId, notificationType);
  }

  shouldNotify(personId: string, notificationType: string, channel: 'email' | 'push'): boolean {
    const pref = this.db.prepare(
      'SELECT * FROM creator_notification_preferences WHERE person_id = ? AND notification_type = ?',
    ).get(personId, notificationType) as any;

    if (!pref) return true; // default enabled
    return channel === 'email' ? pref.email_enabled === 1 : pref.push_enabled === 1;
  }
}
