/**
 * EfosTransportService — test suite
 *
 * Covers: profile CRUD, lifecycle transitions, deterministic profile hash,
 * and the 6-gate preflight check (DPI, geometry, scaling, driver attestation,
 * lp_options validation, PDF page size).
 *
 * Uses the seeded P9570 profile (ID: tp_p9570_enhanced_matte_360, DPI 360,
 * MediaBox 3168x4752pt) as the reference for preflight tests.
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../../../src/db/migrate.js';
import EfosTransportService from '../../src/services/efosTransportService.js';
import { PREFLIGHT_ERROR_CODES } from '../../src/types/efosRip.js';
import type Database from 'better-sqlite3';
import type { RasterPackage, EfosTransportProfile, CreateTransportProfileInput } from '../../src/types/efosRip.js';

// ── Helpers ──────────────────────────────────────────────────────

const SEEDED_PROFILE_ID = 'tp_p9570_enhanced_matte_360';

function makeProfileInput(overrides: Partial<CreateTransportProfileInput> = {}): CreateTransportProfileInput {
  return {
    printer_model: 'Test Printer',
    driver: 'test-driver',
    connection: 'cups' as const,
    media_key: 'test-media',
    dpi_x: 360 as const,
    dpi_y: 360 as const,
    ...overrides,
  };
}

/**
 * Build a RasterPackage that matches the seeded P9570 profile:
 *   MediaBox 3168x4752pt at 360 DPI
 *   width_px  = 3168 * 360 / 72 = 15840
 *   height_px = 4752 * 360 / 72 = 23760
 */
function makeRasterPackage(overrides: Partial<RasterPackage> = {}): RasterPackage {
  return {
    rasterData: Buffer.alloc(100),
    width: 15840,
    height: 23760,
    dpiX: 360,
    dpiY: 360,
    sha256: 'test-sha256',
    screeningVersion: 'error_diffusion_v1',
    format: 'rgb8' as const,
    ...overrides,
  };
}

// ── Suite ────────────────────────────────────────────────────────

