import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubInvitationService } from '../../dist-app/src/services/hubInvitationService.js';

describe('HubInvitationService', () => {
  let db: any;
  let service: HubInvitationService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (person_id TEXT PRIMARY KEY, identity_type TEXT NOT NULL DEFAULT 'artist', full_name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS hub_invitations (invitation_id TEXT PRIMARY KEY, invite_code TEXT NOT NULL UNIQUE, inviter_person_id TEXT NOT NULL, invitee_email TEXT, invitee_person_id TEXT, tier TEXT NOT NULL DEFAULT 'standard' CHECK(tier IN ('founding','pioneer','early','standard')), status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','expired','revoked')), message TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), accepted_at TEXT, expires_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS hub_artist_tiers (person_id TEXT PRIMARY KEY, tier TEXT NOT NULL DEFAULT 'emerging' CHECK(tier IN ('founding','pioneer','established','emerging')), enrolled_at TEXT NOT NULL DEFAULT (datetime('now')), milestone_count INTEGER NOT NULL DEFAULT 0, perks_json TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
    `);
    service = new HubInvitationService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM hub_artist_tiers');
    db.exec('DELETE FROM hub_invitations');
    db.exec('DELETE FROM people');
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'artist', 'Alice', new Date().toISOString());
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p2', 'collector', 'Bob', new Date().toISOString());
  });

  it('creates an invitation with code and tier', () => {
    const inv = service.createInvitation('p1', 'founding', 'bob@test.com', 'Welcome!');
    assert.ok(inv.invitation_id);
    assert.ok(inv.invite_code);
    assert.equal(inv.tier, 'founding');
    assert.equal(inv.status, 'pending');
    assert.equal(inv.invitee_email, 'bob@test.com');
    assert.equal(inv.inviter_name, 'Alice');
  });

  it('accepts an invitation and enrolls artist tier', () => {
    const inv = service.createInvitation('p1', 'founding');
    const result = service.acceptInvitation(inv.invite_code, 'p2');
    assert.equal(result.ok, true);
    assert.equal(result.invitation.status, 'accepted');
    assert.equal(result.invitation.invitee_person_id, 'p2');

    // Should auto-enroll p2 as founding artist
    const tier = db.prepare('SELECT tier FROM hub_artist_tiers WHERE person_id = ?').get('p2') as any;
    assert.equal(tier.tier, 'founding');
  });

  it('rejects acceptance of already-accepted invitation', () => {
    const inv = service.createInvitation('p1', 'standard');
    service.acceptInvitation(inv.invite_code, 'p2');
    const result = service.acceptInvitation(inv.invite_code, 'p2');
    assert.equal(result.ok, false);
    assert.ok(result.error?.includes('accepted'));
  });

  it('rejects acceptance of expired invitation', () => {
    const inv = service.createInvitation('p1', 'standard', undefined, undefined, 0);
    // Manually expire it
    db.prepare('UPDATE hub_invitations SET expires_at = ? WHERE invitation_id = ?')
      .run(new Date(Date.now() - 86400000).toISOString(), inv.invitation_id);
    const result = service.acceptInvitation(inv.invite_code, 'p2');
    assert.equal(result.ok, false);
    assert.ok(result.error?.includes('expired'));
  });

  it('revokes an invitation (inviter only)', () => {
    const inv = service.createInvitation('p1', 'standard');
    const fail = service.revokeInvitation(inv.invitation_id, 'p2');
    assert.equal(fail.ok, false);
    const ok = service.revokeInvitation(inv.invitation_id, 'p1');
    assert.equal(ok.ok, true);
  });

  it('lists sent and received invitations', () => {
    const inv = service.createInvitation('p1', 'standard');
    service.acceptInvitation(inv.invite_code, 'p2');
    const sent = service.listSentInvitations('p1');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].invitee_name, 'Bob');
    const received = service.listReceivedInvitations('p2');
    assert.equal(received.length, 1);
    assert.equal(received[0].inviter_name, 'Alice');
  });

  it('gets invite stats', () => {
    service.createInvitation('p1', 'founding');
    service.createInvitation('p1', 'standard');
    const inv3 = service.createInvitation('p1', 'pioneer');
    service.acceptInvitation(inv3.invite_code, 'p2');
    const stats = service.getInviteStats('p1');
    assert.equal(stats.total_sent, 3);
    assert.equal(stats.accepted, 1);
    assert.equal(stats.pending, 2);
  });

  it('looks up invitation by code', () => {
    const inv = service.createInvitation('p1', 'founding');
    const found = service.getInvitationByCode(inv.invite_code);
    assert.ok(found);
    assert.equal(found.inviter_name, 'Alice');
    const notFound = service.getInvitationByCode('bogus');
    assert.equal(notFound, null);
  });
});
