import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { EventService } from '../../../dist-app/src/services/community/eventService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let svc: EventService;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  svc = new EventService(db, silent);
});

after(() => { db?.close(); });

describe('EventService', () => {
  it('createEvent creates record', () => {
    const organizer = randomUUID();
    const ev = svc.createEvent(organizer, 'Art Night', 'exhibition', '2026-04-01T18:00:00Z', 'A fun art night');
    assert.ok(ev);
    assert.ok(ev.event_id);
    assert.equal(ev.title, 'Art Night');
    assert.equal(ev.event_type, 'exhibition');
    assert.equal(ev.organizer_id, organizer);
    assert.equal(ev.status, 'draft');
    assert.equal(ev.description, 'A fun art night');
  });

  it('publishEvent changes status', () => {
    const organizer = randomUUID();
    const ev = svc.createEvent(organizer, 'Launch Party', 'launch', '2026-05-01T20:00:00Z');
    assert.equal(ev.status, 'draft');
    const published = svc.publishEvent(ev.event_id);
    assert.equal(published.status, 'published');
    assert.equal(published.event_id, ev.event_id);
  });

  it('rsvp creates attendee and re-RSVP updates status', () => {
    const organizer = randomUUID();
    const person = randomUUID();
    const ev = svc.createEvent(organizer, 'Workshop', 'workshop', '2026-06-01T10:00:00Z');

    const att = svc.rsvp(ev.event_id, person, 'going');
    assert.ok(att);
    assert.equal(att.event_id, ev.event_id);
    assert.equal(att.person_id, person);
    assert.equal(att.rsvp_status, 'going');

    // Re-RSVP should update status
    const updated = svc.rsvp(ev.event_id, person, 'declined');
    assert.equal(updated.rsvp_status, 'declined');
    assert.equal(updated.person_id, person);
  });

  it('getAttendees returns list', () => {
    const organizer = randomUUID();
    const ev = svc.createEvent(organizer, 'Meetup', 'meetup', '2026-07-01T19:00:00Z');
    const p1 = randomUUID();
    const p2 = randomUUID();
    const p3 = randomUUID();

    svc.rsvp(ev.event_id, p1, 'going');
    svc.rsvp(ev.event_id, p2, 'interested');
    svc.rsvp(ev.event_id, p3, 'going');

    const attendees = svc.getAttendees(ev.event_id);
    assert.equal(attendees.length, 3);
    const personIds = attendees.map((a: any) => a.person_id);
    assert.ok(personIds.includes(p1));
    assert.ok(personIds.includes(p2));
    assert.ok(personIds.includes(p3));
  });
});
