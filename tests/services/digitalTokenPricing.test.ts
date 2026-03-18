import { describe, it, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import DigitalTokenPricingService from '../../dist-app/services/digitalTokenPricing.js';

// ============================================================================
// READ-ONLY TESTS — shared DB, no mutations
// ============================================================================

describe('DigitalTokenPricingService', () => {
  let db: any;
  let service: any;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    service = new DigitalTokenPricingService(db);
  });

  // ─── COGS Calculation ───────────────────────────────────────────────

  it('should calculate digital COGS for tier D1', () => {
    const cogs = service.calculateDigitalCOGS('D1');
    assert.ok(cogs, 'calculateDigitalCOGS should return a result');
    assert.equal(cogs.tier_code, 'D1');
    assert.ok(cogs.mint_cost_cents > 0, 'mint_cost_cents should be positive');
    assert.ok(cogs.storage_cost_cents > 0, 'storage_cost_cents should be positive');
    assert.ok(cogs.total_digital_cogs_cents > 0, 'total_digital_cogs_cents should be positive');
    assert.ok(cogs.total_digital_cogs_usd > 0, 'USD conversion should be positive');
  });

  it('should calculate digital COGS for tier D3 with higher costs', () => {
    const d1 = service.calculateDigitalCOGS('D1');
    const d3 = service.calculateDigitalCOGS('D3');
    assert.equal(d3.tier_code, 'D3');
    assert.equal(d3.blockchain_network, 'Ethereum');
    assert.ok(d3.cost_multiplier > d1.cost_multiplier, 'D3 cost_multiplier should exceed D1');
    assert.ok(d3.total_digital_cogs_cents > d1.total_digital_cogs_cents,
      'D3 total COGS should exceed D1');
  });

  it('should throw for unknown tier code', () => {
    assert.throws(
      () => service.calculateDigitalCOGS('D99'),
      /Digital token tier not found: D99/,
    );
  });

  it('should return all digital tier COGS sorted by cost_multiplier', () => {
    const allCogs = service.getAllDigitalTierCOGS();
    assert.ok(Array.isArray(allCogs), 'getAllDigitalTierCOGS should return an array');
    assert.equal(allCogs.length, 3, 'Should have exactly 3 tiers (D1, D2, D3)');

    // Verify ascending cost_multiplier order
    for (let i = 1; i < allCogs.length; i++) {
      assert.ok(allCogs[i].cost_multiplier >= allCogs[i - 1].cost_multiplier,
        'Tiers should be sorted by cost_multiplier ascending');
    }
  });

  it('should verify COGS formula: (mint+storage+archive) × (1+overhead)', () => {
    const cogs = service.calculateDigitalCOGS('D1');
    const subtotal = cogs.mint_cost_cents + cogs.storage_cost_cents + cogs.archive_cost_cents;
    const expectedTotal = subtotal + cogs.overhead_cost_cents;
    assert.equal(cogs.total_digital_cogs_cents, expectedTotal,
      'Total COGS should equal subtotal + overhead');
    assert.equal(cogs.total_digital_cogs_usd, expectedTotal / 100,
      'USD should equal cents / 100');
  });

  // ─── Six-Layer Pricing ──────────────────────────────────────────────

  it('should calculate six-layer digital token pricing for OE', () => {
    const pricing = service.calculateDigitalTokenPricing({
      master_id: 'dtp-master-1',
      edition_code: 'OE',
      tier_code: 'D1',
      tokens_sold: 0,
    });

    assert.ok(pricing, 'calculateDigitalTokenPricing should return a result');
    assert.equal(pricing.master_id, 'dtp-master-1');
    assert.equal(pricing.edition_code, 'OE');
    assert.equal(pricing.tier_code, 'D1');
    assert.ok(pricing.total_digital_cogs_cents > 0, 'COGS should be positive');
    assert.ok(pricing.network_price_cents > 0, 'network price should be positive');
    assert.ok(pricing.base_gallery_price_cents > 0, 'gallery price should be positive');
    assert.ok(pricing.current_price_cents > 0, 'current price should be positive');
    assert.ok(pricing.gross_margin_pct > 0, 'gross margin should be positive');
    assert.equal(pricing.demand_index, 0, 'demand index should be 0 with 0 sales');
    assert.equal(pricing.scarcity_multiplier, 1.0, 'OE scarcity should be 1.0');
  });

  it('should calculate ME pricing with higher gallery multiplier', () => {
    const oe = service.calculateDigitalTokenPricing({
      master_id: 'dtp-master-me-1', edition_code: 'OE', tier_code: 'D1', tokens_sold: 0,
    });
    const me = service.calculateDigitalTokenPricing({
      master_id: 'dtp-master-me-1', edition_code: 'ME', tier_code: 'D1', tokens_sold: 0,
    });

    assert.ok(me.gallery_multiplier > oe.gallery_multiplier,
      'ME gallery_multiplier should exceed OE');
    assert.ok(me.base_gallery_price_cents > oe.base_gallery_price_cents,
      'ME base gallery price should exceed OE');
    assert.ok(me.utility_multiplier >= oe.utility_multiplier,
      'ME utility multiplier should be >= OE');
  });

  it('should throw for unknown edition code', () => {
    assert.throws(
      () => service.calculateDigitalTokenPricing({
        master_id: 'x', edition_code: 'XX', tier_code: 'D1',
      }),
      /Edition class not found: XX/,
    );
  });

  // ─── Demand Escalation ─────────────────────────────────────────────

  it('should apply demand escalation after sales threshold', () => {
    const pricingZero = service.calculateDigitalTokenPricing({
      master_id: 'dtp-master-2', edition_code: 'LE', tier_code: 'D1',
      edition_cap: 500, tokens_sold: 0,
    });
    const pricingHigh = service.calculateDigitalTokenPricing({
      master_id: 'dtp-master-2', edition_code: 'LE', tier_code: 'D1',
      edition_cap: 500, tokens_sold: 50,
    });

    assert.ok(pricingHigh.demand_index > 0, 'demand index should be > 0 after 50 sales');
    assert.ok(pricingHigh.current_price_cents > pricingZero.current_price_cents,
      'price should increase with demand escalation');
  });

  it('should escalate demand at each threshold tier', () => {
    const thresholds = [10, 25, 50, 100, 250, 500];
    let prevDemand = 0;
    for (const sold of thresholds) {
      const p = service.calculateDigitalTokenPricing({
        master_id: 'dtp-demand-tiers', edition_code: 'LE', tier_code: 'D1',
        edition_cap: 1000, tokens_sold: sold,
      });
      assert.ok(p.demand_index > prevDemand,
        `demand_index at ${sold} sold should exceed previous (${prevDemand})`);
      prevDemand = p.demand_index;
    }
  });

  // ─── Scarcity Multiplier ───────────────────────────────────────────

  it('should apply scarcity multiplier for limited editions', () => {
    const pricingAbundant = service.calculateDigitalTokenPricing({
      master_id: 'dtp-master-3', edition_code: 'LE', tier_code: 'D1',
      edition_cap: 200, tokens_sold: 0,
    });
    const pricingRare = service.calculateDigitalTokenPricing({
      master_id: 'dtp-master-3', edition_code: 'LE', tier_code: 'D1',
      edition_cap: 200, tokens_sold: 180,
    });

    assert.ok(pricingRare.scarcity_multiplier > pricingAbundant.scarcity_multiplier,
      'scarcity multiplier should increase as supply decreases');
    assert.ok(pricingRare.scarcity_adjusted_price_cents > pricingAbundant.scarcity_adjusted_price_cents,
      'scarcity-adjusted price should be higher when rare');
  });

  it('should return scarcity 3.0 when edition is sold out', () => {
    const p = service.calculateDigitalTokenPricing({
      master_id: 'dtp-sold-out', edition_code: 'LE', tier_code: 'D1',
      edition_cap: 100, tokens_sold: 100,
    });
    assert.equal(p.scarcity_multiplier, 3.0, 'Sold-out scarcity should be 3.0');
  });

  it('should return scarcity 1.0 for open editions regardless of sales', () => {
    const p = service.calculateDigitalTokenPricing({
      master_id: 'dtp-oe-scarcity', edition_code: 'OE', tier_code: 'D1',
      tokens_sold: 500,
    });
    assert.equal(p.scarcity_multiplier, 1.0, 'OE scarcity should always be 1.0');
  });

  // ─── Margin Calculation ────────────────────────────────────────────

  it('should calculate correct gross margin', () => {
    const p = service.calculateDigitalTokenPricing({
      master_id: 'dtp-margin', edition_code: 'LE', tier_code: 'D2',
      edition_cap: 100, tokens_sold: 0,
    });
    const expectedMarginCents = p.current_price_cents - p.total_digital_cogs_cents;
    const expectedMarginPct = (expectedMarginCents / p.current_price_cents) * 100;

    assert.equal(p.gross_margin_cents, expectedMarginCents, 'margin cents should match');
    assert.ok(Math.abs(p.gross_margin_pct - expectedMarginPct) < 0.01,
      'margin pct should match');
  });
});

