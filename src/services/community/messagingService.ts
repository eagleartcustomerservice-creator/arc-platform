import { randomUUID } from 'crypto';

export class MessagingService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  createConversation(creatorId: string, participantIds: string[], title?: string): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    const type = participantIds.length > 1 ? 'group' : 'direct';

    this.db.prepare(`
      INSERT INTO community_conversations (conversation_id, type, title, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, type, title ?? null, creatorId, now, now);

    // Add creator as member
    const addMember = this.db.prepare(`
      INSERT INTO community_conversation_members (member_id, conversation_id, person_id, status, joined_at)
      VALUES (?, ?, ?, 'active', ?)
    `);

    const allMembers = [creatorId, ...participantIds.filter(p => p !== creatorId)];
    for (const personId of allMembers) {
      addMember.run(randomUUID(), id, personId, now);
    }

    this.logger.info?.({ conversation_id: id, members: allMembers.length }, 'Conversation created');
    return this.db.prepare('SELECT * FROM community_conversations WHERE conversation_id = ?').get(id);
  }

  sendMessage(conversationId: string, senderId: string, body: string, messageType: string = 'text'): any {
    // Verify sender is a member
    const member = this.db.prepare(
      `SELECT member_id FROM community_conversation_members WHERE conversation_id = ? AND person_id = ? AND status = 'active'`,
    ).get(conversationId, senderId);
    if (!member) throw new Error('Not a member of this conversation');

    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO community_messages (message_id, conversation_id, sender_id, body, message_type, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, conversationId, senderId, body, messageType, now);

    // Update conversation timestamp
    this.db.prepare('UPDATE community_conversations SET updated_at = ? WHERE conversation_id = ?').run(now, conversationId);

    return this.db.prepare('SELECT * FROM community_messages WHERE message_id = ?').get(id);
  }

  getMessages(conversationId: string, limit: number = 50, before?: string): any[] {
    if (before) {
      return this.db.prepare(
        `SELECT * FROM community_messages WHERE conversation_id = ? AND deleted_at IS NULL AND created_at < ? ORDER BY created_at DESC LIMIT ?`,
      ).all(conversationId, before, limit);
    }
    return this.db.prepare(
      `SELECT * FROM community_messages WHERE conversation_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT ?`,
    ).all(conversationId, limit);
  }

  getConversations(personId: string, limit: number = 20): any[] {
    return this.db.prepare(`
      SELECT c.*, cm.last_read_at, cm.status as member_status,
        (SELECT COUNT(*) FROM community_messages m
         WHERE m.conversation_id = c.conversation_id
         AND m.created_at > COALESCE(cm.last_read_at, '1970-01-01')
         AND m.sender_id != ?) as unread_count
      FROM community_conversations c
      JOIN community_conversation_members cm ON c.conversation_id = cm.conversation_id
      WHERE cm.person_id = ? AND cm.status != 'left'
      ORDER BY c.updated_at DESC LIMIT ?
    `).all(personId, personId, limit);
  }

  markRead(conversationId: string, personId: string): void {
    const now = new Date().toISOString();
    this.db.prepare(
      'UPDATE community_conversation_members SET last_read_at = ? WHERE conversation_id = ? AND person_id = ?',
    ).run(now, conversationId, personId);
  }

  getUnreadCount(personId: string): number {
    const row = this.db.prepare(`
      SELECT SUM(unread) as total FROM (
        SELECT
          (SELECT COUNT(*) FROM community_messages m
           WHERE m.conversation_id = c.conversation_id
           AND m.created_at > COALESCE(cm.last_read_at, '1970-01-01')
           AND m.sender_id != ?) as unread
        FROM community_conversations c
        JOIN community_conversation_members cm ON c.conversation_id = cm.conversation_id
        WHERE cm.person_id = ? AND cm.status = 'active'
      )
    `).get(personId, personId) as any;
    return row?.total ?? 0;
  }
}
