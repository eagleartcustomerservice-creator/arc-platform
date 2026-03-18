/**
 * Facility Capabilities Service Tests
 *
 * Tests structured facility data loading for the EFA Master Lab:
 * printers, media SKUs, finishes, packing options, lead times.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { FacilityCapabilitiesService } from '../../dist-app/services/facilityCapabilities.js';

const silentLogger = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
};

describe('FacilityCapabilitiesService', () => {
  let db: any;
  let service: InstanceType<typeof FacilityCapabilitiesService>;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    service = new FacilityCapabilitiesService(db, silentLogger);
  });

  it('returns null for unknown partner', () => {
    const result = service.getCapabilities('partner_nonexistent');
    assert.equal(result, null);
  });

  it('loads full capabilities for EFA master lab', () => {
    const caps = service.getCapabilities('partner_efa_master');
    assert.ok(caps, 'capabilities should exist');
    assert.equal(caps.partner_id, 'partner_efa_master');
    assert.ok(caps.partner_name.length > 0, 'partner_name should be non-empty');

    // Printers
    assert.ok(caps.printers.length >= 2, 'should have at least 2 printers');
    const p9570 = caps.printers.find(p => p.printer_id === 'printer_efa_p9570');
    assert.ok(p9570, 'should have P9570 printer');
    assert.equal(p9570!.printer_model, 'Epson SC-P9570');
    assert.equal(p9570!.tier_code, 'E2');
    assert.equal(p9570!.max_width_inches, 44);

    const p20000 = caps.printers.find(p => p.printer_id === 'printer_efa_p20000');
    assert.ok(p20000, 'should have P20000 printer');
    assert.equal(p20000!.tier_code, 'E3');
    assert.equal(p20000!.max_width_inches, 64);

    // Media SKUs
    assert.ok(caps.media_skus.length >= 5, 'should have at least 5 media SKUs');
    const photoRag = caps.media_skus.find(m => m.media_sku_id === 'msku_hah_photo_rag');
    assert.ok(photoRag, 'should have Hahnemühle Photo Rag');
    assert.equal(photoRag!.weight_gsm, 308);
    assert.equal(photoRag!.finish, 'Matte');
    assert.ok(photoRag!.compatible_printer_ids.length >= 2, 'should be compatible with both printers');

    // Finishes
    assert.ok(caps.finishes.length >= 3, 'should have at least 3 finishes');
    const uvCoat = caps.finishes.find(f => f.finish_code === 'UV_COAT');
    assert.ok(uvCoat, 'should have UV coating option');
    assert.equal(uvCoat!.surcharge_cents, 500);

    // Packing
    assert.ok(caps.packing_options.length >= 3, 'should have at least 3 packing options');
    const crate = caps.packing_options.find(p => p.packing_code === 'CRATE');
    assert.ok(crate, 'should have crate packing option');
    assert.equal(crate!.surcharge_cents, 2500);
    assert.equal(crate!.protection_level, 'museum');

    // Lead times
    assert.ok(caps.lead_times.length >= 2, 'should have at least 2 lead times');
    const standard = caps.lead_times.find(lt => lt.service_level === 'standard');
    assert.ok(standard, 'should have standard lead time');
    assert.equal(standard!.min_days, 5);
    assert.equal(standard!.max_days, 7);

    const rush = caps.lead_times.find(lt => lt.service_level === 'rush');
    assert.ok(rush, 'should have rush lead time');
    assert.equal(rush!.surcharge_percent, 50);
  });

  it('computes max dimensions from active printers', () => {
    const caps = service.getCapabilities('partner_efa_master');
    assert.ok(caps);
    // P20000 has max_width=64, both have max_height=200
    assert.equal(caps.max_print_width_inches, 64);
    assert.equal(caps.max_print_height_inches, 200);
  });

  it('computes supported standard sizes from printer dimensions', () => {
    const caps = service.getCapabilities('partner_efa_master');
    assert.ok(caps);
    assert.ok(caps.supported_sizes.length > 0, 'should have supported sizes');
    // All standard sizes up to 40x60 should fit (P20000 is 64" wide)
    assert.ok(caps.supported_sizes.includes('24x36'), 'should support 24x36');
    assert.ok(caps.supported_sizes.includes('40x60'), 'should support 40x60');
  });

  it('validates media SKU for printer compatibility', () => {
    // Valid combo
    const valid = service.validateMediaForPrinter(
      'partner_efa_master', 'msku_hah_photo_rag', 'printer_efa_p9570'
    );
    assert.equal(valid.valid, true);

    // Unknown SKU
    const unknown = service.validateMediaForPrinter(
      'partner_efa_master', 'msku_nonexistent'
    );
    assert.equal(unknown.valid, false);
    assert.ok(unknown.reason!.includes('not found'));
  });

  it('validates dimensions against printer capabilities', () => {
    // Fits in P9570 (44" wide)
    const small = service.validateDimensions('partner_efa_master', 24, 36);
    assert.equal(small.valid, true);
    assert.ok(small.recommended_printer_id, 'should recommend a printer');

    // Fits in P20000 (64" wide) but not P9570
    const large = service.validateDimensions('partner_efa_master', 50, 80);
    assert.equal(large.valid, true);

    // Too large for any printer (width > 64")
    const tooLarge = service.validateDimensions('partner_efa_master', 70, 100);
    assert.equal(tooLarge.valid, false);
    assert.ok(tooLarge.reason!.includes('exceeds'));
  });
});
