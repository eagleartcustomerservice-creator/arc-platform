/**
 * PrintCOGSService Tests
 *
 * Tests for print cost-of-goods calculation including paper, ink, labor,
 * overhead, three-tier pricing (COGS -> Network -> Gallery), margin math,
 * cost config persistence, actual cost recording, variance analysis,
 * media (canvas) COGS lookups, and paper tier COGS lookups.
 */

import { describe, it, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import PrintCOGSService from '../../dist-app/services/printCOGS.js';

// ============================================================================
// READ-ONLY TESTS — shared DB, no mutations
// ============================================================================

describe('PrintCOGSService', () => {
  let db: any;
  let service: PrintCOGSService;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    service = new PrintCOGSService(db);
  });

  // ─── COGS Calculation ───────────────────────────────────────────────

  it('should calculate correct COGS for 8x10, E1, M1-ENTRADA', () => {
    const result = service.calculateCOGS('8x10', 'E1', 'M1-ENTRADA', 1);

    // 8x10 area = 0.56 sqft, M1-ENTRADA base = 180 cents/sqft, E1 multiplier = 1.0
    const expectedPaper = Math.round(0.56 * 180);       // 101
    const expectedInk = Math.round(0.56 * 50 * 1.0);    // 28
    const expectedLabor = Math.round(250 * 1.0);         // 250
    const expectedOverhead = Math.round((expectedPaper + expectedInk) * 0.20); // 26
    const expectedTotal = expectedPaper + expectedInk + expectedLabor + expectedOverhead;

    assert.equal(result.paper_cost_cents, expectedPaper);
    assert.equal(result.ink_cost_cents, expectedInk);
    assert.equal(result.labor_cost_cents, expectedLabor);
    assert.equal(result.overhead_cost_cents, expectedOverhead);
    assert.equal(result.total_cogs_cents, expectedTotal);
    assert.equal(result.area_sqft, 0.56);
    assert.equal(result.size_name, '8x10');
    assert.equal(result.tier_code, 'E1');
    assert.equal(result.paper_code, 'M1-ENTRADA');
  });

  it('should calculate correct COGS for 24x36, E2, C1-RAG', () => {
    const result = service.calculateCOGS('24x36', 'E2', 'C1-RAG', 1);

    const expectedPaper = Math.round(6.0 * 240);
    const expectedInk = Math.round(6.0 * 50 * 1.25);
    const expectedLabor = Math.round(250 * 1.25);
    const expectedOverhead = Math.round((expectedPaper + expectedInk) * 0.20);
    const expectedTotal = expectedPaper + expectedInk + expectedLabor + expectedOverhead;

    assert.equal(result.paper_cost_cents, expectedPaper);
    assert.equal(result.ink_cost_cents, expectedInk);
    assert.equal(result.labor_cost_cents, expectedLabor);
    assert.equal(result.overhead_cost_cents, expectedOverhead);
    assert.equal(result.total_cogs_cents, expectedTotal);
  });

  it('should calculate correct COGS for 30x40, E3, C2-PLATINE', () => {
    const result = service.calculateCOGS('30x40', 'E3', 'C2-PLATINE', 1);

    const expectedPaper = Math.round(8.33 * 310);
    const expectedInk = Math.round(8.33 * 50 * 1.5);
    const expectedLabor = Math.round(250 * 1.5);
    const expectedOverhead = Math.round((expectedPaper + expectedInk) * 0.20);
    const expectedTotal = expectedPaper + expectedInk + expectedLabor + expectedOverhead;

    assert.equal(result.paper_cost_cents, expectedPaper);
    assert.equal(result.ink_cost_cents, expectedInk);
    assert.equal(result.labor_cost_cents, expectedLabor);
    assert.equal(result.overhead_cost_cents, expectedOverhead);
    assert.equal(result.total_cogs_cents, expectedTotal);
  });

  // ─── Three-Tier Pricing ────────────────────────────────────────────

  it('should apply three-tier pricing correctly', () => {
    const result = service.calculateCOGS('16x20', 'E2', 'C1-RAG', 1);

    const expectedNetwork = Math.round(result.total_cogs_cents * 2.5);
    const expectedGallery = Math.round(expectedNetwork * 2.5);

    assert.equal(result.network_price_cents, expectedNetwork);
    assert.equal(result.gallery_retail_cents, expectedGallery);
    assert.equal(result.total_markup_multiplier, 6.25);
  });

  // ─── Margin Calculations ──────────────────────────────────────────

  it('should produce correct margin percentages', () => {
    const result = service.calculateCOGS('16x20', 'E1', 'M1-ENTRADA', 1);

    const expectedNetworkMargin =
      ((result.network_price_cents - result.total_cogs_cents) / result.network_price_cents) * 100;
    assert.equal(
      result.network_margin_percent,
      Math.round(expectedNetworkMargin * 100) / 100
    );
    assert.ok(result.network_margin_percent >= 59.5 && result.network_margin_percent <= 60.5,
      `network margin should be ~60%, got ${result.network_margin_percent}%`);

    const expectedGalleryMargin =
      ((result.gallery_retail_cents - result.network_price_cents) / result.gallery_retail_cents) * 100;
    assert.equal(
      result.gallery_margin_percent,
      Math.round(expectedGalleryMargin * 100) / 100
    );
    assert.ok(result.gallery_margin_percent >= 59.5 && result.gallery_margin_percent <= 60.5,
      `gallery margin should be ~60%, got ${result.gallery_margin_percent}%`);

    const expectedTotalMargin =
      ((result.gallery_retail_cents - result.total_cogs_cents) / result.gallery_retail_cents) * 100;
    assert.equal(
      result.total_margin_percent,
      Math.round(expectedTotalMargin * 100) / 100
    );
    assert.ok(result.total_margin_percent >= 83.5 && result.total_margin_percent <= 84.5,
      `total margin should be ~84%, got ${result.total_margin_percent}%`);
  });

  // ─── Quantity Scaling ─────────────────────────────────────────────

  it('should scale totals by quantity', () => {
    const quantity = 5;
    const result = service.calculateCOGS('18x24', 'E1', 'M1-SOMERSET', quantity);

    assert.equal(result.quantity, quantity);
    assert.equal(result.total_paper_cost_cents, result.paper_cost_cents * quantity);
    assert.equal(result.total_ink_cost_cents, result.ink_cost_cents * quantity);
    assert.equal(result.total_labor_cost_cents, result.labor_cost_cents * quantity);
    assert.equal(result.total_overhead_cost_cents, result.overhead_cost_cents * quantity);
    assert.equal(result.total_cogs_all_units_cents, result.total_cogs_cents * quantity);
  });

  // ─── Error Paths ──────────────────────────────────────────────────

  it('should throw for an invalid size name', () => {
    assert.throws(
      () => service.calculateCOGS('99x99', 'E1', 'M1-ENTRADA', 1),
      { message: 'Print size not found: 99x99' }
    );
  });

  it('should throw for an invalid tier code', () => {
    assert.throws(
      () => service.calculateCOGS('8x10', 'X9', 'M1-ENTRADA', 1),
      { message: 'Printer tier not found: X9' }
    );
  });

  it('should throw for an invalid paper code', () => {
    assert.throws(
      () => service.calculateCOGS('8x10', 'E1', 'UNOBTAINIUM', 1),
      { message: 'Paper type not found: UNOBTAINIUM' }
    );
  });

  // ─── Lookup Helpers ───────────────────────────────────────────────

  it('should return correct counts from getStandardSizes, getPrinterTiers, getAvailablePapers', () => {
    const sizes = service.getStandardSizes();
    const tiers = service.getPrinterTiers();
    const papers = service.getAvailablePapers();

    assert.equal(sizes.length, 10, 'should have 10 standard print sizes');
    assert.equal(tiers.length, 3, 'should have 3 printer tiers');
    assert.equal(papers.length, 5, 'should have 5 paper types');

    assert.ok(sizes[0].area_sqft <= sizes[sizes.length - 1].area_sqft,
      'sizes should be ordered by display_order (smallest first)');
    assert.ok(tiers[0].cost_multiplier <= tiers[tiers.length - 1].cost_multiplier,
      'tiers should be ordered by cost_multiplier ascending');
    assert.ok(papers[0].base_cost_per_sqft_cents <= papers[papers.length - 1].base_cost_per_sqft_cents,
      'papers should be ordered by base_cost ascending');
  });

  // ─── Pricing Matrix ──────────────────────────────────────────────

  it('should return pricing matrix with one row per standard size', () => {
    const matrix = service.getPricingMatrix('E1', 'M1-ENTRADA');
    const sizes = service.getStandardSizes();

    assert.equal(matrix.length, sizes.length, 'matrix should have one row per size');
    assert.equal(matrix[0].size_name, sizes[0].size_name, 'first row should match smallest size');
  });

  it('should produce increasing COGS across sizes in pricing matrix', () => {
    const matrix = service.getPricingMatrix('E2', 'C1-RAG');

    for (let i = 1; i < matrix.length; i++) {
      assert.ok(matrix[i].cogs_usd >= matrix[i - 1].cogs_usd,
        `COGS for ${matrix[i].size_name} should >= ${matrix[i - 1].size_name}`);
    }
  });

  it('should include correct three-tier pricing in matrix rows', () => {
    const matrix = service.getPricingMatrix('E1', 'M1-ENTRADA');
    const row = matrix[0];

    assert.ok(row.cogs_usd > 0, 'COGS should be positive');
    assert.ok(row.network_price_usd > row.cogs_usd, 'network > cogs');
    assert.ok(row.gallery_retail_usd > row.network_price_usd, 'gallery > network');
    assert.ok(row.network_margin_percent > 0, 'network margin > 0');
    assert.ok(row.gallery_margin_percent > 0, 'gallery margin > 0');
    assert.ok(row.total_margin_percent > 0, 'total margin > 0');
  });

  it('should show higher COGS for E3 tier vs E1 in matrix', () => {
    const matrixE1 = service.getPricingMatrix('E1', 'M1-ENTRADA');
    const matrixE3 = service.getPricingMatrix('E3', 'M1-ENTRADA');

    // Compare same size (index 0)
    assert.ok(matrixE3[0].cogs_usd > matrixE1[0].cogs_usd,
      'E3 COGS should exceed E1 for same size');
    assert.ok(matrixE3[0].gallery_retail_usd > matrixE1[0].gallery_retail_usd,
      'E3 gallery price should exceed E1');
  });

  // ─── Media (Canvas) COGS Lookup ──────────────────────────────────

  it('should look up canvas giclee COGS by exact size', () => {
    const result = service.lookupMediaCOGS('mtype-canvas-giclee', 8, 10, 1);

    assert.ok(result, 'should find canvas giclee 8x10');
    assert.equal(result!.media_code, 'CANVAS-GICLEE');
    assert.equal(result!.width_inches, 8);
    assert.equal(result!.height_inches, 10);
    assert.equal(result!.cogs_cents, 2400, 'giclee 8x10 = 2400 cents');
    assert.equal(result!.quantity, 1);

    // Three-tier pricing
    const expectedNetwork = Math.round(2400 * 2.5);
    const expectedGallery = Math.round(expectedNetwork * 2.5);
    assert.equal(result!.network_price_cents, expectedNetwork);
    assert.equal(result!.gallery_retail_cents, expectedGallery);
  });

  it('should look up canvas solvent COGS (lower cost than giclee)', () => {
    const giclee = service.lookupMediaCOGS('mtype-canvas-giclee', 16, 20, 1);
    const solvent = service.lookupMediaCOGS('mtype-canvas-solvent', 16, 20, 1);

    assert.ok(giclee, 'should find giclee 16x20');
    assert.ok(solvent, 'should find solvent 16x20');
    assert.ok(solvent!.cogs_cents < giclee!.cogs_cents,
      'solvent should be cheaper than giclee for same size');
  });

  it('should match canvas COGS in reverse orientation (HxW)', () => {
    const normal = service.lookupMediaCOGS('mtype-canvas-giclee', 8, 10, 1);
    const reversed = service.lookupMediaCOGS('mtype-canvas-giclee', 10, 8, 1);

    assert.ok(normal, 'should find normal orientation');
    assert.ok(reversed, 'should find reversed orientation');
    assert.equal(normal!.cogs_cents, reversed!.cogs_cents,
      'both orientations should return same COGS');
  });

  it('should return null for non-existent media size', () => {
    const result = service.lookupMediaCOGS('mtype-canvas-giclee', 99, 99, 1);
    assert.equal(result, null, 'should return null for unknown size');
  });

  it('should scale media COGS by quantity', () => {
    const single = service.lookupMediaCOGS('mtype-canvas-giclee', 8, 10, 1);
    const triple = service.lookupMediaCOGS('mtype-canvas-giclee', 8, 10, 3);

    assert.ok(single && triple);
    assert.equal(triple!.total_cogs_cents, single!.cogs_cents * 3);
    assert.equal(triple!.quantity, 3);
  });

  // ─── Media Pricing Schedule ──────────────────────────────────────

  it('should return full pricing schedule for canvas giclee', () => {
    const schedule = service.getMediaPricingSchedule('mtype-canvas-giclee');

    assert.ok(schedule.length > 0, 'should have pricing rows');
    // All rows should be for the same media type
    for (const row of schedule) {
      assert.equal(row.media_code, 'CANVAS-GICLEE');
      assert.ok(row.cogs_cents > 0, 'each row should have positive COGS');
      assert.ok(row.network_price_cents > row.cogs_cents, 'network > cogs');
      assert.ok(row.gallery_retail_cents > row.network_price_cents, 'gallery > network');
    }
  });

  it('should return pricing schedule sorted by area ascending', () => {
    const schedule = service.getMediaPricingSchedule('mtype-canvas-giclee');

    for (let i = 1; i < schedule.length; i++) {
      assert.ok(schedule[i].area_sqft >= schedule[i - 1].area_sqft,
        `schedule should be sorted by area: ${schedule[i].area_sqft} >= ${schedule[i - 1].area_sqft}`);
    }
  });

  it('should return empty schedule for non-existent media type', () => {
    const schedule = service.getMediaPricingSchedule('mtype-nonexistent');
    assert.equal(schedule.length, 0, 'should be empty for unknown media type');
  });

  // ─── Paper Tier COGS Lookup ───────────────────────────────────────

  it('should look up T1 paper tier COGS for small size', () => {
    // 4x5 = 20 sq in — falls in first bracket (0-24 sq in, rate 13.0 cents/sqin)
    const result = service.lookupPaperTierCOGS('T1', 4, 5, 1);

    assert.ok(result, 'should find T1 bracket for 20 sq in');
    assert.equal(result!.paper_tier, 'T1');
    assert.equal(result!.area_sqin, 20);
    assert.equal(result!.rate_per_sqin_cents, 13.0);
    assert.equal(result!.media_cost_cents, Math.round(20 * 13.0));
    assert.equal(result!.quantity, 1);
  });

  it('should return higher rate for T3 vs T1 at same area', () => {
    const t1 = service.lookupPaperTierCOGS('T1', 4, 5, 1);
    const t3 = service.lookupPaperTierCOGS('T3', 4, 5, 1);

    assert.ok(t1 && t3);
    assert.ok(t3!.rate_per_sqin_cents > t1!.rate_per_sqin_cents,
      'T3 rate should exceed T1 for same area');
    assert.ok(t3!.media_cost_cents > t1!.media_cost_cents,
      'T3 cost should exceed T1');
  });

  it('should apply three-tier pricing to paper tier COGS', () => {
    const result = service.lookupPaperTierCOGS('T2', 8, 10, 1);

    assert.ok(result, 'should find T2 bracket');
    const expectedNetwork = Math.round(result!.total_media_cost_cents * 2.5);
    const expectedGallery = Math.round(expectedNetwork * 2.5);
    assert.equal(result!.network_price_cents, expectedNetwork);
    assert.equal(result!.gallery_retail_cents, expectedGallery);
  });

  it('should scale paper tier COGS by quantity', () => {
    const single = service.lookupPaperTierCOGS('T1', 8, 10, 1);
    const five = service.lookupPaperTierCOGS('T1', 8, 10, 5);

    assert.ok(single && five);
    assert.equal(five!.total_media_cost_cents, single!.media_cost_cents * 5);
    assert.equal(five!.quantity, 5);
  });

  it('should return null for non-existent paper tier', () => {
    const result = service.lookupPaperTierCOGS('T99', 8, 10, 1);
    assert.equal(result, null, 'should return null for unknown tier');
  });
});

