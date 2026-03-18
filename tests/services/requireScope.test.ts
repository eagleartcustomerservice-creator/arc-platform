/**
 * requireScope + printPricing.config Tests
 *
 * Covers: requireScope utility function,
 * PAPER_TYPES, PRINT_SIZES, PRICING_CONFIG, FULFILLMENT_NODES.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { requireScope } from '../../dist-app/services/require.js';
import {
  PAPER_TYPES,
  PRINT_SIZES,
  PRICING_CONFIG,
  FULFILLMENT_NODES,
} from '../../dist-app/services/printPricing.config.js';

describe('requireScope', () => {
  it('returns ok:true when actor has scope', () => {
    const req = { actor: { scopes: ['admin', 'print:create'] } };
    const result = requireScope(req, 'admin');
    assert.deepEqual(result, { ok: true });
  });

  it('returns FORBIDDEN when actor lacks scope', () => {
    const req = { actor: { scopes: ['read'] } };
    const result = requireScope(req, 'admin');
    assert.equal(result.ok, false);
    assert.equal(result.error, 'FORBIDDEN');
    assert.equal(result.missing_scope, 'admin');
  });

  it('returns FORBIDDEN when no actor', () => {
    const result = requireScope({}, 'admin');
    assert.equal(result.ok, false);
    assert.equal(result.error, 'FORBIDDEN');
  });

  it('returns FORBIDDEN when actor has no scopes array', () => {
    const req = { actor: {} };
    const result = requireScope(req, 'admin');
    assert.equal(result.ok, false);
  });

  it('returns FORBIDDEN for null actor', () => {
    const req = { actor: null };
    const result = requireScope(req, 'admin');
    assert.equal(result.ok, false);
  });
});

describe('Print Pricing Config', () => {
  // ─── PAPER_TYPES ───────────────────────────────────────────

  describe('PAPER_TYPES', () => {
    it('defines 5 paper types', () => {
      assert.equal(Object.keys(PAPER_TYPES).length, 5);
    });

    it('includes fine_art_matte, metallic, canvas, archival_glossy, baryta', () => {
      assert.ok(PAPER_TYPES.fine_art_matte);
      assert.ok(PAPER_TYPES.metallic);
      assert.ok(PAPER_TYPES.canvas);
      assert.ok(PAPER_TYPES.archival_glossy);
      assert.ok(PAPER_TYPES.baryta);
    });

    it('each paper type has required fields', () => {
      for (const [key, paper] of Object.entries(PAPER_TYPES)) {
        assert.equal(paper.id, key, `${key}.id mismatch`);
        assert.ok(paper.name, `${key} missing name`);
        assert.ok(paper.description, `${key} missing description`);
        assert.ok(typeof paper.ratePerSquareInch === 'number', `${key} missing rate`);
        assert.ok(paper.ratePerSquareInch > 0, `${key} rate must be positive`);
        assert.ok(Array.isArray(paper.availableSizes), `${key} missing availableSizes`);
        assert.ok(paper.availableSizes.length > 0, `${key} needs at least one size`);
      }
    });

    it('all available sizes reference valid PRINT_SIZES', () => {
      for (const [key, paper] of Object.entries(PAPER_TYPES)) {
        for (const size of paper.availableSizes) {
          assert.ok(PRINT_SIZES[size], `${key} references unknown size: ${size}`);
        }
      }
    });
  });

  // ─── PRINT_SIZES ──────────────────────────────────────────

  describe('PRINT_SIZES', () => {
    it('defines 7 print sizes', () => {
      assert.equal(Object.keys(PRINT_SIZES).length, 7);
    });

    it('each size has correct structure', () => {
      for (const [key, size] of Object.entries(PRINT_SIZES)) {
        assert.equal(size.id, key, `${key}.id mismatch`);
        assert.ok(size.dimensions, `${key} missing dimensions`);
        assert.ok(size.widthInches > 0, `${key} width must be positive`);
        assert.ok(size.heightInches > 0, `${key} height must be positive`);
        assert.ok(['small', 'medium', 'large', 'xl'].includes(size.category), `${key} invalid category`);
      }
    });

    it('dimensions match width x height', () => {
      for (const [key, size] of Object.entries(PRINT_SIZES)) {
        const expected = `${size.widthInches}x${size.heightInches}`;
        assert.equal(size.dimensions, expected, `${key} dimensions mismatch`);
      }
    });
  });

  // ─── PRICING_CONFIG ────────────────────────────────────────

  describe('PRICING_CONFIG', () => {
    it('has margin percentage', () => {
      assert.equal(PRICING_CONFIG.marginPercentage, 0.30);
    });

    it('has rush fee percentage', () => {
      assert.equal(PRICING_CONFIG.rushFeePercentage, 0.25);
    });

    it('has bulk discount thresholds (ascending)', () => {
      const thresholds = PRICING_CONFIG.bulkDiscountThresholds;
      assert.ok(thresholds[10] < thresholds[25]);
      assert.ok(thresholds[25] < thresholds[50]);
      assert.ok(thresholds[50] < thresholds[100]);
    });
  });

  // ─── FULFILLMENT_NODES ────────────────────────────────────

  describe('FULFILLMENT_NODES', () => {
    it('defines 3 fulfillment nodes', () => {
      assert.equal(Object.keys(FULFILLMENT_NODES).length, 3);
    });

    it('each node has required structure', () => {
      for (const [key, node] of Object.entries(FULFILLMENT_NODES)) {
        assert.equal(node.id, key, `${key}.id mismatch`);
        assert.ok(node.name, `${key} missing name`);
        assert.ok(node.location, `${key} missing location`);
        assert.ok(Array.isArray(node.capabilities), `${key} missing capabilities`);
        assert.ok(Array.isArray(node.shippingZones), `${key} missing shippingZones`);
      }
    });

    it('node capabilities reference valid paper types', () => {
      for (const [key, node] of Object.entries(FULFILLMENT_NODES)) {
        for (const cap of node.capabilities) {
          assert.ok(PAPER_TYPES[cap], `${key} references unknown paper type: ${cap}`);
        }
      }
    });
  });
});
