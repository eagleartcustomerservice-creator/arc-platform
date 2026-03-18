/**
 * RecurringInvoiceScheduler -- test suite
 *
 * Covers: invoice generation for due schedules, auto_send with issue+email,
 *         schedule completion on end_date, next_run_date advancement,
 *         error counting, paused-schedule skipping, empty sweep, multi-schedule.
 *
 * ~10 tests across 1 describe block.
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { RecurringInvoiceScheduler } from '../../dist-app/jobs/recurringInvoiceScheduler.js';
import { RecurringInvoiceService } from '../../dist-app/services/recurringInvoiceService.js';
import { BillingService } from '../../dist-app/services/billingService.js';
import { LedgerService } from '../../dist-app/services/ledger.js';

// -- Silent logger ---------------------------------------------------------------

const logger = { info: () => {}, warn: () => {}, error: () => {}, fatal: () => {} };

// -- Helpers ---------------------------------------------------------------------

let counter = 0;
function uid(prefix = 'test') {
  return `${prefix}-${Date.now()}-${++counter}`;
}

function seedPerson(db: any, personId?: string): string {
  const id = personId ?? uid('person');
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Test User', ?, ?)`,
  ).run(id, now, now);
  return id;
}

/**
 * Spy-style mock for BillingEmailService.
 * Records calls so tests can verify auto_send behavior.
 */
class SpyBillingEmail {
  calls: { method: string; args: any[] }[] = [];

  sendInvoiceReady(invoice: any): string | null {
    this.calls.push({ method: 'sendInvoiceReady', args: [invoice] });
    return `email-${this.calls.length}`;
  }

  sendRecurringInvoiceGenerated(invoice: any, schedule: any): string | null {
    this.calls.push({ method: 'sendRecurringInvoiceGenerated', args: [invoice, schedule] });
    return `email-${this.calls.length}`;
  }

  sendRecurringScheduleCompleted(schedule: any): string | null {
    this.calls.push({ method: 'sendRecurringScheduleCompleted', args: [schedule] });
    return `email-${this.calls.length}`;
  }

  reset() {
    this.calls = [];
  }
}

// -- Create schedule helper that is already "due" (start_date in past) -----------

interface CreateOpts {
  auto_send?: boolean;
  end_date?: string;
  frequency?: 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly';
  startDate?: string;
}

function createDueSchedule(
  recurringSvc: RecurringInvoiceService,
  accountId: string,
  opts: CreateOpts = {},
): string {
  const startDate = opts.startDate ?? '2025-01-01T00:00:00.000Z';
  const scheduleId = recurringSvc.createSchedule({
    account_id: accountId,
    frequency: opts.frequency ?? 'monthly',
    start_date: startDate,
    end_date: opts.end_date,
    auto_send: opts.auto_send ?? false,
    created_by: 'test-user',
    lines: [
      { description: 'Monthly print service', quantity: 1, unit_price_cents: 10000 },
    ],
  });

  // Activate it (DRAFT -> ACTIVE), which keeps next_run_date = start_date
  recurringSvc.activateSchedule(scheduleId);

  return scheduleId;
}

// ================================================================================
// Tests
// ================================================================================

