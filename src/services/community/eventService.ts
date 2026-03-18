import { randomUUID } from 'crypto';

export class EventService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  createEvent(organizerId: string, title: string, eventType: string, startDate: string, description?: string, endDate?: string, location?: string, maxAttendees?: number): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO community_events (event_id, title, description, event_type, organizer_id, start_date, end_date, location, max_attendees, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)
    `).run(id, title, description ?? null, eventType, organizerId, startDate, endDate ?? null, location ?? null, maxAttendees ?? null, now, now);
    return this.db.prepare('SELECT * FROM community_events WHERE event_id = ?').get(id);
  }

  publishEvent(eventId: string): any {
    const now = new Date().toISOString();
    this.db.prepare('UPDATE community_events SET status = ?, updated_at = ? WHERE event_id = ?').run('published', now, eventId);
    return this.db.prepare('SELECT * FROM community_events WHERE event_id = ?').get(eventId);
  }

  rsvp(eventId: string, personId: string, status: string = 'going'): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    try {
      this.db.prepare(
        'INSERT INTO community_event_attendees (attendee_id, event_id, person_id, rsvp_status, created_at) VALUES (?, ?, ?, ?, ?)',
      ).run(id, eventId, personId, status, now);
    } catch (err: any) {
      if (err.message?.includes('UNIQUE constraint')) {
        this.db.prepare('UPDATE community_event_attendees SET rsvp_status = ? WHERE event_id = ? AND person_id = ?').run(status, eventId, personId);
        return this.db.prepare('SELECT * FROM community_event_attendees WHERE event_id = ? AND person_id = ?').get(eventId, personId);
      }
      throw err;
    }
    return this.db.prepare('SELECT * FROM community_event_attendees WHERE attendee_id = ?').get(id);
  }

  getAttendees(eventId: string): any[] {
    return this.db.prepare('SELECT * FROM community_event_attendees WHERE event_id = ? ORDER BY created_at').all(eventId);
  }

  getEvents(status?: string, limit: number = 20): any[] {
    if (status) {
      return this.db.prepare('SELECT * FROM community_events WHERE status = ? ORDER BY start_date LIMIT ?').all(status, limit);
    }
    return this.db.prepare('SELECT * FROM community_events ORDER BY start_date DESC LIMIT ?').all(limit);
  }

  getEvent(eventId: string): any {
    return this.db.prepare('SELECT * FROM community_events WHERE event_id = ?').get(eventId) ?? null;
  }
}
