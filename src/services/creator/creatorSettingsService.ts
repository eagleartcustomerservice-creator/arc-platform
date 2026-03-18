import { createHash, randomBytes } from 'crypto';

export class CreatorSettingsService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  changePassword(personId: string, oldPassword: string, newPassword: string): { success: boolean; reason: string } {
    const cred = this.db.prepare(
      'SELECT * FROM person_credentials WHERE person_id = ?',
    ).get(personId) as any;

    if (!cred) return { success: false, reason: 'Credentials not found' };

    // Verify old password
    const oldHash = createHash('sha256').update(oldPassword + (cred.password_salt || '')).digest('hex');
    if (oldHash !== cred.password_hash) {
      return { success: false, reason: 'Current password is incorrect' };
    }

    // Hash new password
    const salt = randomBytes(16).toString('hex');
    const newHash = createHash('sha256').update(newPassword + salt).digest('hex');
    const now = new Date().toISOString();

    this.db.prepare(
      'UPDATE person_credentials SET password_hash = ?, password_salt = ?, updated_at = ? WHERE person_id = ?',
    ).run(newHash, salt, now, personId);

    this.logger.info?.({ person_id: personId }, 'Password changed');
    return { success: true, reason: 'Password updated' };
  }

  updateEmail(personId: string, newEmail: string): { success: boolean; email: string } {
    const now = new Date().toISOString();
    this.db.prepare('UPDATE people SET email = ?, updated_at = ? WHERE person_id = ?').run(newEmail, now, personId);
    return { success: true, email: newEmail };
  }

  getActiveSessions(personId: string): any[] {
    try {
      return this.db.prepare(
        `SELECT session_id, ip_address, user_agent, mfa_verified, created_at, expires_at
         FROM creator_sessions WHERE person_id = ? AND revoked_at IS NULL AND expires_at > ?
         ORDER BY created_at DESC`,
      ).all(personId, new Date().toISOString());
    } catch {
      return [];
    }
  }

  revokeSession(personId: string, sessionId: string): boolean {
    try {
      const now = new Date().toISOString();
      const result = this.db.prepare(
        'UPDATE creator_sessions SET revoked_at = ? WHERE session_id = ? AND person_id = ?',
      ).run(now, sessionId, personId);
      return result.changes > 0;
    } catch {
      return false;
    }
  }

  getSecurityOverview(personId: string): {
    mfaEnabled: boolean;
    activeSessions: number;
    lastLogin: string | null;
    emailVerified: boolean;
  } {
    const cred = this.db.prepare(
      'SELECT mfa_enabled FROM person_credentials WHERE person_id = ?',
    ).get(personId) as any;

    const sessions = this.getActiveSessions(personId);

    const person = this.db.prepare(
      'SELECT verified, email FROM people WHERE person_id = ?',
    ).get(personId) as any;

    const lastSession = sessions.length > 0 ? sessions[0] : null;

    return {
      mfaEnabled: !!(cred?.mfa_enabled),
      activeSessions: sessions.length,
      lastLogin: lastSession?.created_at ?? null,
      emailVerified: !!(person?.verified),
    };
  }
}
