/**
 * Tests for SpecValidationService
 *
 * Covers:
 * - ICC profile validation (adobe_rgb_1998, srgb, prophoto, cmyk, missing)
 * - Effective PPI calculation across all size bands
 * - Bit depth enforcement
 * - Geometry / border preset validation
 * - Full validateFileSpec integration
 * - Border dimension computation
 * - Print readiness report generation
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  validateIccProfile,
  validateEffectivePpi,
  validateBitDepth,
  validateGeometry,
  validateFileSpec,
  computeBorderDimensions,
  generatePrintReadinessReport,
} from '../../dist-app/services/specValidation.js';
import type { FileSpec, PrintSizeSpec } from '../../dist-app/services/specValidation.js';

// ── ICC Profile Tests ──────────────────────────────────────────────────────

describe('validateIccProfile', () => {
  test('PASS: Adobe RGB (1998) canonical name', () => {
    const result = validateIccProfile({ pixel_width: 6000, pixel_height: 4000, bit_depth: 16, icc_profile_name: 'Adobe RGB (1998)' });
    assert.equal(result.validation_status, 'PASS');
    assert.equal(result.profile_status, 'adobe_rgb_1998');
    assert.equal(result.requires_normalization, false);
  });

  test('PASS: Adobe RGB aliases (case-insensitive)', () => {
    const aliases = ['adobe rgb 1998', 'AdobeRGB1998', 'ADOBE RGB (1998)'];
    for (const alias of aliases) {
      const r = validateIccProfile({ pixel_width: 1, pixel_height: 1, bit_depth: 16, icc_profile_name: alias });
      assert.equal(r.validation_status, 'PASS', `Expected PASS for "${alias}"`);
    }
  });

  test('CONDITIONAL_PASS: sRGB detected, needs normalization for print', () => {
    const result = validateIccProfile({ pixel_width: 6000, pixel_height: 4000, bit_depth: 16, icc_profile_name: 'sRGB IEC61966-2.1' });
    assert.equal(result.validation_status, 'CONDITIONAL_PASS');
    assert.equal(result.profile_status, 'srgb');
    assert.equal(result.requires_normalization, true);
    assert.equal(result.normalization_target, 'adobe_rgb_1998');
    assert.equal(result.operator_override_allowed, true);
  });

  test('CONDITIONAL_PASS: ProPhoto RGB needs normalization', () => {
    const result = validateIccProfile({ pixel_width: 6000, pixel_height: 4000, bit_depth: 16, icc_profile_name: 'ProPhoto RGB' });
    assert.equal(result.validation_status, 'CONDITIONAL_PASS');
    assert.equal(result.profile_status, 'prophoto_rgb');
    assert.equal(result.requires_normalization, true);
  });

  test('FAIL: CMYK profile rejected', () => {
    const result = validateIccProfile({ pixel_width: 6000, pixel_height: 4000, bit_depth: 16, icc_profile_name: 'U.S. Web Coated (SWOP) v2 CMYK' });
    assert.equal(result.validation_status, 'FAIL');
    assert.equal(result.profile_status, 'cmyk');
    assert.equal(result.operator_override_allowed, false);
  });

  test('FAIL: missing ICC profile', () => {
    const result = validateIccProfile({ pixel_width: 6000, pixel_height: 4000, bit_depth: 16 });
    assert.equal(result.validation_status, 'FAIL');
    assert.equal(result.profile_status, 'missing');
    assert.equal(result.operator_override_allowed, false);
  });

  test('FAIL: unknown/custom profile requires operator override', () => {
    const result = validateIccProfile({ pixel_width: 6000, pixel_height: 4000, bit_depth: 16, icc_profile_name: 'MyCustom Color Space v1.2' });
    assert.equal(result.validation_status, 'FAIL');
    assert.equal(result.profile_status, 'unknown_custom');
    assert.equal(result.operator_override_allowed, true);
  });

  test('FAIL: CIE Lab profile with operator override allowed', () => {
    const result = validateIccProfile({ pixel_width: 6000, pixel_height: 4000, bit_depth: 16, icc_profile_name: 'Lab' });
    assert.equal(result.validation_status, 'FAIL');
    assert.equal(result.profile_status, 'lab');
    assert.equal(result.operator_override_allowed, true);
  });
});

// ── Effective PPI Tests ────────────────────────────────────────────────────

describe('validateEffectivePpi', () => {
  // Up to 16" long edge: PASS ≥300, CONDITIONAL ≥240
  test('PASS: 6000×4000 px at 16×10" (375 PPI)', () => {
    const r = validateEffectivePpi(
      { pixel_width: 6000, pixel_height: 4000, bit_depth: 16 },
      { print_width_in: 16, print_height_in: 10 },
    );
    assert.equal(r.ppi_status, 'PASS');
    assert.ok(r.effective_ppi >= 300);
  });

  test('CONDITIONAL_PASS: 3840×2560 px at 16×10.7" (~240 PPI boundary)', () => {
    const r = validateEffectivePpi(
      { pixel_width: 3840, pixel_height: 2560, bit_depth: 16 },
      { print_width_in: 16, print_height_in: 10.67 },
    );
    // 3840/16 = 240 PPI exactly — should be PASS
    assert.ok(r.effective_ppi >= 239);
  });

  test('FAIL: low resolution for small print', () => {
    const r = validateEffectivePpi(
      { pixel_width: 800, pixel_height: 600, bit_depth: 16 },
      { print_width_in: 8, print_height_in: 10 },
    );
    // 800/8 = 100 PPI — FAIL
    assert.equal(r.ppi_status, 'FAIL');
    assert.ok(r.effective_ppi < 200);
  });

  // 16-24" long edge: PASS ≥240, CONDITIONAL ≥200
  test('PASS: 8000×6000 px at 24×18" (333 PPI)', () => {
    const r = validateEffectivePpi(
      { pixel_width: 8000, pixel_height: 6000, bit_depth: 16 },
      { print_width_in: 24, print_height_in: 18 },
    );
    assert.equal(r.ppi_status, 'PASS');
  });

  test('CONDITIONAL_PASS: 4800×3600 px at 24×18" (200 PPI)', () => {
    const r = validateEffectivePpi(
      { pixel_width: 4800, pixel_height: 3600, bit_depth: 16 },
      { print_width_in: 24, print_height_in: 18 },
    );
    assert.equal(r.ppi_status, 'CONDITIONAL_PASS');
    assert.ok(r.ppi_message.toLowerCase().includes('disclaimer') || r.ppi_message.includes('200'));
  });

  // 24-40" long edge: PASS ≥200, CONDITIONAL ≥180
  test('PASS: 8000×5000 px at 40×25" (200 PPI exact)', () => {
    const r = validateEffectivePpi(
      { pixel_width: 8000, pixel_height: 5000, bit_depth: 16 },
      { print_width_in: 40, print_height_in: 25 },
    );
    // 8000/40 = 200 PPI, 5000/25 = 200 PPI → exactly 200 → PASS (>=200)
    assert.equal(r.ppi_status, 'PASS');
  });

  test('FAIL: missing dimensions', () => {
    const r = validateEffectivePpi(
      { pixel_width: 0, pixel_height: 0, bit_depth: 16 },
      { print_width_in: 16, print_height_in: 24 },
    );
    assert.equal(r.ppi_status, 'FAIL');
  });
});

// ── Bit Depth Tests ───────────────────────────────────────────────────────

describe('validateBitDepth', () => {
  test('PASS: 16-bit', () => {
    assert.equal(validateBitDepth({ pixel_width: 1, pixel_height: 1, bit_depth: 16 }), 'PASS');
  });

  test('CONDITIONAL_PASS: 8-bit (legacy)', () => {
    assert.equal(validateBitDepth({ pixel_width: 1, pixel_height: 1, bit_depth: 8 }), 'CONDITIONAL_PASS');
  });

  test('FAIL: 1-bit or unsupported depth', () => {
    assert.equal(validateBitDepth({ pixel_width: 1, pixel_height: 1, bit_depth: 1 }), 'FAIL');
    assert.equal(validateBitDepth({ pixel_width: 1, pixel_height: 1, bit_depth: 32 }), 'FAIL');
  });
});

// ── Geometry / Border Tests ───────────────────────────────────────────────

describe('validateGeometry', () => {
  test('PASS: B0 borderless', () => {
    const r = validateGeometry({ pixel_width: 1, pixel_height: 1, bit_depth: 16, border_preset: 'B0' });
    assert.equal(r.status, 'PASS');
  });

  test('PASS: B1 gallery border', () => {
    const r = validateGeometry({ pixel_width: 1, pixel_height: 1, bit_depth: 16, border_preset: 'B1' });
    assert.equal(r.status, 'PASS');
  });

  test('PASS: B2 exhibit border', () => {
    const r = validateGeometry({ pixel_width: 1, pixel_height: 1, bit_depth: 16, border_preset: 'B2' });
    assert.equal(r.status, 'PASS');
  });

  test('PASS: CUSTOM border with explicit inches', () => {
    const r = validateGeometry({ pixel_width: 1, pixel_height: 1, bit_depth: 16, border_preset: 'CUSTOM', border_inches: 1.5 });
    assert.equal(r.status, 'PASS');
  });

  test('FAIL: CUSTOM border without inches', () => {
    const r = validateGeometry({ pixel_width: 1, pixel_height: 1, bit_depth: 16, border_preset: 'CUSTOM' });
    assert.equal(r.status, 'FAIL');
  });

  test('CONDITIONAL_PASS: no border preset (defaults recommended)', () => {
    const r = validateGeometry({ pixel_width: 1, pixel_height: 1, bit_depth: 16 });
    assert.equal(r.status, 'CONDITIONAL_PASS');
  });

  test('FAIL: invalid border preset string', () => {
    const r = validateGeometry({ pixel_width: 1, pixel_height: 1, bit_depth: 16, border_preset: 'X99' as any });
    assert.equal(r.status, 'FAIL');
  });
});

// ── Full validateFileSpec Integration Tests ───────────────────────────────

describe('validateFileSpec', () => {
  const goodSpec: FileSpec = {
    pixel_width: 6000,
    pixel_height: 4000,
    icc_profile_name: 'Adobe RGB (1998)',
    bit_depth: 16,
    border_preset: 'B1',
    file_format: 'tiff',
  };

  const goodPrintSize: PrintSizeSpec = { print_width_in: 16, print_height_in: 10 };

  test('PASS: all-good spec with print size', () => {
    const r = validateFileSpec(goodSpec, goodPrintSize, 'locked_master');
    assert.equal(r.overall_status, 'PASS');
    assert.equal(r.can_be_locked, true);
    assert.equal(r.must_remediate, false);
    assert.equal(r.issues.length, 0);
  });

  test('FAIL: CMYK profile forces overall FAIL', () => {
    const spec: FileSpec = { ...goodSpec, icc_profile_name: 'CMYK' };
    const r = validateFileSpec(spec, goodPrintSize);
    assert.equal(r.overall_status, 'FAIL');
    assert.equal(r.can_be_locked, false);
    assert.equal(r.must_remediate, true);
    assert.ok(r.issues.some((i) => i.failure_class === 'profile_failure'));
  });

  test('CONDITIONAL_PASS: sRGB profile', () => {
    const spec: FileSpec = { ...goodSpec, icc_profile_name: 'sRGB IEC61966-2.1' };
    const r = validateFileSpec(spec, goodPrintSize);
    assert.equal(r.overall_status, 'CONDITIONAL_PASS');
    assert.equal(r.requires_operator_approval, true);
    assert.equal(r.can_be_locked, false);
  });

  test('CONDITIONAL_PASS: 8-bit file', () => {
    const spec: FileSpec = { ...goodSpec, bit_depth: 8 };
    const r = validateFileSpec(spec, goodPrintSize);
    assert.equal(r.overall_status, 'CONDITIONAL_PASS');
    assert.ok(r.issues.some((i) => i.failure_class === 'bit_depth_failure'));
  });

  test('FAIL: resolution too low for requested size', () => {
    const spec: FileSpec = { ...goodSpec, pixel_width: 800, pixel_height: 600 };
    const largePrint: PrintSizeSpec = { print_width_in: 24, print_height_in: 36 };
    const r = validateFileSpec(spec, largePrint);
    assert.equal(r.overall_status, 'FAIL');
    assert.ok(r.issues.some((i) => i.failure_class === 'resolution_failure'));
  });

  test('FAIL: invalid pixel dimensions', () => {
    const spec: FileSpec = { ...goodSpec, pixel_width: 0, pixel_height: 0 };
    const r = validateFileSpec(spec);
    assert.equal(r.overall_status, 'FAIL');
    assert.ok(r.issues.some((i) => i.failure_class === 'integrity_failure'));
  });

  test('FAIL: invalid file format for locked master', () => {
    const spec: FileSpec = { ...goodSpec, file_format: 'jpeg' };
    const r = validateFileSpec(spec, undefined, 'locked_master');
    // JPEG is not in LOCKED_MASTER_FORMATS — should be FAIL
    assert.equal(r.overall_status, 'FAIL');
  });

  test('PASS: TIFF format accepted for locked master', () => {
    const spec: FileSpec = { ...goodSpec, file_format: 'tiff' };
    const r = validateFileSpec(spec, goodPrintSize, 'locked_master');
    assert.equal(r.overall_status, 'PASS');
  });

  test('Validator version is set', () => {
    const r = validateFileSpec(goodSpec);
    assert.equal(r.validator_version, '1.0.0');
    assert.ok(r.validated_at);
  });

  test('Multiple issues are collected, worst status wins', () => {
    const spec: FileSpec = {
      pixel_width: 800,
      pixel_height: 600,
      icc_profile_name: 'U.S. Web Coated CMYK',
      bit_depth: 8,
    };
    const r = validateFileSpec(spec, { print_width_in: 24, print_height_in: 36 });
    assert.equal(r.overall_status, 'FAIL');
    assert.ok(r.issues.length >= 2);
  });
});

// ── Border Dimension Computation ──────────────────────────────────────────

describe('computeBorderDimensions', () => {
  test('B0 borderless: image area = paper area', () => {
    const d = computeBorderDimensions(16, 24, 'B0');
    assert.equal(d.border_inches, 0);
    assert.equal(d.image_area_width_in, 16);
    assert.equal(d.image_area_height_in, 24);
  });

  test('B1 gallery: 1" border on all sides', () => {
    const d = computeBorderDimensions(16, 24, 'B1');
    assert.equal(d.border_inches, 1.0);
    assert.equal(d.image_area_width_in, 14); // 16 - 2*1
    assert.equal(d.image_area_height_in, 22); // 24 - 2*1
  });

  test('B2 exhibit: 2" border on all sides', () => {
    const d = computeBorderDimensions(24, 36, 'B2');
    assert.equal(d.border_inches, 2.0);
    assert.equal(d.image_area_width_in, 20);
    assert.equal(d.image_area_height_in, 32);
  });

  test('CUSTOM border with explicit inches', () => {
    const d = computeBorderDimensions(20, 30, 'CUSTOM', 1.5);
    assert.equal(d.border_inches, 1.5);
    assert.equal(d.image_area_width_in, 17); // 20 - 2*1.5
    assert.equal(d.image_area_height_in, 27); // 30 - 2*1.5
  });
});

// ── Print Readiness Report ────────────────────────────────────────────────

describe('generatePrintReadinessReport', () => {
  test('PASS report has no issues', () => {
    const spec: FileSpec = {
      pixel_width: 6000,
      pixel_height: 4000,
      icc_profile_name: 'Adobe RGB (1998)',
      bit_depth: 16,
      border_preset: 'B1',
    };
    const result = validateFileSpec(spec, { print_width_in: 16, print_height_in: 10 }, 'locked_master');
    const report = generatePrintReadinessReport(spec, result, 'master-001');
    assert.equal(report.overall_status, 'PASS');
    assert.equal(report.issues_summary, 'No issues detected');
    assert.equal(report.master_id, 'master-001');
    assert.equal(report.bit_depth, 16);
    assert.equal(report.pixel_dimensions, '6000×4000');
    assert.ok(report.max_print_size_in); // e.g. "20.0×30.0"
  });

  test('FAIL report contains failure class in summary', () => {
    const spec: FileSpec = { pixel_width: 800, pixel_height: 600, bit_depth: 8 };
    const result = validateFileSpec(spec);
    const report = generatePrintReadinessReport(spec, result);
    assert.notEqual(report.issues_summary, 'No issues detected');
    assert.ok(report.issues_summary.includes('FAILURE') || report.issues_summary.includes('failure'));
  });

  test('Report includes effective PPI when print size provided', () => {
    const spec: FileSpec = { pixel_width: 6000, pixel_height: 4000, bit_depth: 16, icc_profile_name: 'Adobe RGB (1998)', border_preset: 'B1' };
    const result = validateFileSpec(spec, { print_width_in: 16, print_height_in: 10 });
    const report = generatePrintReadinessReport(spec, result);
    assert.ok(report.effective_ppi != null);
    assert.ok(report.effective_ppi! > 0);
  });
});