describe('RecurringInvoiceScheduler', () => {
  let db: any;
  let ledger: LedgerService;
  let billing: BillingService;
  let recurringSvc: RecurringInvoiceService;
  let spyEmail: SpyBillingEmail;
  let scheduler: RecurringInvoiceScheduler;
  let accountId: string;

  before(() => {
    process.env.NODE_ENV = 'test';
  });

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');

    const personId = seedPerson(db);
    ledger = new LedgerService(db, logger);
    billing = new BillingService(db, ledger, logger);

    accountId = billing.createAccount({
      account_type: 'person',
      name: 'Recurring Test Account',
      default_email: 'recurring@example.com',
      person_id: personId,
    });

    recurringSvc = new RecurringInvoiceService(db, billing, logger);
    spyEmail = new SpyBillingEmail();
    scheduler = new RecurringInvoiceScheduler(
      recurringSvc,
      billing,
      spyEmail as any,
      logger,
    );
  });

  after(() => {
    // Final cleanup handled by individual test afterEach-style close
  });

  // Utility to close db after each test to avoid WAL locks
  function cleanup() {
    try { db?.close(); } catch { /* ignore */ }
  }

  // --------------------------------------------------------------------------
  // 1. run() generates invoices for due schedules
  // --------------------------------------------------------------------------
  it('run() generates an invoice for a due schedule', async () => {
    createDueSchedule(recurringSvc, accountId);

    const result = await scheduler.run();
    assert.ok(result.generated >= 1, 'should generate at least 1 invoice');

    // Verify an invoice was created via the log
    const schedules = recurringSvc.listAll().schedules;
    const history = recurringSvc.getHistory(schedules[0].schedule_id);
    assert.ok(history.length >= 1, 'should have at least 1 generation log entry');

    cleanup();
  });

  // --------------------------------------------------------------------------
  // 2. run() returns correct result shape { generated, errors, completed }
  // --------------------------------------------------------------------------
  it('run() returns { generated: 1, errors: 0, completed: 0 } for single due schedule', async () => {
    createDueSchedule(recurringSvc, accountId);

    const result = await scheduler.run();
    assert.equal(result.generated, 1);
    assert.equal(result.errors, 0);
    assert.equal(result.completed, 0);

    cleanup();
  });

  // --------------------------------------------------------------------------
  // 3. run() does not generate for non-due schedules (future next_run_date)
  // --------------------------------------------------------------------------
  it('run() does not generate for schedules with future next_run_date', async () => {
    // Start date far in the future so next_run_date is not <= now
    const futureDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    createDueSchedule(recurringSvc, accountId, { startDate: futureDate });

    const result = await scheduler.run();
    assert.equal(result.generated, 0, 'should not generate any invoice');
    assert.equal(result.errors, 0);
    assert.equal(result.completed, 0);

    cleanup();
  });

  // --------------------------------------------------------------------------
  // 4. run() completes schedules past end_date
  // --------------------------------------------------------------------------
  it('run() completes a schedule when next_run_date > end_date', async () => {
    // Start date in the past with end_date between start and next-run-after-advance.
    // Monthly schedule starting 2025-01-01 advances to 2025-02-01 after generation.
    // end_date of 2025-01-15 means 2025-02-01 > 2025-01-15 => completed.
    const scheduleId = createDueSchedule(recurringSvc, accountId, {
      startDate: '2025-01-01T00:00:00.000Z',
      end_date: '2025-01-15T00:00:00.000Z',
    });

    const result = await scheduler.run();
    assert.ok(result.generated >= 1, 'should generate at least 1 invoice');
    assert.ok(result.completed >= 1, 'should complete at least 1 schedule');

    const updated = recurringSvc.getSchedule(scheduleId);
    assert.equal(updated!.status, 'completed');

    cleanup();
  });

  // --------------------------------------------------------------------------
  // 5. run() with auto_send issues and emails the invoice
  // --------------------------------------------------------------------------
  it('run() with auto_send issues the invoice and sends email', async () => {
    createDueSchedule(recurringSvc, accountId, { auto_send: true });

    const result = await scheduler.run();
    assert.equal(result.generated, 1);

    // The scheduler should have called billingService.issueInvoice()
    // which transitions draft -> open, then billingEmail.sendInvoiceReady()
    const readyCalls = spyEmail.calls.filter(c => c.method === 'sendInvoiceReady');
    assert.ok(readyCalls.length >= 1, 'should call sendInvoiceReady at least once');

    // Verify the invoice is in OPEN status (issued)
    const history = recurringSvc.getHistory(
      recurringSvc.listAll().schedules[0].schedule_id,
    );
    const invoiceId = history[0].invoice_id;
    const invoice = billing.getInvoice(invoiceId);
    assert.equal(invoice!.status, 'open', 'auto_send should issue the invoice to open status');

    cleanup();
  });

  // --------------------------------------------------------------------------
  // 6. run() handles multiple due schedules
  // --------------------------------------------------------------------------
  it('run() handles multiple due schedules', async () => {
    createDueSchedule(recurringSvc, accountId);
    createDueSchedule(recurringSvc, accountId, { frequency: 'weekly' });
    createDueSchedule(recurringSvc, accountId, { frequency: 'quarterly' });

    const result = await scheduler.run();
    assert.equal(result.generated, 3, 'should generate 3 invoices');
    assert.equal(result.errors, 0);

    cleanup();
  });

  // --------------------------------------------------------------------------
  // 7. run() counts errors for failed generations
  // --------------------------------------------------------------------------
  it('run() counts errors when generation fails', async () => {
    const scheduleId = createDueSchedule(recurringSvc, accountId);

    // Sabotage: delete the schedule lines so generateInvoice() throws RECURRING_NO_LINES
    db.prepare('DELETE FROM recurring_schedule_line WHERE schedule_id = ?').run(scheduleId);

    const result = await scheduler.run();
    assert.equal(result.errors, 1, 'should count 1 error');
    assert.equal(result.generated, 0, 'should not count as generated');

    cleanup();
  });

  // --------------------------------------------------------------------------
  // 8. run() skips paused schedules
  // --------------------------------------------------------------------------
  it('run() skips paused schedules', async () => {
    const scheduleId = createDueSchedule(recurringSvc, accountId);

    // Pause the schedule (ACTIVE -> PAUSED)
    recurringSvc.pauseSchedule(scheduleId);

    const result = await scheduler.run();
    // getDueSchedules() only returns status = 'active', so paused is skipped
    assert.equal(result.generated, 0);
    assert.equal(result.errors, 0);
    assert.equal(result.completed, 0);

    cleanup();
  });

  // --------------------------------------------------------------------------
  // 9. run() with no due schedules returns all zeros
  // --------------------------------------------------------------------------
  it('run() with no due schedules returns { generated: 0, errors: 0, completed: 0 }', async () => {
    // Empty DB -- no schedules at all
    const result = await scheduler.run();
    assert.equal(result.generated, 0);
    assert.equal(result.errors, 0);
    assert.equal(result.completed, 0);

    cleanup();
  });

  // --------------------------------------------------------------------------
  // 10. run() advances next_run_date after generation
  // --------------------------------------------------------------------------
  it('run() advances next_run_date after generating an invoice', async () => {
    const scheduleId = createDueSchedule(recurringSvc, accountId, {
      startDate: '2025-01-01T00:00:00.000Z',
      frequency: 'monthly',
    });

    // Before run: next_run_date should be 2025-01-01
    const before = recurringSvc.getSchedule(scheduleId);
    assert.equal(before!.next_run_date, '2025-01-01T00:00:00.000Z');

    await scheduler.run();

    // After run: next_run_date should have advanced by 1 month -> 2025-02-01
    const afterRun = recurringSvc.getSchedule(scheduleId);
    const nextDate = new Date(afterRun!.next_run_date);
    assert.equal(nextDate.getUTCMonth(), 1, 'month should be February (index 1)');
    assert.equal(nextDate.getUTCFullYear(), 2025);

    cleanup();
  });
});
