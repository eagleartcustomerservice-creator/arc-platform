import type Database from 'better-sqlite3';
import { randomBytes } from 'crypto';

type Tier = 'founding' | 'pioneer' | 'early' | 'standard';
type InviteStatus = 'pending' | 'accepted' | 'expired' | 'revoked';

export class HubInvitationService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  createInvitation(inviterPersonId: string, tier: Tier, inviteeEmail?: string, message?: string, expiresInDays = 7) {
    const id = `inv-${randomBytes(12).toString('hex')}`;
    const code = randomBytes(6).toString('base64url');
    const expiresAt = new Date(Date.now() + expiresInDays * 86400000).toISOString();

    this.db.prepare(`
      INSERT INTO hub_invitations (invitation_id, invite_code, inviter_person_id, invitee_email, tier, message, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, code, inviterPersonId, inviteeEmail ?? null, tier, message ?? null, expiresAt);

    const inv = this.db.prepare('SELECT * FROM hub_invitations WHERE invitation_id = ?').get(id) as any;
    const inviter = this.db.prepare('SELECT full_name FROM people WHERE person_id = ?').get(inviterPersonId) as any;
    return { ...inv, inviter_name: inviter?.full_name ?? null };
  }

  acceptInvitation(inviteCode: string, personId: string): { ok: boolean; error?: string; invitation?: any } {
    const inv = this.db.prepare('SELECT * FROM hub_invitations WHERE invite_code = ?').get(inviteCode) as any;
    if (!inv) return { ok: false, error: 'Invalid invite code' };
    if (inv.status !== 'pending') return { ok: false, error: `Invitation is ${inv.status}` };
    if (new Date(inv.expires_at) < new Date()) {
      this.db.prepare('UPDATE hub_invitations SET status = ? WHERE invitation_id = ?').run('expired', inv.invitation_id);
      return { ok: false, error: 'Invitation has expired' };
    }

    const now = new Date().toISOString();
    this.db.prepare('UPDATE hub_invitations SET status = ?, invitee_person_id = ?, accepted_at = ? WHERE invitation_id = ?')
      .run('accepted', personId, now, inv.invitation_id);

    // Auto-enroll artist tier based on invitation tier
    const tierMap: Record<string, string> = { founding: 'founding', pioneer: 'pioneer', early: 'established', standard: 'emerging' };
    const artistTier = tierMap[inv.tier] ?? 'emerging';
    this.db.prepare(`
      INSERT OR IGNORE INTO hub_artist_tiers (person_id, tier, enrolled_at, updated_at)
      VALUES (?, ?, ?, ?)
    `).run(personId, artistTier, now, now);

    return { ok: true, invitation: { ...inv, status: 'accepted', invitee_person_id: personId, accepted_at: now } };
  }

  revokeInvitation(invitationId: string, actorPersonId: string): { ok: boolean; error?: string } {
    const inv = this.db.prepare('SELECT * FROM hub_invitations WHERE invitation_id = ?').get(invitationId) as any;
    if (!inv) return { ok: false, error: 'Not found' };
    if (inv.inviter_person_id !== actorPersonId) return { ok: false, error: 'Only the inviter can revoke' };
    if (inv.status !== 'pending') return { ok: false, error: `Cannot revoke ${inv.status} invitation` };

    this.db.prepare('UPDATE hub_invitations SET status = ? WHERE invitation_id = ?').run('revoked', invitationId);
    return { ok: true };
  }

  listSentInvitations(personId: string): any[] {
    return this.db.prepare(`
      SELECT i.*, p.full_name AS invitee_name
      FROM hub_invitations i
      LEFT JOIN people p ON p.person_id = i.invitee_person_id
      WHERE i.inviter_person_id = ?
      ORDER BY i.created_at DESC
    `).all(personId);
  }

  listReceivedInvitations(personId: string): any[] {
    return this.db.prepare(`
      SELECT i.*, p.full_name AS inviter_name
      FROM hub_invitations i
      LEFT JOIN people p ON p.person_id = i.inviter_person_id
      WHERE i.invitee_person_id = ?
      ORDER BY i.created_at DESC
    `).all(personId);
  }

  getInvitationByCode(code: string): any | null {
    const inv = this.db.prepare(`
      SELECT i.*, p.full_name AS inviter_name
      FROM hub_invitations i
      LEFT JOIN people p ON p.person_id = i.inviter_person_id
      WHERE i.invite_code = ?
    `).get(code) as any;
    return inv ?? null;
  }

  getInviteStats(personId: string) {
    const row = this.db.prepare(`
      SELECT
        COUNT(*) AS total_sent,
        SUM(CASE WHEN status = 'accepted' THEN 1 ELSE 0 END) AS accepted,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status = 'expired' THEN 1 ELSE 0 END) AS expired
      FROM hub_invitations
      WHERE inviter_person_id = ?
    `).get(personId) as any;
    return {
      total_sent: row.total_sent ?? 0,
      accepted: row.accepted ?? 0,
      pending: row.pending ?? 0,
      expired: row.expired ?? 0,
    };
  }
}
