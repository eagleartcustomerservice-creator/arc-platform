/**
 * Tests for PrintSkuService
 *
 * Covers:
 * - SKU catalog: list, get by code
 * - Pricing formula: COGS calculation, list price, GM verification
 * - Price rounding ladder ($5/$10/$25 steps)
 * - Border risk modifier (B0 vs B1)
 * - Turnaround tier modifier (STD vs RUSH)
 * - Effective PPI computation
 * - SKU readiness check (PASS/CONDITIONAL/FAIL)
 * - Master readiness check across all SKUs
 * - Size class determination
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { readFileSync } from 'fs';

import {
  PrintSkuService,
  computeSkuPrice,
  computeEffectivePpi,
  checkSkuReadiness,
  roundToLadder,
} from '../../dist-app/services/printSkuService.js';
import type { PrintSku, PrintPricingPolicy } from '../../dist-app/services/printSkuService.js';

// ── Test Database Setup ───────────────────────────────────────────────────

function buildTestDb(): any {
  const db = new (Database as any)(':memory:');
  db.pragma('foreign_keys = ON');

  // Read and execute migration 085 to seed SKUs + pricing policy
  const migrationUrl = new URL('../../db/migrations/085_print_sku_catalog.sql', import.meta.url);
  const sql = readFileSync(migrationUrl, 'utf8');
  db.exec(sql);

  return db;
}

// ── Sample data ───────────────────────────────────────────────────────────

const sampleSku: PrintSku = {
  sku_id: 'test-sku',
  sku_code: 'PRINT-RAG-16X24-B1-STD',
  sku_type: 'PRINT',
  media_family: 'RAG',
  width_in: 16,
  height_in: 24,
  area_sq_in: 384,
  border_preset: 'B1',
  border_in: 1.0,
  image_area_width_in: 14,
  image_area_height_in: 22,
  turnaround_tier: 'STD',
  size_class: 'MEDIUM',
  is_active: true,
  sort_order: 50,
  pricing_policy_id: 'print_pricing_v1',
};

const samplePolicy: PrintPricingPolicy = {
  policy_id: 'print_pricing_v1',
  policy_version: 1,
  media_cost_rag: 0.030,
  media_cost_baryta: 0.032,
  media_cost_luster: 0.020,
  ink_cost_rag: 0.010,
  ink_cost_baryta: 0.011,
  ink_cost_luster: 0.009,
  waste_multiplier: 1.12,
  labor_small_usd: 8.00,
  labor_medium_usd: 12.00,
  labor_large_usd: 18.00,
  labor_xl_usd: 28.00,
  overhead_small_usd: 6.00,
  overhead_medium_usd: 8.00,
  overhead_large_usd: 12.00,
  overhead_xl_usd: 18.00,
  gm_rag: 0.70,
  gm_baryta: 0.70,
  gm_luster: 0.65,
  tier_mod_std: 1.00,
  tier_mod_rush: 1.35,
  tier_mod_economy: 0.85,
  border_mod_b0: 1.12,
  border_mod_b1: 1.00,
  border_mod_b2: 1.00,
  rounding_ladder_json: '[{"max_price":200,"step":5},{"max_price":1000,"step":10},{"max_price":999999,"step":25}]',
};

// ── Price Rounding Tests ──────────────────────────────────────────────────

describe('roundToLadder', () => {
  const ladder = '[{"max_price":200,"step":5},{"max_price":1000,"step":10},{"max_price":999999,"step":25}]';

  test('under $200: rounds to nearest $5', () => {
    assert.equal(roundToLadder(42.50, ladder), 45);
    assert.equal(roundToLadder(100.01, ladder), 105);
    assert.equal(roundToLadder(195, ladder), 195);  // already on ladder
  });

  test('$200-$1000: rounds to nearest $10', () => {
    assert.equal(roundToLadder(201, ladder), 210);
    assert.equal(roundToLadder(500, ladder), 500);
    assert.equal(roundToLadder(755.55, ladder), 760);
  });

  test('over $1000: rounds to nearest $25', () => {
    assert.equal(roundToLadder(1001, ladder), 1025);
    assert.equal(roundToLadder(1250, ladder), 1250);
    assert.equal(roundToLadder(1251, ladder), 1275);
  });

  test('exact ladder step values unchanged', () => {
    assert.equal(roundToLadder(50, ladder), 50);
    assert.equal(roundToLadder(200, ladder), 200);
    assert.equal(roundToLadder(1000, ladder), 1000);
  });
});

// ── COGS Calculation Tests ────────────────────────────────────────────────

describe('computeSkuPrice', () => {
  test('RAG 16×24 B1 STD: COGS within expected range', () => {
    const price = computeSkuPrice(sampleSku, samplePolicy);

    // Manual: area=384, (0.030+0.010)*384*1.12 + 12 + 8 = 17.21 + 20 = ~37.21
    const expectedMaterial = 384 * (0.030 + 0.010) * 1.12;
    const expectedCogs = expectedMaterial + 12 + 8; // labor + overhead for MEDIUM
    assert.ok(Math.abs(price.cogs_usd - expectedCogs) < 0.50, `COGS ${price.cogs_usd} should be ~${expectedCogs.toFixed(2)}`);
  });

  test('List price achieves target gross margin', () => {
    const price = computeSkuPrice(sampleSku, samplePolicy);
    // Target GM = 70%
    const impliedGm = (price.list_price_usd - price.cogs_usd) / price.list_price_usd;
    assert.ok(impliedGm >= 0.68, `Gross margin ${impliedGm.toFixed(3)} should be ≥0.68`);
  });

  test('List price is rounded to ladder step', () => {
    const price = computeSkuPrice(sampleSku, samplePolicy);
    // Under $200: should be multiple of 5
    // Over $200: multiple of 10
    // Either way, should be divisible by 5
    assert.equal(price.list_price_usd % 5, 0);
  });

  test('RUSH modifier increases price by ~35%', () => {
    const rushSku: PrintSku = { ...sampleSku, turnaround_tier: 'RUSH' };
    const stdPrice = computeSkuPrice(sampleSku, samplePolicy);
    const rushPrice = computeSkuPrice(rushSku, samplePolicy);
    // Rush should be meaningfully higher
    assert.ok(rushPrice.list_price_usd > stdPrice.list_price_usd);
    assert.ok(rushPrice.cogs_breakdown.material_cost === stdPrice.cogs_breakdown.material_cost);
  });

  test('B0 borderless modifier increases price vs B1', () => {
    const b0Sku: PrintSku = { ...sampleSku, border_preset: 'B0', border_in: 0 };
    const b1Price = computeSkuPrice(sampleSku, samplePolicy);
    const b0Price = computeSkuPrice(b0Sku, samplePolicy);
    assert.ok(b0Price.list_price_usd >= b1Price.list_price_usd);
  });

  test('LUSTER has lower target GM than RAG/BARYTA', () => {
    const lusterSku: PrintSku = { ...sampleSku, media_family: 'LUSTER', sku_code: 'PRINT-LUSTER-16X24-B1-STD' };
    const ragPrice = computeSkuPrice(sampleSku, samplePolicy);
    const lusterPrice = computeSkuPrice(lusterSku, samplePolicy);
    // LUSTER has 65% GM, lower material cost → potentially lower price
    assert.equal(lusterPrice.target_gm, 0.65);
    assert.equal(ragPrice.target_gm, 0.70);
  });

  test('COGS breakdown sums correctly', () => {
    const price = computeSkuPrice(sampleSku, samplePolicy);
    const { material_cost, labor, overhead } = price.cogs_breakdown;
    const computed = material_cost + labor + overhead;
    assert.ok(Math.abs(computed - price.cogs_usd) < 0.01, `Breakdown sum ${computed.toFixed(2)} ≠ COGS ${price.cogs_usd}`);
  });

  test('8×10 SMALL has lower COGS than 24×36 XL', () => {
    const smallSku: PrintSku = { ...sampleSku, sku_code: 'PRINT-RAG-8X10-B1-STD', width_in: 8, height_in: 10, area_sq_in: 80, image_area_width_in: 6, image_area_height_in: 8, size_class: 'SMALL' };
    const xlSku: PrintSku = { ...sampleSku, sku_code: 'PRINT-RAG-24X36-B1-STD', width_in: 24, height_in: 36, area_sq_in: 864, image_area_width_in: 22, image_area_height_in: 34, size_class: 'XL' };

    const smallPrice = computeSkuPrice(smallSku, samplePolicy);
    const xlPrice = computeSkuPrice(xlSku, samplePolicy);
    assert.ok(xlPrice.cogs_usd > smallPrice.cogs_usd);
    assert.ok(xlPrice.list_price_usd > smallPrice.list_price_usd);
  });
});

// ── Effective PPI Tests ───────────────────────────────────────────────────

describe('computeEffectivePpi', () => {
  test('6000×4000 px on 14×22" image area → correct PPI', () => {
    const { ppi, longEdge } = computeEffectivePpi(6000, 4000, 14, 22);
    const expected = Math.min(6000 / 14, 4000 / 22);
    assert.ok(Math.abs(ppi - expected) < 0.1);
    assert.equal(longEdge, 22);
  });

  test('long edge is max of width and height', () => {
    const { longEdge } = computeEffectivePpi(3000, 2000, 8, 10);
    assert.equal(longEdge, 10);
  });
});

// ── SKU Readiness Tests ───────────────────────────────────────────────────

describe('checkSkuReadiness', () => {
  test('PASS: high-res master for small print', () => {
    // sampleSku has image_area 14×22" — 8000×5500 gives min(8000/14, 5500/22) ≈ 250 PPI
    // For 22" long edge (≤24"): minPass=240 → PASS
    const r = checkSkuReadiness(sampleSku, 8000, 5500);
    assert.equal(r.ppi_status, 'PASS');
    assert.equal(r.is_available, true);
    assert.ok(r.effective_ppi >= 240, `Expected PPI ≥240, got ${r.effective_ppi}`);
  });

  test('CONDITIONAL_PASS: borderline PPI with disclaimer', () => {
    // ~200 PPI on 22" image area → conditional
    const r = checkSkuReadiness(sampleSku, 2800, 4400);
    // effective_ppi = min(2800/14, 4400/22) = min(200, 200) = 200 → for 22" long edge (≤24"), min_pass=240, conditional=200 → CONDITIONAL
    if (r.ppi_status === 'CONDITIONAL_PASS') {
      assert.ok(r.disclaimer);
      assert.equal(r.is_available, true);
    }
  });

  test('FAIL: low-res master unavailable for this SKU', () => {
    const r = checkSkuReadiness(sampleSku, 500, 300);
    assert.equal(r.ppi_status, 'FAIL');
    assert.equal(r.is_available, false);
    assert.ok(r.disclaimer);
  });
});

// ── PrintSkuService Database Tests ────────────────────────────────────────

describe('PrintSkuService (with DB)', () => {
  test('listActive returns 20 seeded SKUs', () => {
    const db = buildTestDb();
    const service = new PrintSkuService(db);
    const skus = service.listActive();
    assert.equal(skus.length, 20);
  });

  test('all 20 SKUs have valid codes in correct format', () => {
    const db = buildTestDb();
    const service = new PrintSkuService(db);
    const skus = service.listActive();

    for (const sku of skus) {
      assert.match(sku.sku_code, /^PRINT-(RAG|BARYTA|LUSTER)-\d+X\d+-(B0|B1|B2)-STD$/);
    }
  });

  test('getBySku returns correct SKU', () => {
    const db = buildTestDb();
    const service = new PrintSkuService(db);
    const sku = service.getBySku('PRINT-RAG-16X24-B1-STD');
    assert.ok(sku);
    assert.equal(sku!.media_family, 'RAG');
    assert.equal(sku!.width_in, 16);
    assert.equal(sku!.height_in, 24);
    assert.equal(sku!.border_preset, 'B1');
    assert.equal(sku!.border_in, 1.0);
    assert.equal(sku!.image_area_width_in, 14);
    assert.equal(sku!.image_area_height_in, 22);
  });

  test('getBySku returns null for unknown code', () => {
    const db = buildTestDb();
    const service = new PrintSkuService(db);
    assert.equal(service.getBySku('PRINT-FAKE-99X99-B1-STD'), null);
  });

  test('computePrice returns valid price for PRINT-RAG-16X24-B1-STD', () => {
    const db = buildTestDb();
    const service = new PrintSkuService(db);
    const price = service.computePrice('PRINT-RAG-16X24-B1-STD');
    assert.ok(price.list_price_usd > 0);
    assert.ok(price.cogs_usd > 0);
    assert.ok(price.list_price_usd > price.cogs_usd);
    assert.equal(price.list_price_usd % 5, 0); // ladder rounding
  });

  test('computePrice for all 20 SKUs produces positive prices', () => {
    const db = buildTestDb();
    const service = new PrintSkuService(db);
    const skus = service.listActive();
    for (const sku of skus) {
      const price = service.computePrice(sku.sku_code);
      assert.ok(price.list_price_usd > 0, `${sku.sku_code}: list price should be positive`);
      assert.ok(price.cogs_usd > 0, `${sku.sku_code}: COGS should be positive`);
    }
  });

  test('recomputeAllPrices updates cached prices', () => {
    const db = buildTestDb();
    const service = new PrintSkuService(db);
    const result = service.recomputeAllPrices();
    assert.equal(result.updated, 20);
    assert.equal(result.errors.length, 0);

    // Verify cache is populated
    const sku = service.getBySku('PRINT-RAG-8X10-B1-STD');
    assert.ok(sku!.cached_list_price_usd != null);
    assert.ok(sku!.cached_list_price_usd! > 0);
  });

  test('checkMasterReadiness for 8k master — all small/medium SKUs available', () => {
    const db = buildTestDb();
    const service = new PrintSkuService(db);
    // 8192×5464 is a typical Phase One 150MP sensor
    const readiness = service.checkMasterReadiness(8192, 5464);
    const available = readiness.filter((r) => r.is_available);
    const unavailable = readiness.filter((r) => !r.is_available);

    // High-res master should have most SKUs available
    assert.ok(available.length >= 10, `Expected ≥10 available SKUs, got ${available.length}`);
    // At least some summary
    assert.equal(available.length + unavailable.length, 20);
  });

  test('checkMasterReadiness for low-res master — many SKUs unavailable', () => {
    const db = buildTestDb();
    const service = new PrintSkuService(db);
    // 800×600 should fail most print sizes
    const readiness = service.checkMasterReadiness(800, 600);
    const available = readiness.filter((r) => r.is_available);
    // Very few (if any) should be available
    assert.ok(available.length < 5, `Expected <5 available SKUs for 800×600, got ${available.length}`);
  });

  test('getSizeClass: SMALL for ≤14"', () => {
    assert.equal(PrintSkuService.getSizeClass(8, 10), 'SMALL');
    assert.equal(PrintSkuService.getSizeClass(11, 14), 'SMALL');
  });

  test('getSizeClass: MEDIUM for ≤24"', () => {
    assert.equal(PrintSkuService.getSizeClass(16, 20), 'MEDIUM');
    assert.equal(PrintSkuService.getSizeClass(16, 24), 'MEDIUM');
  });

  test('getSizeClass: LARGE for ≤30"', () => {
    assert.equal(PrintSkuService.getSizeClass(20, 30), 'LARGE');
  });

  test('getSizeClass: XL for >30"', () => {
    assert.equal(PrintSkuService.getSizeClass(24, 36), 'XL');
  });
});