// ============================================================================
// MUTATION TESTS — fresh DB per test (getOrCreateCostConfig, recordActualCosts,
// getCostVarianceAnalysis)
// ============================================================================

describe('PrintCOGS Persistence', () => {
  let db: any;
  let service: PrintCOGSService;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    service = new PrintCOGSService(db);
  });

  // ─── getOrCreateCostConfig ────────────────────────────────────────

  it('should create a new cost config and return config_id', () => {
    const configId = service.getOrCreateCostConfig('size-8x10', 'tier-e1', 'paper-m1-entrada');

    assert.ok(configId, 'should return a config_id');
    assert.ok(configId.startsWith('config-'), `config_id should start with config-, got: ${configId}`);

    // Verify row in DB
    const row: any = db.prepare('SELECT * FROM print_cost_configs WHERE config_id = ?').get(configId);
    assert.ok(row, 'config row should exist');
    assert.equal(row.size_id, 'size-8x10');
    assert.equal(row.tier_id, 'tier-e1');
    assert.equal(row.paper_type_id, 'paper-m1-entrada');
    assert.ok(row.total_cogs_cents > 0, 'total_cogs_cents should be positive');
    assert.ok(row.suggested_wholesale_cents > row.total_cogs_cents, 'wholesale > cogs');
    assert.ok(row.suggested_retail_cents > row.suggested_wholesale_cents, 'retail > wholesale');
  });

  it('should return existing config_id on duplicate call', () => {
    const id1 = service.getOrCreateCostConfig('size-8x10', 'tier-e1', 'paper-m1-entrada');
    const id2 = service.getOrCreateCostConfig('size-8x10', 'tier-e1', 'paper-m1-entrada');

    assert.equal(id1, id2, 'should return same config_id on second call');
  });

  it('should store cost breakdown percentages that sum to ~100', () => {
    const configId = service.getOrCreateCostConfig('size-8x10', 'tier-e2', 'paper-c1-rag');

    const row: any = db.prepare('SELECT * FROM print_cost_configs WHERE config_id = ?').get(configId);
    const totalPct = row.paper_cost_percent + row.ink_cost_percent +
                     row.labor_cost_percent + row.overhead_cost_percent;

    assert.ok(Math.abs(totalPct - 100) < 0.1,
      `cost percentages should sum to ~100, got ${totalPct}`);
  });

  // ─── recordActualCosts ────────────────────────────────────────────

  it('should record actual costs and compute variance', () => {
    const costRecordId = service.recordActualCosts(
      'pj-test-1', 'fac-test-1', 'size-8x10', 'tier-e1', 'paper-m1-entrada',
      { paper_cents: 120, ink_cents: 35, labor_cents: 260, overhead_cents: 30 },
      1
    );

    assert.ok(costRecordId, 'should return a cost_record_id');
    assert.ok(costRecordId.startsWith('cost-'), `should start with cost-, got: ${costRecordId}`);

    const row: any = db.prepare('SELECT * FROM print_job_costs WHERE cost_record_id = ?').get(costRecordId);
    assert.ok(row, 'cost record should exist');
    assert.equal(row.print_job_id, 'pj-test-1');
    assert.equal(row.facility_id, 'fac-test-1');
    assert.equal(row.actual_paper_cost_cents, 120);
    assert.equal(row.actual_ink_cost_cents, 35);
    assert.equal(row.actual_labor_cost_cents, 260);
    assert.equal(row.actual_overhead_cost_cents, 30);
    assert.equal(row.actual_total_cogs_cents, 120 + 35 + 260 + 30);
    assert.ok(row.estimated_cogs_cents > 0, 'estimated_cogs should be populated');
    assert.equal(row.variance_cents, row.actual_total_cogs_cents - row.estimated_cogs_cents);
    assert.ok(row.variance_percent !== null, 'variance_percent should be set');
  });

  it('should record waste data when provided', () => {
    const costRecordId = service.recordActualCosts(
      'pj-test-2', 'fac-test-2', 'size-8x10', 'tier-e1', 'paper-m1-entrada',
      { paper_cents: 100, ink_cents: 30, labor_cents: 250, overhead_cents: 25 },
      1,
      { paper_sheets: 2, ink_ml: 5 }
    );

    const row: any = db.prepare('SELECT * FROM print_job_costs WHERE cost_record_id = ?').get(costRecordId);
    assert.equal(row.paper_waste_sheets, 2);
    assert.equal(row.ink_waste_ml, 5);
  });

  it('should default waste data to zero when omitted', () => {
    const costRecordId = service.recordActualCosts(
      'pj-test-3', 'fac-test-3', 'size-8x10', 'tier-e1', 'paper-m1-entrada',
      { paper_cents: 100, ink_cents: 30, labor_cents: 250, overhead_cents: 25 },
      1
    );

    const row: any = db.prepare('SELECT * FROM print_job_costs WHERE cost_record_id = ?').get(costRecordId);
    assert.equal(row.paper_waste_sheets, 0);
    assert.equal(row.ink_waste_ml, 0);
  });

  it('should compute positive variance when actuals exceed estimate', () => {
    // Use very high actual costs to guarantee positive variance
    const costRecordId = service.recordActualCosts(
      'pj-over', 'fac-over', 'size-8x10', 'tier-e1', 'paper-m1-entrada',
      { paper_cents: 5000, ink_cents: 5000, labor_cents: 5000, overhead_cents: 5000 },
      1
    );

    const row: any = db.prepare('SELECT * FROM print_job_costs WHERE cost_record_id = ?').get(costRecordId);
    assert.ok(row.variance_cents > 0, 'variance should be positive when actuals exceed estimate');
    assert.ok(row.variance_percent > 0, 'variance_percent should be positive');
  });

  it('should compute negative variance when actuals are below estimate', () => {
    // Use very low actual costs
    const costRecordId = service.recordActualCosts(
      'pj-under', 'fac-under', 'size-8x10', 'tier-e1', 'paper-m1-entrada',
      { paper_cents: 1, ink_cents: 1, labor_cents: 1, overhead_cents: 1 },
      1
    );

    const row: any = db.prepare('SELECT * FROM print_job_costs WHERE cost_record_id = ?').get(costRecordId);
    assert.ok(row.variance_cents < 0, 'variance should be negative when actuals are below estimate');
    assert.ok(row.variance_percent < 0, 'variance_percent should be negative');
  });

  // ─── getCostVarianceAnalysis ──────────────────────────────────────

  it('should return zero-count variance analysis with no cost records', () => {
    const analysis = service.getCostVarianceAnalysis(30);

    assert.equal(analysis.total_jobs, 0);
    assert.equal(analysis.avg_variance_cents, 0);
    assert.equal(analysis.total_estimated_cents, 0);
    assert.equal(analysis.total_actual_cents, 0);
    assert.ok(Array.isArray(analysis.top_variances));
  });

  it('should aggregate variance after recording costs', () => {
    // Record two cost entries
    service.recordActualCosts(
      'pj-var-1', 'fac-var-1', 'size-8x10', 'tier-e1', 'paper-m1-entrada',
      { paper_cents: 120, ink_cents: 35, labor_cents: 260, overhead_cents: 30 },
      1
    );
    service.recordActualCosts(
      'pj-var-2', 'fac-var-2', 'size-8x10', 'tier-e1', 'paper-m1-entrada',
      { paper_cents: 90, ink_cents: 25, labor_cents: 240, overhead_cents: 20 },
      1
    );

    const analysis = service.getCostVarianceAnalysis(30);

    assert.equal(analysis.total_jobs, 2, 'should count 2 jobs');
    assert.ok(analysis.total_estimated_cents > 0, 'estimated total should be positive');
    assert.ok(analysis.total_actual_cents > 0, 'actual total should be positive');
  });
});