// ============================================================================
// MUTATION TESTS — fresh DB per test (upsert + recordSale)
// ============================================================================

describe('DigitalTokenPricing Persistence', () => {
  let db: any;
  let service: any;
  const now = new Date().toISOString();

  /** Seed a person + master_assets row for FK satisfaction */
  function seedMaster(masterId: string, personId: string) {
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'artist', 'Test Artist', ?, ?)`
    ).run(personId, now, now);
    db.prepare(
      `INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
       fingerprint_hash, created_at, updated_at)
       VALUES (?, 'Test Master', ?, 'era1', 'captured', 'active_circulation', ?, ?, ?)`
    ).run(masterId, personId, 'a'.repeat(64), now, now);
  }

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    service = new DigitalTokenPricingService(db);
  });

  it('should upsert new digital token pricing row', () => {
    seedMaster('master1', 'person1');

    const calc = service.calculateDigitalTokenPricing({
      master_id: 'master1', edition_code: 'OE', tier_code: 'D1', tokens_sold: 0,
    });

    const pricingId = service.upsertDigitalTokenPricing(calc);
    assert.ok(pricingId.startsWith('dtp_'), `pricingId should start with dtp_, got: ${pricingId}`);

    // Verify row exists
    const row = db.prepare('SELECT * FROM digital_token_pricing WHERE pricing_id = ?').get(pricingId);
    assert.ok(row, 'pricing row should exist in DB');
    assert.equal(row.current_price_cents, calc.current_price_cents);
    assert.equal(row.total_digital_cogs_cents, calc.total_digital_cogs_cents);
    assert.equal(row.tokens_sold, 0);
  });

  it('should update existing pricing on second upsert', () => {
    seedMaster('master2', 'person2');

    const calc1 = service.calculateDigitalTokenPricing({
      master_id: 'master2', edition_code: 'LE', tier_code: 'D1',
      edition_cap: 100, tokens_sold: 0,
    });
    const id1 = service.upsertDigitalTokenPricing(calc1);

    // Recalculate with more sales → different pricing
    const calc2 = service.calculateDigitalTokenPricing({
      master_id: 'master2', edition_code: 'LE', tier_code: 'D1',
      edition_cap: 100, tokens_sold: 50,
    });
    const id2 = service.upsertDigitalTokenPricing(calc2);

    assert.equal(id1, id2, 'Should return same pricing_id on update');

    const row = db.prepare('SELECT * FROM digital_token_pricing WHERE pricing_id = ?').get(id2);
    assert.equal(row.tokens_sold, 50, 'tokens_sold should be updated to 50');
    assert.ok(row.current_price_cents > calc1.current_price_cents,
      'updated price should reflect demand + scarcity');
  });

  it('should record a sale and update pricing', () => {
    seedMaster('master3', 'person3');

    const calc = service.calculateDigitalTokenPricing({
      master_id: 'master3', edition_code: 'LE', tier_code: 'D2',
      edition_cap: 50, tokens_sold: 0,
    });
    const pricingId = service.upsertDigitalTokenPricing(calc);

    const sale = service.recordSale(pricingId, {
      token_id: 'token-001',
      token_number: 1,
      sale_price_cents: calc.current_price_cents,
      transaction_hash: '0xabc123',
      wallet_address: '0xwallet1',
    });

    assert.ok(sale.sale_id.startsWith('dts_'), 'sale_id should start with dts_');
    assert.equal(sale.pricing_id, pricingId);
    assert.equal(sale.token_id, 'token-001');
    assert.equal(sale.token_number, 1);
    assert.equal(sale.sale_price_cents, calc.current_price_cents);
    assert.equal(sale.transaction_hash, '0xabc123');
    assert.ok(sale.blockchain_network, 'should have blockchain_network from tier');

    // Verify sale row in DB
    const saleRow = db.prepare('SELECT * FROM digital_token_sales WHERE sale_id = ?').get(sale.sale_id);
    assert.ok(saleRow, 'sale row should exist');
    assert.equal(saleRow.artist_payout_cents, Math.round(calc.current_price_cents * 0.7));
    assert.equal(saleRow.platform_fee_cents, Math.round(calc.current_price_cents * 0.3));

    // Verify pricing was updated
    const updatedRow = db.prepare('SELECT * FROM digital_token_pricing WHERE pricing_id = ?').get(pricingId);
    assert.equal(updatedRow.tokens_sold, 1, 'tokens_sold should increment to 1');
    assert.equal(updatedRow.total_revenue_cents, calc.current_price_cents);
  });

  it('should record price history after sale', () => {
    seedMaster('master4', 'person4');

    const calc = service.calculateDigitalTokenPricing({
      master_id: 'master4', edition_code: 'OE', tier_code: 'D1', tokens_sold: 0,
    });
    const pricingId = service.upsertDigitalTokenPricing(calc);

    service.recordSale(pricingId, {
      token_id: 'token-hist-1',
      sale_price_cents: calc.current_price_cents,
    });

    const history = db.prepare(
      'SELECT * FROM digital_token_price_history WHERE pricing_id = ? ORDER BY recorded_at DESC'
    ).all(pricingId);

    assert.ok(history.length >= 1, 'Should have at least 1 price history record');
    assert.equal(history[0].change_reason, 'sale_recorded');
    assert.equal(history[0].tokens_sold, 1);
  });

  it('should throw when recording sale for unknown pricing_id', () => {
    assert.throws(
      () => service.recordSale('dtp_nonexistent', {
        token_id: 'token-x', sale_price_cents: 1000,
      }),
      /Digital token pricing not found/,
    );
  });
});
