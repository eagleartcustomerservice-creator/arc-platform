/**
 * Rich Quote Service Tests
 *
 * Tests line-itemized quote generation integrating COGS, tax, shipping,
 * facility lead times, finish surcharges, and packing surcharges.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { RichQuoteService } from '../../dist-app/services/richQuote.js';

const silentLogger = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
};

describe('RichQuoteService', () => {
  let db: any;
  let service: InstanceType<typeof RichQuoteService>;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    service = new RichQuoteService(db, silentLogger);
  });

  it('throws for unknown partner', () => {
    assert.throws(() => service.generateQuote({
      partner_id: 'partner_nonexistent',
      order_id: 'test-order-1',
      media_sku_id: 'msku_hah_photo_rag',
      width_inches: 24,
      height_inches: 36,
      quantity: 1,
    }), /not found/);
  });

  it('generates a rich quote with line items for standard size', () => {
    const quote = service.generateQuote({
      partner_id: 'partner_efa_master',
      order_id: 'test-order-1',
      media_sku_id: 'msku_hah_photo_rag',
      width_inches: 24,
      height_inches: 36,
      quantity: 1,
    });

    assert.ok(quote.quote_id.startsWith('RQ-'), 'quote_id should start with RQ-');
    assert.equal(quote.partner_id, 'partner_efa_master');
    assert.equal(quote.order_id, 'test-order-1');
    assert.equal(quote.currency, 'USD');
    assert.ok(quote.valid_until, 'should have valid_until');
    assert.ok(quote.policy_version, 'should have policy_version');

    // Line items should exist
    assert.ok(quote.line_items.length > 0, 'should have line items');

    // Production subtotal should be positive
    assert.ok(quote.production_subtotal_cents > 0, 'production subtotal should be positive');
    assert.ok(quote.subtotal_cents > 0, 'subtotal should be positive');
    assert.ok(quote.total_cents > 0, 'total should be positive');

    // Should match capabilities
    assert.equal(quote.capabilities_match, true);

    // Default service level
    assert.equal(quote.service_level, 'standard');
    assert.equal(quote.estimated_min_days, 5);
    assert.equal(quote.estimated_max_days, 7);
  });

  it('includes finish surcharge in quote', () => {
    const withFinish = service.generateQuote({
      partner_id: 'partner_efa_master',
      order_id: 'test-order-2',
      media_sku_id: 'msku_hah_photo_rag',
      width_inches: 24,
      height_inches: 36,
      quantity: 1,
      finish_id: 'fin_efa_uv_coat',
    });

    const withoutFinish = service.generateQuote({
      partner_id: 'partner_efa_master',
      order_id: 'test-order-3',
      media_sku_id: 'msku_hah_photo_rag',
      width_inches: 24,
      height_inches: 36,
      quantity: 1,
    });

    assert.ok(withFinish.finish_subtotal_cents > 0, 'finish subtotal should be positive');
    assert.ok(
      withFinish.subtotal_cents > withoutFinish.subtotal_cents,
      'quote with finish should cost more'
    );

    // Should have a finish line item
    const finishItem = withFinish.line_items.find(li => li.line_type === 'finish');
    assert.ok(finishItem, 'should have a finish line item');
    assert.ok(finishItem!.description.includes('UV'), 'finish description should mention UV');
  });

  it('includes packing surcharge in quote', () => {
    const withCrate = service.generateQuote({
      partner_id: 'partner_efa_master',
      order_id: 'test-order-4',
      media_sku_id: 'msku_hah_photo_rag',
      width_inches: 24,
      height_inches: 36,
      quantity: 1,
      packing_id: 'pack_efa_crate',
    });

    assert.ok(withCrate.packing_subtotal_cents > 0, 'packing subtotal should be positive');
    assert.equal(withCrate.packing_subtotal_cents, 2500, 'crate surcharge should be $25.00');
  });

  it('applies rush surcharge for rush service level', () => {
    const rush = service.generateQuote({
      partner_id: 'partner_efa_master',
      order_id: 'test-order-5',
      media_sku_id: 'msku_hah_photo_rag',
      width_inches: 24,
      height_inches: 36,
      quantity: 1,
      service_level: 'rush',
    });

    const standard = service.generateQuote({
      partner_id: 'partner_efa_master',
      order_id: 'test-order-6',
      media_sku_id: 'msku_hah_photo_rag',
      width_inches: 24,
      height_inches: 36,
      quantity: 1,
      service_level: 'standard',
    });

    assert.ok(rush.rush_surcharge_cents > 0, 'rush should have surcharge');
    assert.ok(rush.subtotal_cents > standard.subtotal_cents, 'rush should cost more');
    assert.equal(rush.service_level, 'rush');
    assert.equal(rush.estimated_min_days, 2);
    assert.equal(rush.estimated_max_days, 3);
  });

  it('calculates tax and shipping when ship_to is provided', () => {
    const quote = service.generateQuote({
      partner_id: 'partner_efa_master',
      order_id: 'test-order-7',
      media_sku_id: 'msku_hah_photo_rag',
      width_inches: 24,
      height_inches: 36,
      quantity: 1,
      ship_to: {
        city: 'Los Angeles',
        state: 'CA',
        zip: '90001',
        country: 'US',
      },
    });

    // California has tax nexus
    assert.ok(quote.tax_cents > 0, 'should have tax for CA');
    assert.ok(quote.tax_rate > 0, 'should have tax rate');
    assert.ok(quote.tax_jurisdiction.includes('CA'), 'jurisdiction should include CA');

    // Shipping should be calculated
    assert.ok(quote.shipping_cents > 0, 'should have shipping cost');
    assert.ok(quote.total_cents > quote.subtotal_cents, 'total should include tax + shipping');
  });

  it('generates canvas quote using real vendor lookup pricing (not paper formula)', () => {
    const quote = service.generateQuote({
      partner_id: 'partner_efa_master',
      order_id: 'test-canvas-1',
      media_sku_id: 'msku_canvas_poly',        // Linked to mtype-canvas-giclee
      width_inches: 24,
      height_inches: 36,
      quantity: 1,
    });

    assert.ok(quote.quote_id.startsWith('RQ-'));
    assert.equal(quote.capabilities_match, true);

    // Canvas 24x36 giclee vendor COGS = $138.24 (13824 cents)
    // This should NOT be the paper-based formula estimate
    assert.equal(quote.production_subtotal_cents, 13824,
      'Canvas 24x36 COGS should be $138.24 from vendor schedule, not paper formula');

    // Should have a material line item with the canvas description
    const materialItem = quote.line_items.find(li => li.line_type === 'material');
    assert.ok(materialItem, 'should have material line item');
    assert.equal(materialItem!.unit_cost_cents, 13824, 'unit cost should be vendor COGS');
    assert.ok(materialItem!.description.includes('Canvas'), 'description should mention Canvas');
  });

  it('generates canvas quote with interpolation for non-standard size', () => {
    const quote = service.generateQuote({
      partner_id: 'partner_efa_master',
      order_id: 'test-canvas-2',
      media_sku_id: 'msku_canvas_poly',        // Linked to mtype-canvas-giclee
      width_inches: 25,
      height_inches: 35,                        // Not an exact canvas size
      quantity: 1,
    });

    assert.ok(quote.quote_id.startsWith('RQ-'));
    assert.ok(quote.production_subtotal_cents > 0, 'should have positive production cost');

    // 25x35 is between 24x36 (6.0 sqft, $138.24) and 25x38 (6.60 sqft, $152.00)
    // Its area = 6.08 sqft, so interpolated value should be between those prices
    assert.ok(quote.production_subtotal_cents > 13000,
      'interpolated canvas price should be above $130');
    assert.ok(quote.production_subtotal_cents < 16000,
      'interpolated canvas price should be below $160');

    // Should have an info-level constraint about interpolation
    const pricingConstraint = quote.constraints.find(c => c.type === 'pricing');
    assert.ok(pricingConstraint, 'should have a pricing constraint for interpolated size');
    assert.equal(pricingConstraint!.severity, 'info');
    assert.ok(pricingConstraint!.message.includes('interpolated'));
  });

  it('reports constraint errors for oversized dimensions', () => {
    const quote = service.generateQuote({
      partner_id: 'partner_efa_master',
      order_id: 'test-order-8',
      media_sku_id: 'msku_hah_photo_rag',
      width_inches: 100,
      height_inches: 200,
      quantity: 1,
    });

    assert.equal(quote.capabilities_match, false);
    assert.ok(quote.constraints.length > 0, 'should have constraints');
    const dimConstraint = quote.constraints.find(c => c.type === 'dimensions');
    assert.ok(dimConstraint, 'should have a dimension constraint');
    assert.equal(dimConstraint!.severity, 'error');
  });
});
