/**
 * TaxService — test suite
 *
 * Covers: CRUD for tax rates (create, update, deactivate, get, list),
 *         tax calculation (calculateLineTax, rounding, inactive rates),
 *         tax resolution chain (line-level → account default → null),
 *         resolveAndCalculate combo, account default tax management.
 */

import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { TaxService } from '../../dist-app/services/taxService.js';
import { BillingService } from '../../dist-app/services/billingService.js';
import { LedgerService } from '../../dist-app/services/ledger.js';

// ─── Shared fixtures ─────────────────────────────────────────────────────────

const logger = { info: () => {}, warn: () => {}, error: () => {}, fatal: () => {} };

let counter = 0;
function uniqueId(prefix = 'test') {
  return `${prefix}-${Date.now()}-${++counter}`;
}

function seedPerson(db: any, personId?: string): string {
  const id = personId ?? uniqueId('person');
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Test User', ?, ?)`,
  ).run(id, now, now);
  return id;
}

function createAccountHelper(billing: BillingService, db: any, overrides: Record<string, any> = {}): string {
  const personId = overrides.person_id ?? seedPerson(db);
  return billing.createAccount({
    account_type: 'person',
    name: 'Test Account',
    default_email: 'test@example.com',
    person_id: personId,
    ...overrides,
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. CRUD
// ═════════════════════════════════════════════════════════════════════════════

describe('TaxService — CRUD', () => {
  let db: any;
  let svc: TaxService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new TaxService(db, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('createTaxRate returns a tax_rate_id', () => {
    const id = svc.createTaxRate({ name: 'Sales Tax', rate_bps: 875 });
    assert.ok(id, 'should return a non-empty tax_rate_id');
    assert.equal(typeof id, 'string');
  });

  it('createTaxRate stores correct data (name, rate_bps, country, region)', () => {
    const id = svc.createTaxRate({
      name: 'NY State Tax',
      rate_bps: 800,
      country: 'US',
      region: 'NY',
      description: 'New York state sales tax',
    });

    const rate = svc.getTaxRate(id);
    assert.ok(rate);
    assert.equal(rate.name, 'NY State Tax');
    assert.equal(rate.rate_bps, 800);
    assert.equal(rate.country, 'US');
    assert.equal(rate.region, 'NY');
    assert.equal(rate.description, 'New York state sales tax');
    assert.equal(rate.is_active, 1);
  });

  it('createTaxRate defaults country to US when not provided', () => {
    const id = svc.createTaxRate({ name: 'Default Country', rate_bps: 500 });
    const rate = svc.getTaxRate(id);
    assert.ok(rate);
    assert.equal(rate.country, 'US');
    assert.equal(rate.region, null);
  });

  it('createTaxRate throws TAX_RATE_INVALID_BPS for rate > 10000', () => {
    assert.throws(
      () => svc.createTaxRate({ name: 'Too High', rate_bps: 10001 }),
      (err: any) => err.message === 'TAX_RATE_INVALID_BPS',
    );
  });

  it('createTaxRate throws TAX_RATE_INVALID_BPS for rate < 0', () => {
    assert.throws(
      () => svc.createTaxRate({ name: 'Negative', rate_bps: -1 }),
      (err: any) => err.message === 'TAX_RATE_INVALID_BPS',
    );
  });

  it('updateTaxRate changes name and rate_bps', () => {
    const id = svc.createTaxRate({ name: 'Old Name', rate_bps: 500 });

    svc.updateTaxRate(id, { name: 'New Name', rate_bps: 700 });

    const rate = svc.getTaxRate(id);
    assert.ok(rate);
    assert.equal(rate.name, 'New Name');
    assert.equal(rate.rate_bps, 700);
  });

  it('updateTaxRate throws TAX_RATE_NOT_FOUND for invalid id', () => {
    assert.throws(
      () => svc.updateTaxRate('nonexistent-id', { name: 'Nope' }),
      (err: any) => err.message === 'TAX_RATE_NOT_FOUND',
    );
  });

  it('deactivateTaxRate sets is_active = 0', () => {
    const id = svc.createTaxRate({ name: 'Active Rate', rate_bps: 500 });
    assert.equal(svc.getTaxRate(id)!.is_active, 1);

    svc.deactivateTaxRate(id);

    const rate = svc.getTaxRate(id);
    assert.ok(rate);
    assert.equal(rate.is_active, 0);
  });

  it('listTaxRates returns all rates', () => {
    svc.createTaxRate({ name: 'Rate A', rate_bps: 500 });
    svc.createTaxRate({ name: 'Rate B', rate_bps: 700 });
    svc.createTaxRate({ name: 'Rate C', rate_bps: 900 });

    const all = svc.listTaxRates();
    assert.equal(all.length, 3);
  });

  it('listTaxRates with active_only=true filters inactive', () => {
    const id1 = svc.createTaxRate({ name: 'Active One', rate_bps: 500 });
    const id2 = svc.createTaxRate({ name: 'Active Two', rate_bps: 700 });
    const id3 = svc.createTaxRate({ name: 'Deactivated', rate_bps: 900 });
    svc.deactivateTaxRate(id3);

    const active = svc.listTaxRates({ active_only: true });
    assert.equal(active.length, 2);
    const names = active.map(r => r.name);
    assert.ok(names.includes('Active One'));
    assert.ok(names.includes('Active Two'));
    assert.ok(!names.includes('Deactivated'));
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. Tax Calculation
// ═════════════════════════════════════════════════════════════════════════════

describe('TaxService — Tax Calculation', () => {
  let db: any;
  let svc: TaxService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new TaxService(db, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('calculateLineTax returns correct tax for 10% (1000 bps) on 10000 cents = 1000', () => {
    const rateId = svc.createTaxRate({ name: '10% Tax', rate_bps: 1000 });
    const tax = svc.calculateLineTax(10000, rateId);
    assert.equal(tax, 1000);
  });

  it('calculateLineTax returns 0 for null taxRateId', () => {
    const tax = svc.calculateLineTax(10000, null);
    assert.equal(tax, 0);
  });

  it('calculateLineTax returns 0 for inactive rate', () => {
    const rateId = svc.createTaxRate({ name: 'Inactive', rate_bps: 1000 });
    svc.deactivateTaxRate(rateId);

    const tax = svc.calculateLineTax(10000, rateId);
    assert.equal(tax, 0);
  });

  it('calculateLineTax rounds correctly (Math.round on fractional cents)', () => {
    // 333 cents * 1000 bps / 10000 = 33.3 → Math.round → 33
    const rateId = svc.createTaxRate({ name: '10% Rounding', rate_bps: 1000 });
    const tax = svc.calculateLineTax(333, rateId);
    assert.equal(tax, 33);
  });

  it('calculateLineTax rounds up when fractional part >= 0.5', () => {
    // 335 cents * 1000 bps / 10000 = 33.5 → Math.round → 34
    const rateId = svc.createTaxRate({ name: '10% Round Up', rate_bps: 1000 });
    const tax = svc.calculateLineTax(335, rateId);
    assert.equal(tax, 34);
  });

  it('calculateLineTax handles 0 amount correctly', () => {
    const rateId = svc.createTaxRate({ name: 'Any Rate', rate_bps: 2500 });
    const tax = svc.calculateLineTax(0, rateId);
    assert.equal(tax, 0);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. Tax Resolution Chain
// ═════════════════════════════════════════════════════════════════════════════

describe('TaxService — Tax Resolution Chain', () => {
  let db: any;
  let ledger: LedgerService;
  let billing: BillingService;
  let svc: TaxService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    billing = new BillingService(db, ledger, logger);
    svc = new TaxService(db, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('resolveTaxRate returns line-level rate when provided', () => {
    const accountId = createAccountHelper(billing, db);
    const lineRateId = svc.createTaxRate({ name: 'Line Tax', rate_bps: 875 });

    const resolved = svc.resolveTaxRate(lineRateId, accountId);
    assert.ok(resolved);
    assert.equal(resolved.tax_rate_id, lineRateId);
    assert.equal(resolved.name, 'Line Tax');
  });

  it('resolveTaxRate falls back to account default when no line rate', () => {
    const accountId = createAccountHelper(billing, db);
    const defaultRateId = svc.createTaxRate({ name: 'Account Default', rate_bps: 600 });
    svc.setAccountDefaultTax(accountId, defaultRateId);

    const resolved = svc.resolveTaxRate(null, accountId);
    assert.ok(resolved);
    assert.equal(resolved.tax_rate_id, defaultRateId);
    assert.equal(resolved.name, 'Account Default');
  });

  it('resolveTaxRate returns null when no rate configured', () => {
    const accountId = createAccountHelper(billing, db);

    const resolved = svc.resolveTaxRate(null, accountId);
    assert.equal(resolved, null);
  });

  it('resolveAndCalculate returns correct taxCents and taxRateId', () => {
    const accountId = createAccountHelper(billing, db);
    const rateId = svc.createTaxRate({ name: '8.75% Tax', rate_bps: 875 });

    // 10000 cents * 875 bps / 10000 = 875 cents
    const result = svc.resolveAndCalculate(10000, rateId, accountId);
    assert.equal(result.taxRateId, rateId);
    assert.equal(result.taxCents, 875);
  });

  it('resolveAndCalculate returns zero when no rate resolved', () => {
    const accountId = createAccountHelper(billing, db);

    const result = svc.resolveAndCalculate(10000, null, accountId);
    assert.equal(result.taxRateId, null);
    assert.equal(result.taxCents, 0);
  });

  it('resolveAndCalculate uses account default when line rate is null', () => {
    const accountId = createAccountHelper(billing, db);
    const defaultRateId = svc.createTaxRate({ name: 'Default 5%', rate_bps: 500 });
    svc.setAccountDefaultTax(accountId, defaultRateId);

    // 20000 cents * 500 bps / 10000 = 1000 cents
    const result = svc.resolveAndCalculate(20000, null, accountId);
    assert.equal(result.taxRateId, defaultRateId);
    assert.equal(result.taxCents, 1000);
  });

  it('resolveTaxRate skips inactive line-level rate and falls back to account default', () => {
    const accountId = createAccountHelper(billing, db);
    const lineRateId = svc.createTaxRate({ name: 'Inactive Line Rate', rate_bps: 1000 });
    svc.deactivateTaxRate(lineRateId);

    const defaultRateId = svc.createTaxRate({ name: 'Fallback Default', rate_bps: 500 });
    svc.setAccountDefaultTax(accountId, defaultRateId);

    const resolved = svc.resolveTaxRate(lineRateId, accountId);
    assert.ok(resolved);
    assert.equal(resolved.tax_rate_id, defaultRateId);
    assert.equal(resolved.name, 'Fallback Default');
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. Account Default Tax
// ═════════════════════════════════════════════════════════════════════════════

describe('TaxService — Account Default Tax', () => {
  let db: any;
  let ledger: LedgerService;
  let billing: BillingService;
  let svc: TaxService;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    ledger = new LedgerService(db, logger);
    billing = new BillingService(db, ledger, logger);
    svc = new TaxService(db, logger);
  });

  afterEach(() => {
    db.close();
  });

  it('setAccountDefaultTax sets rate on account', () => {
    const accountId = createAccountHelper(billing, db);
    const rateId = svc.createTaxRate({ name: 'Default Tax', rate_bps: 750 });

    svc.setAccountDefaultTax(accountId, rateId);

    // Verify by resolving with null line rate — should find the account default
    const resolved = svc.resolveTaxRate(null, accountId);
    assert.ok(resolved);
    assert.equal(resolved.tax_rate_id, rateId);
  });

  it('setAccountDefaultTax throws BILLING_ACCOUNT_NOT_FOUND for invalid account', () => {
    const rateId = svc.createTaxRate({ name: 'Tax', rate_bps: 500 });

    assert.throws(
      () => svc.setAccountDefaultTax('nonexistent-account', rateId),
      (err: any) => err.message === 'BILLING_ACCOUNT_NOT_FOUND',
    );
  });

  it('setAccountDefaultTax with null clears default', () => {
    const accountId = createAccountHelper(billing, db);
    const rateId = svc.createTaxRate({ name: 'To Be Cleared', rate_bps: 500 });

    // Set a default
    svc.setAccountDefaultTax(accountId, rateId);
    let resolved = svc.resolveTaxRate(null, accountId);
    assert.ok(resolved, 'should have a default rate set');

    // Clear the default
    svc.setAccountDefaultTax(accountId, null);
    resolved = svc.resolveTaxRate(null, accountId);
    assert.equal(resolved, null, 'default should be cleared');
  });
});
