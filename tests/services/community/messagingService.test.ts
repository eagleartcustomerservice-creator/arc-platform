import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { MessagingService } from '../../../dist-app/src/services/community/messagingService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let svc: MessagingService;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  svc = new MessagingService(db, silent);
});

after(() => { db?.close(); });

describe('MessagingService', () => {
  it('createConversation creates record + members', () => {
    const creator = randomUUID();
    const participant = randomUUID();
    const convo = svc.createConversation(creator, [participant], 'Test Chat');
    assert.ok(convo);
    assert.ok(convo.conversation_id);
    assert.equal(convo.type, 'direct');
    assert.equal(convo.title, 'Test Chat');
    assert.equal(convo.created_by, creator);

    // Both creator and participant should be members
    const members = db.prepare(
      'SELECT * FROM community_conversation_members WHERE conversation_id = ?',
    ).all(convo.conversation_id);
    assert.equal(members.length, 2);
    const memberIds = members.map((m: any) => m.person_id);
    assert.ok(memberIds.includes(creator));
    assert.ok(memberIds.includes(participant));
  });

  it('sendMessage creates message record', () => {
    const creator = randomUUID();
    const participant = randomUUID();
    const convo = svc.createConversation(creator, [participant]);
    const msg = svc.sendMessage(convo.conversation_id, creator, 'Hello world');
    assert.ok(msg);
    assert.ok(msg.message_id);
    assert.equal(msg.conversation_id, convo.conversation_id);
    assert.equal(msg.sender_id, creator);
    assert.equal(msg.body, 'Hello world');
    assert.equal(msg.message_type, 'text');
  });

  it('sendMessage by non-member throws', () => {
    const creator = randomUUID();
    const participant = randomUUID();
    const outsider = randomUUID();
    const convo = svc.createConversation(creator, [participant]);
    assert.throws(
      () => svc.sendMessage(convo.conversation_id, outsider, 'Intruder'),
      { message: 'Not a member of this conversation' },
    );
  });

  it('getMessages returns ordered list', () => {
    const creator = randomUUID();
    const participant = randomUUID();
    const convo = svc.createConversation(creator, [participant]);
    svc.sendMessage(convo.conversation_id, creator, 'First');
    svc.sendMessage(convo.conversation_id, creator, 'Second');
    svc.sendMessage(convo.conversation_id, participant, 'Third');

    const messages = svc.getMessages(convo.conversation_id);
    assert.equal(messages.length, 3);
    // All three messages should be present
    const bodies = messages.map((m: any) => m.body).sort();
    assert.deepEqual(bodies, ['First', 'Second', 'Third']);
    // Ordered DESC by created_at
    for (let i = 0; i < messages.length - 1; i++) {
      assert.ok(messages[i].created_at >= messages[i + 1].created_at);
    }
  });

  it('getConversations returns user conversations with unread count', () => {
    const userA = randomUUID();
    const userB = randomUUID();
    const convo = svc.createConversation(userA, [userB]);
    // userB sends 2 messages; userA has not read them
    svc.sendMessage(convo.conversation_id, userB, 'Hey');
    svc.sendMessage(convo.conversation_id, userB, 'Hello?');

    const convos = svc.getConversations(userA);
    assert.ok(convos.length >= 1);
    const found = convos.find((c: any) => c.conversation_id === convo.conversation_id);
    assert.ok(found);
    assert.equal(found.unread_count, 2);
  });

  it('markRead updates last_read_at', () => {
    const userA = randomUUID();
    const userB = randomUUID();
    const convo = svc.createConversation(userA, [userB]);
    svc.sendMessage(convo.conversation_id, userB, 'Msg');

    // Before markRead, last_read_at should be null
    const memberBefore = db.prepare(
      'SELECT last_read_at FROM community_conversation_members WHERE conversation_id = ? AND person_id = ?',
    ).get(convo.conversation_id, userA);
    assert.equal(memberBefore.last_read_at, null);

    svc.markRead(convo.conversation_id, userA);

    const memberAfter = db.prepare(
      'SELECT last_read_at FROM community_conversation_members WHERE conversation_id = ? AND person_id = ?',
    ).get(convo.conversation_id, userA);
    assert.ok(memberAfter.last_read_at);

    // After marking read, unread count should be 0
    const convos = svc.getConversations(userA);
    const found = convos.find((c: any) => c.conversation_id === convo.conversation_id);
    assert.equal(found.unread_count, 0);
  });
});
