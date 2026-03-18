/**
 * Job Ticket Service Tests
 *
 * Tests creation, validation, and retrieval of provider job tickets.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { JobTicketService } from '../../dist-app/services/jobTicket.js';

const silentLogger = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
};

describe('JobTicketService', () => {
  let db: any;
  let service: InstanceType<typeof JobTicketService>;
  const now = new Date().toISOString();

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    service = new JobTicketService(db, silentLogger);

    // Seed a requester person
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('jt-requester', 'collector', 'Job Ticket Tester', ?, ?)`
    ).run(now, now);

    // Seed a print order for ticket creation
    db.prepare(
      `INSERT OR IGNORE INTO print_orders
        (order_id, requester_person_id, quantity, print_size, paper_type, status, created_at, updated_at)
       VALUES ('jt-order-1', 'jt-requester', 1, '24x36', 'matte', 'print_job_issued', ?, ?)`
    ).run(now, now);

    db.prepare(
      `INSERT OR IGNORE INTO print_orders
        (order_id, requester_person_id, quantity, print_size, paper_type, status, created_at, updated_at)
       VALUES ('jt-order-2', 'jt-requester', 2, '16x20', 'glossy', 'claimed', ?, ?)`
    ).run(now, now);
  });

  it('validates a valid job ticket request', () => {
    const validation = service.validate({
      order_id: 'jt-order-1',
      partner_id: 'partner_efa_master',
      media_sku_id: 'msku_hah_photo_rag',
      width_inches: 24,
      height_inches: 36,
    });

    assert.equal(validation.valid, true);
    assert.equal(validation.errors.length, 0);
  });

  it('rejects ticket with unknown partner', () => {
    const validation = service.validate({
      order_id: 'jt-order-1',
      partner_id: 'partner_nonexistent',
      width_inches: 24,
      height_inches: 36,
    });

    assert.equal(validation.valid, false);
    assert.ok(validation.errors.some(e => e.includes('not found')));
  });

  it('rejects ticket with oversized dimensions', () => {
    const validation = service.validate({
      order_id: 'jt-order-1',
      partner_id: 'partner_efa_master',
      width_inches: 100,
      height_inches: 300,
    });

    assert.equal(validation.valid, false);
    assert.ok(validation.errors.some(e => e.includes('exceeds')));
  });

  it('creates a job ticket and retrieves it by ID', () => {
    const ticket = service.create({
      order_id: 'jt-order-1',
      partner_id: 'partner_efa_master',
      media_sku_id: 'msku_hah_photo_rag',
      width_inches: 24,
      height_inches: 36,
      border_inches: 0.5,
      instructions: {
        icc_profile: 'AdobeRGB1998.icc',
        rendering_intent: 'perceptual',
        color_space: 'Adobe RGB',
        target_dpi: 360,
      },
      ship_to: {
        name: 'Test Gallery',
        street: '123 Art St',
        city: 'Miami',
        state: 'FL',
        zip: '33101',
        country: 'US',
      },
      service_level: 'standard',
    });

    assert.ok(ticket.ticket_id.startsWith('JT-'), 'ticket_id should start with JT-');
    assert.equal(ticket.order_id, 'jt-order-1');
    assert.equal(ticket.partner_id, 'partner_efa_master');
    assert.equal(ticket.media_sku_id, 'msku_hah_photo_rag');
    assert.equal(ticket.width_inches, 24);
    assert.equal(ticket.height_inches, 36);
    assert.equal(ticket.border_inches, 0.5);
    assert.equal(ticket.status, 'created');
    assert.equal(ticket.service_level, 'standard');

    // Instructions should be parsed
    assert.ok(ticket.instructions);
    assert.equal(ticket.instructions!.icc_profile, 'AdobeRGB1998.icc');
    assert.equal(ticket.instructions!.target_dpi, 360);

    // Ship-to should be parsed
    assert.ok(ticket.ship_to);
    assert.equal(ticket.ship_to!.city, 'Miami');

    // Retrieve by ID
    const retrieved = service.getById(ticket.ticket_id);
    assert.ok(retrieved);
    assert.equal(retrieved!.ticket_id, ticket.ticket_id);
  });

  it('retrieves tickets by order ID', () => {
    // Create a second ticket for the same order
    service.create({
      order_id: 'jt-order-1',
      partner_id: 'partner_efa_master',
      width_inches: 16,
      height_inches: 20,
    });

    const tickets = service.getByOrderId('jt-order-1');
    assert.ok(tickets.length >= 2, 'should have at least 2 tickets for jt-order-1');
  });

  it('updates ticket status', () => {
    const ticket = service.create({
      order_id: 'jt-order-2',
      partner_id: 'partner_efa_master',
      width_inches: 16,
      height_inches: 20,
    });

    service.updateStatus(ticket.ticket_id, 'validated');
    const updated = service.getById(ticket.ticket_id);
    assert.equal(updated!.status, 'validated');

    service.updateStatus(ticket.ticket_id, 'queued');
    const queued = service.getById(ticket.ticket_id);
    assert.equal(queued!.status, 'queued');
  });

  it('rejects invalid status values', () => {
    const ticket = service.create({
      order_id: 'jt-order-2',
      partner_id: 'partner_efa_master',
      width_inches: 16,
      height_inches: 20,
    });

    assert.throws(
      () => service.updateStatus(ticket.ticket_id, 'invalid_status'),
      /Invalid ticket status/
    );
  });

  it('throws on validation failure during create', () => {
    assert.throws(
      () => service.create({
        order_id: 'jt-order-1',
        partner_id: 'partner_nonexistent',
        width_inches: 24,
        height_inches: 36,
      }),
      /validation failed/
    );
  });
});
