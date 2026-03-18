/**
 * Tax & Shipping Service Tests (Sprint P8)
 *
 * Tests deterministic tax calculations (US nexus, EU VAT, Canadian GST/HST/PST)
 * and shipping calculations (domestic zone-based, international, digital-only).
 *
 * 20 tests across 5 describe blocks.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { TaxAndShippingService } from '../../dist-app/services/taxAndShipping.js';

// ============================================================
// HELPERS
// ============================================================

function makeItem(overrides: Partial<{
  item_id: string;
  item_type: 'digital_edition' | 'print_order';
  base_price_cents: number;
  taxable: boolean;
  shippable: boolean;
  weight_grams: number;
}>): any {
  return {
    item_id: 'item-1',
    item_type: 'print_order',
    base_price_cents: 5000, // $50.00
    taxable: true,
    shippable: true,
    weight_grams: 500,
    ...overrides,
  };
}

function makeAddress(overrides: Partial<{
  street: string;
  city: string;
  state: string;
  zip: string;
  country: string;
}>): any {
  return {
    city: 'Los Angeles',
    state: 'CA',
    zip: '90001',
    country: 'US',
    ...overrides,
  };
}

// ============================================================
// 1. US SALES TAX (5 tests)
// ============================================================
describe('US Sales Tax', () => {
  let db: any;
  let svc: TaxAndShippingService;

  before(() => {
    db = migrate();
    svc = new TaxAndShippingService(db);
  });

  it('calculates tax for a nexus state (CA)', () => {
    const items = [makeItem({ base_price_cents: 10000 })]; // $100
    const addr = makeAddress({ state: 'CA', country: 'US' });
    const result = svc.calculateTax(items, addr);

    // CA rate = 0.0825 → $100 × 0.0825 = $8.25 = 825 cents
    assert.equal(result.tax_cents, 825);
    assert.equal(result.tax_rate, 0.0825);
    assert.equal(result.tax_jurisdiction, 'CA, USA');
    assert.ok(result.nexus_states.includes('CA'));
  });

  it('returns zero tax for non-nexus state (OR - no sales tax)', () => {
    const items = [makeItem({ base_price_cents: 10000 })];
    const addr = makeAddress({ state: 'OR', country: 'US' });
    const result = svc.calculateTax(items, addr);

    assert.equal(result.tax_cents, 0);
    assert.equal(result.tax_rate, 0);
    assert.match(result.tax_jurisdiction, /no nexus/);
  });

  it('returns zero tax for non-nexus state (IL - has rate but no nexus)', () => {
    const items = [makeItem({ base_price_cents: 10000 })];
    const addr = makeAddress({ state: 'IL', country: 'US' });
    const result = svc.calculateTax(items, addr);

    // IL has a rate (0.0865) but is NOT in TAX_NEXUS_STATES
    assert.equal(result.tax_cents, 0);
    assert.equal(result.tax_rate, 0);
    assert.match(result.tax_jurisdiction, /no nexus/);
  });

  it('only taxes taxable items', () => {
    const items = [
      makeItem({ item_id: 'tax-1', base_price_cents: 10000, taxable: true }),
      makeItem({ item_id: 'tax-2', base_price_cents: 5000, taxable: false }),
    ];
    const addr = makeAddress({ state: 'NY', country: 'US' });
    const result = svc.calculateTax(items, addr);

    // Only the $100 item is taxable; NY rate = 0.0852
    // 10000 × 0.0852 = 852
    assert.equal(result.subtotal_cents, 10000);
    assert.equal(result.tax_cents, 852);
  });

  it('breaks down state / county / city tax correctly', () => {
    const items = [makeItem({ base_price_cents: 10000 })];
    const addr = makeAddress({ state: 'TX', country: 'US' });
    const result = svc.calculateTax(items, addr);

    // TX rate = 0.0819 → 819 cents total
    // state = round(819 × 0.8) = 655
    // local = 819 - 655 = 164
    // county = round(164 × 0.6) = 98
    // city = round(164 × 0.4) = 66
    assert.equal(result.tax_cents, 819);
    assert.equal(result.breakdown.state_tax_cents, 655);
    assert.equal(result.breakdown.county_tax_cents, 98);
    assert.equal(result.breakdown.city_tax_cents, 66);
    assert.equal(result.breakdown.special_tax_cents, 0);
  });
});

// ============================================================
// 2. INTERNATIONAL TAX (4 tests)
// ============================================================
describe('International Tax (VAT & Canadian)', () => {
  let db: any;
  let svc: TaxAndShippingService;

  before(() => {
    db = migrate();
    svc = new TaxAndShippingService(db);
  });

  it('calculates EU VAT for UK (20%)', () => {
    const items = [makeItem({ base_price_cents: 10000 })];
    const addr = makeAddress({ country: 'GB', state: 'LDN', zip: 'SW1A 1AA' });
    const result = svc.calculateTax(items, addr);

    assert.equal(result.tax_cents, 2000);
    assert.equal(result.tax_rate, 0.20);
    assert.equal(result.tax_jurisdiction, 'GB VAT');
    assert.deepEqual(result.nexus_states, []);
  });

  it('calculates EU VAT for Hungary (27% - highest in EU)', () => {
    const items = [makeItem({ base_price_cents: 10000 })];
    const addr = makeAddress({ country: 'HU', state: 'BU', zip: '1011' });
    const result = svc.calculateTax(items, addr);

    assert.equal(result.tax_cents, 2700);
    assert.equal(result.tax_rate, 0.27);
  });

  it('calculates Canadian HST for Ontario (13%)', () => {
    const items = [makeItem({ base_price_cents: 10000 })];
    const addr = makeAddress({ country: 'CA', state: 'ON', zip: 'M5H 2N2' });
    const result = svc.calculateTax(items, addr);

    assert.equal(result.tax_cents, 1300);
    assert.equal(result.tax_rate, 0.13);
    assert.match(result.tax_jurisdiction, /ON, Canada \(HST\)/);
  });

  it('calculates Canadian GST for Alberta (5% - GST only)', () => {
    const items = [makeItem({ base_price_cents: 10000 })];
    const addr = makeAddress({ country: 'CA', state: 'AB', zip: 'T2P 1J9' });
    const result = svc.calculateTax(items, addr);

    assert.equal(result.tax_cents, 500);
    assert.equal(result.tax_rate, 0.05);
    assert.match(result.tax_jurisdiction, /AB, Canada \(GST\)/);
  });
});

// ============================================================
// 3. NO-TAX COUNTRIES & EDGE CASES (3 tests)
// ============================================================
describe('Tax Edge Cases', () => {
  let db: any;
  let svc: TaxAndShippingService;

  before(() => {
    db = migrate();
    svc = new TaxAndShippingService(db);
  });

  it('returns zero tax for unsupported country', () => {
    const items = [makeItem({ base_price_cents: 10000 })];
    const addr = makeAddress({ country: 'BR', state: 'SP', zip: '01310-100' });
    const result = svc.calculateTax(items, addr);

    assert.equal(result.tax_cents, 0);
    assert.match(result.tax_jurisdiction, /BR \(no tax collected\)/);
  });

  it('getTaxNexusStates returns a copy of nexus states', () => {
    const nexus = svc.getTaxNexusStates();
    assert.ok(nexus.includes('CA'));
    assert.ok(nexus.includes('NY'));
    assert.ok(nexus.includes('TX'));
    assert.ok(nexus.includes('FL'));
    assert.ok(nexus.includes('WA'));
    assert.equal(nexus.length, 5);

    // Ensure it's a copy (not the same reference)
    nexus.push('ZZ');
    assert.equal(svc.getTaxNexusStates().length, 5);
  });

  it('getTaxRate returns correct rates for US state, VAT country, and unknown', () => {
    assert.equal(svc.getTaxRate('US', 'CA'), 0.0825);
    assert.equal(svc.getTaxRate('GB'), 0.20);
    assert.equal(svc.getTaxRate('JP'), 0); // Japan not in VAT_RATES
  });
});

// ============================================================
// 4. DOMESTIC SHIPPING (4 tests)
// ============================================================
describe('Domestic Shipping', () => {
  let db: any;
  let svc: TaxAndShippingService;

  before(() => {
    db = migrate();
    svc = new TaxAndShippingService(db);
  });

  it('calculates Zone 1 (West Coast) shipping for a standard print', () => {
    const items = [makeItem({ weight_grams: 500, shippable: true })];
    const addr = makeAddress({ state: 'CA', country: 'US' });
    const result = svc.calculateShipping(items, addr);

    assert.equal(result.shipping_cents, 599);  // Zone 1 base
    assert.equal(result.carrier, 'USPS');
    assert.equal(result.zone, 'Zone 1');
    assert.equal(result.estimated_days, 3);
    assert.equal(result.breakdown.weight_surcharge_cents, 0);
    assert.equal(result.breakdown.handling_fee_cents, 0);
  });

  it('calculates Zone 6 (Northeast) shipping with weight surcharge', () => {
    const items = [makeItem({ weight_grams: 1600, shippable: true })];
    const addr = makeAddress({ state: 'NY', country: 'US' });
    const result = svc.calculateShipping(items, addr);

    // Zone 6 base = 1399
    // Weight: 1600g → increments above 500g = ceil((1600-500)/500) = ceil(2.2) = 3
    // Surcharge = 3 × 299 = 897
    // Total = 1399 + 897 = 2296
    assert.equal(result.zone, 'Zone 6');
    assert.equal(result.breakdown.base_rate_cents, 1399);
    assert.equal(result.breakdown.weight_surcharge_cents, 897);
    assert.equal(result.shipping_cents, 2296);
    assert.equal(result.estimated_days, 7); // zone > 4
  });

  it('adds handling fee for oversized shipments (>2kg)', () => {
    const items = [makeItem({ weight_grams: 2500, shippable: true })];
    const addr = makeAddress({ state: 'TX', country: 'US' });
    const result = svc.calculateShipping(items, addr);

    // Zone 3 for TX, base = 999
    // Weight: 2500g → increments = ceil((2500-500)/500) = 4
    // Surcharge = 4 × 299 = 1196
    // Handling fee = 499 (> 2000g)
    // Total = 999 + 1196 + 499 = 2694
    assert.equal(result.breakdown.handling_fee_cents, 499);
    assert.equal(result.shipping_cents, 2694);
  });

  it('returns zero shipping for digital-only orders', () => {
    const items = [
      makeItem({ item_type: 'digital_edition', shippable: false, base_price_cents: 2999 }),
    ];
    const addr = makeAddress({ state: 'CA', country: 'US' });
    const result = svc.calculateShipping(items, addr);

    assert.equal(result.shipping_cents, 0);
    assert.equal(result.carrier, 'none');
    assert.equal(result.service_level, 'digital');
    assert.equal(result.zone, 'digital');
    assert.equal(result.estimated_days, 0);
  });
});

// ============================================================
// 5. INTERNATIONAL SHIPPING & ORDER TOTALS (4 tests)
// ============================================================
describe('International Shipping & Order Totals', () => {
  let db: any;
  let svc: TaxAndShippingService;

  before(() => {
    db = migrate();
    svc = new TaxAndShippingService(db);
  });

  it('calculates international shipping to UK', () => {
    const items = [makeItem({ weight_grams: 1000, shippable: true })];
    const addr = makeAddress({ country: 'GB', state: 'LDN', zip: 'SW1A 1AA' });
    const result = svc.calculateShipping(items, addr);

    // GB: base_cents = 2999, per_kg_cents = 1500
    // Weight = 1000g = 1kg, surcharge = max(0, (1-1)*1500) = 0
    // Total = 2999
    assert.equal(result.shipping_cents, 2999);
    assert.equal(result.carrier, 'USPS International');
    assert.equal(result.estimated_days, 14);
    assert.match(result.zone, /International \(GB\)/);
  });

  it('calculates international shipping to Canada with weight surcharge', () => {
    const items = [makeItem({ weight_grams: 2000, shippable: true })];
    const addr = makeAddress({ country: 'CA', state: 'ON', zip: 'M5H 2N2' });
    const result = svc.calculateShipping(items, addr);

    // CA: base_cents = 1999, per_kg_cents = 800
    // Weight = 2000g = 2kg, surcharge = (2-1)*800 = 800
    // Total = 1999 + 800 = 2799
    assert.equal(result.shipping_cents, 2799);
    assert.equal(result.estimated_days, 10); // CA/MX = 10 days
    assert.equal(result.breakdown.weight_surcharge_cents, 800);
  });

  it('uses default rates for unknown country', () => {
    const items = [makeItem({ weight_grams: 500, shippable: true })];
    const addr = makeAddress({ country: 'BR', state: 'SP', zip: '01310-100' });
    const result = svc.calculateShipping(items, addr);

    // DEFAULT: base_cents = 4999, per_kg_cents = 2500
    // Weight = 500g = 0.5kg, surcharge = max(0, (0.5-1)*2500) = max(0, -1250) = 0
    // Total = 4999
    assert.equal(result.shipping_cents, 4999);
    assert.equal(result.estimated_days, 14);
  });

  it('calculateOrderTotals combines subtotal + tax + shipping', () => {
    const items = [
      makeItem({ item_id: 'p1', base_price_cents: 5000, taxable: true, shippable: true, weight_grams: 500 }),
      makeItem({ item_id: 'p2', base_price_cents: 3000, taxable: true, shippable: false }),
    ];
    const addr = makeAddress({ state: 'CA', country: 'US' });
    const totals = svc.calculateOrderTotals(items, addr);

    // Subtotal = 5000 + 3000 = 8000
    assert.equal(totals.subtotal_cents, 8000);

    // Tax: both taxable → 8000 × 0.0825 = 660
    assert.equal(totals.tax.tax_cents, 660);

    // Shipping: only p1 shippable → Zone 1 CA = 599
    assert.equal(totals.shipping.shipping_cents, 599);

    // Total = 8000 + 660 + 599 = 9259
    assert.equal(totals.total_cents, 9259);
    assert.equal(totals.currency, 'USD');
  });
});
