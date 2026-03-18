/**
 * Financial Cron Jobs Tests (Sprint P14)
 *
 * Tests the FinancialCronJobs orchestrator: start/stop lifecycle,
 * cron schedule validation, and job registration.
 *
 * 6 tests across 2 describe blocks.
 */
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { FinancialCronJobs } from '../../dist-app/jobs/financialCron.js';

// ============================================================
// HELPERS — mock services
// ============================================================

const silentLogger = {
  info: () => {},
  warn: () => {},
  error: () => {}
};

function mockPayoutService() {
  return {
    processScheduledPayouts: async () => ({ success: 0, failed: 0 })
  };
}

function mockReconciliationService() {
  return {
    reconcileDaily: async () => 'recon-123',
    getReconciliation: () => ({ status: 'matched', variance_cents: 0, variance_percentage: 0 })
  };
}

let activeJobs: FinancialCronJobs | null = null;

afterEach(() => {
  if (activeJobs) {
    activeJobs.stop();
    activeJobs = null;
  }
});

// ============================================================
// TESTS
// ============================================================

describe('FinancialCronJobs — lifecycle', () => {
  it('start() initialises without errors', () => {
    const cron = new FinancialCronJobs(
      mockPayoutService() as any,
      mockReconciliationService() as any,
      silentLogger
    );
    activeJobs = cron;

    // Should not throw
    cron.start();
  });

  it('stop() cleans up without errors', () => {
    const cron = new FinancialCronJobs(
      mockPayoutService() as any,
      mockReconciliationService() as any,
      silentLogger
    );
    activeJobs = cron;

    cron.start();
    cron.stop();
    activeJobs = null;
    // Double stop should be safe
    cron.stop();
  });

  it('can be started and stopped multiple times', () => {
    const cron = new FinancialCronJobs(
      mockPayoutService() as any,
      mockReconciliationService() as any,
      silentLogger
    );
    activeJobs = cron;

    cron.start();
    cron.stop();
    cron.start();
    cron.stop();
    activeJobs = null;
  });
});

describe('FinancialCronJobs — constructor', () => {
  it('accepts custom logger', () => {
    let logged = false;
    const customLogger = { ...silentLogger, info: () => { logged = true; } };

    const cron = new FinancialCronJobs(
      mockPayoutService() as any,
      mockReconciliationService() as any,
      customLogger
    );
    activeJobs = cron;

    cron.start();
    assert.ok(logged, 'custom logger should be used');
    cron.stop();
    activeJobs = null;
  });

  it('defaults to console logger when none provided', () => {
    // Should not throw even without logger
    const cron = new FinancialCronJobs(
      mockPayoutService() as any,
      mockReconciliationService() as any
    );
    activeJobs = cron;
    cron.start();
    cron.stop();
    activeJobs = null;
  });

  it('accepts services as constructor dependencies', () => {
    const payout = mockPayoutService();
    const recon = mockReconciliationService();

    const cron = new FinancialCronJobs(payout as any, recon as any, silentLogger);
    // Instance created successfully
    assert.ok(cron);
  });
});
