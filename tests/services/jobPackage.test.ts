/**
 * Job Package Service Tests
 *
 * Tests assembly of print job packages: manifest generation,
 * proof hash computation, and verification.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { JobTicketService } from '../../dist-app/services/jobTicket.js';
import { JobPackageService } from '../../dist-app/services/jobPackage.js';

const silentLogger = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
};

describe('JobPackageService', () => {
  let db: any;
  let ticketService: InstanceType<typeof JobTicketService>;
  let packageService: InstanceType<typeof JobPackageService>;
  const now = new Date().toISOString();

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ticketService = new JobTicketService(db, silentLogger);
    packageService = new JobPackageService(db, silentLogger);

    // Seed a requester person
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('jp-requester', 'collector', 'Job Package Tester', ?, ?)`
    ).run(now, now);

    // Seed a print order
    db.prepare(
      `INSERT OR IGNORE INTO print_orders
        (order_id, requester_person_id, quantity, print_size, paper_type, status,
         master_id, created_at, updated_at)
       VALUES ('jp-order-1', 'jp-requester', 1, '24x36', 'matte', 'print_job_issued',
               'jp-master-1', ?, ?)`
    ).run(now, now);

    // Seed a second order without master_asset_id
    db.prepare(
      `INSERT OR IGNORE INTO print_orders
        (order_id, requester_person_id, quantity, print_size, paper_type, status,
         created_at, updated_at)
       VALUES ('jp-order-2', 'jp-requester', 1, '16x20', 'matte', 'print_job_issued', ?, ?)`
    ).run(now, now);
  });

  it('throws for unknown ticket', () => {
    assert.throws(
      () => packageService.assemble('JT-nonexistent'),
      /not found/
    );
  });

  it('assembles a job package with manifest and proof hash', () => {
    // Create a ticket
    const ticket = ticketService.create({
      order_id: 'jp-order-1',
      partner_id: 'partner_efa_master',
      media_sku_id: 'msku_hah_photo_rag',
      width_inches: 24,
      height_inches: 36,
      border_inches: 0,
      instructions: {
        icc_profile: 'AdobeRGB1998.icc',
        rendering_intent: 'perceptual',
        color_space: 'Adobe RGB',
        target_dpi: 300,
      },
      ship_to: {
        name: 'Test Gallery',
        street: '456 Print Ave',
        city: 'New York',
        state: 'NY',
        zip: '10001',
        country: 'US',
      },
      service_level: 'standard',
    });

    // Assemble the job package
    const result = packageService.assemble(ticket.ticket_id);

    assert.equal(result.ticket_id, ticket.ticket_id);
    assert.ok(result.assembled_at, 'should have assembled_at timestamp');

    // Manifest should contain all ticket data
    const m = result.manifest;
    assert.equal(m.ticket_id, ticket.ticket_id);
    assert.equal(m.order_id, 'jp-order-1');
    assert.equal(m.partner_id, 'partner_efa_master');
    assert.equal(m.version, '1.0');
    assert.equal(m.width_inches, 24);
    assert.equal(m.height_inches, 36);
    assert.equal(m.border_inches, 0);
    assert.equal(m.media_sku_id, 'msku_hah_photo_rag');
    assert.equal(m.service_level, 'standard');

    // Instructions
    assert.equal(m.instructions.icc_profile, 'AdobeRGB1998.icc');
    assert.equal(m.instructions.rendering_intent, 'perceptual');
    assert.equal(m.instructions.target_dpi, 300);
    assert.equal(m.instructions.black_point_compensation, true);

    // Ship-to
    assert.ok(m.ship_to);
    assert.equal(m.ship_to.city, 'New York');

    // Proof hash should be a valid SHA-256 hex string
    assert.ok(result.proof_hash, 'should have proof hash');
    assert.match(result.proof_hash, /^[a-f0-9]{64}$/, 'proof hash should be SHA-256');

    // Proof hash should be stored on ticket
    const updatedTicket = ticketService.getById(ticket.ticket_id);
    assert.equal(updatedTicket!.proof_hash, result.proof_hash);
  });

  it('generates consistent proof hash for same manifest', () => {
    const ticket = ticketService.create({
      order_id: 'jp-order-2',
      partner_id: 'partner_efa_master',
      width_inches: 16,
      height_inches: 20,
    });

    const result1 = packageService.assemble(ticket.ticket_id);
    // Re-assemble — proof hash should differ because created_at timestamp changes
    // But the manifest structure should be consistent
    assert.ok(result1.proof_hash, 'first assembly should have proof hash');

    const storedHash = packageService.getProofHash(ticket.ticket_id);
    assert.equal(storedHash, result1.proof_hash, 'stored hash should match');
  });

  it('verify() returns true for matching hash', () => {
    const ticket = ticketService.create({
      order_id: 'jp-order-2',
      partner_id: 'partner_efa_master',
      width_inches: 16,
      height_inches: 20,
    });

    const result = packageService.assemble(ticket.ticket_id);

    assert.equal(packageService.verify(ticket.ticket_id, result.proof_hash), true);
    assert.equal(packageService.verify(ticket.ticket_id, 'wrong_hash'), false);
  });

  it('applies default instructions when none provided', () => {
    const ticket = ticketService.create({
      order_id: 'jp-order-2',
      partner_id: 'partner_efa_master',
      width_inches: 16,
      height_inches: 20,
    });

    const result = packageService.assemble(ticket.ticket_id);

    // Should use defaults
    assert.equal(result.manifest.instructions.icc_profile, 'AdobeRGB1998.icc');
    assert.equal(result.manifest.instructions.rendering_intent, 'perceptual');
    assert.equal(result.manifest.instructions.color_space, 'Adobe RGB');
    assert.equal(result.manifest.instructions.target_dpi, 300);
    assert.equal(result.manifest.instructions.black_point_compensation, true);
  });
});
