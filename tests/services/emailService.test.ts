import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';

describe('EmailServiceImpl', () => {
  let db: any;
  let service: any;

  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.EMAIL_ENABLED = 'true';
    process.env.SENDGRID_API_KEY = 'test-key';
    process.env.EMAIL_PROVIDER = 'console';
    db = migrate();

    const now = new Date().toISOString();
    // Seed a person for preference tests
    db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
      VALUES ('email-person-1', 'collector', 'Email Test User', 'test@example.com', ?, ?)`).run(now, now);

    const { EmailServiceImpl } = await import('../../dist-app/services/emailService-impl.js');
    service = new EmailServiceImpl(db, console);
  });

  it('should report as enabled', () => {
    assert.equal(service.isEnabled(), true);
  });

  it('should queue an email and return email_id', () => {
    const id = service.queue({
      to: 'buyer@example.com',
      subject: 'Order Confirmed',
      template: 'order_confirmed',
      data: { order_id: 'ORD-001', total: '$150.00' },
    });

    assert.ok(id, 'Should return email_id');

    const row: any = db.prepare('SELECT * FROM email_queue WHERE email_id = ?').get(id);
    assert.equal(row.recipient_email, 'buyer@example.com');
    assert.equal(row.template, 'order_confirmed');
    assert.equal(row.status, 'pending');
    assert.ok(row.html_body.includes('Order Confirmed'));
    assert.ok(row.text_body.includes('ORD-001'));
  });

  it('should respect idempotency key', () => {
    const id1 = service.queue({
      to: 'buyer@example.com',
      subject: 'Test',
      template: 'welcome',
      idempotencyKey: 'unique-key-1',
    });
    const id2 = service.queue({
      to: 'buyer@example.com',
      subject: 'Test',
      template: 'welcome',
      idempotencyKey: 'unique-key-1',
    });

    assert.equal(id1, id2, 'Same idempotency key should return same email_id');
  });

  it('should process queue with console provider', async () => {
    // Queue a fresh email
    service.queue({
      to: 'batch@example.com',
      subject: 'Batch Test',
      template: 'welcome',
    });

    const result = await service.processQueue(10);
    assert.ok(result.sent >= 1, 'Should send at least 1 email');
    assert.equal(result.failed, 0);
  });

  it('should mark sent emails correctly', async () => {
    const id = service.queue({
      to: 'sent-check@example.com',
      subject: 'Sent Check',
      template: 'password_changed',
    });

    await service.processQueue(10);

    const row: any = db.prepare('SELECT * FROM email_queue WHERE email_id = ?').get(id);
    assert.equal(row.status, 'sent');
    assert.ok(row.sent_at);
    assert.ok(row.provider_message_id);
  });

  it('should get email status by id', () => {
    const id = service.queue({
      to: 'status@example.com',
      subject: 'Status Check',
      template: 'welcome',
    });

    const status = service.getEmailStatus(id);
    assert.ok(status);
    assert.equal(status.email_id, id);
    assert.equal(status.status, 'pending');
  });

  it('should cancel a pending email', () => {
    const id = service.queue({
      to: 'cancel@example.com',
      subject: 'Cancel Me',
      template: 'welcome',
    });

    const cancelled = service.cancelEmail(id);
    assert.equal(cancelled, true);

    const row: any = db.prepare('SELECT status FROM email_queue WHERE email_id = ?').get(id);
    assert.equal(row.status, 'cancelled');
  });

  it('should skip email when user opts out', () => {
    service.updatePreference('email-person-1', 'marketing', false);

    const id = service.queue({
      to: 'test@example.com',
      subject: 'Marketing',
      template: 'welcome',
      personId: 'email-person-1',
      eventType: 'marketing',
    });

    assert.equal(id, null, 'Should return null when user opts out');
  });

  it('should manage preferences', () => {
    service.updatePreference('email-person-1', 'order_updates', true);
    service.updatePreference('email-person-1', 'marketing', false);

    const prefs = service.getPreferences('email-person-1');
    assert.ok(prefs.length >= 2);

    const marketing = prefs.find((p: any) => p.event_type === 'marketing');
    assert.equal(marketing?.enabled, 0);
  });

  it('should return stats', () => {
    const stats = service.getStats(30);
    assert.ok(stats.total > 0);
    assert.ok(typeof stats.by_status === 'object');
    assert.ok(typeof stats.by_template === 'object');
    assert.equal(typeof stats.avg_delivery_attempts, 'number');
  });

  it('should render all template types without error', () => {
    const templates = [
      'order_confirmed', 'order_shipped', 'order_delivered', 'order_cancelled', 'order_refunded',
      'artwork_certified', 'edition_sold', 'payout_completed', 'payout_failed',
      'qc_passed', 'qc_failed', 'print_job_assigned',
      'token_minted', 'token_transferred',
      'welcome', 'password_reset', 'password_changed', 'login_alert',
    ];

    for (const tmpl of templates) {
      const id = service.queue({
        to: `template-${tmpl}@example.com`,
        subject: `Template: ${tmpl}`,
        template: tmpl,
        data: { order_id: 'ORD-1', title: 'Test Art', amount: '$100', token_id: 'TOK-1' },
      });
      assert.ok(id, `Template ${tmpl} should queue successfully`);

      const row: any = db.prepare('SELECT html_body, text_body FROM email_queue WHERE email_id = ?').get(id);
      assert.ok(row.html_body.length > 100, `Template ${tmpl} should render HTML`);
      assert.ok(row.text_body.length > 10, `Template ${tmpl} should render text`);
    }
  });
});
