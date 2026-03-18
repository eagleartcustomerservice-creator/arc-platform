/**
 * Partner Routing Service Tests
 *
 * Tests automated partner selection: capability → capacity → quality → cost scoring.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { PartnerRoutingService } from '../../dist-app/services/partnerRouting.js';

describe('PartnerRoutingService', () => {
  let db: any;
  let service: InstanceType<typeof PartnerRoutingService>;
  const now = new Date().toISOString();

  const silentLogger = {
    info: () => {},
    error: () => {},
    warn: () => {},
    debug: () => {},
  };

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    service = new PartnerRoutingService(db, silentLogger);

    // Migration 029 seeds partner_efa_master with:
    //   sizes: ["letter","poster","24x36","40x60"]
    //   papers: ["matte","glossy","canvas","metallic"]
    //   finishes: ["standard","museum_grade"]
    //   qc_pass_rate: 0, on_time_delivery_rate: 0, defect_rate: 0  (defaults)
    //   is_active: 1, is_accepting_orders: 1, maintenance_mode: 0

    // Seed a second certified partner with high quality scores
    db.prepare(`
      INSERT OR IGNORE INTO print_partners (
        partner_id, partner_code, partner_name, partner_type,
        country, capabilities_json, max_daily_capacity, current_capacity,
        supports_rush_orders, certification_status,
        qc_pass_rate, on_time_delivery_rate, defect_rate,
        is_active, is_accepting_orders, maintenance_mode,
        contact_email, created_by_person_id
      ) VALUES (
        'partner_nyc_lab', 'nyc_lab', 'NYC Premium Lab', 'certified_partner',
        'US',
        '{"sizes":["24x36","40x60","poster"],"papers":["matte","glossy","canvas"],"finishes":["standard"]}',
        80, 60,
        1, 'certified',
        0.95, 0.92, 0.02,
        1, 1, 0,
        'lab@nyc-partner.com', 'platform'
      )
    `).run();

    // Seed a partner in maintenance mode
    db.prepare(`
      INSERT OR IGNORE INTO print_partners (
        partner_id, partner_code, partner_name, partner_type,
        country, capabilities_json, max_daily_capacity, current_capacity,
        supports_rush_orders, certification_status,
        qc_pass_rate, on_time_delivery_rate, defect_rate,
        is_active, is_accepting_orders, maintenance_mode,
        contact_email, created_by_person_id
      ) VALUES (
        'partner_maintenance', 'maint_lab', 'Maintenance Lab', 'certified_partner',
        'US',
        '{"sizes":["24x36","40x60"],"papers":["matte","glossy"]}',
        50, 50,
        0, 'certified',
        0.90, 0.85, 0.05,
        1, 1, 1,
        'lab@maint-partner.com', 'platform'
      )
    `).run();

    // Seed a partner that only does specialty papers (no matte/glossy)
    db.prepare(`
      INSERT OR IGNORE INTO print_partners (
        partner_id, partner_code, partner_name, partner_type,
        country, capabilities_json, max_daily_capacity, current_capacity,
        supports_rush_orders, certification_status,
        qc_pass_rate, on_time_delivery_rate, defect_rate,
        is_active, is_accepting_orders, maintenance_mode,
        contact_email, created_by_person_id
      ) VALUES (
        'partner_specialty', 'spec_lab', 'Specialty Paper Lab', 'certified_partner',
        'US',
        '{"sizes":["24x36"],"papers":["bamboo_silk","japanese_washi"],"finishes":["standard"]}',
        30, 30,
        0, 'certified',
        0.98, 0.95, 0.01,
        1, 1, 0,
        'lab@specialty.com', 'platform'
      )
    `).run();
  });

  it('returns EFA master lab as a capable partner for supported sizes', () => {
    const decision = service.selectPartner({
      printSize: '24x36',
      paperType: 'matte',
      quantity: 2,
    });

    assert.ok(decision.partner_id, 'decision should have a partner_id');
    assert.ok(decision.partner_name, 'decision should have a partner_name');
    assert.ok(decision.strategy === 'scored' || decision.strategy === 'fallback',
      'strategy should be scored or fallback');
    assert.ok(decision.estimated_days > 0, 'estimated_days should be positive');
    assert.ok(decision.selected_at, 'selected_at should be set');

    // Both EFA master and NYC lab support 24x36 + matte, so one of them should be selected
    assert.ok(
      ['partner_efa_master', 'partner_nyc_lab'].includes(decision.partner_id),
      `Expected EFA or NYC lab, got ${decision.partner_id}`
    );
  });

  it('excludes partners in maintenance mode', () => {
    const decision = service.selectPartner({
      printSize: '24x36',
      paperType: 'matte',
      quantity: 1,
    });

    // The maintenance partner should never be selected
    assert.notEqual(decision.partner_id, 'partner_maintenance',
      'should not select a partner in maintenance mode');
  });

  it('excludes partners lacking requested capability', () => {
    // bamboo_silk is only supported by partner_specialty, not EFA or NYC
    const decision = service.selectPartner({
      printSize: '24x36',
      paperType: 'bamboo_silk',
      quantity: 1,
    });

    assert.equal(decision.partner_id, 'partner_specialty',
      'should select the specialty partner for bamboo_silk');
    assert.equal(decision.strategy, 'scored');
  });

  it('prefers partner with higher quality score', () => {
    // Update EFA master lab to have lower quality than NYC lab
    // NYC lab already has qc: 0.95, on_time: 0.92, defect: 0.02
    // EFA master lab has defaults (all 0), so NYC should be preferred
    const decision = service.selectPartner({
      printSize: '24x36',
      paperType: 'matte',
      quantity: 2,
    });

    // NYC lab should be preferred due to higher quality scores
    assert.equal(decision.partner_id, 'partner_nyc_lab',
      'should prefer NYC lab with higher quality scores');
    assert.equal(decision.strategy, 'scored');
    assert.ok(decision.score > 0, 'score should be positive');
  });

  it('falls back to EFA master lab when no partner qualifies', () => {
    // Request a size/paper combo nobody supports
    const decision = service.selectPartner({
      printSize: '100x200',
      paperType: 'unobtainium',
      quantity: 1,
    });

    assert.equal(decision.partner_id, 'partner_efa_master',
      'should fall back to EFA master lab');
    assert.equal(decision.strategy, 'fallback');
    assert.ok(decision.reasons.some(r => r.includes('fallback')),
      'reasons should mention fallback');
  });

  it('respects rush_capable filter', () => {
    // Only partner_nyc_lab has supports_rush_orders = 1
    const decision = service.selectPartner({
      printSize: '24x36',
      paperType: 'canvas',
      quantity: 3,
      rush: true,
    });

    // NYC lab supports rush and has this capability
    assert.equal(decision.partner_id, 'partner_nyc_lab',
      'should prefer rush-capable partner when rush requested');
    // Rush base is 3 days, ceil(3/25)=1, total=4
    assert.equal(decision.estimated_days, 4, 'rush should be 4 days for qty 3');
  });

  it('returns correct estimated_days based on quantity and rush', () => {
    // Normal: base 5 + ceil(50/25) = 7
    const normal = service.selectPartner({
      printSize: '24x36',
      paperType: 'matte',
      quantity: 50,
    });
    assert.equal(normal.estimated_days, 7, 'normal 50 qty should be 7 days');

    // Rush: base 3 + ceil(50/25) = 5
    const rush = service.selectPartner({
      printSize: '24x36',
      paperType: 'matte',
      quantity: 50,
      rush: true,
    });
    assert.equal(rush.estimated_days, 5, 'rush 50 qty should be 5 days');
  });

  it('listActivePartners returns all active partners', () => {
    const partners = service.listActivePartners();
    assert.ok(Array.isArray(partners), 'should return an array');
    // EFA master + NYC lab + specialty = 3 active (maintenance is active but maintenance_mode=1)
    // listActivePartners only filters is_active, not maintenance_mode
    assert.ok(partners.length >= 3, `should have at least 3 active partners, got ${partners.length}`);

    const ids = partners.map((p: any) => p.partner_id);
    assert.ok(ids.includes('partner_efa_master'), 'should include EFA master');
    assert.ok(ids.includes('partner_nyc_lab'), 'should include NYC lab');
  });
});
