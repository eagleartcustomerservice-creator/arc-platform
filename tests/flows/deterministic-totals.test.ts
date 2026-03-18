import { describe, it } from 'node:test';
import assert from 'node:assert';
import Database from 'better-sqlite3';
import { TaxAndShippingService } from '../../dist-app/services/taxAndShipping.js';
import type { CartItem, Address } from '../../dist-app/services/taxAndShipping.js';

/**
 * Deterministic Totals Tests
 *
 * A+++ Acceptance criterion: same cart + same address → same totals EVERY time.
 *
 * These tests prove the money pipeline is deterministic:
 * - Tax calculations are repeatable
 * - Shipping calculations are repeatable
 * - Combined totals are repeatable
 * - Edge cases (no tax, international, digital-only) are stable
 */

describe('Deterministic Order Totals', () => {
  let db: Database.Database;
  let service: TaxAndShippingService;

  // Run each test with a fresh in-memory DB
  function setup() {
    db = new Database(':memory:');
    service = new TaxAndShippingService(db as any);
  }

  function teardown() {
    db.close();
  }

  // ── Fixtures ──────────────────────────────────────────────

  const digitalItem: CartItem = {
    item_id: 'token-001',
    item_type: 'digital_edition',
    base_price_cents: 15000, // $150.00
    taxable: true,
    shippable: false,
    weight_grams: 0,
  };

  const printItem: CartItem = {
    item_id: 'print-001',
    item_type: 'print_order',
    base_price_cents: 8500, // $85.00
    taxable: true,
    shippable: true,
    weight_grams: 800,
  };

  const caAddress: Address = { city: 'Los Angeles', state: 'CA', zip: '90001', country: 'US' };
  const orAddress: Address = { city: 'Portland', state: 'OR', zip: '97201', country: 'US' };
  const nyAddress: Address = { city: 'New York', state: 'NY', zip: '10001', country: 'US' };
  const ukAddress: Address = { city: 'London', state: 'ENG', zip: 'SW1A 1AA', country: 'GB' };
  const deAddress: Address = { city: 'Berlin', state: 'BE', zip: '10115', country: 'DE' };
  const jpAddress: Address = { city: 'Tokyo', state: 'TK', zip: '100-0001', country: 'JP' };
  const coNonNexus: Address = { city: 'Denver', state: 'CO', zip: '80201', country: 'US' };

  // ── Core determinism ──────────────────────────────────────

  describe('Idempotent calculations', () => {
    it('same cart + same CA address → identical totals on repeated calls', () => {
      setup();
      const cart = [digitalItem, printItem];
      const results: number[] = [];

      // Run 10 times — every result must match
      for (let i = 0; i < 10; i++) {
        const totals = service.calculateOrderTotals(cart, caAddress);
        results.push(totals.total_cents);
      }

      const first = results[0];
      assert.ok(first > 0, 'Total must be positive');
      for (let i = 1; i < results.length; i++) {
        assert.strictEqual(results[i], first, `Run ${i + 1} must match run 1`);
      }
      teardown();
    });

    it('same digital-only cart → identical totals (no shipping variance)', () => {
      setup();
      const cart = [digitalItem];
      const results: number[] = [];

      for (let i = 0; i < 10; i++) {
        const totals = service.calculateOrderTotals(cart, caAddress);
        results.push(totals.total_cents);
      }

      const first = results[0];
      for (let i = 1; i < results.length; i++) {
        assert.strictEqual(results[i], first);
      }
      teardown();
    });
  });

  // ── Tax correctness ───────────────────────────────────────

  describe('Tax determinism', () => {
    it('CA nexus state charges tax at 8.25%', () => {
      setup();
      const totals = service.calculateOrderTotals([digitalItem], caAddress);
      const expectedTax = Math.round(15000 * 0.0825); // 1238
      assert.strictEqual(totals.tax.tax_cents, expectedTax);
      assert.strictEqual(totals.tax.tax_rate, 0.0825);
      teardown();
    });

    it('OR has 0% sales tax', () => {
      setup();
      const totals = service.calculateOrderTotals([digitalItem], orAddress);
      // OR is not in TAX_NEXUS_STATES → no tax collected regardless of rate
      assert.strictEqual(totals.tax.tax_cents, 0);
      teardown();
    });

    it('CO non-nexus state charges no tax', () => {
      setup();
      const totals = service.calculateOrderTotals([digitalItem], coNonNexus);
      assert.strictEqual(totals.tax.tax_cents, 0);
      teardown();
    });

    it('UK charges 20% VAT', () => {
      setup();
      const totals = service.calculateOrderTotals([digitalItem], ukAddress);
      const expectedVat = Math.round(15000 * 0.20); // 3000
      assert.strictEqual(totals.tax.tax_cents, expectedVat);
      assert.strictEqual(totals.tax.tax_rate, 0.20);
      teardown();
    });

    it('DE charges 19% VAT', () => {
      setup();
      const totals = service.calculateOrderTotals([digitalItem], deAddress);
      const expectedVat = Math.round(15000 * 0.19); // 2850
      assert.strictEqual(totals.tax.tax_cents, expectedVat);
      assert.strictEqual(totals.tax.tax_rate, 0.19);
      teardown();
    });

    it('Japan has no configured tax → 0', () => {
      setup();
      const totals = service.calculateOrderTotals([digitalItem], jpAddress);
      assert.strictEqual(totals.tax.tax_cents, 0);
      teardown();
    });
  });

  // ── Shipping correctness ──────────────────────────────────

  describe('Shipping determinism', () => {
    it('digital-only items have $0 shipping', () => {
      setup();
      const totals = service.calculateOrderTotals([digitalItem], caAddress);
      assert.strictEqual(totals.shipping.shipping_cents, 0);
      assert.strictEqual(totals.shipping.carrier, 'none');
      assert.strictEqual(totals.shipping.service_level, 'digital');
      teardown();
    });

    it('print items to CA (Zone 1) charge $5.99 base', () => {
      setup();
      const totals = service.calculateOrderTotals([printItem], caAddress);
      // 800g item → base 599 + 1 extra 500g increment → 599 + 299 = 898
      assert.strictEqual(totals.shipping.breakdown.base_rate_cents, 599);
      assert.ok(totals.shipping.shipping_cents > 0);
      teardown();
    });

    it('print items to NY (Zone 6) cost more than CA (Zone 1)', () => {
      setup();
      const toCA = service.calculateOrderTotals([printItem], caAddress);
      const toNY = service.calculateOrderTotals([printItem], nyAddress);
      assert.ok(toNY.shipping.shipping_cents > toCA.shipping.shipping_cents,
        `NY shipping ($${toNY.shipping.shipping_cents}) should exceed CA ($${toCA.shipping.shipping_cents})`);
      teardown();
    });

    it('international shipping to UK uses international rate', () => {
      setup();
      const totals = service.calculateOrderTotals([printItem], ukAddress);
      assert.strictEqual(totals.shipping.breakdown.base_rate_cents, 2999); // UK base
      assert.ok(totals.shipping.shipping_cents >= 2999);
      teardown();
    });
  });

  // ── Total integrity ───────────────────────────────────────

  describe('Total integrity', () => {
    it('total = subtotal + tax + shipping (additive integrity)', () => {
      setup();
      const cart = [digitalItem, printItem];
      const totals = service.calculateOrderTotals(cart, caAddress);

      const sum = totals.subtotal_cents + totals.tax.tax_cents + totals.shipping.shipping_cents;
      assert.strictEqual(totals.total_cents, sum,
        `Total (${totals.total_cents}) must equal subtotal (${totals.subtotal_cents}) + tax (${totals.tax.tax_cents}) + shipping (${totals.shipping.shipping_cents})`);
      teardown();
    });

    it('subtotal equals sum of item base prices', () => {
      setup();
      const cart = [digitalItem, printItem];
      const totals = service.calculateOrderTotals(cart, caAddress);
      const expectedSubtotal = digitalItem.base_price_cents + printItem.base_price_cents;
      assert.strictEqual(totals.subtotal_cents, expectedSubtotal);
      teardown();
    });

    it('currency is always USD', () => {
      setup();
      const totals = service.calculateOrderTotals([digitalItem], ukAddress);
      assert.strictEqual(totals.currency, 'USD');
      teardown();
    });
  });

  // ── Edge cases ────────────────────────────────────────────

  describe('Edge cases', () => {
    it('empty cart → zero totals', () => {
      setup();
      const totals = service.calculateOrderTotals([], caAddress);
      assert.strictEqual(totals.subtotal_cents, 0);
      assert.strictEqual(totals.tax.tax_cents, 0);
      assert.strictEqual(totals.shipping.shipping_cents, 0);
      assert.strictEqual(totals.total_cents, 0);
      teardown();
    });

    it('non-taxable item → zero tax', () => {
      setup();
      const nonTaxable: CartItem = { ...digitalItem, taxable: false };
      const totals = service.calculateOrderTotals([nonTaxable], caAddress);
      assert.strictEqual(totals.tax.tax_cents, 0);
      teardown();
    });

    it('heavy item (5kg) includes weight surcharge', () => {
      setup();
      const heavyItem: CartItem = {
        ...printItem,
        weight_grams: 5000,
      };
      const totals = service.calculateOrderTotals([heavyItem], caAddress);
      // 5000g → 9 increments of 500g above base → 9 * 299 = 2691 surcharge
      // Plus handling (>2kg) = 499
      assert.ok(totals.shipping.breakdown.weight_surcharge_cents > 0);
      assert.strictEqual(totals.shipping.breakdown.handling_fee_cents, 499);
      teardown();
    });

    it('multi-item cart has correct total', () => {
      setup();
      const cart = [digitalItem, printItem, { ...digitalItem, item_id: 'token-002', base_price_cents: 5000 }];
      const totals = service.calculateOrderTotals(cart, nyAddress);
      const expectedSub = 15000 + 8500 + 5000;
      assert.strictEqual(totals.subtotal_cents, expectedSub);
      assert.ok(totals.total_cents > expectedSub, 'Total must exceed subtotal (NY has tax + shipping)');
      teardown();
    });
  });
});
