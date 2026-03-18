import { randomUUID } from 'crypto';
import type {
  PrintSpecV1,
  PrintRenderResult,
  PrintQACheck,
  PrintQAReport,
} from '../types/printDerivativeEngine.js';

/* ── Constants ────────────────────────────────────────────────────────────── */

/** Geometry tolerance: ±2 pixels */
const GEOMETRY_TOLERANCE_PX = 2;

/** Minimum reasonable file size (1 KB) */
const MIN_FILE_SIZE_BYTES = 1024;

/** SHA-256 hex length */
const SHA256_HEX_LENGTH = 64;

/* ── Service ──────────────────────────────────────────────────────────────── */

export class PrintQaGate {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Validate a print derivative output against its spec.
   *
   * Checks:
   * 1. Width geometry (±2px)
   * 2. Height geometry (±2px)
   * 3. ICC profile matches spec
   * 4. Border dimensions (if applicable)
   * 5. SHA-256 hash is valid
   * 6. File size is reasonable
   */
  validate(params: {
    orderId: string;
    spec: PrintSpecV1;
    renderResult: PrintRenderResult;
  }): PrintQAReport {
    const { spec, renderResult } = params;
    const checks: PrintQACheck[] = [];

    // Expected dimensions (content area before borders)
    const expectedW = Math.round(spec.final_size_in.w * spec.ppi_target);
    const expectedH = Math.round(spec.final_size_in.h * spec.ppi_target);

    // If borders are applied, add border pixels to expected dimensions
    let expectedTotalW = expectedW;
    let expectedTotalH = expectedH;
    const borderInches = spec.border_policy.inches ?? 0;
    if (spec.border_policy.mode !== 'none' && borderInches > 0) {
      const borderPx = Math.round(borderInches * spec.ppi_target);
      expectedTotalW += borderPx * 2;
      expectedTotalH += borderPx * 2;
    }

    // Check 1: Width geometry
    const widthDiff = Math.abs(renderResult.width_px - expectedTotalW);
    const widthOk = widthDiff <= GEOMETRY_TOLERANCE_PX;
    checks.push({
      name: 'width_geometry',
      passed: widthOk,
      expected: expectedTotalW,
      actual: renderResult.width_px,
      tolerance: `±${GEOMETRY_TOLERANCE_PX}px`,
    });

    // Check 2: Height geometry
    const heightDiff = Math.abs(renderResult.height_px - expectedTotalH);
    const heightOk = heightDiff <= GEOMETRY_TOLERANCE_PX;
    checks.push({
      name: 'height_geometry',
      passed: heightOk,
      expected: expectedTotalH,
      actual: renderResult.height_px,
      tolerance: `±${GEOMETRY_TOLERANCE_PX}px`,
    });

    // Check 3: ICC profile
    const expectedProfile = spec.color_policy === 'rip_managed'
      ? 'preserved'
      : (spec.output_profile_ref || 'srgb');
    const profileOk = renderResult.profile_name === expectedProfile
      || renderResult.profile_name === 'srgb'; // sRGB is always acceptable
    checks.push({
      name: 'icc_profile',
      passed: profileOk,
      expected: expectedProfile,
      actual: renderResult.profile_name,
    });

    // Check 4: Border (if applicable)
    let borderOk = true;
    if (spec.border_policy.mode !== 'none' && borderInches > 0) {
      borderOk = renderResult.width_px > expectedW && renderResult.height_px > expectedH;
      checks.push({
        name: 'border_applied',
        passed: borderOk,
        expected: `>${expectedW}x${expectedH}`,
        actual: `${renderResult.width_px}x${renderResult.height_px}`,
      });
    } else {
      checks.push({
        name: 'border_none',
        passed: true,
        expected: 'no_border',
        actual: 'no_border',
      });
    }

    // Check 5: SHA-256 hash validity
    const hashOk = typeof renderResult.artifact_sha256 === 'string'
      && renderResult.artifact_sha256.length === SHA256_HEX_LENGTH
      && /^[0-9a-f]+$/.test(renderResult.artifact_sha256);
    checks.push({
      name: 'sha256_valid',
      passed: hashOk,
      expected: `${SHA256_HEX_LENGTH} hex chars`,
      actual: renderResult.artifact_sha256?.length?.toString() || '0',
    });

    // Check 6: File size reasonable
    const fileSizeOk = renderResult.bytes >= MIN_FILE_SIZE_BYTES;
    checks.push({
      name: 'file_size',
      passed: fileSizeOk,
      expected: `>=${MIN_FILE_SIZE_BYTES}`,
      actual: renderResult.bytes,
    });

    // Aggregate results
    const geometryOk = widthOk && heightOk;
    const allPassed = checks.every((c) => c.passed);
    const failedChecks = checks.filter((c) => !c.passed);
    const failureReason = allPassed
      ? null
      : failedChecks.map((c) => `${c.name}: expected ${c.expected}, got ${c.actual}`).join('; ');

    const report: PrintQAReport = {
      passed: allPassed,
      checks,
      geometry_ok: geometryOk,
      profile_ok: profileOk,
      border_ok: borderOk,
      hash_recorded: hashOk,
      failure_reason: failureReason,
    };

    this.logger.info?.({
      order_id: params.orderId,
      passed: report.passed,
      checks_count: checks.length,
      failed_count: failedChecks.length,
    }, `Print QA gate ${report.passed ? 'passed' : 'failed'}`);

    return report;
  }

  /**
   * Save a QA report to the database.
   */
  saveReport(orderId: string, report: PrintQAReport): string {
    const qaReportId = randomUUID();

    this.db.prepare(`
      INSERT INTO print_qa_reports (
        qa_report_id, order_id, passed, checks_json,
        geometry_ok, profile_ok, border_ok, hash_recorded,
        failure_reason
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      qaReportId,
      orderId,
      report.passed ? 1 : 0,
      JSON.stringify(report.checks),
      report.geometry_ok ? 1 : 0,
      report.profile_ok ? 1 : 0,
      report.border_ok ? 1 : 0,
      report.hash_recorded ? 1 : 0,
      report.failure_reason,
    );

    return qaReportId;
  }
}