describe('EfosTransportService', () => {
  let db: Database.Database;
  let svc: EfosTransportService;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new EfosTransportService(db);
  });

  after(() => {
    db.close();
  });

  beforeEach(() => {
    // Clean all profiles except the seeded P9570 reference
    db.prepare(
      `DELETE FROM efos_transport_profiles WHERE transport_profile_id != ?`,
    ).run(SEEDED_PROFILE_ID);
  });

  // ── 1. createProfile ──────────────────────────────────────────

  describe('createProfile', () => {
    it('creates a profile with correct fields and status=draft', () => {
      const input = makeProfileInput({ description: 'unit test profile' });
      const id = svc.createProfile(input);

      assert.ok(id, 'profile ID returned');
      assert.equal(typeof id, 'string');

      const profile = svc.getProfile(id);
      assert.ok(profile);
      assert.equal(profile.printer_model, 'Test Printer');
      assert.equal(profile.driver, 'test-driver');
      assert.equal(profile.connection, 'cups');
      assert.equal(profile.media_key, 'test-media');
      assert.equal(profile.dpi_x, 360);
      assert.equal(profile.dpi_y, 360);
      assert.equal(profile.status, 'draft');
      assert.equal(profile.color_management, 'off_no_color_adjustment');
      assert.equal(profile.scaling, 'none_1to1');
      assert.equal(profile.raster_format, 'rgb8');
      assert.equal(profile.description, 'unit test profile');
    });

    it('computes profile_hash deterministically', () => {
      const input = makeProfileInput();
      const hash1 = svc._computeProfileHash(input);
      const hash2 = svc._computeProfileHash(input);

      assert.equal(hash1, hash2, 'same input produces same hash');
      assert.equal(hash1.length, 64, 'SHA-256 hex = 64 chars');

      // Different input produces different hash
      const hash3 = svc._computeProfileHash(makeProfileInput({ media_key: 'other-media' }));
      assert.notEqual(hash1, hash3, 'different input produces different hash');
    });

    it('enforces color_management and scaling constants', () => {
      const id = svc.createProfile(makeProfileInput());
      const profile = svc.getProfile(id)!;

      assert.equal(profile.color_management, 'off_no_color_adjustment');
      assert.equal(profile.scaling, 'none_1to1');
    });

    it('throws on duplicate profile_hash (UNIQUE constraint)', () => {
      const input = makeProfileInput({ media_key: 'dup-hash-media' });
      svc.createProfile(input);

      assert.throws(() => {
        svc.createProfile(input);
      }, /UNIQUE constraint failed/);
    });
  });

  // ── 2. getProfile / listProfiles ──────────────────────────────

  describe('getProfile / listProfiles', () => {
    it('getProfile returns profile by ID', () => {
      const id = svc.createProfile(makeProfileInput({ media_key: 'get-test' }));
      const profile = svc.getProfile(id);

      assert.ok(profile);
      assert.equal(profile.transport_profile_id, id);
      assert.equal(profile.media_key, 'get-test');
    });

    it('getProfileByHash returns profile by hash', () => {
      const input = makeProfileInput({ media_key: 'hash-lookup' });
      const id = svc.createProfile(input);
      const expectedHash = svc._computeProfileHash(input);

      const profile = svc.getProfileByHash(expectedHash);
      assert.ok(profile);
      assert.equal(profile.transport_profile_id, id);
    });

    it('listProfiles filters by status', () => {
      // The seeded profile is 'active'
      const draftId = svc.createProfile(makeProfileInput({ media_key: 'list-draft' }));

      const activeProfiles = svc.listProfiles({ status: 'active' });
      assert.ok(activeProfiles.some((p) => p.transport_profile_id === SEEDED_PROFILE_ID));
      assert.ok(!activeProfiles.some((p) => p.transport_profile_id === draftId));

      const draftProfiles = svc.listProfiles({ status: 'draft' });
      assert.ok(draftProfiles.some((p) => p.transport_profile_id === draftId));
      assert.ok(!draftProfiles.some((p) => p.transport_profile_id === SEEDED_PROFILE_ID));
    });
  });

  // ── 3. Lifecycle transitions ──────────────────────────────────

  describe('Lifecycle transitions', () => {
    it('activateProfile: draft -> active', () => {
      const id = svc.createProfile(makeProfileInput({ media_key: 'activate-test' }));
      assert.equal(svc.getProfile(id)!.status, 'draft');

      const activated = svc.activateProfile(id);
      assert.equal(activated.status, 'active');
    });

    it('deprecateProfile: active -> deprecated', () => {
      const id = svc.createProfile(makeProfileInput({ media_key: 'deprecate-test' }));
      svc.activateProfile(id);
      assert.equal(svc.getProfile(id)!.status, 'active');

      const deprecated = svc.deprecateProfile(id);
      assert.equal(deprecated.status, 'deprecated');
    });

    it('revokeProfile: any non-revoked status -> revoked', () => {
      // Revoke from draft
      const draftId = svc.createProfile(makeProfileInput({ media_key: 'revoke-draft' }));
      const revoked1 = svc.revokeProfile(draftId);
      assert.equal(revoked1.status, 'revoked');

      // Revoke from active
      const activeId = svc.createProfile(makeProfileInput({ media_key: 'revoke-active' }));
      svc.activateProfile(activeId);
      const revoked2 = svc.revokeProfile(activeId);
      assert.equal(revoked2.status, 'revoked');
    });

    it('invalid transition throws (e.g., activate from active)', () => {
      const id = svc.createProfile(makeProfileInput({ media_key: 'bad-transition' }));
      svc.activateProfile(id);

      assert.throws(() => {
        svc.activateProfile(id);
      }, /Cannot transition transport profile from active to active/);
    });
  });

  // ── Preflight Gate Tests ──────────────────────────────────────

  describe('Preflight Gates', () => {
    let seededProfile: EfosTransportProfile;

    before(() => {
      const p = svc.getProfile(SEEDED_PROFILE_ID);
      assert.ok(p, 'Seeded P9570 profile must exist');
      seededProfile = p;
    });

    // ── Gate 1: DPI Allowed ──────────────────────────────────────

    describe('Gate 1: DPI Allowed', () => {
      it('passes when raster DPI matches profile DPI', () => {
        const raster = makeRasterPackage({ dpiX: 360, dpiY: 360 });
        const result = svc.runPreflight(raster, seededProfile);
        const gate = result.gates.find((g) => g.gate === 'dpi_allowed');

        assert.ok(gate);
        assert.equal(gate.passed, true);
        assert.equal(gate.expected, '360x360');
        assert.equal(gate.actual, '360x360');
        assert.equal(gate.errorCode, undefined);
      });

      it('fails when raster DPI does not match profile DPI', () => {
        const raster = makeRasterPackage({ dpiX: 300, dpiY: 300 });
        const result = svc.runPreflight(raster, seededProfile);
        const gate = result.gates.find((g) => g.gate === 'dpi_allowed');

        assert.ok(gate);
        assert.equal(gate.passed, false);
        assert.equal(gate.actual, '300x300');
        assert.equal(gate.errorCode, PREFLIGHT_ERROR_CODES.DPI_MISMATCH);
      });
    });

    // ── Gate 2: Geometry Match ──────────────────────────────────

    describe('Gate 2: Geometry Match', () => {
      it('passes when raster dimensions match MediaBox at DPI', () => {
        // 3168pt * 360dpi / 72 = 15840px, 4752pt * 360dpi / 72 = 23760px
        const raster = makeRasterPackage({ width: 15840, height: 23760 });
        const result = svc.runPreflight(raster, seededProfile);
        const gate = result.gates.find((g) => g.gate === 'geometry_match');

        assert.ok(gate);
        assert.equal(gate.passed, true);
        assert.equal(gate.expected, '15840x23760');
        assert.equal(gate.actual, '15840x23760');
      });

      it('fails when raster dimensions do not match MediaBox at DPI', () => {
        const raster = makeRasterPackage({ width: 10000, height: 10000 });
        const result = svc.runPreflight(raster, seededProfile);
        const gate = result.gates.find((g) => g.gate === 'geometry_match');

        assert.ok(gate);
        assert.equal(gate.passed, false);
        assert.equal(gate.actual, '10000x10000');
        assert.equal(gate.errorCode, PREFLIGHT_ERROR_CODES.GEOMETRY_MISMATCH);
      });
    });

    // ── Gate 3: Scaling Policy ──────────────────────────────────

    describe('Gate 3: Scaling Policy', () => {
      it('always passes because profile scaling is none_1to1', () => {
        const raster = makeRasterPackage();
        const result = svc.runPreflight(raster, seededProfile);
        const gate = result.gates.find((g) => g.gate === 'scaling_policy');

        assert.ok(gate);
        assert.equal(gate.passed, true);
        assert.equal(gate.expected, 'none_1to1');
        assert.equal(gate.actual, 'none_1to1');
        assert.equal(gate.errorCode, undefined);
      });
    });

    // ── Gate 4: Driver Attestation ──────────────────────────────

    describe('Gate 4: Driver Attestation', () => {
      it('passes when driver is non-empty and connection is valid', () => {
        const raster = makeRasterPackage();
        const result = svc.runPreflight(raster, seededProfile);
        const gate = result.gates.find((g) => g.gate === 'driver_attestation');

        assert.ok(gate);
        assert.equal(gate.passed, true);
        assert.ok(gate.actual.includes('epson-escpr'));
        assert.ok(gate.actual.includes('cups'));
      });

      it('fails when driver is empty', () => {
        // Build a synthetic profile with empty driver
        const emptyDriverProfile: EfosTransportProfile = {
          ...seededProfile,
          transport_profile_id: 'synthetic-empty-driver',
          driver: '',
        };
        const raster = makeRasterPackage();
        const result = svc.runPreflight(raster, emptyDriverProfile);
        const gate = result.gates.find((g) => g.gate === 'driver_attestation');

        assert.ok(gate);
        assert.equal(gate.passed, false);
        assert.equal(gate.errorCode, PREFLIGHT_ERROR_CODES.DRIVER_MISSING);
      });
    });

    // ── Gate 5: lp_options Valid ──────────────────────────────────

    describe('Gate 5: lp_options Valid', () => {
      it('passes when lp_options_json is a valid JSON object or not provided', () => {
        // Seeded profile has valid JSON object lp_options
        const raster = makeRasterPackage();
        const result = svc.runPreflight(raster, seededProfile);
        const gate = result.gates.find((g) => g.gate === 'lp_options_valid');

        assert.ok(gate);
        assert.equal(gate.passed, true);

        // Also test with null lp_options (not provided)
        const noOptionsProfile: EfosTransportProfile = {
          ...seededProfile,
          transport_profile_id: 'synthetic-no-lp',
          lp_options_json: null,
        };
        const result2 = svc.runPreflight(raster, noOptionsProfile);
        const gate2 = result2.gates.find((g) => g.gate === 'lp_options_valid');
        assert.ok(gate2);
        assert.equal(gate2.passed, true);
        assert.equal(gate2.actual, 'not_provided');
      });

      it('fails when lp_options_json is invalid JSON', () => {
        const badJsonProfile: EfosTransportProfile = {
          ...seededProfile,
          transport_profile_id: 'synthetic-bad-json',
          lp_options_json: '{not-valid-json!!!',
        };
        const raster = makeRasterPackage();
        const result = svc.runPreflight(raster, badJsonProfile);
        const gate = result.gates.find((g) => g.gate === 'lp_options_valid');

        assert.ok(gate);
        assert.equal(gate.passed, false);
        assert.equal(gate.actual, 'parse_error');
        assert.equal(gate.errorCode, PREFLIGHT_ERROR_CODES.LP_OPTIONS_INVALID);
      });
    });

    // ── Gate 6: PDF Page Size ──────────────────────────────────

    describe('Gate 6: PDF Page Size', () => {
      it('passes when MediaBox matches raster at DPI', () => {
        // raster 15840px at 360dpi => 15840*72/360 = 3168pt (matches profile)
        // raster 23760px at 360dpi => 23760*72/360 = 4752pt (matches profile)
        const raster = makeRasterPackage();
        const result = svc.runPreflight(raster, seededProfile);
        const gate = result.gates.find((g) => g.gate === 'pdf_page_size');

        assert.ok(gate);
        assert.equal(gate.passed, true);
      });

      it('fails when MediaBox does not match raster at DPI', () => {
        // raster 10000px at 360dpi => 10000*72/360 = 2000pt (profile says 3168pt)
        const raster = makeRasterPackage({ width: 10000, height: 10000 });
        const result = svc.runPreflight(raster, seededProfile);
        const gate = result.gates.find((g) => g.gate === 'pdf_page_size');

        assert.ok(gate);
        assert.equal(gate.passed, false);
        assert.equal(gate.errorCode, PREFLIGHT_ERROR_CODES.PDF_SIZE_MISMATCH);
      });
    });

    // ── Combined Scenarios ──────────────────────────────────────

    describe('All-pass / All-fail scenarios', () => {
      it('all 6 gates pass -> preflight.passed = true', () => {
        const raster = makeRasterPackage();
        const result = svc.runPreflight(raster, seededProfile);

        assert.equal(result.passed, true);
        assert.equal(result.gates.length, 6);
        for (const gate of result.gates) {
          assert.equal(gate.passed, true, `gate ${gate.gate} should pass`);
          assert.equal(gate.errorCode, undefined, `gate ${gate.gate} should have no error code`);
        }
      });

      it('multiple gates fail -> preflight.passed = false, all failures listed', () => {
        // Mismatched DPI + wrong geometry + bad lp_options + empty driver
        const brokenProfile: EfosTransportProfile = {
          ...seededProfile,
          transport_profile_id: 'synthetic-all-fail',
          driver: '',
          lp_options_json: 'NOT_JSON',
        };
        const raster = makeRasterPackage({ dpiX: 300, dpiY: 300, width: 999, height: 999 });
        const result = svc.runPreflight(raster, brokenProfile);

        assert.equal(result.passed, false);

        const failedGates = result.gates.filter((g) => !g.passed);
        assert.ok(failedGates.length >= 4, `expected at least 4 failures, got ${failedGates.length}`);

        const failedNames = failedGates.map((g) => g.gate);
        assert.ok(failedNames.includes('dpi_allowed'), 'DPI gate should fail');
        assert.ok(failedNames.includes('geometry_match'), 'geometry gate should fail');
        assert.ok(failedNames.includes('driver_attestation'), 'driver gate should fail');
        assert.ok(failedNames.includes('lp_options_valid'), 'lp_options gate should fail');

        // Verify each failure has an error code
        for (const gate of failedGates) {
          assert.ok(gate.errorCode, `failed gate ${gate.gate} should have an errorCode`);
        }
      });
    });
  });

  // ── Active Constraint ──────────────────────────────────────────

  describe('Active constraint', () => {
    it('only one active profile per printer_model + media_key (partial unique index)', () => {
      // The seeded profile is active for (Epson P9570, enhanced_matte_44in).
      // Create another draft with the same combo and activate it -> should conflict.
      const id = svc.createProfile(makeProfileInput({
        printer_model: 'Epson P9570',
        media_key: 'enhanced_matte_44in',
        driver: 'other-driver',
      }));

      // Activating this second profile should violate the partial unique index
      assert.throws(() => {
        svc.activateProfile(id);
      }, /UNIQUE constraint failed/);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // ── Stage 2: Manifest Preflight Gates ──────────────────────────
  // ═══════════════════════════════════════════════════════════════

  describe('Manifest preflight gates (Stage 2)', () => {
    const validManifest = {
      schema_version: '1.0.0' as const,
      format: 'rgb8_interleaved' as const,
      width_px: 15840,
      height_px: 23760,
      tile_w: 512,
      tile_h: 512,
      tiles_x: 31,    // ceil(15840/512) = 31
      tiles_y: 47,    // ceil(23760/512) = 47 (actually 46.40625 -> 47)
      tile_order: 'row_major_ty_tx' as const,
      tile_hashes_sha256: new Array(31 * 47).fill('a'.repeat(64)),
      raw_raster_sha256: 'b'.repeat(64),
      tile_bytes_total: 15840 * 23760 * 3,
    };

    it('passes all 10 gates with valid raster + manifest', () => {
      const rasterPkg = makeRasterPackage();
      const profile = svc.getProfile(SEEDED_PROFILE_ID)!;
      assert.ok(profile, 'Seeded profile should exist');

      const result = svc.runPreflight(rasterPkg, profile, validManifest);
      assert.equal(result.passed, true);
      assert.equal(result.gates.length, 10, 'Should have 10 gates with manifest');
      assert.ok(result.gates.every((g) => g.passed), 'All gates should pass');
    });

    it('backward compatible: 6 gates without manifest', () => {
      const rasterPkg = makeRasterPackage();
      const profile = svc.getProfile(SEEDED_PROFILE_ID)!;

      const result = svc.runPreflight(rasterPkg, profile);
      assert.equal(result.gates.length, 6, 'Should have 6 gates without manifest');
      assert.equal(result.passed, true);
    });

    it('gate 7 fails on invalid manifest format', () => {
      const rasterPkg = makeRasterPackage();
      const profile = svc.getProfile(SEEDED_PROFILE_ID)!;

      const badManifest = { ...validManifest, schema_version: '2.0.0' as any };
      const result = svc.runPreflight(rasterPkg, profile, badManifest);
      assert.equal(result.passed, false);

      const manifestFormatGate = result.gates.find((g) => g.gate === 'manifest_format');
      assert.ok(manifestFormatGate, 'Should have manifest_format gate');
      assert.equal(manifestFormatGate!.passed, false);
      assert.equal(manifestFormatGate!.errorCode, PREFLIGHT_ERROR_CODES.MANIFEST_FORMAT_INVALID);
    });

    it('gate 8 fails on geometry mismatch', () => {
      const rasterPkg = makeRasterPackage();
      const profile = svc.getProfile(SEEDED_PROFILE_ID)!;

      const badManifest = { ...validManifest, width_px: 999, height_px: 999 };
      const result = svc.runPreflight(rasterPkg, profile, badManifest);
      assert.equal(result.passed, false);

      const geoGate = result.gates.find((g) => g.gate === 'manifest_geometry');
      assert.ok(geoGate, 'Should have manifest_geometry gate');
      assert.equal(geoGate!.passed, false);
      assert.equal(geoGate!.errorCode, PREFLIGHT_ERROR_CODES.MANIFEST_GEOMETRY_MISMATCH);
    });

    it('gate 9 fails on tile grid mismatch', () => {
      const rasterPkg = makeRasterPackage();
      const profile = svc.getProfile(SEEDED_PROFILE_ID)!;

      const badManifest = { ...validManifest, tiles_x: 1, tiles_y: 1 };
      // Need to also fix hash count to isolate the grid check
      const result = svc.runPreflight(rasterPkg, profile, badManifest);
      assert.equal(result.passed, false);

      const gridGate = result.gates.find((g) => g.gate === 'manifest_tile_grid');
      assert.ok(gridGate, 'Should have manifest_tile_grid gate');
      assert.equal(gridGate!.passed, false);
      assert.equal(gridGate!.errorCode, PREFLIGHT_ERROR_CODES.MANIFEST_TILE_GRID_MISMATCH);
    });

    it('gate 10 fails on hash count mismatch', () => {
      const rasterPkg = makeRasterPackage();
      const profile = svc.getProfile(SEEDED_PROFILE_ID)!;

      const badManifest = { ...validManifest, tile_hashes_sha256: ['hash1', 'hash2'] };
      const result = svc.runPreflight(rasterPkg, profile, badManifest);
      assert.equal(result.passed, false);

      const hashGate = result.gates.find((g) => g.gate === 'manifest_hash_count');
      assert.ok(hashGate, 'Should have manifest_hash_count gate');
      assert.equal(hashGate!.passed, false);
      assert.equal(hashGate!.errorCode, PREFLIGHT_ERROR_CODES.MANIFEST_HASH_COUNT_MISMATCH);
    });

    it('first 6 gates still pass when manifest gates fail', () => {
      const rasterPkg = makeRasterPackage();
      const profile = svc.getProfile(SEEDED_PROFILE_ID)!;

      const badManifest = { ...validManifest, schema_version: '2.0.0' as any };
      const result = svc.runPreflight(rasterPkg, profile, badManifest);

      // First 6 gates should all pass
      const stage1Gates = result.gates.slice(0, 6);
      assert.ok(stage1Gates.every((g) => g.passed), 'Stage 1 gates should still pass');
      assert.equal(stage1Gates.length, 6);
    });

    it('manifest gates have correct gate names', () => {
      const rasterPkg = makeRasterPackage();
      const profile = svc.getProfile(SEEDED_PROFILE_ID)!;

      const result = svc.runPreflight(rasterPkg, profile, validManifest);
      const gateNames = result.gates.map((g) => g.gate);

      assert.ok(gateNames.includes('manifest_format'));
      assert.ok(gateNames.includes('manifest_geometry'));
      assert.ok(gateNames.includes('manifest_tile_grid'));
      assert.ok(gateNames.includes('manifest_hash_count'));
    });
  });
});
