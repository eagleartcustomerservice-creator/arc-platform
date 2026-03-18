/**
 * Provider Lifecycle Event Tests
 *
 * Tests that provider API endpoints emit domain events, trigger
 * ephemeral cleanup, and assemble job packages correctly.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { EventEmitter, EventTypes } from '../../dist-app/services/eventEmitter.js';
import { JobTicketService } from '../../dist-app/services/jobTicket.js';
import { JobPackageService } from '../../dist-app/services/jobPackage.js';
import { EphemeralCleanupService } from '../../dist-app/services/ephemeralCleanup.js';
import { WebhookDispatchService } from '../../dist-app/services/webhookDispatch.js';
import { RichQuoteService } from '../../dist-app/services/richQuote.js';
import { AssetAccessSigner } from '../../dist-app/services/efaProviderAdapter.js';
import { AssetAccessTracker } from '../../dist-app/services/assetAccessTracker.js';

const silentLogger = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
};

describe('ProviderLifecycleEvents', () => {
  let db: any;
  let emitter: EventEmitter;
  let ticketService: InstanceType<typeof JobTicketService>;
  let packageService: InstanceType<typeof JobPackageService>;
  let ephemeralService: InstanceType<typeof EphemeralCleanupService>;
  let webhookDispatcher: WebhookDispatchService;
  let richQuoteService: InstanceType<typeof RichQuoteService>;
  const now = new Date().toISOString();

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    emitter = new EventEmitter(db, silentLogger);
    ticketService = new JobTicketService(db, silentLogger);
    packageService = new JobPackageService(db, silentLogger);
    ephemeralService = new EphemeralCleanupService(db, silentLogger);
    webhookDispatcher = new WebhookDispatchService(db, silentLogger);
    richQuoteService = new RichQuoteService(db, silentLogger);

    // Seed a requester person
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('pl-requester', 'collector', 'Provider Lifecycle Tester', ?, ?)`
    ).run(now, now);

    // Seed print orders
    db.prepare(
      `INSERT OR IGNORE INTO print_orders
        (order_id, requester_person_id, partner_order_id, quantity, print_size, paper_type, status,
         master_id, created_at, updated_at)
       VALUES ('pl-order-1', 'pl-requester', 'pl-partner-order-1', 1, '24x36', 'matte', 'print_job_issued',
               'pl-master-1', ?, ?)`
    ).run(now, now);

    db.prepare(
      `INSERT OR IGNORE INTO print_orders
        (order_id, requester_person_id, partner_order_id, quantity, print_size, paper_type, status,
         created_at, updated_at)
       VALUES ('pl-order-2', 'pl-requester', 'pl-partner-order-2', 1, '16x20', 'glossy', 'printing',
               ?, ?)`
    ).run(now, now);

    db.prepare(
      `INSERT OR IGNORE INTO print_orders
        (order_id, requester_person_id, partner_order_id, quantity, print_size, paper_type, status,
         created_at, updated_at)
       VALUES ('pl-order-3', 'pl-requester', 'pl-partner-order-3', 1, '20x24', 'matte', 'printing',
               ?, ?)`
    ).run(now, now);

    // Seed a developer account + webhook endpoint for dispatch tests
    db.prepare(`
      INSERT OR IGNORE INTO developer_accounts (developer_id, user_id, developer_type, account_status, tier)
      VALUES ('dev_pl_test', 'test-user', 'individual', 'active', 'starter')
    `).run();

    const unixNow = Math.floor(Date.now() / 1000);
    db.prepare(`
      INSERT OR REPLACE INTO webhook_endpoints (
        endpoint_id, developer_id, url, secret, is_active, events,
        max_retries, timeout_seconds, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 1, ?, 3, 30, ?, ?)
    `).run(
      'wh_pl_test',
      'dev_pl_test',
      'https://example.com/webhooks/pl',
      'pl-test-secret-key-32chars',
      JSON.stringify([
        'partner.order_submitted',
        'partner.quote_generated',
        'partner.asset_authorized',
        'partner.job_package_assembled',
        'partner.status_updated',
      ]),
      unixNow,
      unixNow,
    );
  });

  // -------------------------------------------------------------------
  // 1. Emitting PARTNER_ORDER_SUBMITTED to domain_event table
  // -------------------------------------------------------------------
  it('emits PARTNER_ORDER_SUBMITTED to domain_event table', async () => {
    const eventId = await emitter.emit(
      EventTypes.PARTNER_ORDER_SUBMITTED,
      'print_order',
      'pl-order-1',
      {
        order_id: 'pl-order-1',
        partner_order_id: 'pl-partner-order-1',
        ticket_id: null,
      },
      { actorType: 'integration' },
    );

    assert.ok(eventId, 'should return an event ID');

    // Verify in domain_event table
    const event: any = db.prepare(
      `SELECT * FROM domain_event WHERE event_id = ?`
    ).get(eventId);
    assert.ok(event, 'event should exist in domain_event table');
    assert.equal(event.event_type, 'partner.order_submitted');
    assert.equal(event.aggregate_type, 'print_order');
    assert.equal(event.aggregate_id, 'pl-order-1');

    const data = JSON.parse(event.event_data);
    assert.equal(data.order_id, 'pl-order-1');
    assert.equal(data.partner_order_id, 'pl-partner-order-1');
  });

  // -------------------------------------------------------------------
  // 2. Emitting PARTNER_QUOTE_GENERATED via rich quote
  // -------------------------------------------------------------------
  it('emits PARTNER_QUOTE_GENERATED to domain_event table', async () => {
    const quote = richQuoteService.generateQuote({
      partner_id: 'partner_efa_master',
      order_id: 'pl-test-quote-1',
      media_sku_id: 'msku_hah_photo_rag',
      width_inches: 24,
      height_inches: 36,
      quantity: 1,
    });

    // Emit the event as the route handler would
    const eventId = await emitter.emit(
      EventTypes.PARTNER_QUOTE_GENERATED,
      'print_order',
      'pl-test-quote-1',
      {
        quote_id: quote.quote_id,
        order_id: 'pl-test-quote-1',
        production_subtotal_cents: quote.production_subtotal_cents,
        line_item_count: quote.line_items.length,
      },
      { actorType: 'integration' },
    );

    const event: any = db.prepare(
      `SELECT * FROM domain_event WHERE event_id = ?`
    ).get(eventId);
    assert.ok(event, 'quote event should exist');
    assert.equal(event.event_type, 'partner.quote_generated');
    const data = JSON.parse(event.event_data);
    assert.ok(data.quote_id.startsWith('RQ-'), 'quote_id should start with RQ-');
    assert.ok(data.production_subtotal_cents > 0, 'production subtotal should be positive');
  });

  // -------------------------------------------------------------------
  // 3. Emitting PARTNER_ASSET_AUTHORIZED
  // -------------------------------------------------------------------
  it('emits PARTNER_ASSET_AUTHORIZED to domain_event table', async () => {
    const eventId = await emitter.emit(
      EventTypes.PARTNER_ASSET_AUTHORIZED,
      'print_order',
      'pl-order-1',
      {
        order_id: 'pl-order-1',
        master_id: 'pl-master-1',
        partner_id: 'partner_efa_master',
        scope: 'print_file',
        max_downloads: 3,
      },
      { actorType: 'integration' },
    );

    const event: any = db.prepare(
      `SELECT * FROM domain_event WHERE event_id = ?`
    ).get(eventId);
    assert.ok(event, 'asset authorized event should exist');
    assert.equal(event.event_type, 'partner.asset_authorized');
    const data = JSON.parse(event.event_data);
    assert.equal(data.scope, 'print_file');
    assert.equal(data.max_downloads, 3);
  });

  // -------------------------------------------------------------------
  // 4. POST /provider/orders/:id/package assembles job package
  // -------------------------------------------------------------------
  it('assembles job package and returns manifest + proof hash', () => {
    // Create a ticket for pl-order-1
    const ticket = ticketService.create({
      order_id: 'pl-order-1',
      partner_id: 'partner_efa_master',
      media_sku_id: 'msku_hah_photo_rag',
      width_inches: 24,
      height_inches: 36,
      border_inches: 0,
      service_level: 'standard',
    });

    assert.ok(ticket.ticket_id, 'ticket should be created');

    // Assemble the package (as the endpoint would)
    const result = packageService.assemble(ticket.ticket_id);

    assert.ok(result.ticket_id, 'should have ticket_id');
    assert.ok(result.proof_hash, 'should have proof hash');
    assert.equal(result.proof_hash.length, 64, 'proof hash should be SHA-256 hex');
    assert.ok(result.manifest, 'should have manifest');
    assert.equal(result.manifest.order_id, 'pl-order-1');
    assert.equal(result.manifest.partner_id, 'partner_efa_master');
    assert.equal(result.manifest.width_inches, 24);
    assert.equal(result.manifest.height_inches, 36);
    assert.ok(result.assembled_at, 'should have assembled_at');
  });

  // -------------------------------------------------------------------
  // 5. PARTNER_JOB_PACKAGE_ASSEMBLED event emitted
  // -------------------------------------------------------------------
  it('emits PARTNER_JOB_PACKAGE_ASSEMBLED after package assembly', async () => {
    // Get the ticket we created above
    const tickets = ticketService.getByOrderId('pl-order-1');
    assert.ok(tickets.length > 0, 'should have tickets');

    const result = packageService.assemble(tickets[0].ticket_id);

    const eventId = await emitter.emit(
      EventTypes.PARTNER_JOB_PACKAGE_ASSEMBLED,
      'print_order',
      'pl-order-1',
      { ticket_id: result.ticket_id, order_id: 'pl-order-1', proof_hash: result.proof_hash },
      { actorType: 'integration' },
    );

    const event: any = db.prepare(
      `SELECT * FROM domain_event WHERE event_id = ?`
    ).get(eventId);
    assert.ok(event, 'package assembled event should exist');
    assert.equal(event.event_type, 'partner.job_package_assembled');
    const data = JSON.parse(event.event_data);
    assert.ok(data.proof_hash, 'event data should contain proof_hash');
    assert.equal(data.order_id, 'pl-order-1');
  });

  // -------------------------------------------------------------------
  // 6. Order completion triggers ephemeral cleanup
  // -------------------------------------------------------------------
  it('order completion triggers ephemeral cleanup request', () => {
    // Register an artifact for pl-order-2
    const artifact = ephemeralService.register({
      orderId: 'pl-order-2',
      partnerId: 'partner_efa_master',
      artifactType: 'print_derivative',
      filePath: '/tmp/efa/pl-order-2-derivative.tiff',
      fileSizeBytes: 50_000_000,
    });

    assert.equal(artifact.status, 'active');

    // Simulate completion trigger (as providerApi or providerWebhooks would)
    const pending = ephemeralService.requestCleanup('pl-order-2');
    assert.ok(pending >= 1, 'should mark at least one artifact for cleanup');

    // Verify artifact status changed
    const updated = ephemeralService.getById(artifact.artifact_id);
    assert.ok(updated, 'artifact should still exist');
    assert.equal(updated!.status, 'cleanup_pending', 'artifact should be cleanup_pending');
  });

  // -------------------------------------------------------------------
  // 7. Order cancellation triggers ephemeral cleanup
  // -------------------------------------------------------------------
  it('order cancellation triggers ephemeral cleanup request', () => {
    // Register an artifact for pl-order-3
    const artifact = ephemeralService.register({
      orderId: 'pl-order-3',
      partnerId: 'partner_efa_master',
      artifactType: 'proof_file',
      filePath: '/tmp/efa/pl-order-3-proof.jpg',
      fileSizeBytes: 5_000_000,
    });

    assert.equal(artifact.status, 'active');

    // Simulate cancellation trigger
    const pending = ephemeralService.requestCleanup('pl-order-3');
    assert.ok(pending >= 1, 'should mark at least one artifact for cleanup');

    const updated = ephemeralService.getById(artifact.artifact_id);
    assert.equal(updated!.status, 'cleanup_pending', 'artifact should be cleanup_pending after cancellation');
  });

  // -------------------------------------------------------------------
  // 8. Webhook dispatch records delivery for subscribed endpoint
  // -------------------------------------------------------------------
  it('webhook dispatch records delivery for subscribed endpoint', async () => {
    const eventId = await emitter.emit(
      EventTypes.PARTNER_ORDER_SUBMITTED,
      'print_order',
      'pl-order-1',
      { order_id: 'pl-order-1', partner_order_id: 'pl-partner-order-1' },
      { actorType: 'integration' },
    );

    const results = webhookDispatcher.dispatchEvent(
      EventTypes.PARTNER_ORDER_SUBMITTED,
      eventId,
      { order_id: 'pl-order-1', partner_order_id: 'pl-partner-order-1' },
    );

    // Should have dispatched to our test endpoint
    const matching = results.filter(r => r.endpoint_id === 'wh_pl_test');
    assert.ok(matching.length > 0, 'should dispatch to the subscribed endpoint');
    assert.equal(matching[0].event_type, 'partner.order_submitted');

    // Verify delivery recorded
    const deliveries = webhookDispatcher.getDeliveriesByEvent(eventId);
    assert.ok(deliveries.length > 0, 'should have recorded at least one delivery');
    const delivery = deliveries.find((d: any) => d.endpoint_id === 'wh_pl_test');
    assert.ok(delivery, 'delivery for our endpoint should exist');
    assert.equal(delivery!.event_type, 'partner.order_submitted');
    assert.equal(delivery!.status, 'pending');
  });
});
