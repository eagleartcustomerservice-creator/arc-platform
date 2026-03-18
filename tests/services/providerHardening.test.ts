/**
 * Provider Hardening Tests (Sprint P4)
 *
 * Tests idempotency keys, quote TTL validation, webhook replay protection,
 * Mirage hot-folder integration, and webhook outbox worker.
 *
 * 16 tests across 4 describe blocks.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { migrate } from '../../dist-app/db/migrate.js';
import { RichQuoteService } from '../../dist-app/services/richQuote.js';
import { JobPackageService } from '../../dist-app/services/jobPackage.js';
import { WebhookOutboxWorker } from '../../dist-app/jobs/webhookOutboxWorker.js';

const silentLogger = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
};

// ============================================================
// 1. IDEMPOTENCY KEYS (4 tests)
// ============================================================
describe('Idempotency Keys', () => {
  let db: any;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  it('stores an idempotency key with response after first insert', () => {
    const key = 'idem-test-001';
    const expiresAt = new Date(Date.now() + 86400000).toISOString();

    db.prepare(`
      INSERT INTO provider_idempotency_keys (
        idempotency_key, order_id, http_status, response_json, expires_at, created_at
      ) VALUES (?, ?, 201, ?, ?, ?)
    `).run(key, 'order-1', '{"success":true}', expiresAt, new Date().toISOString());

    const row: any = db.prepare(
      `SELECT * FROM provider_idempotency_keys WHERE idempotency_key = ?`
    ).get(key);

    assert.ok(row, 'Idempotency key should be stored');
    assert.equal(row.http_status, 201);
    assert.equal(row.response_json, '{"success":true}');
  });

  it('rejects duplicate idempotency key (INSERT OR IGNORE)', () => {
    const key = 'idem-test-002';
    const expiresAt = new Date(Date.now() + 86400000).toISOString();

    db.prepare(`
      INSERT INTO provider_idempotency_keys (
        idempotency_key, order_id, http_status, response_json, expires_at, created_at
      ) VALUES (?, ?, 201, ?, ?, ?)
    `).run(key, 'order-2a', '{"first":true}', expiresAt, new Date().toISOString());

    // Attempt duplicate — should be ignored
    db.prepare(`
      INSERT OR IGNORE INTO provider_idempotency_keys (
        idempotency_key, order_id, http_status, response_json, expires_at, created_at
      ) VALUES (?, ?, 201, ?, ?, ?)
    `).run(key, 'order-2b', '{"second":true}', expiresAt, new Date().toISOString());

    const row: any = db.prepare(
      `SELECT * FROM provider_idempotency_keys WHERE idempotency_key = ?`
    ).get(key);

    assert.equal(row.order_id, 'order-2a', 'First insert should win');
    assert.equal(row.response_json, '{"first":true}');
  });

  it('expired idempotency key is excluded by datetime filter', () => {
    const key = 'idem-test-003';
    const expired = new Date(Date.now() - 86400000).toISOString(); // yesterday

    db.prepare(`
      INSERT INTO provider_idempotency_keys (
        idempotency_key, order_id, http_status, response_json, expires_at, created_at
      ) VALUES (?, ?, 201, ?, ?, ?)
    `).run(key, 'order-3', '{"expired":true}', expired, new Date().toISOString());

    const row: any = db.prepare(
      `SELECT * FROM provider_idempotency_keys WHERE idempotency_key = ? AND expires_at > datetime('now')`
    ).get(key);

    assert.equal(row, undefined, 'Expired key should not be returned');
  });

  it('UNIQUE partner_order_id index prevents duplicate orders', () => {
    // Insert a print order with a partner_order_id (satisfying all NOT NULL columns)
    db.prepare(`
      INSERT INTO print_orders (
        order_id, master_id, requester_person_id, quantity, print_size, paper_type,
        status, partner_order_id, created_at, updated_at
      ) VALUES (
        'po-idem-1', 'ma-1', 'person-test', 1, '24x36', 'photo_rag',
        'print_intent_created', 'partner-ext-001', datetime('now'), datetime('now')
      )
    `).run();

    // Attempting duplicate partner_order_id should fail
    assert.throws(() => {
      db.prepare(`
        INSERT INTO print_orders (
          order_id, master_id, requester_person_id, quantity, print_size, paper_type,
          status, partner_order_id, created_at, updated_at
        ) VALUES (
          'po-idem-2', 'ma-2', 'person-test', 1, '24x36', 'photo_rag',
          'print_intent_created', 'partner-ext-001', datetime('now'), datetime('now')
        )
      `).run();
    }, /UNIQUE constraint/);
  });
});

// ============================================================
// 2. QUOTE PERSISTENCE + TTL VALIDATION (4 tests)
// ============================================================
describe('Quote Persistence & TTL', () => {
  let db: any;
  let richQuoteService: InstanceType<typeof RichQuoteService>;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    richQuoteService = new RichQuoteService(db, silentLogger);
  });

  it('persists a rich quote to provider_quotes table', () => {
    const quote = richQuoteService.generateQuote({
      partner_id: 'partner_efa_master',
      order_id: 'quote-test-1',
      media_sku_id: 'msku_hah_photo_rag',
      width_inches: 24,
      height_inches: 36,
      quantity: 1,
    });

    const row: any = db.prepare(
      `SELECT * FROM provider_quotes WHERE quote_id = ?`
    ).get(quote.quote_id);

    assert.ok(row, 'Quote should be persisted');
    assert.equal(row.partner_id, 'partner_efa_master');
    assert.equal(row.quote_type, 'rich');
    assert.ok(row.snapshot_json, 'Should have snapshot JSON');
  });

  it('lookupQuote returns persisted quote', () => {
    const quote = richQuoteService.generateQuote({
      partner_id: 'partner_efa_master',
      order_id: 'quote-test-2',
      media_sku_id: 'msku_hah_photo_rag',
      width_inches: 24,
      height_inches: 36,
      quantity: 1,
    });

    const found = richQuoteService.lookupQuote(quote.quote_id);
    assert.ok(found, 'Should find the quote');
    assert.equal(found!.quote_id, quote.quote_id);
  });

  it('validateQuote returns valid for unexpired quote', () => {
    const quote = richQuoteService.generateQuote({
      partner_id: 'partner_efa_master',
      order_id: 'quote-test-3',
      media_sku_id: 'msku_hah_photo_rag',
      width_inches: 24,
      height_inches: 36,
      quantity: 1,
    });

    const result = richQuoteService.validateQuote(quote.quote_id);
    assert.equal(result.valid, true);
    assert.ok(result.quote, 'Should return parsed quote snapshot');
  });

  it('validateQuote returns invalid for expired quote', () => {
    // Manually insert an expired quote
    const expiredId = 'QT-EXPIRED-001';
    db.prepare(`
      INSERT INTO provider_quotes (
        quote_id, partner_id, order_id, quote_type,
        total_cents, valid_until, snapshot_json, created_at
      ) VALUES (?, ?, ?, 'rich', 5000, ?, '{}', ?)
    `).run(
      expiredId,
      'partner_efa_master',
      'expired-order',
      new Date(Date.now() - 86400000).toISOString(),
      new Date().toISOString(),
    );

    const result = richQuoteService.validateQuote(expiredId);
    assert.equal(result.valid, false);
    assert.ok(result.error?.includes('expired'), 'Error should mention expired');
  });
});

// ============================================================
// 3. WEBHOOK REPLAY PROTECTION (4 tests)
// ============================================================
describe('Webhook Replay Protection', () => {
  let db: any;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  it('provider_event_id column exists on partner_webhook_log', () => {
    const info: any[] = db.pragma('table_info(partner_webhook_log)');
    const col = info.find((c: any) => c.name === 'provider_event_id');
    assert.ok(col, 'provider_event_id column should exist');
  });

  it('allows first webhook with a provider_event_id', () => {
    db.prepare(`
      INSERT INTO partner_webhook_log (
        webhook_id, partner_id, event_type, payload_json, provider_event_id,
        received_at, processed
      ) VALUES (?, ?, ?, ?, ?, ?, 1)
    `).run('wh-rp-1', 'partner-1', 'order.shipped', '{}', 'evt-nonce-001', new Date().toISOString());

    const row: any = db.prepare(
      `SELECT * FROM partner_webhook_log WHERE webhook_id = 'wh-rp-1'`
    ).get();
    assert.equal(row.provider_event_id, 'evt-nonce-001');
  });

  it('rejects duplicate provider_event_id from same partner (UNIQUE index)', () => {
    db.prepare(`
      INSERT INTO partner_webhook_log (
        webhook_id, partner_id, event_type, payload_json, provider_event_id,
        received_at, processed
      ) VALUES (?, ?, ?, ?, ?, ?, 1)
    `).run('wh-rp-2a', 'partner-replay', 'order.delivered', '{}', 'evt-nonce-dup', new Date().toISOString());

    assert.throws(() => {
      db.prepare(`
        INSERT INTO partner_webhook_log (
          webhook_id, partner_id, event_type, payload_json, provider_event_id,
          received_at, processed
        ) VALUES (?, ?, ?, ?, ?, ?, 1)
      `).run('wh-rp-2b', 'partner-replay', 'order.delivered', '{}', 'evt-nonce-dup', new Date().toISOString());
    }, /UNIQUE constraint/);
  });

  it('allows same provider_event_id from different partners', () => {
    const nonce = 'evt-shared-nonce';

    db.prepare(`
      INSERT INTO partner_webhook_log (
        webhook_id, partner_id, event_type, payload_json, provider_event_id,
        received_at, processed
      ) VALUES (?, ?, ?, ?, ?, ?, 1)
    `).run('wh-rp-3a', 'partner-A', 'order.shipped', '{}', nonce, new Date().toISOString());

    // Different partner, same nonce — should succeed
    db.prepare(`
      INSERT INTO partner_webhook_log (
        webhook_id, partner_id, event_type, payload_json, provider_event_id,
        received_at, processed
      ) VALUES (?, ?, ?, ?, ?, ?, 1)
    `).run('wh-rp-3b', 'partner-B', 'order.shipped', '{}', nonce, new Date().toISOString());

    const count: any = db.prepare(
      `SELECT COUNT(*) as c FROM partner_webhook_log WHERE provider_event_id = ?`
    ).get(nonce);
    assert.equal(count.c, 2, 'Same nonce from different partners should be allowed');
  });
});

// ============================================================
// 4. MIRAGE HOT-FOLDER + OUTBOX WORKER (4 tests)
// ============================================================
describe('Mirage Hot-Folder & Outbox Worker', () => {
  let db: any;
  let tmpDir: string;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arc-mirage-test-'));

    // Seed required partner for job ticket creation
    db.prepare(`
      INSERT OR IGNORE INTO print_partners (partner_id, partner_name, created_at)
      VALUES ('partner_efa_master', 'EFA Master', datetime('now'))
    `).run();
  });

  after(() => {
    // Cleanup temp directory
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  });

  it('writes job.json and proof.sha256 when outputDir is configured', () => {
    const outputDir = path.join(tmpDir, 'output');

    // Seed a ticket
    db.prepare(`
      INSERT INTO provider_job_tickets (
        ticket_id, order_id, partner_id, width_inches, height_inches, border_inches,
        service_level, status, created_at
      ) VALUES ('tk-mirage-1', 'ord-mirage-1', 'partner_efa_master', 24, 36, 0, 'standard', 'created', datetime('now'))
    `).run();

    const service = new JobPackageService(db, silentLogger, {
      outputDir,
      mirageHotfolder: null,
    });

    const result = service.assemble('tk-mirage-1');
    assert.ok(result.proof_hash, 'Should have proof hash');

    const jobDir = path.join(outputDir, 'job-tk-mirage-1');
    assert.ok(fs.existsSync(path.join(jobDir, 'job.json')), 'job.json should be written');
    assert.ok(fs.existsSync(path.join(jobDir, 'proof.sha256')), 'proof.sha256 should be written');
  });

  it('drops Mirage pointer JSON when mirageHotfolder is configured', () => {
    const outputDir = path.join(tmpDir, 'output2');
    const hotfolder = path.join(tmpDir, 'mirage');

    db.prepare(`
      INSERT INTO provider_job_tickets (
        ticket_id, order_id, partner_id, width_inches, height_inches, border_inches,
        service_level, status, created_at
      ) VALUES ('tk-mirage-2', 'ord-mirage-2', 'partner_efa_master', 24, 36, 0, 'standard', 'created', datetime('now'))
    `).run();

    const service = new JobPackageService(db, silentLogger, {
      outputDir,
      mirageHotfolder: hotfolder,
    });

    service.assemble('tk-mirage-2');

    const pointerPath = path.join(hotfolder, 'tk-mirage-2.json');
    assert.ok(fs.existsSync(pointerPath), 'Mirage pointer should exist');

    const pointer = JSON.parse(fs.readFileSync(pointerPath, 'utf-8'));
    assert.equal(pointer.ticket_id, 'tk-mirage-2');
    assert.ok(pointer.proof_hash, 'Pointer should include proof hash');
    assert.ok(pointer.job_dir, 'Pointer should include job_dir');
  });

  it('webhook outbox worker marks pending deliveries as success in dev mode', async () => {
    const now = Math.floor(Date.now() / 1000);

    // Seed developer account (matching actual schema columns)
    db.prepare(`
      INSERT OR IGNORE INTO developer_accounts (
        developer_id, user_id, tier, account_status, created_at, updated_at
      ) VALUES ('dev-outbox-1', 'user-outbox-1', 'free', 'active', ?, ?)
    `).run(now, now);

    // Seed an active endpoint (integer timestamps)
    db.prepare(`
      INSERT OR IGNORE INTO webhook_endpoints (
        endpoint_id, developer_id, url, secret, events, is_active, created_at, updated_at
      ) VALUES ('ep-outbox-1', 'dev-outbox-1', 'https://example.com/hook', 'secret123', '["test.event"]', 1, ?, ?)
    `).run(now, now);

    // Insert a pending delivery
    db.prepare(`
      INSERT INTO webhook_deliveries (
        delivery_id, endpoint_id, event_id, event_type,
        payload, status, attempt_number, created_at
      ) VALUES ('del-outbox-1', 'ep-outbox-1', 'evt-1', 'test.event', '{"data":"test"}', 'pending', 1, ?)
    `).run(now);

    // Run worker (no httpClient = dev mode = auto-success)
    const worker = new WebhookOutboxWorker(db, { batchSize: 10 }, silentLogger);
    const processed = await worker.processBatch();

    assert.ok(processed >= 1, 'Should process at least 1 delivery');

    const delivery: any = db.prepare(
      `SELECT status FROM webhook_deliveries WHERE delivery_id = 'del-outbox-1'`
    ).get();
    assert.equal(delivery.status, 'success', 'Delivery should be marked as success');
  });

  it('webhook outbox worker reports stats correctly', () => {
    const worker = new WebhookOutboxWorker(db, {}, silentLogger);
    const stats = worker.getStats();

    assert.ok(typeof stats.pending === 'number');
    assert.ok(typeof stats.success === 'number');
    assert.ok(typeof stats.retrying === 'number');
    assert.ok(typeof stats.failed === 'number');
    assert.ok(stats.success >= 1, 'Should have at least 1 success from previous test');
  });
});
